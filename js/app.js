/**
 * VoxStage Karaoke - Main Application Controller
 */
(function () {
  const I18n = window.KaraokeI18n;
  const Parsers = window.KaraokeParsers;
  const engine = new window.KaraokeAudioEngine();

  const state = {
    songs: [...window.KaraokeDemoSongs],
    queue: [],
    currentSong: null,
    currentSinger: '',
    isPlaying: false,
    currentTime: 0,
    duration: 38,
    offsetSec: 0,
    backingOffsetSec: 0,
    useBackingTrack: true,
    showRomaji: true,
    showTranslation: true,
    showGuide: true,
    activeLineIndex: -2,
    score: 0,
    sungLines: new Set(),
    cdgPlayer: null,
    currentView: 'stage',
    // Sync studio
    studioTimes: [],
    studioHistory: [],
    // YouTube
    ytPlayer: null,
    ytReady: false,
    ytPendingId: null,
    ytShowLyricsOverlay: false,
    ytSavedSongs: [],
    // Confetti
    confetti: [],
    // Singer Webcam
    camStream: null,
    camActive: false,
    camShape: 'circle', // circle | card | backdrop
    camSize: 'md',      // sm | md | lg
    camBg: 'none',      // none | blur | studio | concert | lounge | rooftop | custom
    camBgImage: null,
    segModel: null,
    segReady: false,
    segBusy: false,
    // Performance Recording
    mediaRecorder: null,
    recChunks: [],
    recActive: false,
    recStartedAt: 0,
    recTimer: null,
    recHasVideo: false,
    recBlobUrl: null
  };

  const el = id => document.getElementById(id);

  function fmtTime(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }

  let toastTimer = null;
  function showToast(msg) {
    const t = el('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
  }

  /* ================= Localization ================= */
  function populateLangSelects() {
    const uiSel = el('ui-lang-select');
    uiSel.innerHTML = I18n.LANGUAGES.map(l =>
      `<option value="${l.code}">${l.flag} ${l.native}</option>`
    ).join('');
    uiSel.value = I18n.getLanguage();
    uiSel.addEventListener('change', e => {
      I18n.setLanguage(e.target.value);
      applyTranslations();
      localStorage.setItem('voxstage-lang', e.target.value);
    });
  }

  function applyTranslations() {
    document.querySelectorAll('[data-i18n]').forEach(node => {
      const key = node.getAttribute('data-i18n');
      node.textContent = I18n.t(key);
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(node => {
      const key = node.getAttribute('data-i18n-placeholder');
      node.setAttribute('placeholder', I18n.t(key));
    });
    updateMicButtons();
    renderFilters();
    renderLibrary();
    renderQueue();
  }

  /* ================= Theme & Navigation ================= */
  function initThemeAndNav() {
    const savedTheme = localStorage.getItem('voxstage-theme') || 'neon';
    document.documentElement.setAttribute('data-theme', savedTheme);
    el('theme-select').value = savedTheme;
    el('theme-select').addEventListener('change', e => {
      document.documentElement.setAttribute('data-theme', e.target.value);
      localStorage.setItem('voxstage-theme', e.target.value);
    });

    document.querySelectorAll('.nav-tab').forEach(btn => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });
    el('btn-goto-queue').addEventListener('click', () => switchView('queue'));

    el('btn-fullscreen').addEventListener('click', togglePartyMode);
    el('btn-shortcuts').addEventListener('click', () => el('shortcuts-modal').classList.remove('hidden'));
    el('btn-close-shortcuts').addEventListener('click', () => el('shortcuts-modal').classList.add('hidden'));
    el('shortcuts-modal').addEventListener('click', e => {
      if (e.target.id === 'shortcuts-modal') el('shortcuts-modal').classList.add('hidden');
    });
  }

  function switchView(viewName) {
    state.currentView = viewName;
    document.querySelectorAll('.nav-tab').forEach(b => b.classList.toggle('active', b.dataset.view === viewName));
    document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === `view-${viewName}`));
  }

  function togglePartyMode() {
    const shell = el('app-shell');
    const entering = !document.fullscreenElement;
    if (entering) {
      switchView('stage');
      shell.classList.add('party-mode');
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      shell.classList.remove('party-mode');
      document.exitFullscreen?.().catch(() => {});
    }
  }

  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement) el('app-shell').classList.remove('party-mode');
  });

  /* ================= Library & Queue ================= */
  function renderFilters() {
    const langSel = el('lib-lang-filter');
    const fmtSel = el('lib-format-filter');
    const prevLang = langSel.value;
    const prevFmt = fmtSel.value;

    const langs = [...new Set(state.songs.map(s => s.language).filter(Boolean))];
    langSel.innerHTML = `<option value="">${I18n.t('allLanguages')}</option>` +
      langs.map(code => {
        const song = state.songs.find(s => s.language === code);
        return `<option value="${code}">${song?.flag || '🌐'} ${song?.langLabel || code.toUpperCase()}</option>`;
      }).join('');
    langSel.value = prevLang;

    const fmts = [...new Set(state.songs.map(s => s.format).filter(Boolean))];
    fmtSel.innerHTML = `<option value="">${I18n.t('allFormats')}</option>` +
      fmts.map(f => `<option value="${f}">${f}</option>`).join('');
    fmtSel.value = prevFmt;
  }

  function renderLibrary() {
    const grid = el('library-grid');
    const q = (el('lib-search').value || '').trim().toLowerCase();
    const langFilter = el('lib-lang-filter').value;
    const fmtFilter = el('lib-format-filter').value;

    const filtered = state.songs.filter(s => {
      if (langFilter && s.language !== langFilter) return false;
      if (fmtFilter && s.format !== fmtFilter) return false;
      if (!q) return true;
      return (s.title || '').toLowerCase().includes(q) ||
        (s.artist || '').toLowerCase().includes(q) ||
        (s.langLabel || '').toLowerCase().includes(q) ||
        (s.genre || '').toLowerCase().includes(q);
    });

    grid.innerHTML = filtered.map(song => `
      <article class="song-card">
        <div class="song-cover" style="background: ${song.coverGradient || 'linear-gradient(135deg,#6366f1,#ec4899)'}">
          <span class="song-cover-flag">${song.flag || '🎵'}</span>
          <div class="song-cover-badges">
            <span class="cover-badge">${song.format || 'LRC'}</span>
            <span class="cover-badge">${song.source === 'demo' ? I18n.t('demoBadge') : I18n.t('localBadge')}</span>
          </div>
        </div>
        <div class="song-body">
          <div class="song-title">${escapeHtml(song.title)}</div>
          <div class="song-artist">${escapeHtml(song.artist || '')}</div>
          <div class="song-meta">${song.langLabel || song.language || 'Global'} · ${song.genre || 'Karaoke'} · ${fmtTime(song.duration)}</div>
          <div class="song-actions">
            <button class="btn-primary" data-play-id="${song.id}">🎤 ${I18n.t('singNow')}</button>
            <button class="btn-secondary" data-queue-id="${song.id}">+ ${I18n.t('addToQueue')}</button>
          </div>
        </div>
      </article>
    `).join('');

    grid.querySelectorAll('[data-play-id]').forEach(btn => {
      btn.addEventListener('click', () => {
        const song = state.songs.find(s => s.id === btn.dataset.playId);
        const singer = el('singer-name-input').value.trim();
        if (song) {
          loadSong(song, singer, true);
          switchView('stage');
        }
      });
    });

    grid.querySelectorAll('[data-queue-id]').forEach(btn => {
      btn.addEventListener('click', () => {
        const song = state.songs.find(s => s.id === btn.dataset.queueId);
        const singer = el('singer-name-input').value.trim();
        if (song) {
          state.queue.push({ song, singer });
          renderQueue();
          showToast(`+ ${song.title} ${I18n.t('queued')}`);
        }
      });
    });
  }

  function renderQueue() {
    el('queue-badge').textContent = String(state.queue.length);
    const list = el('queue-list');
    const mini = el('mini-queue-list');

    if (!state.queue.length) {
      list.innerHTML = `<div class="empty-state">${I18n.t('emptyQueue')}</div>`;
      mini.innerHTML = `<div class="muted" style="margin:0;font-size:0.76rem">${I18n.t('emptyQueue')}</div>`;
      return;
    }

    list.innerHTML = state.queue.map((item, idx) => `
      <div class="queue-row">
        <div class="queue-row-info">
          <span class="queue-index">${idx + 1}</span>
          <span style="font-size:1.35rem">${item.song.flag || '🎵'}</span>
          <div>
            <div style="font-weight:700">${escapeHtml(item.song.title)}</div>
            <div style="font-size:0.78rem;color:var(--text-muted)">
              ${escapeHtml(item.song.artist || '')}${item.singer ? ` · 🎤 ${escapeHtml(item.singer)}` : ''}
            </div>
          </div>
        </div>
        <div class="queue-row-actions">
          <button class="btn-sm" data-q-play="${idx}">▶</button>
          <button class="btn-sm" data-q-up="${idx}" ${idx === 0 ? 'disabled' : ''}>↑</button>
          <button class="btn-sm" data-q-down="${idx}" ${idx === state.queue.length - 1 ? 'disabled' : ''}>↓</button>
          <button class="btn-sm" data-q-del="${idx}">✕</button>
        </div>
      </div>
    `).join('');

    list.querySelectorAll('[data-q-play]').forEach(b => b.addEventListener('click', () => playFromQueue(Number(b.dataset.qPlay))));
    list.querySelectorAll('[data-q-up]').forEach(b => b.addEventListener('click', () => moveQueue(Number(b.dataset.qUp), -1)));
    list.querySelectorAll('[data-q-down]').forEach(b => b.addEventListener('click', () => moveQueue(Number(b.dataset.qDown), 1)));
    list.querySelectorAll('[data-q-del]').forEach(b => b.addEventListener('click', () => {
      state.queue.splice(Number(b.dataset.qDel), 1);
      renderQueue();
    }));

    mini.innerHTML = state.queue.slice(0, 3).map((item, idx) => `
      <div class="mini-q-item" data-mini-play="${idx}">
        <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${item.song.flag || '🎵'} ${escapeHtml(item.song.title)}</span>
        <span style="color:var(--accent-2);font-weight:700">${item.singer ? escapeHtml(item.singer) : fmtTime(item.song.duration)}</span>
      </div>
    `).join('');
    mini.querySelectorAll('[data-mini-play]').forEach(m => m.addEventListener('click', () => playFromQueue(Number(m.dataset.miniPlay))));
  }

  function moveQueue(idx, delta) {
    const target = idx + delta;
    if (target < 0 || target >= state.queue.length) return;
    const [item] = state.queue.splice(idx, 1);
    state.queue.splice(target, 0, item);
    renderQueue();
  }

  function playFromQueue(idx) {
    const [entry] = state.queue.splice(idx, 1);
    renderQueue();
    if (entry) {
      loadSong(entry.song, entry.singer, true);
      switchView('stage');
    }
  }

  /* ================= Loading & Playback ================= */
  function getActiveMediaEl() {
    if (!state.currentSong) return null;
    if (state.currentSong.videoUrl) return el('stage-video');
    if (state.currentSong.audioUrl) return el('stage-audio');
    return null;
  }

  function hasActiveBackingTrack() {
    return Boolean(
      (state.currentSong?.videoUrl || state.currentSong?.source === 'youtube') &&
      state.currentSong?.backingAudioUrl &&
      state.useBackingTrack
    );
  }

  function updateBackingUI() {
    const section = el('backing-track-section');
    const toggleBtn = el('btn-toggle-backing');
    const offsetRow = el('backing-offset-row');
    const statusEl = el('backing-status');
    const isVideo = Boolean(state.currentSong?.videoUrl || state.currentSong?.source === 'youtube');
    section.classList.toggle('hidden', !isVideo);
    if (!isVideo) return;

    const hasBacking = Boolean(state.currentSong?.backingAudioUrl);
    toggleBtn.classList.toggle('hidden', !hasBacking);
    offsetRow.classList.toggle('hidden', !hasBacking);

    if (!hasBacking) {
      statusEl.textContent = state.currentSong?.source === 'youtube' ? 'YouTube Audio' : 'Original Video';
      statusEl.style.color = '';
    } else if (state.useBackingTrack) {
      statusEl.textContent = 'Instrumental ✓';
      statusEl.style.color = 'var(--accent-2)';
      toggleBtn.textContent = 'Use Original';
      toggleBtn.classList.add('active');
    } else {
      statusEl.textContent = 'Original Vocal';
      statusEl.style.color = '#fbbf24';
      toggleBtn.textContent = 'Use Backing';
      toggleBtn.classList.remove('active');
    }
  }

  function routeVideoOrBackingAudio() {
    const song = state.currentSong;
    if (!song) return;

    if (song.source === 'youtube') {
      const a = el('stage-audio');
      if (song.backingAudioUrl && state.useBackingTrack) {
        try { state.ytPlayer?.mute?.(); } catch (_) {}
        if (a.src !== song.backingAudioUrl) a.src = song.backingAudioUrl;
        engine.attachMediaElement(a);
        const ytTime = state.ytPlayer?.getCurrentTime?.() || state.currentTime || 0;
        a.currentTime = Math.max(0, ytTime + state.backingOffsetSec);
        if (state.isPlaying) a.play().catch(() => {});
      } else {
        a.pause();
        try { state.ytPlayer?.unMute?.(); } catch (_) {}
      }
      engine.setTempo(engine.tempo);
      engine.setKeyShift(engine.keyShift);
      updateBackingUI();
      return;
    }

    if (!song.videoUrl) return;
    const v = el('stage-video');
    const a = el('stage-audio');

    if (song.backingAudioUrl && state.useBackingTrack) {
      v.muted = true;
      if (a.src !== song.backingAudioUrl) a.src = song.backingAudioUrl;
      engine.attachMediaElement(a);
      a.currentTime = Math.max(0, (v.currentTime || 0) + state.backingOffsetSec);
      if (state.isPlaying) a.play().catch(() => {});
    } else {
      a.pause();
      v.muted = false;
      engine.attachMediaElement(v);
    }
    engine.setTempo(engine.tempo);
    engine.setKeyShift(engine.keyShift);
    updateBackingUI();
  }

  function stopAllSources() {
    engine.pauseSynth();
    const audioEl = el('stage-audio');
    const videoEl = el('stage-video');
    audioEl.pause();
    videoEl.pause();
    videoEl.classList.remove('visible', 'clear-video');
    el('stage-drop-zone').classList.remove('video-clean');
    el('lyrics-viewport').classList.remove('hidden-for-video');
    el('cdg-canvas').classList.remove('visible');
    el('stage-yt-wrap').classList.remove('visible');
    el('stage-drop-zone').classList.remove('yt-active');
    el('toggle-yt-lyrics').classList.add('hidden');
    el('lyrics-viewport').classList.remove('yt-hidden');
    if (state.ytPlayer && state.ytReady && typeof state.ytPlayer.pauseVideo === 'function') {
      try { state.ytPlayer.pauseVideo(); } catch (_) {}
    }
  }

  function loadSong(song, singer = '', autoPlay = false) {
    stopAllSources();
    state.currentSong = song;
    state.currentSinger = singer || '';
    state.currentTime = 0;
    state.duration = song.duration || 180;
    state.activeLineIndex = -2;
    state.score = 0;
    state.sungLines = new Set();
    state.cdgPlayer = null;
    el('live-score-val').textContent = '0';

    // Update Stage HUD
    el('stage-flag').textContent = song.flag || '🎵';
    el('stage-title').textContent = song.title || 'Untitled';
    el('stage-artist').textContent = song.artist || '';
    el('stage-format').textContent = song.format || 'LRC';
    const singerChip = el('stage-singer');
    if (state.currentSinger) {
      singerChip.textContent = `🎤 ${state.currentSinger}`;
      singerChip.classList.remove('hidden');
    } else {
      singerChip.classList.add('hidden');
    }

    el('time-current').textContent = '00:00';
    el('time-total').textContent = fmtTime(state.duration);
    el('seek-bar').max = String(state.duration);
    el('seek-bar').value = '0';

    // Source routing
    if (song.cdgBuffer) {
      const cdgCanvas = el('cdg-canvas');
      state.cdgPlayer = new Parsers.CDGPlayer(song.cdgBuffer, cdgCanvas);
      cdgCanvas.classList.add('visible');
    }

    if (song.source === 'demo') {
      engine.loadSynthSong(song);
    } else if (song.source === 'youtube' && song.youtubeId) {
      const hasLyrics = Boolean(song.lines && song.lines.length > 0);
      el('stage-yt-wrap').classList.add('visible');
      el('stage-drop-zone').classList.add('yt-active');
      el('stage-drop-zone').classList.toggle('video-clean', !hasLyrics);
      el('toggle-yt-lyrics').classList.remove('hidden');
      state.ytShowLyricsOverlay = hasLyrics;
      state.useBackingTrack = Boolean(song.backingAudioUrl);
      state.backingOffsetSec = 0;
      el('ctrl-backing-offset').value = '0';
      el('val-backing-offset').textContent = '0.00s';
      el('toggle-yt-lyrics').classList.toggle('active', state.ytShowLyricsOverlay);
      el('lyrics-viewport').classList.toggle('yt-hidden', !state.ytShowLyricsOverlay);
      loadYouTubeVideo(song.youtubeId, autoPlay);
      routeVideoOrBackingAudio();
    } else if (song.videoUrl) {
      const v = el('stage-video');
      const hasLyrics = Boolean(song.lines && song.lines.length > 0);
      v.src = song.videoUrl;
      v.classList.add('visible');
      v.classList.toggle('clear-video', !hasLyrics);
      el('stage-drop-zone').classList.toggle('video-clean', !hasLyrics);
      el('lyrics-viewport').classList.toggle('hidden-for-video', !hasLyrics);
      state.backingOffsetSec = 0;
      state.useBackingTrack = Boolean(song.backingAudioUrl);
      el('ctrl-backing-offset').value = '0';
      el('val-backing-offset').textContent = '0.00s';
      routeVideoOrBackingAudio();
      v.onloadedmetadata = () => {
        state.duration = v.duration || song.duration || 180;
        song.duration = state.duration;
        el('seek-bar').max = String(state.duration);
        el('time-total').textContent = fmtTime(state.duration);
        engine.setTempo(engine.tempo);
        engine.setKeyShift(engine.keyShift);
      };
      v.onended = handleSongEnded;
    } else if (song.audioUrl) {
      const a = el('stage-audio');
      a.src = song.audioUrl;
      engine.attachMediaElement(a);
      a.onloadedmetadata = () => {
        state.duration = a.duration || song.duration || 180;
        song.duration = state.duration;
        el('seek-bar').max = String(state.duration);
        el('time-total').textContent = fmtTime(state.duration);
        engine.setTempo(engine.tempo);
        engine.setKeyShift(engine.keyShift);
      };
      a.onended = handleSongEnded;
    } else {
      // Lyrics-only fallback timer
      state.duration = song.duration || 120;
    }

    // Also pre-load Sync Studio with song lyrics
    updateBackingUI();
    el('studio-title').value = song.title || '';
    el('studio-artist').value = song.artist || '';
    if (song.lines && song.lines.length) {
      el('studio-textarea').value = song.lines.map(l => l.text).join('\n');
      state.studioTimes = song.lines.map(l => l.start);
      renderStudioPreview();
    }

    renderLyrics(0, true);
    state.isPlaying = false;
    el('btn-play').textContent = '▶';
    if (autoPlay) togglePlay(true);
  }

  function togglePlay(forcePlay) {
    if (!state.currentSong) return;
    const nextState = typeof forcePlay === 'boolean' ? forcePlay : !state.isPlaying;
    state.isPlaying = nextState;
    el('btn-play').textContent = nextState ? '⏸' : '▶';

    if (state.currentSong.source === 'demo') {
      if (nextState) engine.playSynth();
      else engine.pauseSynth();
    } else if (state.currentSong.source === 'youtube') {
      if (state.ytPlayer && state.ytReady) {
        try {
          if (nextState) {
            state.ytPlayer.playVideo();
            if (hasActiveBackingTrack()) {
              engine.ensureContext();
              state.ytPlayer.mute?.();
              const a = el('stage-audio');
              a.currentTime = Math.max(0, (state.ytPlayer.getCurrentTime?.() || state.currentTime) + state.backingOffsetSec);
              a.play().catch(() => {});
            }
          } else {
            state.ytPlayer.pauseVideo();
            if (hasActiveBackingTrack()) el('stage-audio').pause();
          }
        } catch (_) {}
      }
    } else {
      const media = getActiveMediaEl();
      if (media) {
        engine.ensureContext();
        if (nextState) {
          media.play().catch(() => {});
          if (hasActiveBackingTrack()) {
            const a = el('stage-audio');
            a.currentTime = Math.max(0, (media.currentTime || 0) + state.backingOffsetSec);
            a.play().catch(() => {});
          }
        } else {
          media.pause();
          if (hasActiveBackingTrack()) el('stage-audio').pause();
        }
      }
    }
  }

  function seekTo(sec) {
    if (!state.currentSong) return;
    const clamped = Math.max(0, Math.min(state.duration, sec));
    state.currentTime = clamped;
    if (state.currentSong.source === 'demo') {
      engine.seekSynth(clamped);
    } else if (state.currentSong.source === 'youtube') {
      if (state.ytPlayer && state.ytReady) {
        try { state.ytPlayer.seekTo(clamped, true); } catch (_) {}
      }
      if (hasActiveBackingTrack()) {
        el('stage-audio').currentTime = Math.max(0, clamped + state.backingOffsetSec);
      }
    } else {
      const media = getActiveMediaEl();
      if (media) {
        media.currentTime = clamped;
        if (hasActiveBackingTrack()) {
          el('stage-audio').currentTime = Math.max(0, clamped + state.backingOffsetSec);
        }
      }
    }
    if (state.cdgPlayer) state.cdgPlayer.renderAt(clamped);
    renderLyrics(clamped, true);
  }

  function handleSongEnded() {
    if (state.recActive) stopRecording();
    state.isPlaying = false;
    el('btn-play').textContent = '▶';
    const baseScore = Math.max(78, Math.min(100, Math.round(state.score > 0 ? Math.min(100, 74 + state.score / 28) : 92)));
    el('modal-score').textContent = String(baseScore);
    el('modal-score-meta').textContent = `${I18n.t('linesSung')}: ${state.sungLines.size} / ${(state.currentSong?.lines || []).length}`;
    el('score-modal').classList.remove('hidden');
    launchConfetti();
  }

  /* ================= Lyrics Rendering (Word-by-Word Sweep) ================= */
  function escapeHtml(str) {
    return String(str || '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }

  function renderLyrics(rawTime, forceRebuild = false) {
    const song = state.currentSong;
    const currEl = el('lyric-current');
    const prevEl = el('lyric-prev');
    const nextEl = el('lyric-next');
    const next2El = el('lyric-next2');
    const romajiEl = el('lyric-romaji');
    const transEl = el('lyric-translation');
    const cdBar = el('countdown-bar');

    if (song?.cdgBuffer) {
      currEl.innerHTML = '';
      prevEl.textContent = '';
      nextEl.textContent = '';
      next2El.textContent = '';
      romajiEl.textContent = '';
      transEl.textContent = '';
      cdBar.classList.remove('visible');
      return;
    }

    const lines = song?.lines || [];
    if (!lines.length) {
      if (song?.videoUrl || song?.source === 'youtube') {
        currEl.textContent = '';
      } else {
        currEl.textContent = I18n.t('noLyricsLoaded');
      }
      prevEl.textContent = '';
      nextEl.textContent = '';
      next2El.textContent = '';
      romajiEl.textContent = '';
      transEl.textContent = '';
      cdBar.classList.remove('visible');
      return;
    }

    const t = rawTime + state.offsetSec;
    let activeIdx = -1;
    for (let i = 0; i < lines.length; i++) {
      if (t >= lines[i].start && t <= lines[i].end) {
        activeIdx = i;
        break;
      }
      if (t < lines[i].start) break;
      activeIdx = i;
    }

    // Check countdown before first line or after long break
    const nextLineIdx = activeIdx === -1 ? 0 : activeIdx + 1;
    const upcoming = lines[nextLineIdx];
    const gapToNext = upcoming ? upcoming.start - t : 99;
    const isIdleBeforeNext = upcoming && (activeIdx === -1 || t > lines[activeIdx].end) && gapToNext > 0 && gapToNext <= 3.4;

    if (isIdleBeforeNext) {
      cdBar.classList.add('visible');
      const dots = cdBar.querySelectorAll('.cdot');
      const litCount = Math.min(4, Math.max(0, 4 - Math.floor(gapToNext)));
      dots.forEach((d, i) => d.classList.toggle('lit', i < litCount));
    } else {
      cdBar.classList.remove('visible');
    }

    const displayIdx = activeIdx === -1 ? 0 : activeIdx;
    const line = lines[displayIdx];
    if (line && t >= line.start && t <= line.end) state.sungLines.add(displayIdx);

    if (forceRebuild || displayIdx !== state.activeLineIndex) {
      state.activeLineIndex = displayIdx;
      prevEl.textContent = lines[displayIdx - 1]?.text || '';
      nextEl.textContent = lines[displayIdx + 1]?.text || '';
      next2El.textContent = lines[displayIdx + 2]?.text || '';

      const isRTL = line.dir === 'rtl' || Parsers.detectRTL(line.text);
      currEl.dir = isRTL ? 'rtl' : 'ltr';
      prevEl.dir = isRTL ? 'rtl' : 'ltr';
      nextEl.dir = isRTL ? 'rtl' : 'ltr';

      const words = line.words && line.words.length ? line.words : Parsers.estimateWords(line.text, line.start, line.end);
      currEl.innerHTML = words.map((w, i) =>
        `<span class="k-word" data-widx="${i}" data-word="${escapeHtml(w.text)}">${escapeHtml(w.text)}</span>`
      ).join('');

      romajiEl.textContent = state.showRomaji && line.romaji ? line.romaji : '';
      transEl.textContent = state.showTranslation && line.translation ? line.translation : '';
    }

    // Update live word fill gradient
    const words = line.words && line.words.length ? line.words : Parsers.estimateWords(line.text, line.start, line.end);
    currEl.querySelectorAll('.k-word').forEach((node, idx) => {
      const w = words[idx];
      if (!w) return;
      if (t < w.start) {
        node.style.setProperty('--fill', '0%');
        node.classList.remove('active', 'done');
      } else if (t >= w.end) {
        node.style.setProperty('--fill', '100%');
        node.classList.remove('active');
        node.classList.add('done');
      } else {
        const pct = ((t - w.start) / Math.max(0.05, w.end - w.start)) * 100;
        node.style.setProperty('--fill', `${Math.min(100, Math.max(0, pct)).toFixed(1)}%`);
        node.classList.add('active');
        node.classList.remove('done');
      }
    });
  }

  /* ================= Import / Multi-Format Handler ================= */
  function initImport() {
    const dz = el('import-dropzone');
    const stageDz = el('stage-drop-zone');
    const input = el('file-input');

    const attachDrop = target => {
      target.addEventListener('dragover', e => { e.preventDefault(); target.classList.add('dragover'); });
      target.addEventListener('dragleave', () => target.classList.remove('dragover'));
      target.addEventListener('drop', e => {
        e.preventDefault();
        target.classList.remove('dragover');
        if (e.dataTransfer.files?.length) handleFiles([...e.dataTransfer.files]);
      });
    };
    attachDrop(dz);
    attachDrop(stageDz);

    input.addEventListener('change', e => {
      if (e.target.files?.length) handleFiles([...e.target.files]);
      input.value = '';
    });
  }

  async function handleFiles(files) {
    const encoding = el('encoding-select').value || 'utf-8';
    const mediaExts = new Set(['mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac', 'webm', 'mp4', 'mov', 'mkv']);
    const videoExts = new Set(['mp4', 'mov', 'mkv', 'webm']);
    const lyricExts = new Set(['lrc', 'elrc', 'srt', 'vtt', 'ass', 'ssa', 'txt', 'kar', 'mid', 'midi', 'json']);

    // Group files by basename so e.g. song.mp3 + song.lrc or song.mp4 + song.wav pair automatically!
    const groups = new Map();
    for (const file of files) {
      const dot = file.name.lastIndexOf('.');
      const base = dot > 0 ? file.name.slice(0, dot).toLowerCase() : file.name.toLowerCase();
      const ext = dot > 0 ? file.name.slice(dot + 1).toLowerCase() : '';
      if (!groups.has(base)) groups.set(base, { title: dot > 0 ? file.name.slice(0, dot) : file.name, video: null, audio: null, lyric: null, cdg: null });
      const g = groups.get(base);
      if (videoExts.has(ext)) g.video = { file, ext };
      else if (mediaExts.has(ext)) g.audio = { file, ext };
      else if (ext === 'cdg') g.cdg = { file, ext };
      else if (lyricExts.has(ext)) g.lyric = { file, ext };
    }

    const logEl = el('import-log');
    for (const [, g] of groups) {
      const song = {
        id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        title: g.title,
        artist: 'Imported Track',
        language: 'en',
        langLabel: 'Global',
        flag: '🎧',
        genre: 'Local',
        format: 'AUDIO',
        duration: 180,
        source: 'local',
        coverGradient: 'linear-gradient(135deg, #06b6d4 0%, #6366f1 55%, #ec4899 100%)',
        lines: []
      };

      if (g.video) {
        song.videoUrl = URL.createObjectURL(g.video.file);
        song.format = g.video.ext.toUpperCase();
        if (g.audio) {
          song.backingAudioUrl = URL.createObjectURL(g.audio.file);
          song.format = `${g.video.ext.toUpperCase()}+${g.audio.ext.toUpperCase()}`;
        }
      } else if (g.audio) {
        song.audioUrl = URL.createObjectURL(g.audio.file);
        song.format = g.audio.ext.toUpperCase();
      }

      if (g.cdg) {
        song.cdgBuffer = await g.cdg.file.arrayBuffer();
        song.format = 'CD+G';
      }

      if (g.lyric) {
        try {
          const buf = await g.lyric.file.arrayBuffer();
          const parsed = Parsers.parseByExtension(g.lyric.ext, buf, encoding, song.duration);
          song.lines = parsed.lines || [];
          song.format = parsed.format || g.lyric.ext.toUpperCase();
          if (parsed.meta?.title) song.title = parsed.meta.title;
          if (parsed.meta?.artist) song.artist = parsed.meta.artist;
          if (parsed.meta?.language) song.language = parsed.meta.language;
          if (song.lines.length && !g.video && !g.audio) {
            song.duration = Math.max(20, song.lines[song.lines.length - 1].end + 2);
          }
        } catch (err) {
          showToast(`Failed to parse ${g.lyric.file.name}`);
        }
      }

      state.songs.unshift(song);
      renderFilters();
      renderLibrary();
      loadSong(song, '', false);
      switchView('stage');

      const logItem = document.createElement('div');
      logItem.className = 'import-log-item';
      logItem.textContent = `✓ ${song.title} [${song.format}] — ${song.lines.length} lyric lines loaded`;
      logEl.prepend(logItem);
      showToast(`${song.title} — ${I18n.t('importSuccess')}`);
    }
  }

  /* ================= Sync Studio ================= */
  function getStudioRawLines() {
    return el('studio-textarea').value.replace(/\r\n/g, '\n').split('\n').map(l => l.trim()).filter(Boolean);
  }

  function renderStudioPreview() {
    const raw = getStudioRawLines();
    const preview = el('studio-preview');
    const nextIdx = state.studioTimes.length;
    preview.innerHTML = raw.map((text, idx) => {
      const ts = state.studioTimes[idx];
      return `
        <div class="sync-row ${idx === nextIdx ? 'next-up' : ''}">
          <span class="sync-time">${ts != null ? fmtTime(ts) : '--:--'}</span>
          <span>${escapeHtml(text)}</span>
        </div>
      `;
    }).join('');
  }

  function tapStudioSync() {
    const raw = getStudioRawLines();
    if (state.studioTimes.length >= raw.length) return;
    const t = Number(state.currentTime.toFixed(2));
    state.studioHistory.push([...state.studioTimes]);
    state.studioTimes.push(t);
    renderStudioPreview();
    if (state.studioTimes.length < raw.length) {
      showToast(`Stamped #${state.studioTimes.length} @ ${fmtTime(t)}`);
    } else {
      showToast('All lines synced! Click Send to Stage or Export.');
    }
  }

  function buildStudioSongObject() {
    const raw = getStudioRawLines();
    const lines = raw.map((text, i) => ({
      start: state.studioTimes[i] ?? Number((i * 3.5).toFixed(2)),
      end: state.studioTimes[i + 1] ? Math.max((state.studioTimes[i] ?? 0) + 0.5, state.studioTimes[i + 1] - 0.1) : (state.studioTimes[i] ?? i * 3.5) + 3.5,
      text,
      romaji: '',
      translation: ''
    }));
    return {
      ...(state.currentSong || {}),
      id: state.currentSong?.id || `studio-${Date.now()}`,
      title: el('studio-title').value.trim() || state.currentSong?.title || 'Synced Song',
      artist: el('studio-artist').value.trim() || state.currentSong?.artist || 'VoxStage Creator',
      format: 'ELRC',
      duration: state.duration || Math.max(30, (lines[lines.length - 1]?.end || 30) + 2),
      lines: Parsers.finalizeLines(lines)
    };
  }

  function downloadTextFile(filename, content) {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  /* ================= Mixer & Mic Controls ================= */
  function updateMicButtons() {
    const label = engine.micActive ? I18n.t('micOn') : I18n.t('micOff');
    el('btn-mic-toggle').textContent = label;
    el('btn-mic-toggle').classList.toggle('active', engine.micActive);
    el('btn-mic-quick').innerHTML = `🎤 <span>${label}</span>`;
    el('btn-mic-quick').classList.toggle('active', engine.micActive);
  }

  async function toggleMic() {
    try {
      await engine.toggleMic(!engine.micActive);
      updateMicButtons();
      showToast(engine.micActive ? '🎤 Microphone Live!' : 'Microphone muted');
    } catch (_) {
      showToast('Microphone access denied or unavailable');
    }
  }

  function initControls() {
    el('btn-play').addEventListener('click', () => togglePlay());
    el('btn-prev').addEventListener('click', () => seekTo(0));
    el('btn-next').addEventListener('click', () => {
      if (state.queue.length) playFromQueue(0);
      else {
        const idx = state.songs.findIndex(s => s.id === state.currentSong?.id);
        const next = state.songs[(idx + 1) % state.songs.length];
        if (next) loadSong(next, '', state.isPlaying);
      }
    });

    el('seek-bar').addEventListener('input', e => seekTo(Number(e.target.value)));
    el('ctrl-volume').addEventListener('input', e => {
      const vol = Number(e.target.value);
      engine.setMasterVolume(vol / 100);
      if (state.ytPlayer && state.ytReady) {
        try { state.ytPlayer.setVolume(vol); } catch (_) {}
      }
    });

    el('ctrl-vocal-cut').addEventListener('input', e => {
      const v = Number(e.target.value);
      el('val-vocal-cut').textContent = `${v}%`;
      engine.setVocalCut(v / 100);
    });

    // Backing Track (WAV/MP3 instrumental paired with MP4 or YouTube video)
    el('backing-file-input')?.addEventListener('change', e => {
      const file = e.target.files?.[0];
      if (!file || (!state.currentSong?.videoUrl && state.currentSong?.source !== 'youtube')) return;
      state.currentSong.backingAudioUrl = URL.createObjectURL(file);
      state.useBackingTrack = true;
      state.backingOffsetSec = 0;
      el('ctrl-backing-offset').value = '0';
      el('val-backing-offset').textContent = '0.00s';
      routeVideoOrBackingAudio();
      showToast(`🎵 Backing track loaded: ${file.name} (original video vocal muted)`);
      e.target.value = '';
    });

    el('btn-toggle-backing')?.addEventListener('click', () => {
      state.useBackingTrack = !state.useBackingTrack;
      routeVideoOrBackingAudio();
      showToast(state.useBackingTrack ? 'Switched to WAV Instrumental' : 'Switched to Original Video Vocal');
    });

    el('ctrl-backing-offset')?.addEventListener('input', e => {
      state.backingOffsetSec = Number(e.target.value) / 100;
      el('val-backing-offset').textContent = `${state.backingOffsetSec >= 0 ? '+' : ''}${state.backingOffsetSec.toFixed(2)}s`;
      if (hasActiveBackingTrack()) {
        const baseTime = state.currentSong?.source === 'youtube'
          ? (state.ytPlayer?.getCurrentTime?.() || state.currentTime || 0)
          : (el('stage-video').currentTime || 0);
        el('stage-audio').currentTime = Math.max(0, baseTime + state.backingOffsetSec);
      }
    });

    const KEY_LABELS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
    const updateKeyUI = () => {
      const baseIdx = Number(el('ctrl-base-key')?.value || 0);
      const targetIdx = ((baseIdx + engine.keyShift) % 12 + 12) % 12;
      const keyName = KEY_LABELS[targetIdx];
      const stText = `${engine.keyShift > 0 ? '+' : ''}${engine.keyShift} st`;
      el('val-key-shift').textContent = `${stText} · ${keyName}`;
      el('btn-key-reset').textContent = KEY_LABELS[baseIdx];
    };
    el('btn-key-down').addEventListener('click', () => { engine.setKeyShift(engine.keyShift - 1); updateKeyUI(); });
    el('btn-key-up').addEventListener('click', () => { engine.setKeyShift(engine.keyShift + 1); updateKeyUI(); });
    el('btn-key-reset').addEventListener('click', () => { engine.setKeyShift(0); updateKeyUI(); });
    el('ctrl-base-key')?.addEventListener('change', updateKeyUI);
    updateKeyUI();

    el('ctrl-tempo').addEventListener('input', e => {
      const r = Number(e.target.value) / 100;
      el('val-tempo').textContent = `${r.toFixed(2)}×`;
      engine.setTempo(r);
      if (state.ytPlayer && state.ytReady && state.currentSong?.source === 'youtube') {
        try { state.ytPlayer.setPlaybackRate(r); } catch (_) {}
      }
    });

    el('ctrl-offset').addEventListener('input', e => {
      state.offsetSec = Number(e.target.value) / 10;
      el('val-offset').textContent = `${state.offsetSec > 0 ? '+' : ''}${state.offsetSec.toFixed(1)}s`;
    });

    el('ctrl-eq').addEventListener('change', e => engine.applyEQPreset(e.target.value));

    el('toggle-romaji').addEventListener('click', e => {
      state.showRomaji = !state.showRomaji;
      e.target.classList.toggle('active', state.showRomaji);
      renderLyrics(state.currentTime, true);
    });
    el('toggle-translation').addEventListener('click', e => {
      state.showTranslation = !state.showTranslation;
      e.target.classList.toggle('active', state.showTranslation);
      renderLyrics(state.currentTime, true);
    });
    el('toggle-guide').addEventListener('click', e => {
      state.showGuide = !state.showGuide;
      engine.guideEnabled = state.showGuide;
      e.target.classList.toggle('active', state.showGuide);
    });
    el('toggle-yt-lyrics').addEventListener('click', e => {
      state.ytShowLyricsOverlay = !state.ytShowLyricsOverlay;
      e.target.classList.toggle('active', state.ytShowLyricsOverlay);
      el('lyrics-viewport').classList.toggle('yt-hidden', !state.ytShowLyricsOverlay);
    });

    el('btn-mic-toggle').addEventListener('click', toggleMic);
    el('btn-mic-quick').addEventListener('click', toggleMic);
    initWebcam();
    initRecording();
    el('ctrl-mic-vol').addEventListener('input', e => {
      const v = Number(e.target.value);
      el('val-mic-vol').textContent = `${v}%`;
      engine.setMicVolume(v / 100);
    });
    el('ctrl-mic-echo').addEventListener('input', e => {
      const v = Number(e.target.value);
      el('val-mic-echo').textContent = `${v}%`;
      engine.setMicEcho(v / 100);
    });
    el('ctrl-mic-reverb').addEventListener('input', e => {
      const v = Number(e.target.value);
      el('val-mic-reverb').textContent = `${v}%`;
      engine.setMicReverb(v / 100);
    });

    // Library filters
    el('lib-search').addEventListener('input', renderLibrary);
    el('lib-lang-filter').addEventListener('change', renderLibrary);
    el('lib-format-filter').addEventListener('change', renderLibrary);
    el('btn-clear-queue').addEventListener('click', () => { state.queue = []; renderQueue(); });

    // Sync Studio
    el('studio-textarea').addEventListener('input', renderStudioPreview);
    el('btn-studio-tap').addEventListener('click', tapStudioSync);
    el('btn-studio-undo').addEventListener('click', () => {
      if (state.studioHistory.length) {
        state.studioTimes = state.studioHistory.pop();
        renderStudioPreview();
      }
    });
    el('btn-studio-reset').addEventListener('click', () => {
      state.studioHistory.push([...state.studioTimes]);
      state.studioTimes = [];
      renderStudioPreview();
    });
    el('btn-studio-apply').addEventListener('click', () => {
      const built = buildStudioSongObject();
      if (state.currentSong) {
        state.currentSong.lines = built.lines;
        state.currentSong.title = built.title;
        state.currentSong.artist = built.artist;
        state.currentSong.format = 'ELRC';
        el('stage-title').textContent = built.title;
        el('stage-artist').textContent = built.artist;
      }
      renderLyrics(state.currentTime, true);
      switchView('stage');
      showToast(I18n.t('importSuccess'));
    });

    el('btn-export-lrc').addEventListener('click', () => {
      const s = buildStudioSongObject();
      downloadTextFile(`${s.title || 'song'}.lrc`, Parsers.exportLRC(s));
    });
    el('btn-export-srt').addEventListener('click', () => {
      const s = buildStudioSongObject();
      downloadTextFile(`${s.title || 'song'}.srt`, Parsers.exportSRT(s));
    });
    el('btn-export-vtt').addEventListener('click', () => {
      const s = buildStudioSongObject();
      downloadTextFile(`${s.title || 'song'}.vtt`, Parsers.exportVTT(s));
    });
    el('btn-export-json').addEventListener('click', () => {
      const s = buildStudioSongObject();
      downloadTextFile(`${s.title || 'song'}.json`, Parsers.exportJSON(s));
    });

    // Score modal buttons
    el('btn-sing-again').addEventListener('click', () => {
      el('score-modal').classList.add('hidden');
      seekTo(0);
      togglePlay(true);
    });
    el('btn-modal-next').addEventListener('click', () => {
      el('score-modal').classList.add('hidden');
      if (state.queue.length) playFromQueue(0);
      else el('btn-next').click();
    });
    el('btn-modal-close').addEventListener('click', () => el('score-modal').classList.add('hidden'));

    // Global Keyboard Shortcuts
    window.addEventListener('keydown', e => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (state.currentView === 'studio' && state.isPlaying) tapStudioSync();
        else togglePlay();
      } else if (e.code === 'ArrowRight') {
        seekTo(state.currentTime + 5);
      } else if (e.code === 'ArrowLeft') {
        seekTo(state.currentTime - 5);
      } else if (e.code === 'ArrowUp') {
        const v = Math.min(100, Number(el('ctrl-volume').value) + 5);
        el('ctrl-volume').value = String(v);
        engine.setMasterVolume(v / 100);
      } else if (e.code === 'ArrowDown') {
        const v = Math.max(0, Number(el('ctrl-volume').value) - 5);
        el('ctrl-volume').value = String(v);
        engine.setMasterVolume(v / 100);
      } else if (e.key.toLowerCase() === 'k') {
        engine.setKeyShift(engine.keyShift + 1);
        updateKeyUI();
      } else if (e.key.toLowerCase() === 'j') {
        engine.setKeyShift(engine.keyShift - 1);
        updateKeyUI();
      } else if (e.key.toLowerCase() === 'v') {
        const nextCut = engine.vocalCutAmount > 0.5 ? 0 : 100;
        el('ctrl-vocal-cut').value = String(nextCut);
        el('val-vocal-cut').textContent = `${nextCut}%`;
        engine.setVocalCut(nextCut / 100);
      } else if (e.key.toLowerCase() === 'm') {
        toggleMic();
      } else if (e.key.toLowerCase() === 'c') {
        toggleWebcam();
      } else if (e.key.toLowerCase() === 'r') {
        toggleRecording();
      } else if (e.key.toLowerCase() === 'f') {
        togglePartyMode();
      }
    });
  }

  /* ================= Reactive Backdrop Visualizer & Confetti ================= */
  const vizCanvas = el('bg-visualizer');
  const vizCtx = vizCanvas.getContext('2d');
  const freqData = new Uint8Array(128);

  const confCanvas = el('confetti-canvas');
  const confCtx = confCanvas.getContext('2d');

  function resizeCanvases() {
    vizCanvas.width = window.innerWidth;
    vizCanvas.height = window.innerHeight;
    confCanvas.width = window.innerWidth;
    confCanvas.height = window.innerHeight;
  }
  window.addEventListener('resize', resizeCanvases);
  resizeCanvases();

  function launchConfetti() {
    const colors = ['#ff2e93', '#00d4ff', '#fde047', '#a78bfa', '#5eead4', '#fb7185'];
    for (let i = 0; i < 95; i++) {
      state.confetti.push({
        x: Math.random() * confCanvas.width,
        y: -20 - Math.random() * 140,
        vx: (Math.random() - 0.5) * 4,
        vy: 2.5 + Math.random() * 4,
        size: 6 + Math.random() * 6,
        color: colors[i % colors.length],
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 0.2
      });
    }
  }

  function drawVisualizer() {
    const w = vizCanvas.width;
    const h = vizCanvas.height;
    vizCtx.clearRect(0, 0, w, h);
    const hasAudio = engine.getFrequencyData(freqData);
    const bars = 48;
    const barW = w / bars;
    const now = performance.now() / 1000;

    for (let i = 0; i < bars; i++) {
      const val = hasAudio && state.isPlaying
        ? freqData[i % freqData.length] / 255
        : (Math.sin(now * 2 + i * 0.35) * 0.5 + 0.5) * (state.isPlaying ? 0.28 : 0.08);
      const bh = Math.max(4, val * h * 0.28);
      const grad = vizCtx.createLinearGradient(0, h, 0, h - bh);
      grad.addColorStop(0, 'rgba(255, 46, 147, 0.45)');
      grad.addColorStop(1, 'rgba(0, 212, 255, 0.08)');
      vizCtx.fillStyle = grad;
      vizCtx.fillRect(i * barW + 3, h - bh, barW - 6, bh);
    }

    // Confetti particles
    if (state.confetti.length) {
      confCtx.clearRect(0, 0, confCanvas.width, confCanvas.height);
      state.confetti = state.confetti.filter(p => p.y < confCanvas.height + 30);
      for (const p of state.confetti) {
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vrot;
        confCtx.save();
        confCtx.translate(p.x, p.y);
        confCtx.rotate(p.rot);
        confCtx.fillStyle = p.color;
        confCtx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
        confCtx.restore();
      }
    }
  }

  /* ================= Main Animation Loop ================= */
  let lastFrame = performance.now();
  function tick() {
    const now = performance.now();
    const dt = (now - lastFrame) / 1000;
    lastFrame = now;

    if (state.currentSong) {
      if (state.currentSong.source === 'demo') {
        const res = engine.updateSynth();
        state.currentTime = res.time;
        if (res.ended) handleSongEnded();
      } else if (state.currentSong.source === 'youtube') {
        if (state.ytPlayer && state.ytReady) {
          try {
            const dur = state.ytPlayer.getDuration?.() || 0;
            if (dur > 0 && Math.abs(dur - state.duration) > 0.5) {
              state.duration = dur;
              state.currentSong.duration = dur;
              el('seek-bar').max = String(dur);
              el('time-total').textContent = fmtTime(dur);
            }
            const t = state.ytPlayer.getCurrentTime?.();
            if (typeof t === 'number' && !Number.isNaN(t)) state.currentTime = t;
            // Keep paired local WAV backing track locked to muted YouTube video
            if (hasActiveBackingTrack() && state.isPlaying) {
              const a = el('stage-audio');
              const targetAudioTime = Math.max(0, state.currentTime + state.backingOffsetSec);
              if (Math.abs((a.currentTime || 0) - targetAudioTime) > 0.12) {
                a.currentTime = targetAudioTime;
              }
            }
          } catch (_) {}
        }
      } else {
        const media = getActiveMediaEl();
        if (media) {
          state.currentTime = media.currentTime || 0;
          // Keep paired WAV backing track tightly synced with MP4 video
          if (hasActiveBackingTrack() && state.isPlaying) {
            const a = el('stage-audio');
            const targetAudioTime = Math.max(0, state.currentTime + state.backingOffsetSec);
            if (Math.abs((a.currentTime || 0) - targetAudioTime) > 0.1) {
              a.currentTime = targetAudioTime;
            }
          }
        } else if (state.isPlaying) {
          state.currentTime += dt * engine.tempo;
          if (state.currentTime >= state.duration) handleSongEnded();
        }
      }

      if (state.cdgPlayer) state.cdgPlayer.renderAt(state.currentTime);
      el('time-current').textContent = fmtTime(state.currentTime);
      el('seek-bar').value = String(state.currentTime);
      renderLyrics(state.currentTime, false);
    }

    // Mic live meter, pitch note & fun score
    const mic = engine.getMicStats();
    el('mic-meter-fill').style.width = `${Math.round(mic.level * 100)}%`;
    el('live-pitch-note').textContent = mic.note;
    if (state.camActive) {
      el('singer-cam-pip')?.style.setProperty('--mic-glow', String(mic.level.toFixed(2)));
    }
    if (mic.active && state.isPlaying) {
      state.score += 1.2 * mic.level;
      el('live-score-val').textContent = String(Math.round(state.score));
    }

    drawVisualizer();
    drawCamFrame();
    requestAnimationFrame(tick);
  }

  /* ================= YouTube Official IFrame API Integration ================= */
  function extractYouTubeId(input) {
    const raw = (input || '').trim();
    if (!raw) return null;
    if (/^[a-zA-Z0-9_-]{11}$/.test(raw)) return raw;
    try {
      const url = new URL(raw.startsWith('http') ? raw : `https://${raw}`);
      if (url.hostname.includes('youtu.be')) {
        const id = url.pathname.replace('/', '').slice(0, 11);
        return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
      }
      const v = url.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const parts = url.pathname.split('/').filter(Boolean);
      const idx = parts.findIndex(p => ['embed', 'shorts', 'live'].includes(p));
      if (idx !== -1 && parts[idx + 1] && /^[a-zA-Z0-9_-]{11}$/.test(parts[idx + 1].slice(0, 11))) {
        return parts[idx + 1].slice(0, 11);
      }
    } catch (_) {}
    return null;
  }

  function disableYouTubeCaptions() {
    if (!state.ytPlayer) return;
    try { state.ytPlayer.setOption?.('captions', 'track', {}); } catch (_) {}
    try { state.ytPlayer.unloadModule?.('captions'); } catch (_) {}
    try { state.ytPlayer.unloadModule?.('cc'); } catch (_) {}
  }

  function ensureYouTubePlayer(videoId, autoPlay) {
    if (state.ytPlayer) {
      if (state.ytReady) {
        try {
          if (autoPlay) state.ytPlayer.loadVideoById(videoId);
          else state.ytPlayer.cueVideoById(videoId);
          state.ytPlayer.setVolume(Number(el('ctrl-volume').value) || 85);
        } catch (_) {}
      } else {
        state.ytPendingId = { videoId, autoPlay };
      }
      return;
    }

    if (!window.YT || !window.YT.Player) {
      state.ytPendingId = { videoId, autoPlay };
      showToast('Loading YouTube player...');
      return;
    }

    state.ytPlayer = new window.YT.Player('yt-player', {
      videoId,
      playerVars: {
        autoplay: autoPlay ? 1 : 0,
        controls: 1,
        modestbranding: 1,
        rel: 0,
        playsinline: 1,
        cc_load_policy: 0,
        iv_load_policy: 3
      },
      events: {
        onReady: () => {
          state.ytReady = true;
          try {
            state.ytPlayer.setVolume(Number(el('ctrl-volume').value) || 85);
          } catch (_) {}
          disableYouTubeCaptions();
          if (state.ytPendingId) {
            const p = state.ytPendingId;
            state.ytPendingId = null;
            if (p.autoPlay) state.ytPlayer.loadVideoById(p.videoId);
            else state.ytPlayer.cueVideoById(p.videoId);
          }
        },
        onStateChange: ev => {
          if (!state.currentSong || state.currentSong.source !== 'youtube') return;
          if (ev.data === 1) { // PLAYING
            state.isPlaying = true;
            el('btn-play').textContent = '⏸';
            disableYouTubeCaptions();
            setTimeout(disableYouTubeCaptions, 800);
            setTimeout(disableYouTubeCaptions, 2000);
            if (hasActiveBackingTrack()) {
              engine.ensureContext();
              try { state.ytPlayer.mute?.(); } catch (_) {}
              const a = el('stage-audio');
              a.currentTime = Math.max(0, (state.ytPlayer.getCurrentTime?.() || state.currentTime) + state.backingOffsetSec);
              a.play().catch(() => {});
            }
            const data = state.ytPlayer.getVideoData?.();
            if (data?.title && (state.currentSong.title.startsWith('YouTube ') || !state.currentSong.customTitle)) {
              state.currentSong.title = data.title;
              state.currentSong.artist = data.author || 'YouTube';
              el('stage-title').textContent = data.title;
              el('stage-artist').textContent = state.currentSong.artist;
              saveYouTubeSongs();
              renderYouTubeSaved();
              renderLibrary();
            }
          } else if (ev.data === 2) { // PAUSED
            state.isPlaying = false;
            el('btn-play').textContent = '▶';
            if (hasActiveBackingTrack()) el('stage-audio').pause();
          } else if (ev.data === 0) { // ENDED
            if (hasActiveBackingTrack()) el('stage-audio').pause();
            handleSongEnded();
          }
        },
        onError: () => {
          showToast('YouTube could not play this video (embed may be disabled by uploader).');
        }
      }
    });
  }

  function loadYouTubeVideo(videoId, autoPlay) {
    ensureYouTubePlayer(videoId, autoPlay);
  }

  window.onYouTubeIframeAPIReady = () => {
    if (state.ytPendingId) {
      const p = state.ytPendingId;
      state.ytPendingId = null;
      ensureYouTubePlayer(p.videoId, p.autoPlay);
    }
  };

  function makeYouTubeSong(videoId, customTitle, langCode) {
    const meta = I18n.getLangMeta(langCode || 'en');
    const title = customTitle || `YouTube (${videoId})`;
    return {
      id: `yt-${videoId}`,
      youtubeId: videoId,
      title,
      customTitle: Boolean(customTitle),
      artist: 'YouTube Karaoke',
      language: meta.code,
      langLabel: meta.native,
      flag: meta.flag,
      genre: 'YouTube',
      format: 'YT',
      duration: 180,
      source: 'youtube',
      coverGradient: 'linear-gradient(135deg, #ff0000 0%, #991b1b 55%, #1e1b4b 100%)',
      lines: []
    };
  }

  function saveYouTubeSongs() {
    try {
      localStorage.setItem('voxstage-yt-songs', JSON.stringify(state.ytSavedSongs));
    } catch (_) {}
  }

  function addOrGetYouTubeSong(videoId, customTitle, langCode) {
    let existing = state.ytSavedSongs.find(s => s.youtubeId === videoId);
    if (!existing) {
      existing = makeYouTubeSong(videoId, customTitle, langCode);
      state.ytSavedSongs.unshift(existing);
      state.songs.unshift(existing);
      saveYouTubeSongs();
      renderFilters();
      renderLibrary();
      renderYouTubeSaved();
    } else if (customTitle) {
      existing.title = customTitle;
      existing.customTitle = true;
      saveYouTubeSongs();
      renderLibrary();
      renderYouTubeSaved();
    }
    return existing;
  }

  function renderYouTubeSaved() {
    const container = el('yt-saved-list');
    if (!container) return;
    if (!state.ytSavedSongs.length) {
      container.innerHTML = `<div class="empty-state" style="grid-column:1/-1;padding:24px">No saved YouTube songs yet. Paste a link above or search!</div>`;
      return;
    }
    container.innerHTML = state.ytSavedSongs.map(song => `
      <article class="song-card">
        <img class="yt-result-thumb" src="https://i.ytimg.com/vi/${song.youtubeId}/hqdefault.jpg" alt="${escapeHtml(song.title)}" loading="lazy" />
        <div class="song-body">
          <div class="song-title">${escapeHtml(song.title)}</div>
          <div class="song-artist">${song.flag || '▶️'} ${escapeHtml(song.artist || 'YouTube')}</div>
          <div class="song-actions">
            <button class="btn-primary" data-yt-play="${song.youtubeId}">🎤 Sing</button>
            <button class="btn-secondary" data-yt-q="${song.youtubeId}">+ Queue</button>
            <button class="btn-sm" data-yt-del="${song.youtubeId}">✕</button>
          </div>
        </div>
      </article>
    `).join('');

    container.querySelectorAll('[data-yt-play]').forEach(b => b.addEventListener('click', () => {
      const s = state.ytSavedSongs.find(x => x.youtubeId === b.dataset.ytPlay);
      if (s) { loadSong(s, el('yt-singer-input').value.trim(), true); switchView('stage'); }
    }));
    container.querySelectorAll('[data-yt-q]').forEach(b => b.addEventListener('click', () => {
      const s = state.ytSavedSongs.find(x => x.youtubeId === b.dataset.ytQ);
      if (s) { state.queue.push({ song: s, singer: el('yt-singer-input').value.trim() }); renderQueue(); showToast(`+ ${s.title} queued`); }
    }));
    container.querySelectorAll('[data-yt-del]').forEach(b => b.addEventListener('click', () => {
      const id = b.dataset.ytDel;
      state.ytSavedSongs = state.ytSavedSongs.filter(x => x.youtubeId !== id);
      state.songs = state.songs.filter(x => x.youtubeId !== id);
      saveYouTubeSongs();
      renderYouTubeSaved();
      renderLibrary();
    }));
  }

  async function searchYouTubeAPI() {
    const query = el('yt-search-input').value.trim();
    const apiKey = (localStorage.getItem('voxstage-yt-key') || '').trim();
    if (!query) { showToast('Enter a song or artist to search'); return; }
    if (!apiKey) {
      showToast('Add a YouTube Data API v3 key below for in-app search, or use Open Search ↗');
      return;
    }
    const langMeta = I18n.getLangMeta(el('yt-lang-select').value);
    const fullQuery = `${query} karaoke ${langMeta.name}`;
    const resEl = el('yt-search-results');
    resEl.innerHTML = `<div class="muted">Searching YouTube...</div>`;
    try {
      const url = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&maxResults=8&q=${encodeURIComponent(fullQuery)}&key=${encodeURIComponent(apiKey)}`;
      const resp = await fetch(url);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      const items = data.items || [];
      if (!items.length) { resEl.innerHTML = `<div class="muted">No embeddable results found.</div>`; return; }
      resEl.innerHTML = items.map(it => {
        const vid = it.id.videoId;
        const title = it.snippet.title;
        const thumb = it.snippet.thumbnails?.medium?.url || `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`;
        return `
          <div class="yt-result-card">
            <img class="yt-result-thumb" src="${thumb}" alt="${escapeHtml(title)}" loading="lazy" />
            <div class="yt-result-body">
              <div class="yt-result-title">${escapeHtml(title)}</div>
              <div class="yt-result-actions">
                <button class="btn-sm" data-res-play="${vid}" data-res-title="${escapeHtml(title)}">▶ Sing</button>
                <button class="btn-sm" data-res-q="${vid}" data-res-title="${escapeHtml(title)}">+ Queue</button>
              </div>
            </div>
          </div>
        `;
      }).join('');
      resEl.querySelectorAll('[data-res-play]').forEach(b => b.addEventListener('click', () => {
        const s = addOrGetYouTubeSong(b.dataset.resPlay, b.dataset.resTitle, el('yt-lang-select').value);
        loadSong(s, el('yt-singer-input').value.trim(), true);
        switchView('stage');
      }));
      resEl.querySelectorAll('[data-res-q]').forEach(b => b.addEventListener('click', () => {
        const s = addOrGetYouTubeSong(b.dataset.resQ, b.dataset.resTitle, el('yt-lang-select').value);
        state.queue.push({ song: s, singer: el('yt-singer-input').value.trim() });
        renderQueue();
        showToast(`+ ${s.title} queued`);
      }));
    } catch (err) {
      resEl.innerHTML = `<div class="muted">Search failed (${escapeHtml(err.message)}). Check your API key or use Open Search ↗.</div>`;
    }
  }

  function initYouTube() {
    try {
      const saved = JSON.parse(localStorage.getItem('voxstage-yt-songs') || '[]');
      if (Array.isArray(saved) && saved.length) {
        state.ytSavedSongs = saved;
        state.songs = [...saved, ...state.songs];
      }
    } catch (_) {}
    el('yt-api-key-input').value = localStorage.getItem('voxstage-yt-key') || '';

    el('btn-yt-play').addEventListener('click', () => {
      const id = extractYouTubeId(el('yt-url-input').value);
      if (!id) { showToast('Please paste a valid YouTube URL or 11-character Video ID'); return; }
      const song = addOrGetYouTubeSong(id, el('yt-title-input').value.trim(), el('yt-lang-select').value);
      loadSong(song, el('yt-singer-input').value.trim(), true);
      switchView('stage');
    });

    el('btn-yt-queue').addEventListener('click', () => {
      const id = extractYouTubeId(el('yt-url-input').value);
      if (!id) { showToast('Please paste a valid YouTube URL or 11-character Video ID'); return; }
      const song = addOrGetYouTubeSong(id, el('yt-title-input').value.trim(), el('yt-lang-select').value);
      state.queue.push({ song, singer: el('yt-singer-input').value.trim() });
      renderQueue();
      showToast(`+ ${song.title} queued`);
    });

    el('btn-yt-search-web').addEventListener('click', () => {
      const q = el('yt-search-input').value.trim() || 'top hits';
      const langMeta = I18n.getLangMeta(el('yt-lang-select').value);
      const url = `https://www.youtube.com/results?search_query=${encodeURIComponent(`${q} karaoke ${langMeta.name}`)}`;
      window.open(url, '_blank', 'noopener,noreferrer');
    });

    el('btn-yt-search-api').addEventListener('click', searchYouTubeAPI);
    el('btn-yt-save-key').addEventListener('click', () => {
      localStorage.setItem('voxstage-yt-key', el('yt-api-key-input').value.trim());
      showToast('YouTube API key saved locally');
    });
    el('btn-yt-clear-saved').addEventListener('click', () => {
      const ids = new Set(state.ytSavedSongs.map(s => s.youtubeId));
      state.ytSavedSongs = [];
      state.songs = state.songs.filter(s => !ids.has(s.youtubeId));
      saveYouTubeSongs();
      renderYouTubeSaved();
      renderLibrary();
    });

    renderYouTubeSaved();
  }

  /* ================= Live Singer Webcam ================= */
  function updateCamButton() {
    const btn = el('btn-cam-quick');
    const lbl = el('cam-quick-label');
    if (btn) btn.classList.toggle('active', state.camActive);
    if (lbl) lbl.textContent = state.camActive ? 'Cam Live' : 'Cam Off';
  }

  function applyCamLayout() {
    const pip = el('singer-cam-pip');
    if (!pip) return;
    pip.classList.remove('shape-circle', 'shape-card', 'shape-backdrop', 'size-sm', 'size-md', 'size-lg');
    pip.classList.add(`shape-${state.camShape}`, `size-${state.camSize}`);
    if (state.camShape === 'backdrop') {
      pip.style.left = '';
      pip.style.top = '';
      pip.style.right = '';
      pip.style.bottom = '';
    }
    el('cam-singer-label').textContent = state.currentSinger ? `🎤 ${state.currentSinger}` : '🎤 LIVE';
  }

  async function toggleWebcam() {
    const pip = el('singer-cam-pip');
    const vid = el('singer-cam-video');
    if (state.camActive) {
      if (state.camStream) {
        state.camStream.getTracks().forEach(tr => tr.stop());
        state.camStream = null;
      }
      vid.srcObject = null;
      state.camActive = false;
      pip.classList.add('hidden');
      updateCamButton();
      showToast('Camera turned off');
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      showToast('Webcam is not supported in this browser');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
      state.camStream = stream;
      state.camActive = true;
      vid.srcObject = stream;
      pip.classList.remove('hidden');
      applyCamLayout();
      updateCamButton();
      showToast('📹 Singer Cam Live! Drag anywhere on stage.');
    } catch (_) {
      showToast('Camera access denied or unavailable');
    }
  }

  function takeCamSnapshot() {
    const vid = el('singer-cam-video');
    const camCanvas = el('singer-cam-canvas');
    if (!state.camActive || !vid.videoWidth) return;
    const c = document.createElement('canvas');
    c.width = vid.videoWidth;
    c.height = vid.videoHeight;
    const ctx = c.getContext('2d');
    if (state.camBg !== 'none' && camCanvas && !camCanvas.classList.contains('hidden')) {
      ctx.drawImage(camCanvas, 0, 0, c.width, c.height);
    } else {
      ctx.translate(c.width, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(vid, 0, 0, c.width, c.height);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(16, c.height - 54, Math.min(c.width - 32, 420), 38);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 18px Outfit, sans-serif';
    ctx.fillText(`🎤 VoxStage — ${state.currentSong?.title || 'Karaoke'}`, 28, c.height - 29);

    const a = document.createElement('a');
    a.href = c.toDataURL('image/png');
    a.download = `voxstage-${Date.now()}.png`;
    a.click();
    showToast('📸 Karaoke snapshot saved!');
  }

  /* ================= Virtual Camera Backgrounds ================= */
  const camMaskCanvas = document.createElement('canvas');
  const camMaskCtx = camMaskCanvas.getContext('2d');
  let lastSegMask = null;

  function loadSelfieSegmentation() {
    if (state.segModel || state.segReady) return;
    const scriptId = 'mp-selfie-seg-script';
    const initModel = () => {
      try {
        if (!window.SelfieSegmentation) return;
        const seg = new window.SelfieSegmentation({
          locateFile: f => `https://cdn.jsdelivr.net/npm/@mediapipe/selfie_segmentation/${f}`
        });
        seg.setOptions({ modelSelection: 1 });
        seg.onResults(res => {
          lastSegMask = res.segmentationMask || null;
          state.segBusy = false;
        });
        state.segModel = seg;
        state.segReady = true;
        showToast('🎭 AI Background Cutout Ready!');
      } catch (_) {
        showToast('Background mode active (AI cutout unavailable offline)');
      }
    };
    if (window.SelfieSegmentation) { initModel(); return; }
    if (!document.getElementById(scriptId)) {
      const s = document.createElement('script');
      s.id = scriptId;
      s.src = 'https://cdn.jsdelivr.net/npm/@mediapipe/selfie_segmentation/selfie_segmentation.js';
      s.crossOrigin = 'anonymous';
      s.onload = initModel;
      s.onerror = () => showToast('Could not load AI cutout model (check internet)');
      document.head.appendChild(s);
    }
  }

  function drawVirtualBackground(ctx, w, h, vid) {
    const t = performance.now() / 1000;
    const bg = state.camBg;

    if (bg === 'custom' && state.camBgImage) {
      const img = state.camBgImage;
      const scale = Math.max(w / img.width, h / img.height);
      const dw = img.width * scale, dh = img.height * scale;
      ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
      return;
    }

    if (bg === 'blur') {
      ctx.save();
      ctx.filter = 'blur(16px) saturate(1.15)';
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(vid, -20, -20, w + 40, h + 40);
      ctx.restore();
      return;
    }

    if (bg === 'studio') {
      // Dark recording studio with acoustic foam wedges + warm LED strips
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#181426');
      grad.addColorStop(0.65, '#100e1b');
      grad.addColorStop(1, '#20182d');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Acoustic foam grid panels
      const cell = Math.max(24, Math.floor(w / 14));
      for (let y = cell * 0.4; y < h * 0.72; y += cell + 4) {
        for (let x = 0; x < w; x += cell + 4) {
          ctx.fillStyle = ((Math.floor(x / cell) + Math.floor(y / cell)) % 2 === 0) ? '#231e36' : '#1b172b';
          ctx.fillRect(x + 2, y, cell, cell);
          ctx.strokeStyle = 'rgba(255,255,255,0.04)';
          ctx.strokeRect(x + 2, y, cell, cell);
        }
      }
      // Glowing studio LED edge strips
      const neonL = ctx.createLinearGradient(0, 0, 0, h);
      neonL.addColorStop(0, '#ff2e93');
      neonL.addColorStop(1, '#00d4ff');
      ctx.fillStyle = neonL;
      ctx.fillRect(0, 0, 6, h);
      ctx.fillRect(w - 6, 0, 6, h);
      // Warm overhead desk glow
      const glow = ctx.createRadialGradient(w * 0.5, h * 0.15, 10, w * 0.5, h * 0.15, w * 0.65);
      glow.addColorStop(0, 'rgba(255, 180, 70, 0.28)');
      glow.addColorStop(1, 'transparent');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);
      // Subtle VU meter bars along bottom
      const bars = 24, bw = w / bars;
      for (let i = 0; i < bars; i++) {
        const bh = 10 + Math.abs(Math.sin(t * 3 + i * 0.6)) * (h * 0.12);
        ctx.fillStyle = i % 3 === 0 ? 'rgba(255,46,147,0.45)' : 'rgba(0,212,255,0.38)';
        ctx.fillRect(i * bw + 3, h - bh, bw - 6, bh);
      }
      return;
    }

    if (bg === 'concert') {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#090418');
      grad.addColorStop(1, '#1d0736');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      // Moving spotlights
      for (let i = 0; i < 3; i++) {
        const sx = w * (0.2 + i * 0.3) + Math.sin(t * (0.7 + i * 0.2)) * w * 0.08;
        const beam = ctx.createLinearGradient(sx, 0, sx, h);
        beam.addColorStop(0, i === 1 ? 'rgba(0,212,255,0.45)' : 'rgba(255,46,147,0.42)');
        beam.addColorStop(1, 'transparent');
        ctx.fillStyle = beam;
        ctx.beginPath();
        ctx.moveTo(sx - 18, 0);
        ctx.lineTo(sx + 18, 0);
        ctx.lineTo(sx + w * 0.22, h);
        ctx.lineTo(sx - w * 0.22, h);
        ctx.closePath();
        ctx.fill();
      }
      // Crowd bokeh orbs
      for (let i = 0; i < 18; i++) {
        const ox = ((i * 73) % w);
        const oy = h * 0.65 + Math.sin(t * 2 + i) * 14 + (i % 4) * 12;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,46,147,0.22)' : 'rgba(0,212,255,0.22)';
        ctx.beginPath();
        ctx.arc(ox, oy, 10 + (i % 5) * 4, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }

    if (bg === 'lounge') {
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, '#2c140e');
      grad.addColorStop(0.5, '#190b08');
      grad.addColorStop(1, '#3b1c0f');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 16; i++) {
        const ox = ((i * 97) % w) + Math.sin(t * 0.6 + i) * 10;
        const oy = ((i * 53) % h) + Math.cos(t * 0.5 + i) * 8;
        const r = 12 + (i % 4) * 8;
        const g = ctx.createRadialGradient(ox, oy, 0, ox, oy, r);
        g.addColorStop(0, 'rgba(251,191,36,0.34)');
        g.addColorStop(1, 'transparent');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(ox, oy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }

    if (bg === 'rooftop') {
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#04081c');
      sky.addColorStop(0.7, '#11224e');
      sky.addColorStop(1, '#1e1b4b');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);
      // Stars
      for (let i = 0; i < 28; i++) {
        const sx = (i * 61) % w;
        const sy = (i * 37) % (h * 0.55);
        ctx.fillStyle = `rgba(255,255,255,${0.35 + Math.abs(Math.sin(t * 2 + i)) * 0.65})`;
        ctx.fillRect(sx, sy, 2.2, 2.2);
      }
      // Moon
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(w * 0.8, h * 0.2, Math.min(w, h) * 0.08, 0, Math.PI * 2);
      ctx.fill();
      // Skyline silhouette
      ctx.fillStyle = '#070917';
      const blds = [0.06, 0.14, 0.24, 0.36, 0.5, 0.62, 0.74, 0.86];
      blds.forEach((bx, idx) => {
        const bh = h * (0.22 + ((idx * 37) % 24) / 100);
        ctx.fillRect(bx * w - 24, h - bh, 48, bh);
      });
    }
  }

  function drawCamFrame() {
    if (!state.camActive || state.camBg === 'none') return;
    const vid = el('singer-cam-video');
    const canvas = el('singer-cam-canvas');
    if (!vid || !canvas || !vid.videoWidth || !vid.videoHeight) return;

    const w = vid.videoWidth;
    const h = vid.videoHeight;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      camMaskCanvas.width = w;
      camMaskCanvas.height = h;
    }

    // Feed MediaPipe segmentation asynchronously
    if (state.segReady && state.segModel && !state.segBusy) {
      state.segBusy = true;
      state.segModel.send({ image: vid }).catch(() => { state.segBusy = false; });
    }

    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, w, h);

    // 1. Draw virtual background
    drawVirtualBackground(ctx, w, h, vid);

    // 2. Composite mirrored singer cutout (or soft oval fallback while model loads)
    if (lastSegMask) {
      camMaskCtx.clearRect(0, 0, w, h);
      camMaskCtx.save();
      camMaskCtx.translate(w, 0);
      camMaskCtx.scale(-1, 1);
      camMaskCtx.drawImage(lastSegMask, 0, 0, w, h);
      camMaskCtx.globalCompositeOperation = 'source-in';
      camMaskCtx.drawImage(vid, 0, 0, w, h);
      camMaskCtx.restore();
      camMaskCtx.globalCompositeOperation = 'source-over';
      ctx.drawImage(camMaskCanvas, 0, 0, w, h);
    } else {
      ctx.save();
      ctx.globalAlpha = state.camBg === 'blur' ? 0.92 : 0.85;
      ctx.beginPath();
      ctx.ellipse(w * 0.5, h * 0.52, w * 0.36, h * 0.44, 0, 0, Math.PI * 2);
      ctx.clip();
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(vid, 0, 0, w, h);
      ctx.restore();
    }
  }

  function setCamBackground(mode) {
    state.camBg = mode;
    const canvas = el('singer-cam-canvas');
    const vid = el('singer-cam-video');
    document.querySelectorAll('.bg-opt[data-bg]').forEach(b => b.classList.toggle('active', b.dataset.bg === mode));
    if (mode === 'none') {
      canvas?.classList.add('hidden');
      vid.style.opacity = '1';
      showToast('Background: Real Camera');
    } else {
      canvas?.classList.remove('hidden');
      vid.style.opacity = '0';
      if (mode !== 'blur') loadSelfieSegmentation();
      else loadSelfieSegmentation();
      showToast(`🎭 Background: ${mode.toUpperCase()}`);
    }
  }

  function initWebcam() {
    el('btn-cam-quick')?.addEventListener('click', toggleWebcam);
    el('btn-cam-close')?.addEventListener('click', toggleWebcam);
    el('btn-cam-snap')?.addEventListener('click', takeCamSnapshot);

    el('btn-cam-bg')?.addEventListener('click', () => {
      el('cam-bg-menu')?.classList.toggle('hidden');
    });
    document.querySelectorAll('.bg-opt[data-bg]').forEach(btn => {
      btn.addEventListener('click', () => {
        setCamBackground(btn.dataset.bg);
        el('cam-bg-menu')?.classList.add('hidden');
      });
    });
    el('cam-bg-file')?.addEventListener('change', e => {
      const file = e.target.files?.[0];
      if (!file) return;
      const img = new Image();
      img.onload = () => {
        state.camBgImage = img;
        setCamBackground('custom');
        el('cam-bg-menu')?.classList.add('hidden');
      };
      img.src = URL.createObjectURL(file);
      e.target.value = '';
    });

    const shapes = ['circle', 'card', 'backdrop'];
    el('btn-cam-shape')?.addEventListener('click', () => {
      const idx = (shapes.indexOf(state.camShape) + 1) % shapes.length;
      state.camShape = shapes[idx];
      applyCamLayout();
      showToast(`Cam mode: ${state.camShape}`);
    });

    const sizes = ['sm', 'md', 'lg'];
    el('btn-cam-size')?.addEventListener('click', () => {
      const idx = (sizes.indexOf(state.camSize) + 1) % sizes.length;
      state.camSize = sizes[idx];
      applyCamLayout();
    });

    // Drag to reposition anywhere on Stage
    const pip = el('singer-cam-pip');
    const stage = el('stage-drop-zone');
    let dragging = false, startX = 0, startY = 0, origLeft = 0, origTop = 0;

    pip?.addEventListener('pointerdown', e => {
      if (state.camShape === 'backdrop' || e.target.closest('button')) return;
      dragging = true;
      const pRect = pip.getBoundingClientRect();
      const sRect = stage.getBoundingClientRect();
      startX = e.clientX;
      startY = e.clientY;
      origLeft = pRect.left - sRect.left;
      origTop = pRect.top - sRect.top;
      pip.setPointerCapture(e.pointerId);
    });

    pip?.addEventListener('pointermove', e => {
      if (!dragging) return;
      const sRect = stage.getBoundingClientRect();
      const maxLeft = Math.max(0, sRect.width - pip.offsetWidth);
      const maxTop = Math.max(0, sRect.height - pip.offsetHeight);
      const nextLeft = Math.max(0, Math.min(maxLeft, origLeft + (e.clientX - startX)));
      const nextTop = Math.max(0, Math.min(maxTop, origTop + (e.clientY - startY)));
      pip.style.left = `${nextLeft}px`;
      pip.style.top = `${nextTop}px`;
      pip.style.right = 'auto';
      pip.style.bottom = 'auto';
    });

    pip?.addEventListener('pointerup', () => { dragging = false; });
    pip?.addEventListener('pointercancel', () => { dragging = false; });
    updateCamButton();
  }

  /* ================= Performance Recording (Audio + Optional Webcam) ================= */
  function updateRecButton() {
    const btn = el('btn-rec-toggle');
    const lbl = el('rec-label');
    if (!btn || !lbl) return;
    btn.classList.toggle('recording', state.recActive);
    if (!state.recActive) {
      lbl.textContent = 'Record';
    } else {
      const elapsed = Math.floor((Date.now() - state.recStartedAt) / 1000);
      lbl.textContent = `REC ${fmtTime(elapsed)}`;
    }
  }

  function startRecording() {
    if (state.recActive) return;
    if (typeof MediaRecorder === 'undefined') {
      showToast('Recording is not supported in this browser');
      return;
    }

    const tracks = [];
    const audioTracks = engine.getMixedAudioTracks();
    tracks.push(...audioTracks);

    let hasVideo = false;
    if (state.camActive && state.camStream) {
      const camCanvas = el('singer-cam-canvas');
      if (state.camBg !== 'none' && camCanvas && !camCanvas.classList.contains('hidden') && camCanvas.captureStream) {
        const vt = camCanvas.captureStream(30).getVideoTracks();
        if (vt.length) {
          tracks.push(vt[0]);
          hasVideo = true;
        }
      } else {
        const vt = state.camStream.getVideoTracks();
        if (vt.length) {
          tracks.push(vt[0]);
          hasVideo = true;
        }
      }
    }

    if (!tracks.length) {
      showToast('No audio or video source available to record');
      return;
    }

    const stream = new MediaStream(tracks);
    const preferredTypes = hasVideo
      ? ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
      : ['audio/webm;codecs=opus', 'audio/webm'];
    const mimeType = preferredTypes.find(t => MediaRecorder.isTypeSupported?.(t)) || '';

    try {
      state.recChunks = [];
      state.recHasVideo = hasVideo;
      state.mediaRecorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      state.mediaRecorder.ondataavailable = e => {
        if (e.data && e.data.size > 0) state.recChunks.push(e.data);
      };
      state.mediaRecorder.onstop = finalizeRecording;
      state.mediaRecorder.start(250);
      state.recActive = true;
      state.recStartedAt = Date.now();
      clearInterval(state.recTimer);
      state.recTimer = setInterval(updateRecButton, 500);
      updateRecButton();
      showToast(hasVideo ? '● Recording Video + Music + Mic!' : '● Recording Music + Mic Audio!');
      if (!state.isPlaying && state.currentSong) togglePlay(true);
    } catch (err) {
      showToast(`Could not start recording: ${err.message}`);
    }
  }

  function stopRecording() {
    if (!state.recActive || !state.mediaRecorder) return;
    state.recActive = false;
    clearInterval(state.recTimer);
    updateRecButton();
    try {
      if (state.mediaRecorder.state !== 'inactive') state.mediaRecorder.stop();
    } catch (_) {}
  }

  function toggleRecording() {
    if (state.recActive) stopRecording();
    else startRecording();
  }

  function finalizeRecording() {
    if (!state.recChunks.length) {
      showToast('Recording was empty');
      return;
    }
    if (state.recBlobUrl) URL.revokeObjectURL(state.recBlobUrl);
    const blobType = state.recHasVideo ? 'video/webm' : 'audio/webm';
    const blob = new Blob(state.recChunks, { type: blobType });
    state.recBlobUrl = URL.createObjectURL(blob);

    const prevVid = el('rec-preview-video');
    const prevAud = el('rec-preview-audio');
    if (state.recHasVideo) {
      prevVid.src = state.recBlobUrl;
      prevVid.classList.remove('hidden');
      prevAud.classList.add('hidden');
      prevAud.src = '';
    } else {
      prevAud.src = state.recBlobUrl;
      prevAud.classList.remove('hidden');
      prevVid.classList.add('hidden');
      prevVid.src = '';
    }

    const safeTitle = (state.currentSong?.title || 'performance').replace(/[^\w\-]+/g, '_');
    const sizeMB = (blob.size / (1024 * 1024)).toFixed(1);
    el('rec-modal-meta').textContent = `${state.currentSong?.title || 'Karaoke'} · ${state.recHasVideo ? 'Video + Audio (.webm)' : 'Audio Only (.webm)'} · ${sizeMB} MB`;
    const dl = el('btn-rec-download');
    dl.href = state.recBlobUrl;
    dl.download = `voxstage-${safeTitle}.webm`;
    el('recording-modal').classList.remove('hidden');
    showToast('🎬 Recording ready to preview & download!');
  }

  function closeRecordingModal() {
    el('recording-modal').classList.add('hidden');
    el('rec-preview-video').pause();
    el('rec-preview-audio').pause();
  }

  function initRecording() {
    el('btn-rec-toggle')?.addEventListener('click', toggleRecording);
    el('btn-close-rec-modal')?.addEventListener('click', closeRecordingModal);
    el('btn-rec-discard')?.addEventListener('click', () => {
      closeRecordingModal();
      if (state.recBlobUrl) { URL.revokeObjectURL(state.recBlobUrl); state.recBlobUrl = null; }
      state.recChunks = [];
      showToast('Recording discarded');
    });
    updateRecButton();
  }

  /* ================= Boot ================= */
  function init() {
    const savedLang = localStorage.getItem('voxstage-lang') || 'en';
    I18n.setLanguage(savedLang);
    populateLangSelects();
    initThemeAndNav();
    initImport();
    initYouTube();
    initControls();
    applyTranslations();
    loadSong(state.songs[0], '', false);
    requestAnimationFrame(tick);
  }

  init();
})();
