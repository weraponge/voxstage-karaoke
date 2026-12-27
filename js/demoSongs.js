/**
 * VoxStage Karaoke - Built-in Worldwide Demo Song Catalog
 * 7 languages with Web Audio backing progressions, guide melody,
 * word-by-word timing, romanization, and English translations.
 */
(function (global) {
  function buildWords(text, start, end) {
    const tokens = text.split(/\s+/).filter(Boolean);
    if (!tokens.length) return [];
    const totalChars = tokens.reduce((sum, w) => sum + Math.max(1, w.length), 0);
    let cursor = start;
    const span = Math.max(0.2, end - start);
    return tokens.map((word, idx) => {
      const share = idx === tokens.length - 1
        ? end - cursor
        : (Math.max(1, word.length) / totalChars) * span;
      const wStart = Number(cursor.toFixed(2));
      cursor += share;
      const wEnd = Number(Math.min(end, cursor).toFixed(2));
      return { text: word, start: wStart, end: wEnd };
    });
  }

  function makeLines(rawLines) {
    return rawLines.map(item => {
      const words = item.words || buildWords(item.text, item.start, item.end);
      return {
        start: item.start,
        end: item.end,
        text: item.text,
        romaji: item.romaji || '',
        translation: item.translation || '',
        dir: item.dir || null,
        words
      };
    });
  }

  const DEMO_SONGS = [
    {
      id: 'demo-en-midnight',
      title: 'Midnight Neon',
      artist: 'VoxStage House Band',
      language: 'en',
      langLabel: 'English',
      flag: '🇺🇸',
      genre: 'Synth Pop',
      format: 'ELRC',
      duration: 38,
      bpm: 112,
      coverGradient: 'linear-gradient(135deg, #ff2e93 0%, #6c2bd9 55%, #00d4ff 100%)',
      source: 'demo',
      synth: {
        style: 'synthpop',
        // MIDI chords: Fmaj7, G, Em7, Am
        chords: [
          [53, 57, 60, 64],
          [55, 59, 62, 67],
          [52, 55, 59, 62],
          [57, 60, 64, 67]
        ],
        bass: [41, 43, 40, 45],
        melody: [
          { beat: 0, note: 72, dur: 1 }, { beat: 1, note: 74, dur: 0.5 }, { beat: 1.5, note: 76, dur: 1.5 },
          { beat: 4, note: 74, dur: 1 }, { beat: 5, note: 71, dur: 1 }, { beat: 6, note: 69, dur: 1.5 },
          { beat: 8, note: 71, dur: 1 }, { beat: 9, note: 72, dur: 1 }, { beat: 10, note: 74, dur: 1.5 },
          { beat: 12, note: 76, dur: 1 }, { beat: 13, note: 74, dur: 1 }, { beat: 14, note: 72, dur: 1.5 }
        ]
      },
      lines: makeLines([
        { start: 3.5, end: 7.4, text: 'City lights are glowing in the midnight rain', translation: '' },
        { start: 7.8, end: 11.7, text: 'Every heart is beating like a neon train', translation: '' },
        { start: 12.1, end: 16.0, text: 'Raise your voice tonight and let the music rise', translation: '' },
        { start: 16.4, end: 20.3, text: 'Dancing under silver and electric skies', translation: '' },
        { start: 21.0, end: 24.9, text: 'Oh we are singing louder than the storm', translation: '' },
        { start: 25.3, end: 29.2, text: 'Keep the melody alive and warm', translation: '' },
        { start: 29.6, end: 33.8, text: 'Midnight neon shines for you and me', translation: '' },
        { start: 34.1, end: 37.2, text: 'Tonight our voices set the shadows free', translation: '' }
      ])
    },
    {
      id: 'demo-es-luna',
      title: 'Luz de Luna',
      artist: 'Sol & Ritmo',
      language: 'es',
      langLabel: 'Español',
      flag: '🇪🇸',
      genre: 'Latin Pop',
      format: 'ELRC',
      duration: 36,
      bpm: 104,
      coverGradient: 'linear-gradient(135deg, #ff7b00 0%, #e63946 55%, #7209b7 100%)',
      source: 'demo',
      synth: {
        style: 'latin',
        // Am, F, C, G
        chords: [
          [57, 60, 64],
          [53, 57, 60],
          [48, 52, 55],
          [55, 59, 62]
        ],
        bass: [45, 41, 36, 43],
        melody: [
          { beat: 0, note: 69, dur: 1 }, { beat: 1, note: 72, dur: 1 }, { beat: 2, note: 76, dur: 1.5 },
          { beat: 4, note: 74, dur: 1 }, { beat: 5, note: 72, dur: 1 }, { beat: 6, note: 69, dur: 1.5 },
          { beat: 8, note: 72, dur: 1 }, { beat: 9, note: 74, dur: 1 }, { beat: 10, note: 76, dur: 1.5 },
          { beat: 12, note: 79, dur: 1 }, { beat: 13, note: 76, dur: 1 }, { beat: 14, note: 74, dur: 1.5 }
        ]
      },
      lines: makeLines([
        { start: 3.5, end: 7.2, text: 'Bajo la luz de luna vamos a bailar', translation: 'Under the moonlight we are going to dance' },
        { start: 7.6, end: 11.4, text: 'Deja que tu risa cruce el ancho mar', translation: 'Let your laughter cross the wide sea' },
        { start: 11.8, end: 15.6, text: 'Siente el corazón latiendo sin parar', translation: 'Feel the heart beating without stopping' },
        { start: 16.0, end: 19.8, text: 'Esta noche mágica va a brillar', translation: 'This magical night is going to shine' },
        { start: 20.5, end: 24.3, text: 'Canta conmigo hasta el amanecer', translation: 'Sing with me until the sunrise' },
        { start: 24.7, end: 28.5, text: 'Que la música nos hace renacer', translation: 'For music makes us feel reborn' },
        { start: 28.9, end: 32.7, text: 'Bajo estrellas de oro y libertad', translation: 'Under stars of gold and freedom' },
        { start: 33.0, end: 35.6, text: 'Hoy vivimos pura felicidad', translation: 'Today we live pure happiness' }
      ])
    },
    {
      id: 'demo-ja-sakura',
      title: '桜の灯り (Sakura Glow)',
      artist: 'Kaze Collective',
      language: 'ja',
      langLabel: '日本語',
      flag: '🇯🇵',
      genre: 'J-Pop',
      format: 'ASS',
      duration: 38,
      bpm: 118,
      coverGradient: 'linear-gradient(135deg, #ff9ebb 0%, #ff4d8d 50%, #5e60ce 100%)',
      source: 'demo',
      synth: {
        style: 'jpop',
        // C, G, Am, F (classic Japanese pop progression)
        chords: [
          [60, 64, 67],
          [55, 59, 62],
          [57, 60, 64],
          [53, 57, 60]
        ],
        bass: [48, 43, 45, 41],
        melody: [
          { beat: 0, note: 76, dur: 1 }, { beat: 1, note: 74, dur: 0.5 }, { beat: 1.5, note: 72, dur: 1.5 },
          { beat: 4, note: 74, dur: 1 }, { beat: 5, note: 76, dur: 1 }, { beat: 6, note: 79, dur: 1.5 },
          { beat: 8, note: 76, dur: 1 }, { beat: 9, note: 72, dur: 1 }, { beat: 10, note: 74, dur: 1.5 },
          { beat: 12, note: 72, dur: 2 }, { beat: 14, note: 69, dur: 1.5 }
        ]
      },
      lines: makeLines([
        { start: 3.5, end: 7.4, text: '桜の 花びらが 風に 舞うよ', romaji: 'Sakura no hanabira ga kaze ni mau yo', translation: 'Cherry blossom petals dance in the wind' },
        { start: 7.8, end: 11.7, text: '夜の 街並みが そっと 光る', romaji: 'Yoru no machinami ga sotto hikaru', translation: 'The night streets softly shimmer' },
        { start: 12.1, end: 16.0, text: '君の 声だけが 胸に 響く', romaji: 'Kimi no koe dake ga mune ni hibiku', translation: 'Only your voice echoes in my heart' },
        { start: 16.4, end: 20.3, text: '同じ 星空を 今 見上げて', romaji: 'Onaji hoshizora o ima miagete', translation: 'Looking up at the same starry sky right now' },
        { start: 21.0, end: 24.9, text: '歌おう 明日へと 続く メロディ', romaji: 'Utaou ashita e to tsuzuku merodi', translation: 'Let us sing the melody leading to tomorrow' },
        { start: 25.3, end: 29.2, text: '涙も 笑顔にも 変わるから', romaji: 'Namida mo egao ni mo kawaru kara', translation: 'Because tears turn into smiles too' },
        { start: 29.6, end: 33.6, text: '春の 灯りが 道を示す', romaji: 'Haru no akari ga michi o shimesu', translation: 'The light of spring shows the way' },
        { start: 34.0, end: 37.2, text: 'ずっと この瞬間を 忘れない', romaji: 'Zutto kono shunkan o wasurenai', translation: 'I will never forget this moment' }
      ])
    },
    {
      id: 'demo-ko-seoul',
      title: '서울의 별빛 (Starlight Seoul)',
      artist: 'Nova Han',
      language: 'ko',
      langLabel: '한국어',
      flag: '🇰🇷',
      genre: 'K-Pop',
      format: 'ELRC',
      duration: 36,
      bpm: 122,
      coverGradient: 'linear-gradient(135deg, #00f5d4 0%, #7b2cbf 55%, #f15bb5 100%)',
      source: 'demo',
      synth: {
        style: 'kpop',
        // Dm7, G7, Cmaj7, A7
        chords: [
          [50, 53, 57, 60],
          [55, 59, 62, 65],
          [48, 52, 55, 59],
          [57, 61, 64, 67]
        ],
        bass: [38, 43, 36, 45],
        melody: [
          { beat: 0, note: 74, dur: 0.75 }, { beat: 0.75, note: 76, dur: 0.75 }, { beat: 1.5, note: 77, dur: 1.5 },
          { beat: 4, note: 79, dur: 1 }, { beat: 5, note: 77, dur: 0.5 }, { beat: 5.5, note: 74, dur: 1.5 },
          { beat: 8, note: 76, dur: 1 }, { beat: 9, note: 74, dur: 1 }, { beat: 10, note: 72, dur: 1.5 },
          { beat: 12, note: 73, dur: 1 }, { beat: 13, note: 76, dur: 1 }, { beat: 14, note: 79, dur: 1.5 }
        ]
      },
      lines: makeLines([
        { start: 3.2, end: 7.0, text: '한강 위로 번지는 네온의 빛', romaji: 'Hangang wiro beonjineun neonui bit', translation: 'Neon lights spreading over the Han River' },
        { start: 7.3, end: 11.1, text: '우리들의 밤은 아직 끝나지 않아', romaji: 'Urideurui bameun ajik kkeunnaji ana', translation: 'Our night is not over yet' },
        { start: 11.4, end: 15.2, text: '리듬에 맞춰 손을 높이 들어', romaji: 'Rideume matchwo soneul nopi deureo', translation: 'Raise your hands high to the rhythm' },
        { start: 15.5, end: 19.3, text: '서울의 별빛 아래 춤을 춰요', romaji: 'Seourui byeolbit arae chumeul chwoyo', translation: 'Dance beneath the starlight of Seoul' },
        { start: 19.8, end: 23.6, text: '크게 불러줘 너만의 노래를', romaji: 'Keuge bulleojwo neomanui noraereul', translation: 'Sing your own song out loud' },
        { start: 23.9, end: 27.7, text: '모든 걱정은 바람에 날리고', romaji: 'Modeun geokjeongeun barame nalligo', translation: 'Blow every worry away in the wind' },
        { start: 28.0, end: 31.8, text: '오늘 밤 주인공은 바로 너야', romaji: 'Oneul bam juingongeun baro neoya', translation: 'Tonight the main star is you' },
        { start: 32.1, end: 35.4, text: '끝없이 빛나는 우리의 무대', romaji: 'Kkeuteopsi binnaneun uriui mudae', translation: 'Our endlessly shining stage' }
      ])
    },
    {
      id: 'demo-zh-lantern',
      title: '灯火江畔 (Lantern River)',
      artist: 'Lin Yue',
      language: 'zh',
      langLabel: '中文',
      flag: '🇨🇳',
      genre: 'Mandopop',
      format: 'LRC',
      duration: 36,
      bpm: 92,
      coverGradient: 'linear-gradient(135deg, #ff4d4d 0%, #f59e0b 55%, #b91c1c 100%)',
      source: 'demo',
      synth: {
        style: 'ballad',
        // Pentatonic-friendly C, Em, F, G
        chords: [
          [48, 52, 55],
          [52, 55, 59],
          [53, 57, 60],
          [55, 59, 62]
        ],
        bass: [36, 40, 41, 43],
        melody: [
          { beat: 0, note: 67, dur: 1 }, { beat: 1, note: 69, dur: 1 }, { beat: 2, note: 72, dur: 1.5 },
          { beat: 4, note: 74, dur: 1 }, { beat: 5, note: 72, dur: 1 }, { beat: 6, note: 69, dur: 1.5 },
          { beat: 8, note: 72, dur: 1 }, { beat: 9, note: 76, dur: 1 }, { beat: 10, note: 74, dur: 1.5 },
          { beat: 12, note: 72, dur: 2 }, { beat: 14, note: 67, dur: 1.5 }
        ]
      },
      lines: makeLines([
        { start: 3.5, end: 7.4, text: '江畔 的 灯火 轻轻 摇曳', romaji: 'Jiāng pàn de dēng huǒ qīng qīng yáo yè', translation: 'Lanterns by the river gently sway' },
        { start: 7.8, end: 11.7, text: '晚风 吹过 满天 的 星辉', romaji: 'Wǎn fēng chuī guò mǎn tiān de xīng huī', translation: 'The evening breeze drifts beneath the stars' },
        { start: 12.1, end: 16.0, text: '歌声 带着 温柔 的 心愿', romaji: 'Gē shēng dài zhe wēn róu de xīn yuàn', translation: 'Our song carries a gentle wish' },
        { start: 16.4, end: 20.3, text: '飘向 遥远 温暖 的 明天', romaji: 'Piāo xiàng yáo yuǎn wēn nuǎn de míng tiān', translation: 'Floating toward a distant, warm tomorrow' },
        { start: 21.0, end: 24.9, text: '一起 唱出 心中的 旋律', romaji: 'Yì qǐ chàng chū xīn zhōng de xuán lǜ', translation: 'Sing together the melody in our hearts' },
        { start: 25.3, end: 29.2, text: '这一刻 最美 的 相聚', romaji: 'Zhè yí kè zuì měi de xiāng jù', translation: 'This moment is the sweetest gathering' },
        { start: 29.6, end: 33.0, text: '灯火 照亮 你我 的 笑颜', romaji: 'Dēng huǒ zhào liàng nǐ wǒ de xiào yán', translation: 'The lantern glow lights up our smiles' },
        { start: 33.3, end: 35.6, text: '愿这 歌声 永不 眠', romaji: 'Yuàn zhè gē shēng yǒng bù mián', translation: 'May this song never sleep' }
      ])
    },
    {
      id: 'demo-hi-aashayein',
      title: 'आशाएँ (Golden Dreams)',
      artist: 'Aarav & Crew',
      language: 'hi',
      langLabel: 'हिन्दी',
      flag: '🇮🇳',
      genre: 'Indie Pop',
      format: 'ELRC',
      duration: 36,
      bpm: 108,
      coverGradient: 'linear-gradient(135deg, #f97316 0%, #eab308 50%, #ec4899 100%)',
      source: 'demo',
      synth: {
        style: 'indie',
        // G, D, Em, C
        chords: [
          [55, 59, 62],
          [50, 54, 57],
          [52, 55, 59],
          [48, 52, 55]
        ],
        bass: [43, 38, 40, 36],
        melody: [
          { beat: 0, note: 71, dur: 1 }, { beat: 1, note: 74, dur: 1 }, { beat: 2, note: 76, dur: 1.5 },
          { beat: 4, note: 74, dur: 1 }, { beat: 5, note: 71, dur: 1 }, { beat: 6, note: 69, dur: 1.5 },
          { beat: 8, note: 71, dur: 1 }, { beat: 9, note: 72, dur: 1 }, { beat: 10, note: 74, dur: 1.5 },
          { beat: 12, note: 72, dur: 1 }, { beat: 13, note: 71, dur: 1 }, { beat: 14, note: 67, dur: 1.5 }
        ]
      },
      lines: makeLines([
        { start: 3.5, end: 7.4, text: 'सपनों के रंगों में घुल जाएँ हम', romaji: 'Sapnon ke rangon mein ghul jaayein hum', translation: 'Let us blend into the colors of dreams' },
        { start: 7.8, end: 11.7, text: 'गीतों की धुन पर मुस्काएँ हर दम', romaji: 'Geeton ki dhun par muskaayein har dam', translation: 'Smile always to the tune of songs' },
        { start: 12.1, end: 16.0, text: 'चाँदनी रातें और दिल की आवाज़', romaji: 'Chaandni raatein aur dil ki aawaaz', translation: 'Moonlit nights and the voice of the heart' },
        { start: 16.4, end: 20.3, text: 'आज सजाएँ सुरों का ये साज़', romaji: 'Aaj sajaayein suron ka ye saaz', translation: 'Today let us play this melody of harmony' },
        { start: 21.0, end: 24.9, text: 'आओ मिल कर गाएँ ये तराना', romaji: 'Aao mil kar gaayein ye taraana', translation: 'Come let us sing this anthem together' },
        { start: 25.3, end: 29.2, text: 'दुनिया को अपना जादू दिखाना', romaji: 'Duniya ko apna jaadoo dikhaana', translation: 'Let us show the world our magic' },
        { start: 29.6, end: 33.2, text: 'हर पल नया है हर गीत प्यारा', romaji: 'Har pal naya hai har geet pyaara', translation: 'Every moment is new, every song is sweet' },
        { start: 33.5, end: 35.7, text: 'चमकेगा अपना हर इक सितारा', romaji: 'Chamkega apna har ik sitaara', translation: 'Every star of ours will shine' }
      ])
    },
    {
      id: 'demo-ar-nujoom',
      title: 'ليالي النجوم (Starry Nights)',
      artist: 'Layla Ensemble',
      language: 'ar',
      langLabel: 'العربية',
      flag: '🇸🇦',
      genre: 'Arabic Pop',
      format: 'SRT',
      duration: 36,
      bpm: 100,
      coverGradient: 'linear-gradient(135deg, #0ea5e9 0%, #6366f1 50%, #f59e0b 100%)',
      source: 'demo',
      synth: {
        style: 'arabic',
        // Am, G, F, E (Hijaz/Andalusian vibe)
        chords: [
          [57, 60, 64],
          [55, 59, 62],
          [53, 57, 60],
          [52, 56, 59]
        ],
        bass: [45, 43, 41, 40],
        melody: [
          { beat: 0, note: 69, dur: 1 }, { beat: 1, note: 72, dur: 1 }, { beat: 2, note: 71, dur: 1.5 },
          { beat: 4, note: 72, dur: 1 }, { beat: 5, note: 69, dur: 1 }, { beat: 6, note: 68, dur: 1.5 },
          { beat: 8, note: 69, dur: 1 }, { beat: 9, note: 71, dur: 1 }, { beat: 10, note: 72, dur: 1.5 },
          { beat: 12, note: 74, dur: 1 }, { beat: 13, note: 71, dur: 1 }, { beat: 14, note: 68, dur: 1.5 }
        ]
      },
      lines: makeLines([
        { start: 3.5, end: 7.4, text: 'ليالي النجوم تضيء السماء', romaji: 'Layali al-nujoom tudi al-samaa', dir: 'rtl', translation: 'Starry nights illuminate the sky' },
        { start: 7.8, end: 11.7, text: 'وألحاننا تعلو في المساء', romaji: 'Wa alhanuna taloo fil-masaa', dir: 'rtl', translation: 'And our melodies rise in the evening' },
        { start: 12.1, end: 16.0, text: 'غنّي معي بقلبٍ سعيد', romaji: 'Ghanni ma-ee bi-qalbin sa-eed', dir: 'rtl', translation: 'Sing with me with a joyful heart' },
        { start: 16.4, end: 20.3, text: 'فهذا المساء جميلٌ جديد', romaji: 'Fa-hadha al-masaa jameelun jadeed', dir: 'rtl', translation: 'For this evening is bright and new' },
        { start: 21.0, end: 24.9, text: 'دع الموسيقى تملأ المكان', romaji: 'Da al-mooseeqa tamla al-makaan', dir: 'rtl', translation: 'Let the music fill the room' },
        { start: 25.3, end: 29.2, text: 'وتحملنا في أحلى أمان', romaji: 'Wa tahmiluna fee ahla amaan', dir: 'rtl', translation: 'And carry us in sweetest peace' },
        { start: 29.6, end: 33.1, text: 'مع الأصدقاء ننسى الهموم', romaji: 'Ma al-asdiqaa nansa al-humoom', dir: 'rtl', translation: 'With friends we forget all worries' },
        { start: 33.4, end: 35.7, text: 'ونرقص تحت ضياء النجوم', romaji: 'Wa narqus tahta diyaa al-nujoom', dir: 'rtl', translation: 'And dance under the glow of stars' }
      ])
    }
  ];

  global.KaraokeDemoSongs = DEMO_SONGS;
})(window);
