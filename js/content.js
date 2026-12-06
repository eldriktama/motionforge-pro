"use strict";
/* =========================================================================
   MotionForge Pro — content.js
   Gemini-first production pipeline. Stock/Wikipedia fallback is intentionally
   disabled for the default AI workflow so failures stay visible.
   ========================================================================= */

const ApiKeys = {
  KEY: "motionforge_api_keys_v2",
  values: { gemini: "", cloudflareWorker: "", pexels: "", pixabay: "", freesound: "" },
  load() {
    try {
      const d = JSON.parse(localStorage.getItem(this.KEY) || localStorage.getItem("motionforge_api_keys_v1") || "{}");
      this.values.gemini = String(d.gemini || "");
      this.values.cloudflareWorker = String(d.cloudflareWorker || "").trim();
      this.values.pexels = String(d.pexels || d.pexelsKey || "");
      this.values.pixabay = String(d.pixabay || d.pixabayKey || "");
      this.values.freesound = String(d.freesound || d.freesoundKey || "");
    } catch (_) {}
  },
  save() {
    try { localStorage.setItem(this.KEY, JSON.stringify(this.values)); } catch (_) {}
  }
};

async function fetchJsonTimeout(url, options = {}, timeoutMs = 9000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    if (!res.ok) {
      let detail = "";
      try { const body = await res.json(); detail = body?.error?.message || ""; } catch (_) {}
      const err = new Error(detail || `HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/* ------------------------------------------------------------------ */
/* Teks & kata kunci                                                   */
/* ------------------------------------------------------------------ */

const META_WORDS = new Set(["manfaat", "sejarah", "fakta", "tips", "rahasia", "cara", "mengenal", "kisah",
  "alasan", "pentingnya", "panduan", "trik", "tutorial", "fakta-fakta", "seputar", "mengapa", "kenapa"]);

const WEAK_WORDS = new Set(("kurang lebih sebelah terletak sekitar antara merupakan salah sekaligus atas bawah berbentuk " +
  "terdapat sebuah yaitu yakni dimulai baru tersebut masa banyak orang jarang memahami membicarakan dasarnya gambaran " +
  "pertama kedua ketiga perhatikan pahami terapkan simpan mulai hari jujur ternyata coba kalau semua setiap").split(" "));

const TextUtil = {
  words(text) {
    return String(text || "").split(/\s+/).filter(Boolean);
  },

  isQuestion(topic) {
    const t = String(topic || "").trim().toLowerCase();
    return t.endsWith("?") || /^(kenapa|mengapa|bagaimana|apa|apakah|siapa|kapan|di ?mana|berapa)\b/.test(t);
  },

  // "Kenapa kebiasaan kecil pagi hari mengubah produktivitas?" → "kebiasaan kecil pagi hari mengubah produktivitas"
  subject(topic) {
    let s = String(topic || "").trim().replace(/[?!.]+$/, "");
    s = s.replace(/^(kenapa|mengapa|bagaimana|apa itu|apa saja|apakah|apa|siapa|kapan|di ?mana|berapa)\s+/i, "");
    return s.trim() || String(topic || "").trim();
  },

  contentWords(text, { keepMeta = false } = {}) {
    return this.words(String(text || "").replace(/[^\p{L}\p{N}\s-]/gu, " "))
      .filter(w => w.length > 2 && !STOPWORDS_ID.has(w.toLowerCase()) && (keepMeta || !META_WORDS.has(w.toLowerCase())));
  },

  // Kata kunci Inggris (2–3 kata) untuk mencari foto
  keywordsEN(text, maxWords = 3) {
    const out = [];
    for (const w of this.contentWords(text)) {
      const lower = w.toLowerCase();
      let en = ID_EN[lower] || ID_EN[lower.replace(/(nya|lah|kah|an|kan|i)$/, "")];
      if (!en && /^[A-Z]/.test(w)) en = w; // nama diri: Borobudur, Jakarta, dll
      if (!en && /^[a-z]+$/.test(lower) && /(tion|ing|ness|ity|ment|er)$/.test(lower)) en = lower; // sudah bahasa Inggris
      if (en && !out.includes(en)) out.push(en);
      if (out.length >= maxWords) break;
    }
    return out.join(" ");
  },

  // Judul layar singkat: utamakan nama diri (Jawa Tengah, Semarang),
  // jika tidak ada pakai kata inti selain kata "lemah".
  headline(text, maxWords = 3, exclude = "") {
    const skip = new Set(this.words(String(exclude).toLowerCase()));
    const toks = this.words(String(text || "").replace(/[^\p{L}\p{N}\s,.-]/gu, " "));
    const groups = [];
    let cur = [];
    toks.forEach((raw, i) => {
      const w = raw.replace(/[,.]+$/, "");
      const isProper = i > 0 && /^\p{Lu}/u.test(w) && !STOPWORDS_ID.has(w.toLowerCase()) && !skip.has(w.toLowerCase());
      if (isProper) cur.push(w);
      if (!isProper || /[,.]$/.test(raw)) {
        if (cur.length) groups.push(cur.join(" "));
        cur = [];
      }
    });
    if (cur.length) groups.push(cur.join(" "));
    const uniq = [...new Set(groups)];
    if (uniq.length) {
      const out = [];
      for (const g of uniq) {
        if (out.join(" ").split(" ").length + g.split(" ").length > maxWords + 1) break;
        out.push(g);
      }
      if (out.length) return out.join(" · ");
    }
    const words = this.contentWords(text, { keepMeta: true }).filter(w => !WEAK_WORDS.has(w.toLowerCase())).slice(0, maxWords);
    return words.join(" ") || this.words(text).slice(0, maxWords).join(" ");
  },

  // kalimat panjang dipersingkat: ambil bagian awal sampai koma terakhir yang muat
  // (tidak menghasilkan potongan menggantung seperti "Dan 40 km ...")
  splitLong(sentence, maxWords = 22) {
    const s = sentence.trim();
    const words = this.words(s);
    if (words.length <= maxWords) return words.length >= 4 ? [s] : [];
    const parts = s.split(/(?<=[,;])\s+/);
    let cur = "";
    for (const p of parts) {
      const test = cur ? `${cur} ${p}` : p;
      if (this.words(test).length > maxWords) break;
      cur = test;
    }
    if (this.words(cur).length < 6) return [];
    return [cur.replace(/[,;]\s*$/, "").replace(/\s+(dan|serta|atau|yang)$/i, "") + "."];
  }
};

/* ------------------------------------------------------------------ */
/* Script generator                                                    */
/* ------------------------------------------------------------------ */

const ScriptGenerator = {
  sceneCountFor(targetSec) {
    if (!targetSec) return 12;
    return Math.max(6, Math.min(30, Math.round(targetSec / 2.5)));
  },

  async generate(opts) {
    const r = await this.generateRaw(opts);
    r.scenes = SceneTyper.assign(r.scenes, opts.styleKey);
    return r;
  },

  async generateRaw({ topic, styleKey, targetSec }) {
    const sceneCount = this.sceneCountFor(targetSec);
    if (!ApiKeys.values.gemini) {
      throw new Error("Gemini API key belum diisi. Buka tab API, masukkan key, simpan, lalu jalankan Test Gemini.");
    }
    const r = await this.fromGemini(topic, styleKey, sceneCount, targetSec);
    if (!r || r.scenes.length < 3) throw new Error("Gemini mengembalikan storyboard yang tidak lengkap. Coba generate ulang.");
    return r;
  },

  async fromGemini(topic, styleKey, sceneCount, targetSec) {
    const style = STYLE_PRESETS[styleKey] || STYLE_PRESETS.brainrotUniverse;
    const prompt =
      `Kamu penulis naskah video pendek (Reels/Shorts) berbahasa Indonesia.\n` +
      `Topik: "${topic}"\nGaya/nada: ${style.label}\n` +
      `Buat tepat ${sceneCount} scene${targetSec ? ` untuk video sekitar ${Math.round(targetSec)} detik` : ""}.\n` +
      `Aturan: scene 1 adalah hook yang memancing rasa penasaran; scene terakhir ajakan/penutup. ` +
      `Isi harus akurat, spesifik, dan terasa seperti storyteller manusia, bukan daftar poin atau artikel yang dibacakan. ` +
      `Gunakan bahasa lisan natural, variasikan panjang kalimat, bangun rasa penasaran, transisi sebab-akibat, detail konkret, payoff, dan penutup memuaskan. ` +
      `Hindari pembuka klise, pola berulang, jargon, dan CTA memaksa. Tiap narasi sekitar 7–22 kata, mudah diucapkan.\n` +
      `Untuk tiap scene berikan:\n` +
      `- text: narasi (Bahasa Indonesia)\n` +
      `- headline: 2–4 kata kunci tampilan layar (Bahasa Indonesia)\n` +
      `- keywords_en: 2–3 kata bahasa Inggris yang konkret untuk konteks visual\n` +
      `- image_prompt: prompt ilustrasi sinematik dalam bahasa Inggris (35–60 kata), jelaskan subjek, aksi, latar, komposisi, angle kamera, pencahayaan, dan mood; tanpa teks/tulisan\n` +
      `- animation: aksi visual yang bisa dianimasikan (misalnya karakter berjalan, menoleh, menunjuk, membuka pintu, objek jatuh)\n` +
      `- shot: jenis shot kamera (wide, medium, close-up, extreme close-up, over-the-shoulder, insert)\n` +
      `- type: salah satu dari hook, point, stat, list, quote, media, cta. Pakai "stat" jika scene menonjolkan satu angka/fakta numerik, ` +
      `"list" jika berisi 3–4 hal singkat, "quote" untuk kutipan tokoh. Variasikan jenisnya.\n` +
      `- value: (hanya untuk stat) angka yang ditampilkan besar, mis. "2,6 juta" atau "75%"\n` +
      `- items: (hanya untuk list) 3–4 butir, masing-masing maksimal 4 kata\n` +
      `Tandai 1 kata terpenting di headline dengan *bintang*, contoh: "Rahasia *tidur* nyenyak".\n` +
      `Balas HANYA JSON: {"title": string, "scenes": [{"type": string, "text": string, "headline": string, "keywords_en": string, "image_prompt": string, "animation": string, "shot": string, "value": string, "items": [string]}]}`;

    const models = ["gemini-3.5-flash-lite", "gemini-3.8-flash"];
    let lastErr = null;
    for (const model of models) {
      try {
        const data = await fetchJsonTimeout(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(ApiKeys.values.gemini)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { responseMimeType: "application/json", temperature: 0.85 }
            })
          },
          30000
        );
        const raw = data?.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("") || "";
        const json = JSON.parse(raw.replace(/^```(json)?|```$/g, "").trim());
        const scenes = (json.scenes || [])
          .map(s => ({
            text: String(s.text || "").replace(/\s+/g, " ").trim().slice(0, 240),
            headline: String(s.headline || "").trim().slice(0, 44),
            keywords: String(s.keywords_en || s.keywords || "").trim().slice(0, 60),
            imagePrompt: String(s.image_prompt || "").trim().slice(0, 900),
            animation: String(s.animation || "").trim().slice(0, 180),
            shot: String(s.shot || "").trim().slice(0, 80),
            type: String(s.type || "").toLowerCase(),
            source: "gemini",
            valueText: String(s.value || "").slice(0, 24),
            items: Array.isArray(s.items) ? s.items.map(x => String(x).trim().slice(0, 40)).filter(Boolean).slice(0, 5) : []
          }))
          .filter(s => s.text);
        return { source: "gemini", label: `Gemini (${model})`, scenes, topicKeywords: scenes[0]?.keywords || "" };
      } catch (err) {
        lastErr = err;
        if (err.status === 401 || err.status === 403) break; // key/permission failure
      }
    }
    throw lastErr || new Error("gagal");
  },

  fromTemplate(topic, styleKey) {
    const subject = TextUtil.subject(topic);
    const subjDisplay = subject.charAt(0).toUpperCase() + subject.slice(1);
    const topicKeywords = TextUtil.keywordsEN(subject) || "";
    const templateTone = (STYLE_PRESETS[styleKey] && STYLE_PRESETS[styleKey].tone) || styleKey;
    const template = SCRIPT_TEMPLATES[templateTone] || SCRIPT_TEMPLATES.serius;

    const scenes = template.map(([line, hint, fixedHead], i) => {
      let text = line.replace("{S}", i === 0 || line.startsWith("{S}") ? subjDisplay : subject.toLowerCase());
      if (i === 0 && TextUtil.isQuestion(topic)) text = topic.trim();
      const kw = i === 0 ? topicKeywords : [hint, topicKeywords.split(" ")[0]].filter(Boolean).join(" ");
      return { text, headline: i === 0 ? TextUtil.headline(subject, 4) : (fixedHead || TextUtil.headline(text)), keywords: kw || hint };
    });
    return { source: "template", label: "Template gaya (umum)", scenes, topicKeywords };
  }
};




/* ------------------------------------------------------------------ */
/* Deep Research + storyboard pipeline (Gemini Google Search grounding) */
/* ------------------------------------------------------------------ */
const VerifiedResearchEngine = {
  async groundedSearch(prompt, timeoutMs = 30000) {
    const models = ["gemini-3.5-flash-lite", "gemini-3.8-flash"];
    let lastErr = null;
    for (const model of models) {
      try {
        const data = await fetchJsonTimeout(
          "https://generativelanguage.googleapis.com/v1beta/models/" + model +
          ":generateContent?key=" + encodeURIComponent(ApiKeys.values.gemini),
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              tools: [{ googleSearch: {} }],
              generationConfig: { temperature: 0.2, maxOutputTokens: 6000 }
            })
          },
          timeoutMs
        );
        const candidate = data?.candidates?.[0];
        const text = candidate?.content?.parts?.map(p => p.text || "").join("\n").trim();
        if (!text) throw new Error("Gemini tidak mengembalikan teks riset.");
        const chunks = candidate?.groundingMetadata?.groundingChunks || [];
        const sources = chunks
          .map(x => x?.web)
          .filter(x => x?.uri && /^https?:\/\//i.test(x.uri))
          .map(x => ({ title: x.title || x.uri, url: x.uri }));
        return {
          text,
          sources: [...new Map(sources.map(x => [x.url, x])).values()],
          model,
          grounded: Boolean(candidate?.groundingMetadata && sources.length)
        };
      } catch (err) {
        lastErr = err;
        if ([400, 401, 403].includes(err.status)) break;
      }
    }
    throw lastErr || new Error("Pencarian sumber gagal dijalankan.");
  },

  async run(topic, onProgress = () => {}) {
    if (!ApiKeys.values.gemini) {
      throw new Error("Gemini API key belum diisi. Buka tab API lalu simpan key.");
    }
    const cleanTopic = String(topic || "").trim();
    if (!cleanTopic) throw new Error("Topik riset masih kosong.");

    onProgress("⏳ Tahap 1/2 · mencari sumber dan menyusun daftar klaim...");
    const discoveryPrompt = [
      "Lakukan penelusuran web berbasis sumber untuk topik: " + JSON.stringify(cleanTopic) + ".",
      "Jawab dalam Bahasa Indonesia. Targetnya bahan video edukatif 60–90 detik.",
      "Prioritaskan sumber primer, situs pemerintah/lembaga resmi, publikasi ilmiah, dokumen asli, lalu media kredibel.",
      "Susun: ringkasan konteks; 6–10 klaim faktual bernomor; tanggal dan angka dengan satuan; tokoh/tempat/istilah; sebab-akibat; perbedaan versi; hal yang belum diketahui.",
      "Untuk setiap klaim, tulis apa yang diketahui dan batas kepastiannya. Jangan menebak atau mengisi celah informasi.",
      "Cantumkan judul dan URL sumber yang benar-benar ditemukan melalui pencarian. Jangan membuat URL, kutipan, angka, tanggal, atau nama sumber.",
      "Bedakan fakta, interpretasi, dan dugaan. Jika bukti tidak ditemukan, tulis TIDAK DITEMUKAN.",
      "Jangan menyatakan suatu klaim terverifikasi hanya karena muncul di satu halaman.",
      "Akhiri dengan bagian DAFTAR KLAIM UNTUK PEMERIKSAAN SILANG yang merangkum maksimal 8 klaim spesifik."
    ].join("\n");
    const discovery = await this.groundedSearch(discoveryPrompt, 30000);
    if (!discovery.sources.length) {
      throw new Error("Google Search tidak mengembalikan sumber yang dapat ditautkan. Riset dihentikan agar tidak menyajikan jawaban tanpa sumber.");
    }

    onProgress("⏳ Tahap 2/2 · memeriksa ulang klaim dengan pencarian terpisah...");
    const verificationPrompt = [
      "Lakukan PEMERIKSAAN SILANG WEB secara independen untuk topik: " + JSON.stringify(cleanTopic) + ".",
      "Jangan menganggap daftar di bawah benar. Cari sumber web lagi untuk setiap klaim, utamakan sumber primer dan sumber independen.",
      "Untuk setiap klaim, beri salah satu status: DIDUKUNG LEBIH DARI SATU SUMBER INDEPENDEN, DIDUKUNG SATU SUMBER, BERTENTANGAN, atau TIDAK DITEMUKAN.",
      "Jelaskan secara singkat bukti yang mendukung/menyangkal, serta tanggal, angka, dan konteks yang perlu diperhatikan.",
      "Jangan menghitung dua halaman yang menyalin siaran pers atau artikel yang sama sebagai sumber independen.",
      "Sertakan judul dan URL yang benar-benar ditemukan dalam pencarian ini. Jangan membuat URL atau menyatakan sudah memeriksa halaman yang tidak ditemukan.",
      "Jika hasil pencarian tidak cukup untuk memastikan klaim, nyatakan belum terverifikasi. Jangan memaksakan kesimpulan.",
      "KLAIM DARI TAHAP AWAL:\n" + discovery.text.slice(0, 12000)
    ].join("\n");
    const verification = await this.groundedSearch(verificationPrompt, 30000);
    if (!verification.sources.length) {
      throw new Error("Pemeriksaan silang tidak menghasilkan sumber web. Hasil awal tidak diteruskan ke storyboard agar fakta yang belum diperiksa tidak dianggap aman.");
    }

    const merged = new Map();
    for (const src of discovery.sources) {
      merged.set(src.url, { ...src, stages: ["Penelusuran awal"] });
    }
    for (const src of verification.sources) {
      const old = merged.get(src.url);
      if (old) old.stages.push("Pemeriksaan silang");
      else merged.set(src.url, { ...src, stages: ["Pemeriksaan silang"] });
    }
    const sources = [...merged.values()];
    const text = [
      "HASIL PENELUSURAN AWAL",
      discovery.text,
      "",
      "HASIL PEMERIKSAAN SILANG",
      verification.text,
      "",
      "CATATAN KEAKURATAN",
      "Pemeriksaan silang menggunakan pencarian web terpisah. Status dukungan di atas adalah hasil penilaian model atas sumber yang ditemukan, bukan jaminan kebenaran mutlak. Klaim yang hanya didukung satu sumber, bertentangan, atau tidak ditemukan harus diperiksa manusia sebelum dipublikasikan."
    ].join("\n");

    return {
      text,
      discoveryText: discovery.text,
      verificationText: verification.text,
      sources,
      model: discovery.model === verification.model
        ? discovery.model
        : discovery.model + " + " + verification.model,
      searched: true,
      verificationStatus: "cross_checked"
    };
  }
};

// Alias kompatibilitas untuk pemanggil lama.
const DeepResearchEngine = VerifiedResearchEngine;

const StoryboardDirector = {
  async generate(topic, research, styleKey, targetSec) {
    if (!ApiKeys.values.gemini) throw new Error("Gemini API key belum diisi.");
    const style = STYLE_PRESETS[styleKey] || STYLE_PRESETS.brainrotUniverse;
    const count = Math.max(6, Math.min(24, Math.round((targetSec || 60) / 3)));
    const prompt = `Bertindak sebagai sutradara storyboard video pendek. Topik: ${topic}. Gaya narasi: ${style.label}. Durasi target: ${targetSec || 60} detik. Buat ${count} scene dengan alur hook, konteks, konflik/pertanyaan, penjelasan, payoff, penutup. Gunakan riset berikut sebagai sumber fakta; jangan menambahkan fakta di luar riset. Riset:\n${research.slice(0,18000)}\nBalas JSON valid saja: {"title":"...","scenes":[{"beat":"fungsi dramatik scene","visual":"aksi yang terlihat secara konkret, bukan kata sifat","character_action":"aksi karakter 2D yang bisa dianimasikan","environment":"gerakan/aksi lingkungan","camera":"arah kamera","fx":"efek visual spesifik","sfx":"jenis suara aksi","narration":"narasi Bahasa Indonesia 7-20 kata","headline":"maksimal 4 kata relevan dengan narasi","keywords_en":"2-4 kata visual bahasa Inggris","image_prompt":"prompt referensi art direction tanpa teks"}]}. Setiap scene wajib punya aksi fisik berbeda. Hindari karakter diam, slide presentasi, dekorasi acak, dan tulisan yang tidak berhubungan.`;
    const models=["gemini-3.5-flash-lite","gemini-3.8-flash"]; let lastErr;
    for (const model of models) {
      try {
        const data=await fetchJsonTimeout(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(ApiKeys.values.gemini)}`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{responseMimeType:"application/json",temperature:0.65}})},45000);
        const raw=data?.candidates?.[0]?.content?.parts?.map(p=>p.text||"").join("")||"";
        const obj=JSON.parse(raw.replace(/^```(?:json)?|```$/g,"").trim());
        if (!Array.isArray(obj.scenes)||obj.scenes.length<4) throw new Error("Storyboard yang dikembalikan terlalu pendek.");
        return {title:obj.title||topic,scenes:obj.scenes.slice(0,30),model};
      } catch(err){lastErr=err;if([400,401,403].includes(err.status))break;}
    }
    throw lastErr||new Error("Gagal membuat storyboard.");
  }
};


/* ------------------------------------------------------------------ */
/* SceneTyper: menentukan jenis tiap scene (hook/point/stat/list/…)    */
/* ------------------------------------------------------------------ */
const SceneTyper = {
  UNIT_RE: "(%|persen|juta|ribu|miliar|triliun|tahun|abad|km|kilometer|meter|m²|m|kg|ton|jam|menit|detik|hari|orang|jiwa|kali|spesies|pulau|bahasa|unit|relief|stupa|candi)",

  parseNumber(str) {
    let s = String(str).trim();
    if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, "").replace(",", ".");
    else if (/^\d+,\d+$/.test(s)) s = s.replace(",", ".");
    else if (/^\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g, "");
    const n = Number(s);
    if (!Number.isFinite(n)) return null;
    const dec = (s.split(".")[1] || "").length;
    return { num: n, decimals: Math.min(2, dec) };
  },

  // Cari angka paling "menarik" di teks → {num, decimals, prefix, suffix, isYear, raw}
  findStat(text) {
    const re = new RegExp(`(Rp\\s?)?(\\d[\\d.,]*\\d|\\d)\\s*${this.UNIT_RE}?(?![\\p{L}])`, "giu");
    let best = null;
    for (const m of String(text).matchAll(re)) {
      const p = this.parseNumber(m[2]);
      if (!p) continue;
      const unit = (m[3] || "").toLowerCase();
      const isYear = !unit && p.decimals === 0 && p.num >= 1000 && p.num <= 2100 && !/[.,]/.test(m[2]);
      let score = unit ? 3 : 0;
      if (isYear) score = 1.5;
      if (m[1]) score = 4;
      if (p.num >= 10) score += 1;
      if (!unit && !isYear && p.num < 10) score -= 2;
      if (!unit && !isYear && p.num >= 50) score += 1.5;
      if (!best || score > best.score) {
        const suffix = unit ? (unit === "%" ? "%" : unit === "persen" ? "%" : ` ${unit}`) : "";
        // frasa benda setelah angka → label (mis. "2.672 panel relief" → "panel relief")
        const after = String(text).slice(m.index + m[0].length).split(/[,.;:!?]|\s(?:dan|serta|yang|di|pada|ke|dari|untuk)\s/i)[0];
        const label = after.split(/\s+/).filter(Boolean).filter(w => !/^\d/.test(w)).slice(0, 3).join(" ");
        best = { score, num: p.num, decimals: p.decimals, prefix: m[1] ? "Rp " : "", suffix, isYear, raw: m[0].trim(), label, index: m.index };
      }
    }
    return best && best.score >= 1.5 ? best : null;
  },

  listLead(text) {
    const m = String(text).match(/^(.{3,70}?)(?::|\s(?:terdiri atas|terdiri dari|meliputi|yaitu|yakni|antara lain|adalah)\s)/i);
    return m ? m[1].replace(/\s+(ini|itu|tersebut)$/i, "").trim() : "";
  },

  splitList(text) {
    let body = String(text).replace(/[.!?]+$/, "");
    const lead = body.match(/^(.{0,70}?)(?::|\s(?:terdiri atas|terdiri dari|meliputi|yaitu|yakni|antara lain|adalah)\s)/i);
    if (lead) body = body.slice(lead[0].length);
    const parts = body.split(/,\s*|;\s*|\s+dan\s+|\s+serta\s+/i).map(x => x.trim()).filter(Boolean);
    if (parts.length < 3 || parts.length > 5) return null;
    if (parts.some(x => TextUtil.words(x).length > 6)) return null;
    return parts.map(x => x.replace(/^(dan|serta|atau)\s+/i, "")).map(x => x.charAt(0).toUpperCase() + x.slice(1));
  },

  // Tandai kata kunci headline dengan *…* jika belum ada
  emphasize(headline, text) {
    const h = String(headline || "").trim();
    if (!h || h.includes("*")) return h;
    const words = h.split(/\s+/);
    if (words.length === 1) return h;
    let bestI = -1, bestScore = -1;
    words.forEach((w, i) => {
      const clean = w.replace(/[^\p{L}\p{N}-]/gu, "").toLowerCase();
      if (!clean || STOPWORDS_ID.has(clean) || w === "·") return;
      let sc = clean.length;
      if (/^\p{Lu}/u.test(w)) sc += 3;
      if (/\d/.test(w)) sc += 5;
      if (sc > bestScore) { bestScore = sc; bestI = i; }
    });
    if (bestI < 0) return h;
    words[bestI] = `*${words[bestI]}*`;
    return words.join(" ");
  },

  assign(scenes, styleKey) {
    const n = scenes.length;
    let lastType = "";
    let bodyIdx = 0;
    return scenes.map((sc, i) => {
      const out = { ...sc };
      let type = SCENE_TYPES[sc.type] ? sc.type : "";
      if (i === 0) type = "hook";
      else if (i === n - 1 && n > 2) type = "cta";
      if (!type) {
        const st = this.findStat(sc.text);
        const list = this.splitList(sc.text);
        if (/[“"].{12,}[”"]/.test(sc.text)) type = "quote";
        else if (list && lastType !== "list") type = "list";
        else if (st && lastType !== "stat") type = "stat";
        else type = bodyIdx % 3 === 2 ? "media" : "point";
      }
      if (type !== "hook" && type !== "cta") bodyIdx++;
      out.type = type;
      if (type === "stat") {
        const st = (sc.valueText && this.findStat(sc.valueText.match(/\d/) ? sc.valueText : sc.text)) || this.findStat(sc.text);
        if (st) {
          out.stat = { num: st.num, decimals: st.decimals, prefix: st.prefix, suffix: st.suffix, isYear: st.isYear };
          if (sc.source !== "gemini" || !sc.headline) {
            if (!st.suffix.trim() && st.label) {
              out.headline = st.label.charAt(0).toUpperCase() + st.label.slice(1);
            } else {
              const rest = sc.text.replace(st.raw, " ").replace(/\s+/g, " ");
              out.headline = TextUtil.headline(rest, 3);
            }
          }
        } else out.type = "point";
      }
      if (out.type === "list") {
        out.items = (sc.items && sc.items.length >= 2) ? sc.items : (this.splitList(sc.text) || []);
        if (out.items.length < 2) out.type = "point";
        else if (sc.source !== "gemini") {
          const lead = this.listLead(sc.text);
          if (lead) out.headline = TextUtil.headline(lead, 4) || lead;
        }
      }
      if (out.type === "cta" && TextUtil.words(sc.text).length <= 7 && sc.source !== "gemini") {
        out.headline = sc.text.replace(/^(dan|lalu)\s+/i, "").replace(/[.!]+$/, "");
        out.headline = out.headline.charAt(0).toUpperCase() + out.headline.slice(1);
      }
      out.headline = this.emphasize(out.headline || TextUtil.headline(sc.text, 3), sc.text);
      lastType = out.type;
      delete out.valueText;
      return out;
    });
  }
};

/* ------------------------------------------------------------------ */
/* Pencarian & generate media per scene                                */
/* ------------------------------------------------------------------ */

const MediaSearch = {
  cache: new Map(),

  stripHtml(s) {
    const div = document.createElement("div");
    div.innerHTML = String(s || "");
    return (div.textContent || "").replace(/\s+/g, " ").trim().slice(0, 80);
  },

  async cloudflareImage(prompt, orientation, referenceImage = "") {
    const endpoint = String(ApiKeys.values.cloudflareWorker || "").trim().replace(/\/+$/, "");
    if (!endpoint) throw new Error("URL Cloudflare Worker belum diisi. Buka tab API dan masukkan URL Worker terlebih dahulu.");
    const aspectRatio = orientation === "portrait" ? "9:16" : orientation === "landscape" ? "16:9" : "1:1";
    const visualPrompt = `Create a polished cinematic 2D animated illustration, ${aspectRatio} composition. ${prompt}. Premium hand-crafted 2D animation, expressive illustrated shapes, layered foreground and background, strong readable silhouettes, cohesive color palette, cinematic lighting, subtle paper texture. No photorealism, no 3D render, no text, no lettering, no watermark.`;
    // FLUX Schnell does not accept an image-reference input. Keep the character description in the prompt instead.
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept": "image/png" },
      body: JSON.stringify({ prompt: visualPrompt, aspect_ratio: aspectRatio })
    });
    if (!response.ok) {
      let detail = "";
      try { const body = await response.json(); detail = body?.error || body?.message || body?.detail || ""; } catch (_) {
        try { detail = (await response.text()).slice(0, 300); } catch (_) {}
      }
      const err = new Error(detail || `Cloudflare Worker HTTP ${response.status}`);
      err.status = response.status;
      throw err;
    }
    const blob = await response.blob();
    if (!blob.type.startsWith("image/")) throw new Error("Worker tidak mengembalikan file gambar. Periksa konfigurasi Worker.");
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error("Gagal membaca hasil gambar dari Worker."));
      reader.readAsDataURL(blob);
    });
    return [{ type: "image", url: dataUrl, thumb: dataUrl, source: "Cloudflare FLUX Schnell",
      credit: "Generated by Cloudflare Workers AI · FLUX.1 Schnell", title: prompt }];
  },

  async pexelsPhotos(query, orientation) {
    if (!ApiKeys.values.pexels) return [];
    const data = await fetchJsonTimeout(
      `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=6&orientation=${orientation}`,
      { headers: { Authorization: ApiKeys.values.pexels } }
    );
    return (data.photos || []).map(p => ({
      type: "image",
      url: p.src?.large2x || p.src?.large,
      thumb: p.src?.small || p.src?.tiny,
      source: "Pexels",
      pageUrl: p.url,
      credit: `${p.photographer || "Pexels"} · Pexels License`,
      title: p.alt || query
    }));
  },

  async pexelsVideos(query, orientation) {
    if (!ApiKeys.values.pexels) return [];
    const data = await fetchJsonTimeout(
      `https://api.pexels.com/videos/search?query=${encodeURIComponent(query)}&per_page=4&orientation=${orientation}`,
      { headers: { Authorization: ApiKeys.values.pexels } }
    );
    return (data.videos || []).map(v => {
      const files = (v.video_files || []).filter(f => f.link && f.file_type === "video/mp4");
      const best = files.filter(f => (f.width || 0) <= 1920).sort((a, b) => (b.width || 0) - (a.width || 0))[0] || files[0];
      return best ? {
        type: "video",
        url: best.link,
        thumb: v.image,
        source: "Pexels Video",
        pageUrl: v.url,
        credit: `${v.user?.name || "Pexels"} · Pexels License`,
        title: query
      } : null;
    }).filter(Boolean);
  },

  async pixabay(query, orientation) {
    if (!ApiKeys.values.pixabay) return [];
    const data = await fetchJsonTimeout(
      `https://pixabay.com/api/?key=${encodeURIComponent(ApiKeys.values.pixabay)}&q=${encodeURIComponent(query)}` +
      `&image_type=photo&per_page=6&safesearch=true&orientation=${orientation === "portrait" ? "vertical" : "horizontal"}`
    );
    return (data.hits || []).map(h => ({
      type: "image",
      url: h.largeImageURL || h.webformatURL,
      thumb: h.previewURL,
      source: "Pixabay",
      pageUrl: h.pageURL,
      credit: `${h.user || "Pixabay"} · Pixabay License`,
      title: h.tags || query
    }));
  },

  async searchOne(query, { orientation, preferVideo, referenceImage = "" }) {
    const key = `${query}|${orientation}|${preferVideo}|${referenceImage ? "ref" : "no-ref"}`;
    if (this.cache.has(key)) return this.cache.get(key);
    const safe = fn => fn().catch(() => []);

    // AI mode is strict: generate with Cloudflare FLUX; never silently replace a failed AI image with stock.
    if (!preferVideo) {
      const aiImages = await this.cloudflareImage(query, orientation, referenceImage);
      if (!aiImages.length) throw new Error("Cloudflare FLUX tidak menghasilkan gambar.");
      this.cache.set(key, aiImages);
      return aiImages;
    }

    // Stock video is an explicit user-selected mode only.
    const groups = await Promise.all([
      safe(() => this.pexelsVideos(query, orientation)),
      safe(() => this.pexelsPhotos(query, orientation))
    ]);
    const list = groups.flat();
    if (!list.length) throw new Error("Tidak ada klip Pexels yang tersedia. Periksa API key Pexels atau nonaktifkan mode klip video.");
    this.cache.set(key, list);
    return list;
  },

  async searchScene(queries, opts) {
    for (const q of queries.map(s => String(s || "").trim()).filter(Boolean)) {
      const list = await this.searchOne(q, opts);
      if (list.length) return { query: q, candidates: list };
    }
    return { query: queries[0] || "", candidates: [] };
  }
};
