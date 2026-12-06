"use strict";
/* =========================================================================
   MotionForge Pro — skills.js
   SkillRegistry: skill bawaan + skill terpasang dari GitHub.
   Skill hanya berupa data JSON (tidak ada kode yang dieksekusi), lalu
   disaring ketat agar aman dipakai dari repo siapa pun.
   ========================================================================= */

const SkillRegistry = {
  INSTALLED_KEY: "motionforge_installed_skills_v1",
  GITHUB_TOPIC: "motionforge-skill",
  MANIFEST_FILES: ["motionforge-skills.json", "motionforge-skill.json"],
  installed: [],

  /* ---------- sanitasi skill dari sumber luar ---------- */
  sanitize(raw, origin = {}) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const str = (v, max) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
    const pick = (v, list, def) => (list.includes(v) ? v : def);
    const num = (v, min, max, def) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
    };
    const hex = v => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : null);

    const name = str(raw.name, 60);
    const layout = pick(raw.layout, SKILL_LAYOUTS, null);
    if (!name || !layout) return null;

    const baseId = str(raw.id || name, 50).toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-|-$/g, "") || "skill";
    const repo = origin.repo ? str(origin.repo, 100) : "";
    const id = repo ? `gh:${repo.toLowerCase()}:${baseId}` : baseId;

    const skill = {
      id,
      name,
      description: str(raw.description, 220),
      author: str(raw.author || (repo ? repo.split("/")[0] : ""), 60),
      version: str(raw.version || "1.0", 20),
      source: origin.source || "github",
      repo,
      repoUrl: repo ? `https://github.com/${repo}` : "",
      stars: Number(origin.stars) || 0,
      layout,
      transition: pick(raw.transition, SKILL_TRANSITIONS, "fade"),
      transitionDuration: num(raw.transitionDuration, 0, 1.5, 0.5),
      textAnimation: pick(raw.textAnimation, SKILL_TEXT_ANIMS, "rise"),
      mediaMotion: pick(raw.mediaMotion, SKILL_MEDIA_MOTIONS, "kenburns"),
      overlay: num(raw.overlay, 0, 0.9, 0.35),
      wordsPerPhrase: Math.round(num(raw.wordsPerPhrase, 1, 8, 3)),
      showSubtitles: raw.showSubtitles !== false,
      letterbox: Boolean(raw.letterbox),
      grain: Boolean(raw.grain),
      sfx: pick(raw.sfx, SKILL_SFX, "whoosh"),
      textCase: pick(raw.textCase, ["upper", "normal", "style"], "style"),
      energy: num(raw.energy, 0, 1, 0.5),
      effectProfile: pick(raw.effectProfile, ["auto", "chaos", "chrome", "sticker", "glitch", "hyperpop", "manga", "dream", "meme", "liquid", "toy", "cinematic"], "auto"),
      effectIntensity: num(raw.effectIntensity, 0, 1, 0.72),
      decor: pick(raw.decor, SKILL_DECOR, "theme"),
      captionStyle: pick(raw.captionStyle, SKILL_CAPTIONS, "theme")
    };
    if (hex(raw.accent)) skill.accent = raw.accent;
    if (Array.isArray(raw.background) && hex(raw.background[0]) && hex(raw.background[1])) {
      skill.background = [raw.background[0], raw.background[1]];
    }
    if (raw.font && FONT_STACK[raw.font]) skill.font = raw.font;
    return skill;
  },

  /* ---------- penyimpanan skill terpasang ---------- */
  loadInstalled() {
    try {
      const list = JSON.parse(localStorage.getItem(this.INSTALLED_KEY) || "[]");
      this.installed = (Array.isArray(list) ? list : [])
        .map(s => {
          const clean = this.sanitize(s, { source: s?.source, repo: s?.repo, stars: s?.stars });
          // pertahankan id asli agar proyek tersimpan tetap cocok
          if (clean && typeof s.id === "string") clean.id = s.id.slice(0, 160);
          return clean;
        })
        .filter(Boolean);
    } catch (_) {
      this.installed = [];
    }
  },

  saveInstalled() {
    try {
      localStorage.setItem(this.INSTALLED_KEY, JSON.stringify(this.installed));
    } catch (_) {}
  },

  all() {
    return [...BUILTIN_SKILLS, ...this.installed];
  },

  get(id) {
    return this.all().find(s => s.id === id) || BUILTIN_SKILLS[0];
  },

  isInstalled(id) {
    return BUILTIN_SKILLS.some(s => s.id === id) || this.installed.some(s => s.id === id);
  },

  install(skill) {
    if (!skill || this.isInstalled(skill.id)) return;
    this.installed.push(skill);
    this.saveInstalled();
  },

  uninstall(id) {
    this.installed = this.installed.filter(s => s.id !== id);
    this.saveInstalled();
  },

  /* ---------- pengambilan manifest ---------- */
  parseManifest(json, origin) {
    const list = Array.isArray(json) ? json : Array.isArray(json?.skills) ? json.skills : [json];
    return list.slice(0, 30).map(s => this.sanitize(s, origin)).filter(Boolean);
  },

  async fetchJson(url, timeoutMs = 8000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) {
        const err = new Error(`HTTP ${res.status}`);
        err.status = res.status;
        throw err;
      }
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  },

  // Skill yang dibawa repo aplikasi ini sendiri (file di folder yang sama)
  async loadBundled() {
    try {
      const json = await this.fetchJson("motionforge-skills.json", 5000);
      return this.parseManifest(json, { source: "bundled", repo: "" })
        .map(s => ({ ...s, id: `bundled:${s.id}`, source: "bundled" }));
    } catch (_) {
      return [];
    }
  },

  async loadFromRepo(fullName, branch = "", stars = 0) {
    const repo = String(fullName || "").trim();
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error("Format repo harus owner/nama-repo");
    const branches = branch ? [branch] : ["main", "master"];
    for (const br of branches) {
      for (const file of this.MANIFEST_FILES) {
        try {
          const json = await this.fetchJson(`https://raw.githubusercontent.com/${repo}/${br}/${file}`, 6000);
          const skills = this.parseManifest(json, { source: "github", repo, stars });
          if (skills.length) return skills;
        } catch (_) {
          // coba file/branch berikutnya
        }
      }
    }
    return [];
  },

  parseRepoInput(input) {
    const s = String(input || "").trim();
    const m = s.match(/github\.com\/([\w.-]+\/[\w.-]+)/i);
    return (m ? m[1] : s).replace(/\.git$/, "").replace(/\/$/, "");
  },

  // Cari repo publik bertopik motionforge-skill (GitHub API tanpa login)
  async searchGitHub(query = "") {
    // Search the dedicated topic first, then broaden to repositories likely to
    // publish reusable motion/animation manifests. Only valid JSON manifests
    // are accepted; repository code is never executed.
    const terms = [
      `topic:${this.GITHUB_TOPIC} ${query}`.trim(),
      `${query} 2d animation motion graphics in:name,description`.trim(),
      `${query} animation effects transitions visual storytelling in:name,description`.trim()
    ];
    const repoMap = new Map();
    for (const term of terms) {
      try {
        const data = await this.fetchJson(`https://api.github.com/search/repositories?q=${encodeURIComponent(term)}&sort=stars&order=desc&per_page=10`);
        for (const r of (data.items || [])) if (!repoMap.has(r.full_name)) repoMap.set(r.full_name, r);
      } catch (err) {
        if (err.status === 403 || err.status === 429) throw new Error("Batas pencarian GitHub tercapai (±10 permintaan per menit tanpa login). Tunggu sebentar lalu coba lagi.");
        // A failed broad query should not discard valid results from earlier queries.
      }
      if (repoMap.size >= 24) break;
    }
    const repos = [...repoMap.values()].slice(0, 24);
    const results = await Promise.all(repos.map(async r => {
      try {
        const skills = await this.loadFromRepo(r.full_name, r.default_branch, r.stargazers_count);
        return skills.map(s => ({ ...s, repoDescription: String(r.description || "").slice(0, 160) }));
      } catch (_) { return []; }
    }));
    return { repoCount: repos.length, skills: results.flat() };
  }
};
