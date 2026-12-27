/**
 * VoxStage Karaoke - Worldwide Multi-Format Parsers, Exporters & CD+G Renderer
 * Supports:
 *  - LRC & Enhanced LRC (<mm:ss.xx>word)
 *  - SRT (SubRip)
 *  - VTT (WebVTT)
 *  - ASS / SSA (SubStation Alpha with \k, \kf, \ko karaoke tags)
 *  - TXT (Plain text)
 *  - CDG (Compact Disc + Graphics 300x216 binary decoder & canvas renderer)
 *  - KAR / MID (MIDI Karaoke text/lyric meta-event parser)
 *  - JSON (VoxStage native bundle)
 *  - Encodings: UTF-8, Shift-JIS, EUC-KR, GB18030, Big5, Windows-1256, Windows-1251, ISO-8859-1
 */
(function (global) {
  function detectRTL(text) {
    return /[\u0591-\u07FF\uFB1D-\uFDFD\uFE70-\uFEFC]/.test(text || '');
  }

  function decodeBuffer(arrayBuffer, encoding = 'utf-8') {
    const bytes = new Uint8Array(arrayBuffer);
    // Strip UTF-8 BOM if present
    if (bytes.length >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) {
      return new TextDecoder('utf-8').decode(bytes.subarray(3));
    }
    try {
      return new TextDecoder(encoding || 'utf-8').decode(bytes);
    } catch (_) {
      return new TextDecoder('utf-8').decode(bytes);
    }
  }

  function parseTimestamp(str) {
    // Supports mm:ss.xx, mm:ss.xxx, hh:mm:ss,xxx, hh:mm:ss.xxx
    const s = str.trim().replace(',', '.');
    const parts = s.split(':').map(Number);
    if (parts.some(Number.isNaN)) return 0;
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    return parts[0] || 0;
  }

  function formatTimeLRC(sec) {
    const clamped = Math.max(0, sec);
    const m = Math.floor(clamped / 60);
    const s = Math.floor(clamped % 60);
    const cs = Math.floor((clamped % 1) * 100);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
  }

  function formatTimeSRT(sec, dot = false) {
    const clamped = Math.max(0, sec);
    const h = Math.floor(clamped / 3600);
    const m = Math.floor((clamped % 3600) / 60);
    const s = Math.floor(clamped % 60);
    const ms = Math.floor((clamped % 1) * 1000);
    const sep = dot ? '.' : ',';
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}${sep}${String(ms).padStart(3, '0')}`;
  }

  function estimateWords(text, start, end) {
    const tokens = (text || '').split(/\s+/).filter(Boolean);
    if (!tokens.length) return [];
    const total = tokens.reduce((sum, w) => sum + Math.max(1, w.length), 0);
    let cursor = start;
    const span = Math.max(0.25, end - start);
    return tokens.map((word, idx) => {
      const share = idx === tokens.length - 1
        ? end - cursor
        : (Math.max(1, word.length) / total) * span;
      const wStart = Number(cursor.toFixed(2));
      cursor += share;
      const wEnd = Number(Math.min(end, cursor).toFixed(2));
      return { text: word, start: wStart, end: wEnd };
    });
  }

  function finalizeLines(lines) {
    lines.sort((a, b) => a.start - b.start);
    for (let i = 0; i < lines.length; i++) {
      const curr = lines[i];
      const next = lines[i + 1];
      if (!curr.end || curr.end <= curr.start) {
        curr.end = next ? Math.max(curr.start + 0.6, Math.min(next.start - 0.08, curr.start + 5)) : curr.start + 4;
      }
      if (!curr.words || !curr.words.length) {
        curr.words = estimateWords(curr.text, curr.start, curr.end);
      } else {
        for (let j = 0; j < curr.words.length; j++) {
          const w = curr.words[j];
          if (!w.end || w.end <= w.start) {
            const nw = curr.words[j + 1];
            w.end = nw ? Math.max(w.start + 0.05, nw.start) : curr.end;
          }
        }
      }
      if (!curr.dir && detectRTL(curr.text)) {
        curr.dir = 'rtl';
      }
    }
    return lines;
  }

  /* ================= LRC / Enhanced LRC ================= */
  function parseLRC(rawText) {
    const meta = { title: '', artist: '', album: '', language: '', offsetMs: 0 };
    const lines = [];
    const rows = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');

    for (const row of rows) {
      const trimmed = row.trim();
      if (!trimmed) continue;

      const metaMatch = trimmed.match(/^\[(ti|ar|al|la|offset):([^\]]*)\]$/i);
      if (metaMatch) {
        const key = metaMatch[1].toLowerCase();
        const val = metaMatch[2].trim();
        if (key === 'ti') meta.title = val;
        if (key === 'ar') meta.artist = val;
        if (key === 'al') meta.album = val;
        if (key === 'la') meta.language = val;
        if (key === 'offset') meta.offsetMs = parseInt(val, 10) || 0;
        continue;
      }

      const timeTags = [...trimmed.matchAll(/\[(\d{1,2}:\d{2}(?:[.,]\d{1,3})?)\]/g)];
      if (!timeTags.length) continue;

      let content = trimmed.replace(/\[\d{1,2}:\d{2}(?:[.,]\d{1,3})?\]/g, '').trim();
      if (!content) continue;

      // Check Enhanced LRC word tags: <mm:ss.xx>word
      const hasWordTags = /<\d{1,2}:\d{2}(?:[.,]\d{1,3})?>/.test(content);
      let plainText = content;
      let parsedWords = null;

      if (hasWordTags) {
        const tokens = content.split(/(<\d{1,2}:\d{2}(?:[.,]\d{1,3})?>)/g).filter(Boolean);
        parsedWords = [];
        let lastTime = null;
        for (const tok of tokens) {
          const wm = tok.match(/^<(\d{1,2}:\d{2}(?:[.,]\d{1,3})?)>$/);
          if (wm) {
            lastTime = parseTimestamp(wm[1]);
          } else {
            const clean = tok.trim();
            if (clean) {
              parsedWords.push({ text: clean, start: lastTime ?? 0, end: 0 });
            }
          }
        }
        plainText = parsedWords.map(w => w.text).join(' ');
      }

      // Support inline translation separated by " || " or " / " only if using ||
      let romaji = '';
      let translation = '';
      if (plainText.includes(' || ')) {
        const segs = plainText.split(' || ');
        plainText = segs[0].trim();
        if (segs.length === 2) translation = segs[1].trim();
        if (segs.length >= 3) { romaji = segs[1].trim(); translation = segs[2].trim(); }
      }

      const offsetSec = meta.offsetMs / 1000;
      for (const tag of timeTags) {
        const start = Math.max(0, parseTimestamp(tag[1]) + offsetSec);
        const words = parsedWords
          ? parsedWords.map(w => ({ text: w.text, start: Math.max(0, (w.start || start) + offsetSec), end: 0 }))
          : null;
        lines.push({ start, end: 0, text: plainText, romaji, translation, words });
      }
    }

    return { format: rawText.includes('<') && /<\d{1,2}:\d{2}/.test(rawText) ? 'ELRC' : 'LRC', meta, lines: finalizeLines(lines) };
  }

  /* ================= SRT ================= */
  function parseSRT(rawText) {
    const blocks = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split(/\n\s*\n/);
    const lines = [];
    for (const block of blocks) {
      const rows = block.trim().split('\n');
      if (rows.length < 2) continue;
      const timeIdx = rows.findIndex(r => r.includes('-->'));
      if (timeIdx === -1) continue;
      const parts = rows[timeIdx].split('-->');
      const start = parseTimestamp(parts[0]);
      const end = parseTimestamp(parts[1].trim().split(/\s+/)[0]);
      const textLines = rows.slice(timeIdx + 1)
        .map(l => l.replace(/<[^>]+>/g, '').trim())
        .filter(Boolean);
      if (!textLines.length) continue;
      lines.push({
        start,
        end,
        text: textLines[0],
        translation: textLines.slice(1).join(' '),
        romaji: ''
      });
    }
    return { format: 'SRT', meta: {}, lines: finalizeLines(lines) };
  }

  /* ================= WebVTT ================= */
  function parseVTT(rawText) {
    const cleaned = rawText.replace(/^\s*WEBVTT[^\n]*\n/i, '');
    const result = parseSRT(cleaned);
    result.format = 'VTT';
    return result;
  }

  /* ================= ASS / SSA (with \k \kf \ko) ================= */
  function parseASS(rawText) {
    const meta = { title: '', artist: '' };
    const lines = [];
    const rows = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
    for (const row of rows) {
      if (/^Title:/i.test(row)) meta.title = row.replace(/^Title:/i, '').trim();
      if (!/^Dialogue:/i.test(row)) continue;
      const payload = row.slice(row.indexOf(':') + 1);
      const cols = payload.split(',');
      if (cols.length < 10) continue;
      const start = parseTimestamp(cols[1]);
      const end = parseTimestamp(cols[2]);
      const rawLyric = cols.slice(9).join(',');
      // Check karaoke tags {\k25} / {\kf30} / {\ko20}
      const kRegex = /\{[^}]*\\[kK][fo]?(\d+)[^}]*\}/g;
      let words = null;
      let text = '';
      if (kRegex.test(rawLyric)) {
        kRegex.lastIndex = 0;
        words = [];
        let cursor = start;
        let lastIndex = 0;
        let match;
        let pendingDur = 0;
        while ((match = kRegex.exec(rawLyric)) !== null) {
          const chunk = rawLyric.slice(lastIndex, match.index).replace(/\{[^}]*\}/g, '').replace(/\\N/g, ' ');
          if (chunk && words.length > 0) {
            words[words.length - 1].text += chunk;
          }
          pendingDur = (parseInt(match[1], 10) || 10) / 100;
          words.push({ text: '', start: Number(cursor.toFixed(2)), end: Number((cursor + pendingDur).toFixed(2)) });
          cursor += pendingDur;
          lastIndex = kRegex.lastIndex;
        }
        const tail = rawLyric.slice(lastIndex).replace(/\{[^}]*\}/g, '').replace(/\\N/g, ' ');
        if (tail && words.length > 0) words[words.length - 1].text += tail;
        words = words.map(w => ({ ...w, text: w.text.trim() })).filter(w => w.text.length > 0);
        text = words.map(w => w.text).join(' ');
      } else {
        text = rawLyric.replace(/\{[^}]*\}/g, '').replace(/\\N/g, ' ').trim();
      }
      if (!text) continue;
      lines.push({ start, end, text, words, romaji: '', translation: '' });
    }
    return { format: 'ASS', meta, lines: finalizeLines(lines) };
  }

  /* ================= Plain Text ================= */
  function parsePlainText(rawText, totalDuration = 180) {
    const rawLines = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n')
      .split('\n').map(l => l.trim()).filter(Boolean);
    const perLine = rawLines.length ? Math.max(2.5, (totalDuration - 4) / rawLines.length) : 4;
    const lines = rawLines.map((text, idx) => ({
      start: Number((2 + idx * perLine).toFixed(2)),
      end: Number((2 + (idx + 1) * perLine - 0.2).toFixed(2)),
      text,
      romaji: '',
      translation: ''
    }));
    return { format: 'TXT', meta: {}, lines: finalizeLines(lines) };
  }

  /* ================= KAR / MIDI Karaoke Parser ================= */
  function parseKAR(arrayBuffer) {
    const view = new DataView(arrayBuffer);
    const bytes = new Uint8Array(arrayBuffer);
    const readStr = (off, len) => String.fromCharCode(...bytes.subarray(off, off + len));
    if (bytes.length < 14 || readStr(0, 4) !== 'MThd') {
      throw new Error('Invalid MIDI/KAR header');
    }
    const ticksPerBeat = view.getUint16(12, false) || 480;
    const numTracks = view.getUint16(10, false);
    let offset = 14;

    const tempoChanges = [{ tick: 0, usPerBeat: 500000 }];
    const textEvents = [];
    const meta = { title: '', artist: '' };

    function readVLQ(posObj) {
      let val = 0;
      let b;
      do {
        if (posObj.pos >= bytes.length) return val;
        b = bytes[posObj.pos++];
        val = (val << 7) | (b & 0x7F);
      } while (b & 0x80);
      return val;
    }

    for (let t = 0; t < numTracks && offset + 8 <= bytes.length; t++) {
      if (readStr(offset, 4) !== 'MTrk') break;
      const trackLen = view.getUint32(offset + 4, false);
      offset += 8;
      const trackEnd = Math.min(bytes.length, offset + trackLen);
      const posObj = { pos: offset };
      let tick = 0;
      let runningStatus = 0;

      while (posObj.pos < trackEnd) {
        tick += readVLQ(posObj);
        if (posObj.pos >= trackEnd) break;
        let status = bytes[posObj.pos];
        if (status < 0x80) {
          status = runningStatus;
        } else {
          posObj.pos++;
          if (status < 0xF0) runningStatus = status;
        }
        if (status === 0xFF) {
          const metaType = bytes[posObj.pos++];
          const len = readVLQ(posObj);
          const data = bytes.subarray(posObj.pos, posObj.pos + len);
          posObj.pos += len;
          if (metaType === 0x51 && len === 3) {
            const us = (data[0] << 16) | (data[1] << 8) | data[2];
            tempoChanges.push({ tick, usPerBeat: us });
          } else if (metaType === 0x01 || metaType === 0x05 || metaType === 0x03) {
            const str = new TextDecoder('utf-8', { fatal: false }).decode(data);
            if (metaType === 0x01 || metaType === 0x05) {
              if (str.startsWith('@T') && !meta.title) meta.title = str.slice(2).trim();
              else if (str.startsWith('@A') && !meta.artist) meta.artist = str.slice(2).trim();
              else if (!str.startsWith('@')) textEvents.push({ tick, text: str });
            } else if (metaType === 0x03 && !meta.title && str.trim()) {
              meta.title = str.trim();
            }
          }
        } else if (status === 0xF0 || status === 0xF7) {
          const len = readVLQ(posObj);
          posObj.pos += len;
        } else {
          const hi = status & 0xF0;
          posObj.pos += (hi === 0xC0 || hi === 0xD0) ? 1 : 2;
        }
      }
      offset = trackEnd;
    }

    tempoChanges.sort((a, b) => a.tick - b.tick);
    function tickToSec(targetTick) {
      let sec = 0;
      let lastTick = 0;
      let currentUs = 500000;
      for (const tc of tempoChanges) {
        if (tc.tick >= targetTick) break;
        sec += ((tc.tick - lastTick) / ticksPerBeat) * (currentUs / 1e6);
        lastTick = tc.tick;
        currentUs = tc.usPerBeat;
      }
      sec += ((targetTick - lastTick) / ticksPerBeat) * (currentUs / 1e6);
      return Number(sec.toFixed(2));
    }

    textEvents.sort((a, b) => a.tick - b.tick);
    const lines = [];
    let currLine = null;
    for (const ev of textEvents) {
      const sec = tickToSec(ev.tick);
      let raw = ev.text;
      const isNewLine = raw.startsWith('/') || raw.startsWith('\\') || raw.includes('\n') || raw.includes('\r');
      raw = raw.replace(/^[/\\]+/, '').replace(/[\r\n]+/g, ' ');
      if (isNewLine && currLine && currLine.text.trim()) {
        lines.push(currLine);
        currLine = null;
      }
      if (!raw.trim()) continue;
      if (!currLine) currLine = { start: sec, end: sec + 0.5, text: '', words: [] };
      currLine.text += (currLine.text && !raw.startsWith(' ') && !currLine.text.endsWith(' ') ? '' : '') + raw;
      currLine.words.push({ text: raw.trim(), start: sec, end: 0 });
      currLine.end = Math.max(currLine.end, sec + 0.5);
    }
    if (currLine && currLine.text.trim()) lines.push(currLine);
    return { format: 'KAR', meta, lines: finalizeLines(lines) };
  }

  /* ================= CD+G Binary Decoder & Canvas Renderer ================= */
  class CDGPlayer {
    constructor(arrayBuffer, canvas) {
      this.data = new Uint8Array(arrayBuffer);
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.width = 300;
      this.height = 216;
      this.canvas.width = this.width;
      this.canvas.height = this.height;
      this.pixels = new Uint8Array(this.width * this.height);
      this.clut = new Uint32Array(16);
      this.imageData = this.ctx.createImageData(this.width, this.height);
      this.packetIndex = 0;
      this.packetsPerSec = 300;
      this.transparentColor = -1;
      this.reset();
    }

    reset() {
      this.pixels.fill(0);
      this.packetIndex = 0;
      this.transparentColor = -1;
      for (let i = 0; i < 16; i++) this.clut[i] = 0xFF000000;
      this.flush();
    }

    setColor(idx, hi, lo) {
      const r4 = (hi >> 2) & 0x0F;
      const g4 = ((hi & 0x03) << 2) | ((lo >> 4) & 0x03);
      const b4 = lo & 0x0F;
      const r = r4 * 17;
      const g = g4 * 17;
      const b = b4 * 17;
      this.clut[idx] = (255 << 24) | (b << 16) | (g << 8) | r;
    }

    executePacket(off) {
      const cmd = this.data[off] & 0x3F;
      if (cmd !== 0x09) return;
      const inst = this.data[off + 1] & 0x3F;
      const d = off + 4;

      if (inst === 1) {
        // Memory Preset
        const color = this.data[d] & 0x0F;
        this.pixels.fill(color);
      } else if (inst === 2) {
        // Border Preset
        const color = this.data[d] & 0x0F;
        for (let y = 0; y < this.height; y++) {
          for (let x = 0; x < this.width; x++) {
            if (x < 6 || x >= this.width - 6 || y < 12 || y >= this.height - 12) {
              this.pixels[y * this.width + x] = color;
            }
          }
        }
      } else if (inst === 6 || inst === 38) {
        // Tile Block Normal (6) or XOR (38)
        const c0 = this.data[d] & 0x0F;
        const c1 = this.data[d + 1] & 0x0F;
        const row = (this.data[d + 2] & 0x1F) * 12;
        const col = (this.data[d + 3] & 0x3F) * 6;
        if (row + 12 > this.height || col + 6 > this.width) return;
        for (let y = 0; y < 12; y++) {
          const byte = this.data[d + 4 + y] & 0x3F;
          for (let x = 0; x < 6; x++) {
            const bit = (byte >> (5 - x)) & 1;
            const c = bit ? c1 : c0;
            const idx = (row + y) * this.width + (col + x);
            this.pixels[idx] = inst === 38 ? (this.pixels[idx] ^ c) & 0x0F : c;
          }
        }
      } else if (inst === 28) {
        // Define Transparent Color
        this.transparentColor = this.data[d] & 0x0F;
      } else if (inst === 30 || inst === 31) {
        // Load Color Table Low (30) / High (31)
        const base = inst === 31 ? 8 : 0;
        for (let i = 0; i < 8; i++) {
          this.setColor(base + i, this.data[d + i * 2] & 0x3F, this.data[d + i * 2 + 1] & 0x3F);
        }
      }
    }

    flush() {
      const buf32 = new Uint32Array(this.imageData.data.buffer);
      for (let i = 0; i < this.pixels.length; i++) {
        const c = this.pixels[i];
        buf32[i] = c === this.transparentColor ? 0x00000000 : this.clut[c];
      }
      this.ctx.putImageData(this.imageData, 0, 0);
    }

    renderAt(timeSec) {
      const target = Math.min(Math.floor(this.data.length / 24), Math.max(0, Math.floor(timeSec * this.packetsPerSec)));
      if (target < this.packetIndex) this.reset();
      let dirty = false;
      while (this.packetIndex < target) {
        this.executePacket(this.packetIndex * 24);
        this.packetIndex++;
        dirty = true;
      }
      if (dirty) this.flush();
    }
  }

  /* ================= Exporters ================= */
  function exportLRC(song) {
    const header = [
      `[ti:${song.title || 'Untitled'}]`,
      `[ar:${song.artist || 'Unknown'}]`,
      song.language ? `[la:${song.language}]` : '',
      `[re:VoxStage Karaoke]`
    ].filter(Boolean);
    const body = (song.lines || []).map(l => {
      const lineTag = `[${formatTimeLRC(l.start)}]`;
      const extra = l.translation ? ` || ${l.translation}` : '';
      return `${lineTag}${l.text}${extra}`;
    });
    return header.concat(body).join('\n');
  }

  function exportSRT(song) {
    return (song.lines || []).map((l, i) => {
      const text = [l.text, l.romaji, l.translation].filter(Boolean).join('\n');
      return `${i + 1}\n${formatTimeSRT(l.start)} --> ${formatTimeSRT(l.end)}\n${text}`;
    }).join('\n\n');
  }

  function exportVTT(song) {
    const body = (song.lines || []).map(l => {
      const text = [l.text, l.romaji, l.translation].filter(Boolean).join('\n');
      return `${formatTimeSRT(l.start, true)} --> ${formatTimeSRT(l.end, true)}\n${text}`;
    }).join('\n\n');
    return `WEBVTT\n\n${body}`;
  }

  function exportJSON(song) {
    return JSON.stringify({
      title: song.title,
      artist: song.artist,
      language: song.language,
      format: 'JSON',
      duration: song.duration,
      lines: song.lines
    }, null, 2);
  }

  function parseByExtension(ext, arrayBuffer, encoding, fallbackDuration) {
    const lower = (ext || '').toLowerCase();
    if (lower === 'kar' || lower === 'mid' || lower === 'midi') {
      return parseKAR(arrayBuffer);
    }
    const text = decodeBuffer(arrayBuffer, encoding);
    if (lower === 'lrc' || lower === 'elrc') return parseLRC(text);
    if (lower === 'srt') return parseSRT(text);
    if (lower === 'vtt') return parseVTT(text);
    if (lower === 'ass' || lower === 'ssa') return parseASS(text);
    if (lower === 'json') {
      const obj = JSON.parse(text);
      return { format: 'JSON', meta: { title: obj.title, artist: obj.artist, language: obj.language }, lines: finalizeLines(obj.lines || []) };
    }
    // Auto-detect fallback
    if (/\[\d{1,2}:\d{2}/.test(text)) return parseLRC(text);
    if (/-->/.test(text)) return text.toUpperCase().includes('WEBVTT') ? parseVTT(text) : parseSRT(text);
    if (/^Dialogue:/im.test(text)) return parseASS(text);
    return parsePlainText(text, fallbackDuration);
  }

  global.KaraokeParsers = {
    detectRTL,
    decodeBuffer,
    parseLRC,
    parseSRT,
    parseVTT,
    parseASS,
    parsePlainText,
    parseKAR,
    parseByExtension,
    finalizeLines,
    estimateWords,
    CDGPlayer,
    exportLRC,
    exportSRT,
    exportVTT,
    exportJSON
  };
})(window);
