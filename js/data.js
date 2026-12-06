"use strict";
/* =========================================================================
   MotionForge Pro — data.js
   Gaya video (warna, font, musik, nada script), skill bawaan, template script,
   kamus kata kunci ID → EN untuk pencarian gambar.
   ========================================================================= */

// Font yang dimuat dari Google Fonts (lihat index.html)
const FONT_STACK = {
  inter: "'Inter', system-ui, sans-serif",
  montserrat: "'Montserrat', 'Inter', sans-serif",
  fredoka: "'Fredoka', 'Inter', sans-serif",
  playfair: "'Playfair Display', Georgia, serif",
  bebas: "'Bebas Neue', Impact, sans-serif",
  courier: "'Courier Prime', 'Courier New', monospace",
  grotesk: "'Space Grotesk', 'Inter', sans-serif",
  dmserif: "'DM Serif Display', Georgia, serif",
  archivo: "'Archivo Black', Impact, sans-serif",
  lora: "'Lora', Georgia, serif"
};

// Bobot yang tersedia untuk tiap font (dipakai saat menyusun ctx.font)
const FONT_WEIGHT = {
  inter: 800, montserrat: 800, fredoka: 700, playfair: 700, bebas: 400,
  courier: 700, grotesk: 700, dmserif: 400, archivo: 400, lora: 600
};

const STYLE_PRESETS = {
  serius: {
    decor: "grid",
    label: "Serius & Edukatif",
    bg: ["#0b1324", "#1e3a8a"], accent: "#38bdf8", accent2: "#a5f3fc",
    text: "#f8fafc", muted: "rgba(226,232,240,0.72)", panel: "#0f172a",
    highlightBg: "#38bdf8", highlightText: "#04101e",
    font: "montserrat", bodyFont: "inter", upper: false,
    subBox: "bar", tone: "serius",
    music: { bpm: 92, root: 50, scale: "minor", prog: [0, 5, 3, 4], pad: 0.5, arp: { rate: 2, level: 0.18, type: "triangle" }, bass: "quarters", kick: "none", hat: "none" }
  },
  komedi: {
    decor: "dots",
    label: "Komedi & Satire",
    bg: ["#fde047", "#fb923c"], accent: "#111827", accent2: "#ef4444",
    text: "#111827", muted: "rgba(17,24,39,0.7)", panel: "#fffbeb",
    highlightBg: "#111827", highlightText: "#fde047",
    font: "fredoka", bodyFont: "fredoka", upper: false,
    subBox: "comic", tone: "komedi",
    music: { bpm: 124, root: 60, scale: "major", prog: [0, 4, 5, 3], pad: 0.15, arp: { rate: 4, level: 0.22, type: "square" }, bass: "bounce", kick: "half", hat: "offbeat" }
  },
  sinematik: {
    decor: "none",
    label: "Sinematik & Dramatis",
    bg: ["#09090b", "#450a0a"], accent: "#fbbf24", accent2: "#f59e0b",
    text: "#fef3c7", muted: "rgba(254,243,199,0.65)", panel: "#0c0a09",
    highlightBg: "#fbbf24", highlightText: "#18181b",
    font: "playfair", bodyFont: "lora", upper: false,
    subBox: "glow", tone: "sinematik",
    music: { bpm: 70, root: 45, scale: "minor", prog: [0, 5, 2, 6], pad: 0.8, arp: null, bass: "whole", kick: "boom", hat: "none" }
  },
  energik: {
    decor: "rings",
    label: "Energik & Hype",
    bg: ["#2e1065", "#be123c"], accent: "#facc15", accent2: "#22d3ee",
    text: "#ffffff", muted: "rgba(255,255,255,0.75)", panel: "#1e0b3a",
    highlightBg: "#facc15", highlightText: "#18041c",
    font: "bebas", bodyFont: "montserrat", upper: true,
    subBox: "slam", tone: "energik",
    music: { bpm: 128, root: 53, scale: "minor", prog: [0, 6, 5, 4], pad: 0.3, arp: { rate: 4, level: 0.16, type: "sawtooth" }, bass: "eighths", kick: "four", hat: "eighths" }
  },
  minimalis: {
    decor: "lines",
    label: "Minimalis & Tenang",
    bg: ["#f8fafc", "#e2e8f0"], accent: "#0f172a", accent2: "#64748b",
    text: "#0f172a", muted: "rgba(15,23,42,0.5)", panel: "#ffffff",
    highlightBg: "#0f172a", highlightText: "#f8fafc",
    font: "inter", bodyFont: "inter", upper: false,
    subBox: "line", tone: "minimalis",
    music: { bpm: 80, root: 60, scale: "major", prog: [0, 3, 5, 4], pad: 0.25, arp: { rate: 2, level: 0.2, type: "sine" }, bass: "whole", kick: "none", hat: "none" }
  },
  dokumenter: {
    decor: "lines",
    label: "Dokumenter Investigatif",
    bg: ["#171412", "#3f3a36"], accent: "#eab308", accent2: "#fde68a",
    text: "#fafaf9", muted: "rgba(250,250,249,0.65)", panel: "#1c1917",
    highlightBg: "#eab308", highlightText: "#171412",
    font: "courier", bodyFont: "courier", upper: true,
    subBox: "typewriter", tone: "dokumenter",
    music: { bpm: 96, root: 45, scale: "minor", prog: [0, 0, 5, 4], pad: 0.4, arp: null, bass: "eighths", kick: "half", hat: "tick" }
  },
  futuristik: {
    decor: "grid",
    label: "Futuristik & Sci-Fi",
    bg: ["#020617", "#083344"], accent: "#22d3ee", accent2: "#a78bfa",
    text: "#ecfeff", muted: "rgba(207,250,254,0.65)", panel: "#020617",
    highlightBg: "#22d3ee", highlightText: "#020617",
    font: "grotesk", bodyFont: "grotesk", upper: true,
    subBox: "cyber", tone: "futuristik",
    music: { bpm: 118, root: 50, scale: "minor", prog: [0, 3, 4, 6], pad: 0.35, arp: { rate: 4, level: 0.17, type: "sawtooth" }, bass: "eighths", kick: "four", hat: "offbeat" }
  },
  nostalgia: {
    decor: "dots",
    label: "Nostalgia & Retro",
    bg: ["#431407", "#9a3412"], accent: "#fdba74", accent2: "#fed7aa",
    text: "#ffedd5", muted: "rgba(255,237,213,0.7)", panel: "#2a0e05",
    highlightBg: "#fed7aa", highlightText: "#431407",
    font: "dmserif", bodyFont: "lora", upper: false,
    subBox: "retro", tone: "nostalgia",
    music: { bpm: 82, root: 55, scale: "major", prog: [0, 5, 3, 4], pad: 0.5, arp: { rate: 2, level: 0.14, type: "triangle" }, bass: "quarters", kick: "lofi", hat: "offbeat" }
  },
  motivasi: {
    decor: "rings",
    label: "Motivasi & Bold",
    bg: ["#0f172a", "#1d4ed8"], accent: "#facc15", accent2: "#fde047",
    text: "#ffffff", muted: "rgba(255,255,255,0.75)", panel: "#0b1120",
    highlightBg: "#facc15", highlightText: "#0f172a",
    font: "archivo", bodyFont: "montserrat", upper: true,
    subBox: "slam", tone: "motivasi",
    music: { bpm: 104, root: 52, scale: "major", prog: [5, 3, 0, 4], pad: 0.6, arp: { rate: 2, level: 0.14, type: "triangle" }, bass: "eighths", kick: "four", hat: "none" }
  },
  storytelling: {
    decor: "blobs",
    label: "Storytelling Hangat",
    bg: ["#1e1b4b", "#5b21b6"], accent: "#fda4af", accent2: "#fecdd3",
    text: "#fff1f2", muted: "rgba(255,241,242,0.7)", panel: "#1e1b4b",
    highlightBg: "#fda4af", highlightText: "#1e1b4b",
    font: "lora", bodyFont: "lora", upper: false,
    subBox: "glow", tone: "storytelling",
    music: { bpm: 88, root: 57, scale: "major", prog: [0, 4, 5, 3], pad: 0.4, arp: { rate: 2, level: 0.2, type: "triangle" }, bass: "whole", kick: "none", hat: "none" }
  }
};

/* ------------------------------------------------------------------ */
/* Skill = cara video bergerak (layout, transisi, animasi teks, media). */
/* Format yang sama dipakai untuk skill dari GitHub (motionforge-skills.json). */
/* ------------------------------------------------------------------ */

const SKILL_LAYOUTS = ["kinetic", "explainer", "showcase", "story", "hud", "editorial", "quote"];
const SKILL_TRANSITIONS = ["fade", "slide", "zoom", "wipe", "glitch", "whip", "iris", "flash", "none"];
const SKILL_TEXT_ANIMS = ["rise", "pop", "slide", "fade", "typewriter", "slam", "blur"];
const SKILL_MEDIA_MOTIONS = ["kenburns", "pan", "static", "float", "parallax"];
const SKILL_SFX = ["whoosh", "click", "boom", "none"];
const SKILL_DECOR = ["theme", "none", "grid", "dots", "rings", "lines", "blobs", "bursts"];
const SKILL_CAPTIONS = ["theme", "box", "underline", "outline", "glow", "comic", "slam", "typewriter", "cyber", "retro"];
const SCENE_TYPES = {
  hook: { label: "Hook pembuka", color: "#f43f5e" },
  point: { label: "Poin", color: "#3b82f6" },
  stat: { label: "Angka / statistik", color: "#f59e0b" },
  list: { label: "Daftar", color: "#10b981" },
  quote: { label: "Kutipan", color: "#a855f7" },
  media: { label: "Foto penuh", color: "#06b6d4" },
  cta: { label: "Penutup / ajakan", color: "#ec4899" }
};

const BUILTIN_SKILLS = [
  {
    id: "pro-kinetic", name: "Kinetic Pro", author: "MotionForge Pro", source: "builtin",
    description: "Judul raksasa muncul dari balik garis (mask reveal), transisi punch-zoom, caption pop per kata.",
    layout: "kinetic", transition: "zoom", transitionDuration: 0.4, textAnimation: "rise",
    mediaMotion: "parallax", overlay: 0.6, wordsPerPhrase: 3, showSubtitles: true, sfx: "whoosh", energy: 0.8
  },
  {
    id: "pro-explainer", name: "Explainer Bernomor", author: "MotionForge Pro", source: "builtin",
    description: "Nomor besar bergaris, kartu foto melayang, transisi slide. Cocok untuk tips & edukasi.",
    layout: "explainer", transition: "slide", transitionDuration: 0.45, textAnimation: "rise",
    mediaMotion: "kenburns", overlay: 0.2, wordsPerPhrase: 4, showSubtitles: true, sfx: "click", energy: 0.55
  },
  {
    id: "pro-cinema", name: "Sinema Dokumenter", author: "MotionForge Pro", source: "builtin",
    description: "Foto layar penuh, lower-third elegan, letterbox, grain, transisi fade panjang.",
    layout: "story", transition: "fade", transitionDuration: 0.9, textAnimation: "blur",
    mediaMotion: "kenburns", overlay: 0.35, wordsPerPhrase: 5, showSubtitles: true, letterbox: true, grain: true, sfx: "boom", energy: 0.25
  },
  {
    id: "pro-hype", name: "Hype Shorts", author: "MotionForge Pro", source: "builtin",
    description: "Cepat & padat: whip-pan, kata menghentak, guncangan kamera kecil di setiap beat.",
    layout: "kinetic", transition: "whip", transitionDuration: 0.3, textAnimation: "slam",
    mediaMotion: "parallax", overlay: 0.55, wordsPerPhrase: 2, showSubtitles: true, sfx: "whoosh", energy: 1, captionStyle: "slam"
  },
  {
    id: "pro-product", name: "Product Showcase", author: "MotionForge Pro", source: "builtin",
    description: "Gambar di dalam mockup HP/browser dengan chip kata kunci, transisi iris.",
    layout: "showcase", transition: "iris", transitionDuration: 0.5, textAnimation: "pop",
    mediaMotion: "float", overlay: 0.15, wordsPerPhrase: 3, showSubtitles: true, sfx: "click", energy: 0.6
  },
  {
    id: "pro-hud", name: "Tech HUD", author: "MotionForge Pro", source: "builtin",
    description: "Sudut HUD, scanline, data readout, transisi glitch RGB.",
    layout: "hud", transition: "glitch", transitionDuration: 0.35, textAnimation: "typewriter",
    mediaMotion: "pan", overlay: 0.5, wordsPerPhrase: 3, showSubtitles: true, sfx: "click", energy: 0.7, decor: "grid"
  },
  {
    id: "pro-editorial", name: "Editorial Majalah", author: "MotionForge Pro", source: "builtin",
    description: "Layar terbelah: foto + tipografi serif besar, transisi wipe berwarna.",
    layout: "editorial", transition: "wipe", transitionDuration: 0.6, textAnimation: "rise",
    mediaMotion: "kenburns", overlay: 0, wordsPerPhrase: 4, showSubtitles: false, sfx: "whoosh", energy: 0.35
  },
  {
    id: "pro-quote", name: "Renungan Quote", author: "MotionForge Pro", source: "builtin",
    description: "Setiap poin menjadi kutipan yang terungkap per kata, tempo tenang.",
    layout: "quote", transition: "fade", transitionDuration: 0.8, textAnimation: "fade",
    mediaMotion: "kenburns", overlay: 0.65, wordsPerPhrase: 4, showSubtitles: false, sfx: "none", energy: 0.2
  },
  {
    id: "pro-genz-chaos", name: "GEN Z CHAOS ⚡", author: "MotionForge Pro", source: "builtin",
    description: "Gerak super aktif: glitch-cut, whip zoom, burst particles, caption slam dan kamera punch. Untuk Shorts yang menghentak.",
    layout: "kinetic", transition: "glitch", transitionDuration: 0.24, textAnimation: "slam",
    mediaMotion: "parallax", overlay: 0.42, wordsPerPhrase: 2, showSubtitles: true,
    sfx: "boom", energy: 1, decor: "bursts", captionStyle: "slam", textCase: "upper"
  },
  {
    id: "pro-meme-pop", name: "MEME POP 💥", author: "MotionForge Pro", source: "builtin",
    description: "Pop-in elastis, zoom punch, elemen komik dan aksen ledakan pada poin penting. Lebih playful dan ekspresif.",
    layout: "explainer", transition: "flash", transitionDuration: 0.28, textAnimation: "pop",
    mediaMotion: "float", overlay: 0.18, wordsPerPhrase: 2, showSubtitles: true,
    sfx: "click", energy: 0.95, decor: "bursts", captionStyle: "comic"
  },
  {
    id: "pro-glitchcore", name: "GLITCHCORE DIGITAL", author: "MotionForge Pro", source: "builtin",
    description: "RGB split, scanline, data burst, glitch transition dan gerak kamera cepat untuk tema teknologi/gaming.",
    layout: "hud", transition: "glitch", transitionDuration: 0.32, textAnimation: "typewriter",
    mediaMotion: "pan", overlay: 0.38, wordsPerPhrase: 2, showSubtitles: true,
    sfx: "whoosh", energy: 0.92, decor: "grid", captionStyle: "cyber", textCase: "upper"
  },
  {
    id: "pro-speed-ramp", name: "SPEED RAMP CUT", author: "MotionForge Pro", source: "builtin",
    description: "Tempo potongan cepat, slide-whip, zoom berlapis, parallax dan teks pendek yang masuk bertubi-tubi.",
    layout: "kinetic", transition: "whip", transitionDuration: 0.22, textAnimation: "slam",
    mediaMotion: "parallax", overlay: 0.28, wordsPerPhrase: 2, showSubtitles: true,
    sfx: "whoosh", energy: 0.98, decor: "rings", captionStyle: "outline"
  }
];

/* ------------------------------------------------------------------ */
/* Template script (dipakai jika tidak ada Gemini & tidak ada Wikipedia) */
/* Setiap baris: [teks, petunjuk visual EN untuk pencarian gambar]      */
/* {S} = subjek topik                                                   */
/* ------------------------------------------------------------------ */

const SCRIPT_TEMPLATES = {
  serius: [
    ["Apa yang sebenarnya perlu kamu tahu tentang {S}?", ""],
    ["Banyak orang membicarakan {S}, tapi jarang yang memahami dasarnya.", "people discussion", "Jarang Dipahami"],
    ["Pertama, pahami gambaran besarnya dan kenapa hal ini penting.", "overview", "Gambaran Besar"],
    ["Kedua, perhatikan faktor kecil yang paling besar pengaruhnya.", "detail closeup", "Faktor Kunci"],
    ["Ketiga, terapkan sedikit demi sedikit, lalu ukur hasilnya.", "notebook planning", "Terapkan & Ukur"],
    ["Simpan video ini, dan mulai terapkan hari ini.", "sunrise", "Mulai Hari Ini"]
  ],
  komedi: [
    ["Jujur deh, siapa yang pernah gagal total soal {S}?", "funny"],
    ["Niatnya sudah bulat, eksekusinya... ya begitulah.", "lazy cat", "Niat vs Eksekusi"],
    ["Ternyata masalahnya bukan kamu, tapi caranya yang keliru.", "confused", "Salah Cara"],
    ["Coba trik sederhana ini: mulai dari langkah paling kecil.", "small step", "Langkah Kecil"],
    ["Kalau berhasil, traktir aku kopi. Kalau gagal, ulangi lagi!", "coffee", "Traktir Kopi"],
    ["Bagikan ke teman yang paling butuh video ini!", "friends laughing", "Bagikan!"]
  ],
  sinematik: [
    ["Semua berawal dari satu pertanyaan tentang {S}.", ""],
    ["Di balik setiap perubahan besar, ada keputusan kecil yang sunyi.", "silhouette", "Keputusan Kecil"],
    ["Waktu berjalan, dan keputusan itu perlahan membentuk arah.", "road", "Membentuk Arah"],
    ["Hingga suatu hari, hasilnya tak lagi bisa diabaikan.", "light", "Tak Terabaikan"],
    ["Hari ini, babak berikutnya dimulai dari kamu.", "horizon", "Babak Baru"]
  ],
  energik: [
    ["Siap naik level soal {S}? Gas!", ""],
    ["Langkah satu: tentukan target yang jelas dan terukur!", "target", "Target Jelas"],
    ["Langkah dua: eksekusi tanpa menunggu sempurna!", "running", "Langsung Eksekusi"],
    ["Langkah tiga: ulangi setiap hari sampai jadi kebiasaan!", "training", "Jadi Kebiasaan"],
    ["Mulai sekarang juga, jangan tunggu besok!", "celebration", "Mulai Sekarang!"]
  ],
  minimalis: [
    ["{S}.", ""],
    ["Sederhanakan. Fokus pada satu hal.", "minimal desk", "Satu Fokus"],
    ["Lakukan dengan tenang, setiap hari.", "calm", "Tenang & Rutin"],
    ["Sedikit, tapi berarti.", "plant", "Sedikit, Berarti"]
  ],
  dokumenter: [
    ["Kami menelusuri fakta di balik {S}.", ""],
    ["Data yang terkumpul menunjukkan pola yang jarang dibahas.", "documents", "Pola Tersembunyi"],
    ["Sejumlah sumber menyebut faktor utamanya sering diabaikan.", "interview", "Faktor Terabaikan"],
    ["Temuan ini mengubah cara kita memandang masalahnya.", "archive", "Cara Pandang Baru"],
    ["Pertanyaannya kini: apa langkah kita selanjutnya?", "city night", "Langkah Berikutnya"]
  ],
  futuristik: [
    ["Masa depan akan banyak ditentukan oleh {S}.", ""],
    ["Teknologi dan kebiasaan baru bergerak lebih cepat dari dugaan.", "technology", "Bergerak Cepat"],
    ["Setiap data kecil adalah sinyal menuju hari esok.", "data", "Sinyal Masa Depan"],
    ["Yang siap beradaptasi akan memimpin perubahan.", "future city", "Adaptasi = Memimpin"],
    ["Inisialisasi langkah pertamamu hari ini.", "launch", "Mulai Hari Ini"]
  ],
  nostalgia: [
    ["Ingat masa ketika {S} terasa begitu sederhana?", ""],
    ["Dulu, setiap langkah kecil selalu punya cerita.", "vintage photo", "Setiap Cerita"],
    ["Kita belajar pelan-pelan, tanpa terburu-buru.", "old street", "Pelan-Pelan"],
    ["Mungkin jawabannya memang ada di cara lama itu.", "retro", "Cara Lama"],
    ["Yuk, hidupkan lagi kebiasaan baik yang dulu.", "family", "Hidupkan Lagi"]
  ],
  motivasi: [
    ["{S} bukan soal bakat. Ini soal keputusan.", ""],
    ["Setiap hari kamu memilih: menyerah atau bertumbuh.", "climbing", "Menyerah / Tumbuh"],
    ["Disiplin kecil hari ini adalah kemenangan besar nanti.", "athlete", "Disiplin Kecil"],
    ["Saat lelah, ingat kenapa kamu memulai.", "mountain summit", "Ingat Alasanmu"],
    ["Bangkit, bergerak, dan buktikan sekarang!", "victory", "Buktikan!"]
  ],
  storytelling: [
    ["Ada seseorang yang dulu ragu tentang {S}.", ""],
    ["Ia memulai pelan, satu langkah setiap pagi.", "morning walk", "Satu Langkah"],
    ["Ada hari yang berat, ada hari yang membahagiakan.", "rain window", "Naik & Turun"],
    ["Tanpa terasa, hari-hari kecil itu mengubah segalanya.", "sunlight", "Hari-Hari Kecil"],
    ["Dan mungkin, cerita berikutnya adalah milikmu.", "path", "Ceritamu Berikutnya"]
  ]
};

const STYLE_CTA = {
  serius: "Simpan video ini dan bagikan ke yang membutuhkan.",
  komedi: "Bagikan ke teman yang paling butuh video ini!",
  sinematik: "Dan kisah ini, baru saja dimulai.",
  energik: "Gas sekarang juga, jangan tunggu besok!",
  minimalis: "Sedikit, tapi berarti.",
  dokumenter: "Pertanyaannya kini: apa yang akan kita lakukan?",
  futuristik: "Masa depan sedang dibangun. Ikut di dalamnya.",
  nostalgia: "Terkadang, yang lama justru paling berharga.",
  motivasi: "Bangkit, bergerak, dan buktikan sekarang!",
  storytelling: "Dan mungkin, cerita berikutnya adalah milikmu."
};

const STYLE_HOOK = {
  serius: "Apa yang perlu kamu tahu tentang {S}?",
  komedi: "Ngaku deh, kamu juga penasaran soal {S}, kan?",
  sinematik: "Ini adalah kisah tentang {S}.",
  energik: "Ini fakta seru soal {S}!",
  minimalis: "{S}.",
  dokumenter: "Kami menelusuri {S}.",
  futuristik: "Mengenal {S}, lebih dekat.",
  nostalgia: "Mari mengenang {S}.",
  motivasi: "Pelajaran besar dari {S}.",
  storytelling: "Mari kuceritakan tentang {S}."
};

/* ------------------------------------------------------------------ */
/* Kata umum Indonesia → Inggris (untuk pencarian foto stok)          */
/* ------------------------------------------------------------------ */

const ID_EN = {
  kebiasaan: "habit", pagi: "morning", malam: "night", siang: "noon", sore: "sunset", hari: "day",
  produktivitas: "productivity", produktif: "productive", kerja: "work", bekerja: "working", kantor: "office",
  uang: "money", keuangan: "finance", investasi: "investment", saham: "stock market", tabungan: "savings",
  menabung: "saving money", bisnis: "business", usaha: "business", jualan: "selling", pasar: "market",
  kesehatan: "health", sehat: "healthy", olahraga: "exercise", lari: "running", tidur: "sleep",
  makanan: "food", makan: "eating", minuman: "drink", kopi: "coffee", teh: "tea", nasi: "rice",
  belajar: "study", sekolah: "school", kampus: "university", buku: "book", membaca: "reading", guru: "teacher",
  siswa: "student", mahasiswa: "student", anak: "child", keluarga: "family", ibu: "mother", ayah: "father",
  teman: "friends", cinta: "love", pernikahan: "wedding", rumah: "house", kota: "city", desa: "village",
  laut: "sea", pantai: "beach", gunung: "mountain", hutan: "forest", sungai: "river", danau: "lake",
  hujan: "rain", matahari: "sun", bulan: "moon", bintang: "stars", langit: "sky", awan: "clouds",
  teknologi: "technology", komputer: "computer", internet: "internet", ponsel: "smartphone", hp: "smartphone",
  kecerdasan: "intelligence", buatan: "artificial", robot: "robot", data: "data", aplikasi: "app",
  mobil: "car", motor: "motorcycle", kereta: "train", pesawat: "airplane", jalan: "road", perjalanan: "travel",
  wisata: "tourism", liburan: "holiday", budaya: "culture", sejarah: "history", candi: "temple",
  masjid: "mosque", gereja: "church", agama: "religion", musik: "music", lagu: "song", film: "film",
  seni: "art", lukisan: "painting", foto: "photography", fotografi: "photography", desain: "design",
  hewan: "animal", kucing: "cat", anjing: "dog", burung: "bird", ikan: "fish", bunga: "flower",
  pohon: "tree", tanaman: "plant", pertanian: "agriculture", petani: "farmer", sawah: "rice field",
  lingkungan: "environment", sampah: "waste", polusi: "pollution", iklim: "climate", energi: "energy",
  listrik: "electricity", air: "water", api: "fire", tanah: "soil", bumi: "earth", planet: "planet",
  luar: "outer", angkasa: "space", ilmu: "science", sains: "science", penelitian: "research",
  dokter: "doctor", rumah_sakit: "hospital", obat: "medicine", mental: "mental health", stres: "stress",
  bahagia: "happy", sedih: "sad", marah: "angry", takut: "fear", semangat: "motivation", motivasi: "motivation",
  sukses: "success", gagal: "failure", tujuan: "goal", target: "target", rencana: "planning",
  waktu: "time", jam: "clock", fokus: "focus", disiplin: "discipline", konsistensi: "consistency",
  konsisten: "consistent", rahasia: "secret", harian: "daily", kecil: "small", besar: "big",
  sepak: "football", bola: "ball", bulutangkis: "badminton", pemain: "player", tim: "team",
  politik: "politics", pemerintah: "government", negara: "country", ekonomi: "economy", hukum: "law",
  perang: "war", damai: "peace", sosial: "social", media: "media", berita: "news", jurnalis: "journalist",
  pemasaran: "marketing", konten: "content", kreator: "creator", video: "video", kamera: "camera",
  game: "video game", permainan: "game", masak: "cooking", memasak: "cooking", resep: "recipe", dapur: "kitchen",
  pakaian: "clothing", fashion: "fashion", kecantikan: "beauty", kulit: "skin", rambut: "hair",
  bayi: "baby", remaja: "teenager", orang: "people", manusia: "human", otak: "brain", jantung: "heart",
  pikiran: "mind", meditasi: "meditation", yoga: "yoga", diet: "diet", gizi: "nutrition", sayur: "vegetables",
  buah: "fruit", gula: "sugar", garam: "salt", pedas: "spicy", indonesia: "Indonesia", jakarta: "Jakarta",
  bali: "Bali", jawa: "Java", sumatra: "Sumatra", kalimantan: "Borneo", papua: "Papua"
};

const STOPWORDS_ID = new Set((
  "yang dan di ke dari untuk pada dengan dalam adalah itu ini atau juga tidak bukan akan sudah telah " +
  "bisa dapat harus kita kami kamu anda saya aku dia mereka ia nya lebih sangat paling agar supaya " +
  "karena kenapa mengapa bagaimana apa apakah siapa kapan dimana mana seperti tentang oleh jika kalau " +
  "maka lalu kemudian setiap semua para sebuah suatu satu dua tiga hal cara bagi sebagai hingga sampai " +
  "masih pun saja hanya ada banyak sedikit begitu sebenarnya tapi tetapi namun jadi menjadi mulai " +
  "the a an of to in on for and or is are with how why what"
).split(/\s+/));
