"use strict";
/* =========================================================================
   MotionForge Pro — content.js
   OpenRouter-first production pipeline. Stock/Wikipedia fallback is intentionally
   disabled for the default AI workflow so failures stay visible.
   ========================================================================= */

const ApiKeys = {
  KEY: "motionforge_api_keys_v2",
  values: { openrouter: "", gemini: "", cloudflareWorker: "", pexels: "", pixabay: "", freesound: "" },
  load() {
    try {
      const legacy = JSON.parse(localStorage.getItem("motionforge_api_keys_v1") || "{}");
      const current = JSON.parse(localStorage.getItem(this.KEY) || "{}");
      const d = { ...legacy, ...current };
      this.values.openrouter = String(d.openrouter || "");
      this.values.gemini = String(d.gemini || d.geminiApiKey || "");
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
      let body = null;
      try { body = await res.json(); } catch (_) {}
      const apiError = body?.error || {};
      const detail = apiError.message || "";
      const err = new Error(detail || `HTTP ${res.status}`);
      err.status = res.status;
      err.apiError = apiError;
      err.apiStatus = apiError.status || "";
      err.apiDetails = Array.isArray(apiError.details) ? apiError.details : [];
      err.retryDelay = err.apiDetails.find(x => x?.["@type"]?.includes("RetryInfo"))?.retryDelay || "";
      err.quotaInfo = err.apiDetails
        .filter(x => x?.["@type"]?.includes("QuotaFailure"))
        .flatMap(x => x.violations || [])
        .map(x => ({ subject: x.subject || "", description: x.description || "" }));
      throw err;
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}



const OpenRouterAPI = {
  MODEL: "openrouter/free",
  async chat(prompt, options = {}) {
    const key = String(ApiKeys.values.openrouter || "").trim();
    if (!key) throw new Error("OpenRouter API key belum diisi. Buka tab API, masukkan key OpenRouter, lalu simpan.");
    const body = {
      model: options.model || this.MODEL,
      messages: [{ role: "user", content: String(prompt || "") }],
      temperature: options.temperature ?? 0.7,
      max_tokens: options.maxTokens || 7000
    };
    if (options.json) body.response_format = { type: "json_object" };
    const data = await fetchJsonTimeout("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + key,
        "Content-Type": "application/json",
        "HTTP-Referer": location.origin,
        "X-OpenRouter-Title": "MotionForge Pro"
      },
      body: JSON.stringify(body)
    }, options.timeoutMs || 60000);
    const choice = data?.choices?.[0] || null;
    const message = choice?.message || {};
    const content = message.content;
    const text = Array.isArray(content)
      ? content.map(part => typeof part === "string" ? part : (part?.text || part?.content || "")).join("")
      : typeof content === "string" ? content
      : content && typeof content === "object" ? (content.text || content.content || "")
      : "";
    const fallbackText = text || message.refusal || message.reasoning || "";
    if (!String(fallbackText).trim()) {
      const apiMessage = data?.error?.message || message?.error?.message || "";
      const finish = choice?.finish_reason || choice?.native_finish_reason || "unknown";
      const detail = apiMessage || (choice ? `finish_reason=${finish}; message fields=${Object.keys(message).join(",") || "none"}` : "choices array missing");
      throw new Error(`OpenRouter tidak mengembalikan teks yang bisa dipakai (${detail}). Model: ${data?.model || body.model}.`);
    }
    return { text: String(fallbackText).trim(), model: data.model || body.model, usage: data.usage || null, finishReason: choice?.finish_reason || null };
  },
  parseJSON(text) {
    const cleaned = String(text || "").replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
    try { return JSON.parse(cleaned); } catch (_) {}
    const first = cleaned.indexOf("{"), last = cleaned.lastIndexOf("}");
    if (first >= 0 && last > first) return JSON.parse(cleaned.slice(first, last + 1));
    throw new Error("Respons OpenRouter bukan JSON valid. Coba generate ulang.");
  }
};

/* ---------------- Gemini fallback + provider router ---------------- */
const GeminiAPI = {
  MODEL: "gemini-3.5-flash-lite",
  async chat(prompt, options = {}) {
    const key = String(ApiKeys.values.gemini || "").trim();
    if (!key) throw new Error("Gemini API key belum diisi.");
    const model = options.model || this.MODEL;
    const generationConfig = {
      temperature: options.temperature ?? 0.7,
      maxOutputTokens: options.maxTokens || 7000
    };
    if (options.json) generationConfig.responseMimeType = "application/json";
    const data = await fetchJsonTimeout(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: String(prompt || "") }] }],
          generationConfig
        })
      },
      options.timeoutMs || 60000
    );
    const candidate = data?.candidates?.[0];
    const parts = candidate?.content?.parts || [];
    const reply = parts.filter(p => typeof p?.text === "string" && !p.thought).map(p => p.text).join("").trim();
    if (!reply) {
      const reason = candidate?.finishReason || data?.promptFeedback?.blockReason || "respons kandidat kosong";
      throw new Error(`Gemini tidak menghasilkan teks (${reason}).`);
    }
    return { text: reply, model, usage: data?.usageMetadata || null, finishReason: candidate?.finishReason || null };
  }
};

const AITextRouter = {
  async chat(prompt, options = {}) {
    const failures = [];
    if (String(ApiKeys.values.openrouter || "").trim()) {
      try {
        const result = await OpenRouterAPI.chat(prompt, options);
        return { ...result, provider: "OpenRouter", providerLabel: `OpenRouter · ${result.model}` };
      } catch (error) {
        failures.push(`OpenRouter: ${error?.message || error}`);
        console.warn("OpenRouter gagal; mencoba Gemini fallback.", error);
      }
    } else failures.push("OpenRouter: API key belum diisi");
    if (String(ApiKeys.values.gemini || "").trim()) {
      try {
        const result = await GeminiAPI.chat(prompt, options);
        return { ...result, provider: "Gemini", providerLabel: `Gemini · ${result.model}`, fallbackUsed: !!String(ApiKeys.values.openrouter || "").trim() };
      } catch (error) {
        failures.push(`Gemini: ${error?.message || error}`);
        console.error("Gemini fallback juga gagal.", error);
      }
    } else failures.push("Gemini: API key belum diisi");
    throw new Error(`Semua AI teks gagal. ${failures.join(" | ")}`);
  },
  parseJSON(text) { return OpenRouterAPI.parseJSON(text); },
  async chatJSON(prompt, options = {}) {
    const failures = [];
    const requestOptions = { ...options };
    delete requestOptions.validate;
    const validate = typeof options.validate === "function" ? options.validate : null;
    const providers = [];
    if (String(ApiKeys.values.openrouter || "").trim()) providers.push({
      name: "OpenRouter",
      run: () => OpenRouterAPI.chat(prompt, requestOptions)
    });
    if (String(ApiKeys.values.gemini || "").trim()) providers.push({
      name: "Gemini",
      run: () => GeminiAPI.chat(prompt, requestOptions)
    });
    if (!providers.length) throw new Error("Isi API key OpenRouter atau Gemini pada tab API.");
    for (const provider of providers) {
      try {
        const result = await provider.run();
        const parsed = this.parseJSON(result.text);
        if (validate) validate(parsed);
        return {
          ...result,
          provider: provider.name,
          providerLabel: `${provider.name} · ${result.model}`,
          fallbackUsed: provider.name === "Gemini" && !!String(ApiKeys.values.openrouter || "").trim(),
          json: parsed
        };
      } catch (error) {
        failures.push(`${provider.name}: ${error?.message || error}`);
        console.warn(`${provider.name} generation/JSON validation failed.`, error);
      }
    }
    throw new Error(`OpenRouter dan Gemini gagal menghasilkan JSON yang valid. ${failures.join(" | ")}`);
  }
};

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
    if (!ApiKeys.values.openrouter && !ApiKeys.values.gemini) throw new Error("Isi API key OpenRouter atau Gemini pada tab API.");
    const r = await this.fromAI(topic, styleKey, sceneCount, targetSec);
    if (!r || r.scenes.length < 3) throw new Error("AI utama dan cadangan tidak menghasilkan storyboard lengkap. Coba lagi atau periksa API key.");
    return r;
  },

  async fromAI(topic, styleKey, sceneCount, targetSec) {
    const style = STYLE_PRESETS[styleKey] || STYLE_PRESETS.brainrotUniverse;
    const prompt =
      `Kamu penulis naskah video pendek (Reels/Shorts) berbahasa Indonesia.\n` +
      `Topik: "${topic}"\nGaya/nada: ${style.label}\n` +
      `Buat tepat ${sceneCount} scene${targetSec ? ` untuk video sekitar ${Math.round(targetSec)} detik` : ""}.\n` +
      `Scene pertama wajib hook kuat; scene terakhir CTA/penutup kreatif. Buat alur yang bikin penasaran, konteks, konflik/pertanyaan, penjelasan, payoff.\n` +
      `Gunakan bahasa lisan natural, variasikan kalimat, detail konkret, transisi sebab-akibat. Hindari pembuka klise, pola berulang, jargon, dan CTA memaksa. Tiap narasi 7–22 kata.\n` +
      `Jangan mengarang angka, tanggal, kutipan, statistik, sumber, atau tuduhan. Tandai detail terbaru yang belum pasti sebagai "perlu verifikasi". Untuk kontroversi, gunakan bahasa netral dan bedakan dugaan dari fakta.\n` +
      `Untuk tiap scene berikan text, headline, keywords_en, image_prompt (35–60 kata bahasa Inggris, tanpa teks), animation, shot, type (hook/point/stat/list/quote/media/cta), value (jika stat), items (jika list).\n` +
      `Balas JSON saja: {"title":"...","scenes":[{"type":"...","text":"...","headline":"...","keywords_en":"...","image_prompt":"...","animation":"...","shot":"...","value":"...","items":["..."]}]}`;
    const response = await AITextRouter.chatJSON(prompt, { json: true, temperature: 0.8, maxTokens: 7000, timeoutMs: 60000, validate: json => { if (!Array.isArray(json.scenes) || json.scenes.filter(scene => String(scene?.text || "").trim()).length < 3) throw new Error("Storyboard kurang dari 3 scene bernarasi."); } });
    const json = response.json;
    const scenes = (json.scenes || []).map(s => ({
      text: String(s.text || "").replace(/\s+/g, " ").trim().slice(0, 240),
      headline: String(s.headline || "").trim().slice(0, 44),
      keywords: String(s.keywords_en || s.keywords || "").trim().slice(0, 60),
      imagePrompt: String(s.image_prompt || "").trim().slice(0, 900),
      animation: String(s.animation || "").trim().slice(0, 180),
      shot: String(s.shot || "").trim().slice(0, 80),
      type: String(s.type || "").toLowerCase(),
      source: response.provider.toLowerCase(),
      valueText: String(s.value || "").slice(0, 24),
      items: Array.isArray(s.items) ? s.items.map(x => String(x).trim().slice(0, 40)).filter(Boolean).slice(0, 5) : []
    })).filter(s => s.text);
    return { source: response.provider.toLowerCase(), label: response.providerLabel, provider: response.provider, model: response.model, fallbackUsed: !!response.fallbackUsed, scenes, topicKeywords: scenes[0]?.keywords || "" };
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




const StoryboardDirector = {
  async generate(topic, styleKey, targetSec) {
    if (!ApiKeys.values.openrouter && !ApiKeys.values.gemini) throw new Error("Isi API key OpenRouter atau Gemini pada tab API.");
    const style = STYLE_PRESETS[styleKey] || STYLE_PRESETS.brainrotUniverse;
    const count = Math.max(6, Math.min(24, Math.round((targetSec || 60) / 3)));
    const prompt = `Bertindak sebagai sutradara animasi 2D profesional sekaligus storyboard artist untuk video pendek.
TOPIK: ${topic}
GAYA VISUAL: ${style.label}
DURASI: ${targetSec || 60} detik
BUAT TEPAT ${count} SCENE.
Tujuan: setiap scene harus terasa seperti shot dari film animasi 2D, bukan kumpulan kartu teks. Bangun alur hook, konteks, konflik/pertanyaan, eskalasi, payoff, lalu CTA komentar/follow yang kreatif.
ATURAN KUALITAS WAJIB:
- Setiap scene harus punya visual utama, lokasi/latar, properti, komposisi kamera, dan gerakan yang spesifik serta berbeda dari scene lain.
- Jangan mengulang objek utama, latar, pose, framing, atau gerakan karakter pada dua scene berurutan. Variasikan wide shot, medium, close-up, top-down, low angle, tracking, pan, dan push-in sesuai kebutuhan.
- Karakter utama adalah maskot kartun 2D yang sama sepanjang video: anak muda bergaya ilustrasi editorial, rambut gelap, jaket krem, celana biru tua, ekspresi wajah jelas. Beri aksi tubuh yang benar-benar berbeda per scene: berlari, menunjuk, mengamati, berpikir, terkejut, duduk, menghindar, mengangkat benda, merayakan, atau melambai. Jangan hanya menulis "berdiri" atau "bergerak".
- Image prompt ditujukan untuk membuat BACKGROUND dan PROPERTI ilustrasi 2D saja; jangan menggambar karakter utama, tulisan, huruf, logo, watermark, atau subtitle. Sisakan ruang visual untuk karakter maskot yang akan dianimasikan terpisah.
- Visual wajib menggambarkan isi narasi scene itu, bukan hanya mengulang simbol umum topik. Gunakan benda, tempat, waktu, dan situasi yang relevan dengan kalimat narasi.
- Narasi lisan Indonesia natural, 7–20 kata per scene. Jangan mengarang angka, tanggal, kutipan, sumber, statistik, atau tuduhan. Untuk detail terbaru yang belum pasti tulis "perlu verifikasi". Bedakan fakta, interpretasi, dan dramatisasi. Topik kontroversial harus netral.
- Headline maksimal 4 kata, pendek dan kuat. Keywords Inggris 2–4 kata, spesifik untuk scene itu.
Balas JSON saja. Setiap scene wajib mengisi semua field berikut:
{"title":"...","scenes":[{"beat":"fungsi scene dalam alur","visual":"aksi visual spesifik yang terjadi di layar","character_action":"aksi tubuh dan ekspresi maskot","environment":"lokasi, waktu, dan detail latar yang terlihat","camera":"shot size + angle + gerakan kamera","fx":"efek visual yang relevan dan tidak berlebihan","sfx":"efek suara yang sinkron dengan aksi","narration":"narasi Indonesia 7–20 kata","headline":"maksimal 4 kata","keywords_en":"2-4 kata Inggris spesifik","image_prompt":"prompt ilustrasi background 2D yang unik, tanpa karakter dan tanpa teks"}]}`;
    const response = await AITextRouter.chatJSON(prompt, {
      json: true, temperature: 0.78, maxTokens: 9000, timeoutMs: 60000,
      validate: obj => {
        const scenes = Array.isArray(obj?.scenes) ? obj.scenes : [];
        const narrated = scenes.filter(scene => String(scene?.narration || "").trim());
        if (narrated.length < 4) throw new Error("Storyboard kurang dari 4 scene bernarasi.");
        const required = ["visual", "character_action", "environment", "camera", "image_prompt"];
        const incomplete = narrated.filter(scene => required.some(key => !String(scene?.[key] || "").trim()));
        if (incomplete.length > Math.max(1, Math.floor(narrated.length * 0.15))) throw new Error("Storyboard belum lengkap: aksi karakter, latar, kamera, atau prompt ilustrasi masih kosong.");
        const uniqueVisuals = new Set(narrated.map(scene => String(scene.visual || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()));
        if (uniqueVisuals.size < Math.ceil(narrated.length * 0.65)) throw new Error("Storyboard terlalu repetitif. Buat ulang dengan aksi dan komposisi visual yang lebih bervariasi.");
      }
    });
    const obj = response.json;
    return { title: obj.title || topic, topic, scenes: obj.scenes.slice(0, 30), model: response.model, provider: response.provider, providerLabel: response.providerLabel, fallbackUsed: !!response.fallbackUsed };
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
          if (sc.source !== "openrouter" || !sc.headline) {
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
        else if (sc.source !== "openrouter") {
          const lead = this.listLead(sc.text);
          if (lead) out.headline = TextUtil.headline(lead, 4) || lead;
        }
      }
      if (out.type === "cta" && TextUtil.words(sc.text).length <= 7 && sc.source !== "openrouter") {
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
    const visualPrompt = `Create a polished cinematic 2D animated BACKGROUND illustration, ${aspectRatio} composition. ${prompt}. Premium hand-crafted 2D animation background art, expressive illustrated environments and story props, layered foreground and background, strong readable silhouettes, cohesive color palette, cinematic lighting, subtle paper texture. Leave a clear lower-side foreground area for a separately animated recurring cartoon mascot. Do not draw people, characters, faces, human silhouettes, text, lettering, logos, subtitles, or watermarks. No photorealism, no 3D render.`;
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
