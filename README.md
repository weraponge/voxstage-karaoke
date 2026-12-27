# VoxStage — Worldwide Multi-Language & Multi-Format Karaoke Studio

A sleek, zero-dependency karaoke studio built with pure HTML/CSS/JS and the Web Audio API. Works right out of the box with **7 built-in multi-language demo songs** synthesized live in the browser!

## Features
- **Stage-Ready Concert UI**: Animated reactive audio visualizer backdrop, smooth word-by-word karaoke gradient sweep, 4-dot countdown lead-in, and 3 themes (`Neon Stage`, `Velvet Lounge`, `K-Pop Prism`).
- **12 UI Languages + Automatic RTL**: English, Español, Français, 日本語, 한국어, 中文, Português, Deutsch, हिन्दी, العربية (RTL), ไทย, Русский.
- **Multi-Layer Lyric Display**: Original script + optional Romanization (Romaji / Pinyin / Transliteration) + optional Translation line.
- **7 Built-in Multilingual Demo Songs** (with real Web Audio chords, bass, drums & toggleable guide melody):
  - English (*Midnight Neon*), Spanish (*Luz de Luna*), Japanese (*桜の灯り*), Korean (*서울의 별빛*), Chinese (*灯火江畔*), Hindi (*आशाएँ*), Arabic RTL (*ليالي النجوم*).
- **Real Karaoke Audio Engine**:
  - **Vocal Cut** (center-channel L−R cancellation with bass retention)
  - **Key / Pitch Transpose** (−6 to +6 semitones)
  - **Tempo / Speed** (0.75× to 1.25×)
  - **EQ Presets** (Flat, Concert, Warm Bass, Vocal Boost)
  - **Lyric Sync Offset** (−5.0s to +5.0s)
  - **Live Microphone** with Echo, Reverb, level meter, real-time **pitch note detection** (`A4`, `C#5`), and celebratory end-of-song score card!
- **Lyric Sync Studio**: Paste lyrics, tap **Space** or **Tap to Sync Line** in real time, then send to stage or export as `.lrc`, `.srt`, `.vtt`, or `.json`.
- **Fullscreen Party Mode** (`F`) and full **Keyboard Shortcuts**.

## Supported Worldwide Formats
| Format | Type | Notes |
| --- | --- | --- |
| `.mp3`, `.wav`, `.ogg`, `.flac`, `.m4a`, `.aac` | Audio | Drag & drop; auto-pairs with same-named lyric file |
| `.mp4`, `.webm`, `.mov`, `.mkv` | Video | Plays full-stage behind lyrics |
| `.lrc` / `.elrc` | Lyrics | Line-synced & Enhanced LRC `<mm:ss.xx>word` word timing |
| `.srt` / `.vtt` | Subtitles | Worldwide standard with multi-line translation |
| `.ass` / `.ssa` | Karaoke Script | Supports `\k`, `\kf`, `\ko` centisecond sweep tags |
| `.cdg` | CD+G Graphics | Live binary 24-byte decoder rendered on a 300×216 canvas |
| `.kar` / `.mid` | MIDI Karaoke | Extracts tempo map, metadata, and word-synced lyrics |
| `.txt` / `.json` | Text / Bundle | Plain text (ready for Sync Studio) & VoxStage JSON |

**Character Encodings Supported**: `UTF-8`, `Shift-JIS`, `EUC-KR`, `GB18030/GBK`, `Big5`, `Windows-1256`, `Windows-1251`, `ISO-8859-1`.

## Quick Start
Double-click [`start.bat`](start.bat) (launches `http://localhost:8090` via Python) or open [`index.html`](index.html) directly in any modern browser.
