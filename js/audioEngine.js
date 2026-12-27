/**
 * VoxStage Karaoke - Web Audio Engine
 * Handles:
 *  - Built-in polyphonic backing synth for demo songs (with live key shift & tempo)
 *  - Local audio/video routing with Vocal Cut (center-channel cancellation)
 *  - 3-band EQ presets (Flat, Concert, Warm Bass, Vocal Boost)
 *  - Live Microphone with Echo, Reverb, level meter & pitch note detector
 *  - Master AnalyserNode for reactive stage visualizer
 */
(function (global) {
  const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  function freqToNote(freq) {
    if (!freq || freq < 65 || freq > 1200) return { note: '--', cents: 0 };
    const midi = 69 + 12 * Math.log2(freq / 440);
    const rounded = Math.round(midi);
    const cents = Math.round((midi - rounded) * 100);
    const name = NOTE_NAMES[((rounded % 12) + 12) % 12];
    const octave = Math.floor(rounded / 12) - 1;
    return { note: `${name}${octave}`, cents };
  }

  function autoCorrelate(buf, sampleRate) {
    let size = buf.length;
    let rms = 0;
    for (let i = 0; i < size; i++) rms += buf[i] * buf[i];
    rms = Math.sqrt(rms / size);
    if (rms < 0.015) return { freq: -1, rms };

    let r1 = 0, r2 = size - 1;
    const thres = 0.2;
    for (let i = 0; i < size / 2; i++) {
      if (Math.abs(buf[i]) < thres) { r1 = i; break; }
    }
    for (let i = 1; i < size / 2; i++) {
      if (Math.abs(buf[size - i]) < thres) { r2 = size - i; break; }
    }
    const sliced = buf.slice(r1, r2);
    size = sliced.length;
    if (size < 32) return { freq: -1, rms };

    const c = new Float32Array(size);
    for (let i = 0; i < size; i++) {
      let sum = 0;
      for (let j = 0; j < size - i; j++) sum += sliced[j] * sliced[j + i];
      c[i] = sum;
    }
    let d = 0;
    while (d < size - 1 && c[d] > c[d + 1]) d++;
    let maxVal = -1, maxPos = -1;
    for (let i = d; i < size; i++) {
      if (c[i] > maxVal) { maxVal = c[i]; maxPos = i; }
    }
    if (maxPos <= 0) return { freq: -1, rms };
    return { freq: sampleRate / maxPos, rms };
  }

  function createReverbImpulse(ctx, duration = 2.0, decay = 2.4) {
    const rate = ctx.sampleRate;
    const length = Math.floor(rate * duration);
    const impulse = ctx.createBuffer(2, length, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
      }
    }
    return impulse;
  }

  class KaraokeAudioEngine {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.analyser = null;
      this.eqLow = null;
      this.eqMid = null;
      this.eqHigh = null;
      this.musicGain = null;
      this.vocalDryGain = null;
      this.vocalCutGain = null;
      this.vocalBus = null;
      this.mediaNode = null;
      this.mediaEl = null;
      this.mediaNodes = new Map();
      this.pitchShifter = null;
      this.recordDest = null;

      // Mic graph
      this.micActive = false;
      this.micStream = null;
      this.micSource = null;
      this.micGain = null;
      this.micAnalyser = null;
      this.micDelay = null;
      this.micDelayFeedback = null;
      this.micEchoGain = null;
      this.micReverb = null;
      this.micReverbGain = null;
      this.micBuf = null;

      // State
      this.keyShift = 0;
      this.tempo = 1.0;
      this.vocalCutAmount = 0; // 0 to 1
      this.guideEnabled = true;
      this.masterVolume = 0.85;
      this.eqPreset = 'flat';

      // Demo synth playback clock
      this.synthSong = null;
      this.synthPlaying = false;
      this.synthPosition = 0;
      this.synthLastTick = 0;
      this.synthLastStep = -1;
    }

    ensureContext() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.masterVolume;

        this.eqLow = this.ctx.createBiquadFilter();
        this.eqLow.type = 'lowshelf';
        this.eqLow.frequency.value = 180;

        this.eqMid = this.ctx.createBiquadFilter();
        this.eqMid.type = 'peaking';
        this.eqMid.frequency.value = 1200;
        this.eqMid.Q.value = 0.9;

        this.eqHigh = this.ctx.createBiquadFilter();
        this.eqHigh.type = 'highshelf';
        this.eqHigh.frequency.value = 4800;

        this.analyser = this.ctx.createAnalyser();
        this.analyser.fftSize = 256;
        this.analyser.smoothingTimeConstant = 0.78;

        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = 1;

        this.musicGain.connect(this.eqLow);
        this.eqLow.connect(this.eqMid);
        this.eqMid.connect(this.eqHigh);
        this.eqHigh.connect(this.masterGain);
        this.masterGain.connect(this.analyser);
        this.analyser.connect(this.ctx.destination);

        // Tap master output for performance recording (music + mic + FX)
        this.recordDest = this.ctx.createMediaStreamDestination();
        this.masterGain.connect(this.recordDest);

        this.applyEQPreset(this.eqPreset);
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }

    createPitchShifter(ctx) {
      // Real-time dual-delay-line pitch shifter (keeps MP4/WebM video & lyrics in sync!)
      const input = ctx.createGain();
      const output = ctx.createGain();
      const dryGain = ctx.createGain();
      const wetGain = ctx.createGain();
      dryGain.gain.value = 1;
      wetGain.gain.value = 0;

      const windowSec = 0.09; // 90ms grain window
      const bufSec = 1.0;     // 1s sawtooth/window loop buffer
      const delayA = ctx.createDelay(0.35);
      const delayB = ctx.createDelay(0.35);
      const modGainA = ctx.createGain();
      const modGainB = ctx.createGain();
      const envGainA = ctx.createGain();
      const envGainB = ctx.createGain();
      modGainA.gain.value = 0;
      modGainB.gain.value = 0;
      envGainA.gain.value = 0;
      envGainB.gain.value = 0;

      const len = Math.floor(ctx.sampleRate * bufSec);
      const rampA = ctx.createBuffer(1, len, ctx.sampleRate);
      const rampB = ctx.createBuffer(1, len, ctx.sampleRate);
      const fadeA = ctx.createBuffer(1, len, ctx.sampleRate);
      const fadeB = ctx.createBuffer(1, len, ctx.sampleRate);
      const dA = rampA.getChannelData(0);
      const dB = rampB.getChannelData(0);
      const fA = fadeA.getChannelData(0);
      const fB = fadeB.getChannelData(0);
      const half = Math.floor(len / 2);

      for (let i = 0; i < len; i++) {
        const pA = i / len;
        const pB = ((i + half) % len) / len;
        // Centered bipolar ramp [-0.5 .. +0.5] so delay stays centered around baseDelay
        dA[i] = pA - 0.5;
        dB[i] = pB - 0.5;
        // Complementary Hann windows: fA + fB === 1.0 at every sample
        fA[i] = 0.5 * (1 - Math.cos(2 * Math.PI * pA));
        fB[i] = 0.5 * (1 - Math.cos(2 * Math.PI * pB));
      }

      const srcRampA = ctx.createBufferSource();
      const srcRampB = ctx.createBufferSource();
      const srcFadeA = ctx.createBufferSource();
      const srcFadeB = ctx.createBufferSource();
      srcRampA.buffer = rampA; srcRampA.loop = true;
      srcRampB.buffer = rampB; srcRampB.loop = true;
      srcFadeA.buffer = fadeA; srcFadeA.loop = true;
      srcFadeB.buffer = fadeB; srcFadeB.loop = true;

      srcRampA.connect(modGainA);
      srcRampB.connect(modGainB);
      modGainA.connect(delayA.delayTime);
      modGainB.connect(delayB.delayTime);

      srcFadeA.connect(envGainA.gain);
      srcFadeB.connect(envGainB.gain);

      input.connect(dryGain);
      dryGain.connect(output);

      input.connect(delayA);
      input.connect(delayB);
      delayA.connect(envGainA);
      delayB.connect(envGainB);
      envGainA.connect(wetGain);
      envGainB.connect(wetGain);
      wetGain.connect(output);

      const baseDelay = 0.015 + windowSec * 0.5; // 0.06s centered, range [0.015, 0.105]
      delayA.delayTime.value = baseDelay;
      delayB.delayTime.value = baseDelay;

      const now = ctx.currentTime;
      srcRampA.start(now);
      srcRampB.start(now);
      srcFadeA.start(now);
      srcFadeB.start(now);

      return {
        input,
        output,
        setSemitones(st) {
          const t = ctx.currentTime;
          if (Math.abs(st) < 0.01) {
            dryGain.gain.setTargetAtTime(1, t, 0.03);
            wetGain.gain.setTargetAtTime(0, t, 0.03);
            modGainA.gain.setTargetAtTime(0, t, 0.03);
            modGainB.gain.setTargetAtTime(0, t, 0.03);
            return;
          }
          // factor > 1 shifts UP, factor < 1 shifts DOWN
          // d(delay)/dt = (modGain * loopRate) / bufSec = 1 - factor
          const factor = Math.pow(2, st / 12);
          const slope = 1 - factor;
          const loopRate = (Math.abs(slope) * bufSec) / windowSec;
          const signedMod = slope >= 0 ? windowSec : -windowSec;

          srcRampA.playbackRate.setTargetAtTime(loopRate, t, 0.02);
          srcRampB.playbackRate.setTargetAtTime(loopRate, t, 0.02);
          srcFadeA.playbackRate.setTargetAtTime(loopRate, t, 0.02);
          srcFadeB.playbackRate.setTargetAtTime(loopRate, t, 0.02);
          modGainA.gain.setTargetAtTime(signedMod, t, 0.02);
          modGainB.gain.setTargetAtTime(signedMod, t, 0.02);
          dryGain.gain.setTargetAtTime(0, t, 0.03);
          wetGain.gain.setTargetAtTime(1.0, t, 0.03);
        }
      };
    }

    ensureMediaBus() {
      if (this.vocalBus) return;
      const ctx = this.ctx;
      this.vocalBus = ctx.createGain();
      this.vocalBus.gain.value = 1;

      this.pitchShifter = this.createPitchShifter(ctx);

      // Dry path
      this.vocalDryGain = ctx.createGain();
      this.vocalDryGain.gain.value = 1 - this.vocalCutAmount;

      // Center-channel vocal cut path (L - R)
      const splitter = ctx.createChannelSplitter(2);
      const invertR = ctx.createGain();
      invertR.gain.value = -1;
      const sum = ctx.createGain();
      sum.gain.value = 0.85;
      const merger = ctx.createChannelMerger(2);

      // Bass keep filter (keeps kick/bass centered below 140Hz)
      const bassKeep = ctx.createBiquadFilter();
      bassKeep.type = 'lowpass';
      bassKeep.frequency.value = 140;

      this.vocalCutGain = ctx.createGain();
      this.vocalCutGain.gain.value = this.vocalCutAmount;

      this.vocalBus.connect(this.vocalDryGain);
      this.vocalDryGain.connect(this.pitchShifter.input);

      this.vocalBus.connect(splitter);
      splitter.connect(sum, 0);
      splitter.connect(invertR, 1);
      invertR.connect(sum);
      sum.connect(merger, 0, 0);
      sum.connect(merger, 0, 1);
      merger.connect(this.vocalCutGain);

      this.vocalBus.connect(bassKeep);
      bassKeep.connect(this.vocalCutGain);
      this.vocalCutGain.connect(this.pitchShifter.input);

      this.pitchShifter.output.connect(this.musicGain);
      this.pitchShifter.setSemitones(this.keyShift);
    }

    attachMediaElement(el) {
      if (!el) return;
      this.ensureContext();
      this.ensureMediaBus();

      if (this.mediaNode && this.mediaEl !== el) {
        try { this.mediaNode.disconnect(); } catch (_) {}
      }

      let node = this.mediaNodes.get(el);
      if (!node) {
        node = this.ctx.createMediaElementSource(el);
        this.mediaNodes.set(el, node);
      }

      if (this.mediaNode !== node) {
        node.connect(this.vocalBus);
        this.mediaNode = node;
      }
      this.mediaEl = el;
      this.setTempo(this.tempo);
      this.setKeyShift(this.keyShift);
    }

    setVocalCut(amount01) {
      this.vocalCutAmount = Math.max(0, Math.min(1, amount01));
      if (this.vocalDryGain && this.vocalCutGain && this.ctx) {
        const now = this.ctx.currentTime;
        this.vocalDryGain.gain.setTargetAtTime(1 - this.vocalCutAmount, now, 0.03);
        this.vocalCutGain.gain.setTargetAtTime(this.vocalCutAmount, now, 0.03);
      }
    }

    setMasterVolume(vol) {
      this.masterVolume = Math.max(0, Math.min(1, vol));
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.02);
      }
    }

    setKeyShift(semitones) {
      this.keyShift = Math.max(-6, Math.min(6, semitones));
      // Real-time tempo-preserving pitch shift for audio & video (MP4/WebM/MP3/WAV/FLAC)
      if (this.pitchShifter) {
        this.pitchShifter.setSemitones(this.keyShift);
      }
      // Keep media playback strictly at user-selected tempo (video stays in sync!)
      if (this.mediaEl && this.mediaEl.src) {
        try {
          if ('preservesPitch' in this.mediaEl) this.mediaEl.preservesPitch = true;
          this.mediaEl.playbackRate = this.tempo;
        } catch (_) {}
      }
    }

    setTempo(rate) {
      this.tempo = Math.max(0.75, Math.min(1.25, rate));
      if (this.mediaEl && this.mediaEl.src) {
        try {
          if ('preservesPitch' in this.mediaEl) this.mediaEl.preservesPitch = true;
          this.mediaEl.playbackRate = this.tempo;
        } catch (_) {}
      }
    }

    applyEQPreset(preset) {
      this.eqPreset = preset;
      if (!this.eqLow) return;
      const presets = {
        flat: { low: 0, mid: 0, high: 0 },
        concert: { low: 4, mid: -1.5, high: 5 },
        warm: { low: 7, mid: 1, high: -1 },
        vocal: { low: -2, mid: 5.5, high: 2.5 }
      };
      const p = presets[preset] || presets.flat;
      const now = this.ctx.currentTime;
      this.eqLow.gain.setTargetAtTime(p.low, now, 0.05);
      this.eqMid.gain.setTargetAtTime(p.mid, now, 0.05);
      this.eqHigh.gain.setTargetAtTime(p.high, now, 0.05);
    }

    /* ================= Built-in Demo Synth ================= */
    loadSynthSong(song) {
      this.synthSong = song;
      this.synthPosition = 0;
      this.synthLastStep = -1;
      this.synthPlaying = false;
    }

    playSynth() {
      this.ensureContext();
      this.synthPlaying = true;
      this.synthLastTick = performance.now();
    }

    pauseSynth() {
      this.synthPlaying = false;
    }

    seekSynth(sec) {
      this.synthPosition = Math.max(0, Math.min(this.synthSong ? this.synthSong.duration : 0, sec));
      this.synthLastStep = -1;
      this.synthLastTick = performance.now();
    }

    updateSynth() {
      if (!this.synthSong || !this.synthPlaying) {
        return { time: this.synthPosition, ended: false };
      }
      const now = performance.now();
      const dt = (now - this.synthLastTick) / 1000;
      this.synthLastTick = now;
      this.synthPosition += dt * this.tempo;

      const bpm = this.synthSong.bpm || 110;
      const beatsPerSec = bpm / 60;
      const currentBeat = this.synthPosition * beatsPerSec;
      const stepIndex = Math.floor(currentBeat * 2); // eighth-note resolution

      if (stepIndex !== this.synthLastStep && this.ctx) {
        this.synthLastStep = stepIndex;
        this.triggerSynthStep(stepIndex, beatsPerSec);
      }

      if (this.synthPosition >= this.synthSong.duration) {
        this.synthPosition = this.synthSong.duration;
        this.synthPlaying = false;
        return { time: this.synthPosition, ended: true };
      }
      return { time: this.synthPosition, ended: false };
    }

    triggerSynthStep(stepIndex, beatsPerSec) {
      const synth = this.synthSong.synth;
      if (!synth) return;
      const t = this.ctx.currentTime;
      const beatDur = 1 / beatsPerSec;
      const barStep = stepIndex % 32; // 4 bars of 8 eighth-notes
      const barIdx = Math.floor(barStep / 8) % synth.chords.length;
      const beatInBar = (barStep % 8) / 2;

      // Kick drum on beats 0 and 2
      if (beatInBar === 0 || beatInBar === 2) {
        this.playKick(t);
      }
      // Snare/clap on beats 1 and 3
      if (beatInBar === 1 || beatInBar === 3) {
        this.playSnare(t);
      }
      // Subtle hi-hat on eighth notes
      this.playHat(t, beatInBar % 1 === 0 ? 0.04 : 0.025);

      // Chord pad on downbeat of each bar
      if (beatInBar === 0) {
        const chord = synth.chords[barIdx];
        chord.forEach(note => this.playPadNote(note + this.keyShift, t, beatDur * 3.8));
      }
      // Bassline
      if (beatInBar === 0 || beatInBar === 1.5 || beatInBar === 2.5) {
        const bassNote = synth.bass[barIdx];
        this.playBassNote(bassNote + this.keyShift, t, beatDur * 0.9);
      }

      // Guide melody (toggleable)
      if (this.guideEnabled && synth.melody) {
        const loopBeat = (stepIndex % 32) / 2; // 0..15.5
        synth.melody.forEach(m => {
          if (Math.abs(m.beat - loopBeat) < 0.01) {
            this.playMelodyNote(m.note + this.keyShift, t, m.dur * beatDur);
          }
        });
      }
    }

    playKick(t) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(140, t);
      osc.frequency.exponentialRampToValueAtTime(38, t + 0.14);
      gain.gain.setValueAtTime(0.32, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      osc.connect(gain);
      gain.connect(this.musicGain);
      osc.start(t);
      osc.stop(t + 0.22);
    }

    playSnare(t) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220, t);
      osc.frequency.exponentialRampToValueAtTime(110, t + 0.08);
      gain.gain.setValueAtTime(0.08, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      osc.connect(gain);
      gain.connect(this.musicGain);
      osc.start(t);
      osc.stop(t + 0.1);
    }

    playHat(t, vol) {
      const bufSize = Math.floor(this.ctx.sampleRate * 0.035);
      const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 7000;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(vol, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.035);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.musicGain);
      src.start(t);
    }

    playPadNote(midi, t, dur) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(midiToFreq(midi), t);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1100, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.045, t + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.musicGain);
      osc.start(t);
      osc.stop(t + dur + 0.04);
    }

    playBassNote(midi, t, dur) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(midiToFreq(midi), t);
      gain.gain.setValueAtTime(0.2, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(gain);
      gain.connect(this.musicGain);
      osc.start(t);
      osc.stop(t + dur + 0.03);
    }

    playMelodyNote(midi, t, dur) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(midiToFreq(midi), t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(gain);
      gain.connect(this.musicGain);
      osc.start(t);
      osc.stop(t + dur + 0.03);
    }

    /* ================= Live Microphone & FX ================= */
    async toggleMic(enable) {
      if (enable === this.micActive) return this.micActive;
      if (!enable) {
        if (this.micStream) {
          this.micStream.getTracks().forEach(tr => tr.stop());
          this.micStream = null;
        }
        if (this.micSource) {
          try { this.micSource.disconnect(); } catch (_) {}
          this.micSource = null;
        }
        this.micActive = false;
        return false;
      }

      this.ensureContext();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
      });
      this.micStream = stream;
      this.micSource = this.ctx.createMediaStreamSource(stream);
      this.micGain = this.ctx.createGain();
      this.micGain.gain.value = 0.7;

      this.micAnalyser = this.ctx.createAnalyser();
      this.micAnalyser.fftSize = 1024;
      this.micBuf = new Float32Array(this.micAnalyser.fftSize);

      // Echo / delay loop
      this.micDelay = this.ctx.createDelay(1.0);
      this.micDelay.delayTime.value = 0.28;
      this.micDelayFeedback = this.ctx.createGain();
      this.micDelayFeedback.gain.value = 0.35;
      this.micEchoGain = this.ctx.createGain();
      this.micEchoGain.gain.value = 0.25;

      // Reverb
      this.micReverb = this.ctx.createConvolver();
      this.micReverb.buffer = createReverbImpulse(this.ctx, 1.9, 2.5);
      this.micReverbGain = this.ctx.createGain();
      this.micReverbGain.gain.value = 0.3;

      this.micSource.connect(this.micAnalyser);
      this.micSource.connect(this.micGain);
      this.micGain.connect(this.masterGain);

      this.micGain.connect(this.micDelay);
      this.micDelay.connect(this.micDelayFeedback);
      this.micDelayFeedback.connect(this.micDelay);
      this.micDelay.connect(this.micEchoGain);
      this.micEchoGain.connect(this.masterGain);

      this.micGain.connect(this.micReverb);
      this.micReverb.connect(this.micReverbGain);
      this.micReverbGain.connect(this.masterGain);

      this.micActive = true;
      return true;
    }

    setMicVolume(v) {
      if (this.micGain && this.ctx) this.micGain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02);
    }

    setMicEcho(v) {
      if (this.micEchoGain && this.ctx) this.micEchoGain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02);
    }

    setMicReverb(v) {
      if (this.micReverbGain && this.ctx) this.micReverbGain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02);
    }

    getMicStats() {
      if (!this.micActive || !this.micAnalyser) {
        return { level: 0, note: '--', cents: 0, active: false };
      }
      this.micAnalyser.getFloatTimeDomainData(this.micBuf);
      const res = autoCorrelate(this.micBuf, this.ctx.sampleRate);
      const pitch = freqToNote(res.freq);
      return {
        level: Math.min(1, res.rms * 5.5),
        note: pitch.note,
        cents: pitch.cents,
        active: res.rms > 0.02
      };
    }

    getFrequencyData(targetArray) {
      if (!this.analyser) return false;
      this.analyser.getByteFrequencyData(targetArray);
      return true;
    }

    getMixedAudioTracks() {
      this.ensureContext();
      if (!this.recordDest) {
        this.recordDest = this.ctx.createMediaStreamDestination();
        this.masterGain.connect(this.recordDest);
      }
      return this.recordDest.stream.getAudioTracks();
    }
  }

  global.KaraokeAudioEngine = KaraokeAudioEngine;
})(window);
