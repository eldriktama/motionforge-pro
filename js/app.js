"use strict";
/* =========================================================================
   MotionForge Pro — app.js (UI studio)
   ========================================================================= */

const $ = id => document.getElementById(id);
const STORE_KEY = "motionforge_pro_project_v1";
const THEME_KICKER = {
  brainrotUniverse: "NO CONTEXT", y2kCyberPop: "Y2K MODE", stickerBomb: "STICKER DROP", glitchcore: "SYSTEM CHAOS",
  hyperpopFever: "FULL SEND", mangaExplosion: "PLOT TWIST", dreamcoreWeird: "DREAM LOGIC", internetChaos: "INTERNET MOMENT",
  liquidChrome: "CHROME MODE", toycore3D: "PLAY MODE"
};

const DEFAULTS = {
  topic: "Sejarah Candi Borobudur",
  theme: "brainrotUniverse",
  skillId: "pro-kinetic",
  aspect: "9:16",
  autoDur: true,
  manualDur: 30,
  beatSync: false,
  musicOn: true,
  musicVol: 0.8,
  sfxOn: true,
  sfxStyle: "auto",
  sfxVol: 0.85,
  brand: { name: "", cta: "IKUTI", watermark: true, logo: "" },
  subPos: "bottom",
  subScale: 1,
  showProgress: true,
  characterAnimation: true,
  animationMode: "hybrid"
};

const state = {
  ...structuredClone(DEFAULTS),
  scenes: [],
  cues: [],
  duration: 0,
  selected: -1,
  time: 0,
  playing: false,
  playBase: 0,
  playFrom: 0,
  rendering: false,
  cancel: false,
  tempSkill: null,
  topicKeywords: "",
  sourceInfo: "",
  vo: { buffer: null, name: "", offset: 0, trim: 0, segments: null, sync: true },
  logoImg: null,
  characterReference: "",
  characterReferenceKey: ""
};

// IndexedDB-backed binary assets: generated images and uploaded music survive reloads.
const AssetDB = {
  db: null,
  async open() {
    if (this.db) return this.db;
    if (!window.indexedDB) throw new Error("IndexedDB tidak tersedia di browser ini.");
    this.db = await new Promise((resolve, reject) => {
      const req = indexedDB.open("motionforge-pro-assets", 1);
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains("assets")) req.result.createObjectStore("assets"); };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error("Gagal membuka penyimpanan aset."));
    });
    return this.db;
  },
  async put(key, blob) {
    const db = await this.open();
    return new Promise((resolve, reject) => { const tx = db.transaction("assets", "readwrite"); tx.objectStore("assets").put(blob, key); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
  },
  async get(key) {
    const db = await this.open();
    return new Promise((resolve, reject) => { const req = db.transaction("assets", "readonly").objectStore("assets").get(key); req.onsuccess = () => resolve(req.result || null); req.onerror = () => reject(req.error); });
  }
};

let uid = 0;
const newId = () => `s${Date.now().toString(36)}${(uid++).toString(36)}`;
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtTime = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`;

const stage = $("stage");
const sctx = stage.getContext("2d");

function setStatus(text, kind = "") {
  const el = $("status");
  el.textContent = text;
  el.title = text;
  el.className = `status ${kind}`;
}

/* ------------------------------------------------------------------ */
/* Proyek & timeline                                                   */
/* ------------------------------------------------------------------ */
function theme() { return STYLE_PRESETS[state.theme] || STYLE_PRESETS.brainrotUniverse; }
function skill() { return state.tempSkill || SkillRegistry.get(state.skillId); }

function dims(short) {
  const [a, b] = state.aspect.split(":").map(Number);
  if (a >= b) return { w: Math.round(short * a / b / 2) * 2, h: short };
  return { w: short, h: Math.round(short * b / a / 2) * 2 };
}
function orientation() {
  const [a, b] = state.aspect.split(":").map(Number);
  return a > b ? "landscape" : a < b ? "portrait" : "square";
}

const wordWeight = w => String(w).replace(/[^\p{L}\p{N}]/gu, "").length + 2;
const sceneWords = sc => String(sc.text || "").replace(/\*/g, "").split(/\s+/).filter(Boolean);

function autoSceneSeconds(sc) {
  const n = sceneWords(sc).length;
  const speak = n / 2.65;
  const roleBase = (() => {
    switch (sc.type) {
      case "hook": return Math.max(2.5, speak + 0.75);
      case "stat": return Math.max(3.1, speak + 0.95);
      case "list": return Math.max(1.25 + (sc.items || []).length * 0.82, speak + 0.95);
      case "quote": return Math.max(2.9, n / 2.35 + 1.15);
      case "cta": return Math.max(3.0, speak + 1.25);
      case "media": return Math.max(2.4, speak + 0.65);
      default: return Math.max(2.25, speak + 0.8);
    }
  })();
  const preset = theme();
  const themePace = {
    brainrotUniverse:0.82, y2kCyberPop:0.9, stickerBomb:0.84, glitchcore:0.82,
    hyperpopFever:0.76, mangaExplosion:0.94, dreamcoreWeird:1.16,
    internetChaos:0.8, liquidChrome:1.08, toycore3D:0.9
  }[state.theme] || 1;
  const energy = Math.max(0, Math.min(1, Number(skill().energy ?? 0.5)));
  const skillPace = 1.16 - energy * 0.3;
  const rolePace = sc.type === "hook" ? 0.82 : sc.type === "stat" ? 1.1 : sc.type === "quote" ? 1.18 : sc.type === "cta" ? 1.08 : 1;
  const shot = String(sc.shot || "").toLowerCase();
  const animation = String(sc.animation || "").toLowerCase();
  const visualCue = `${shot} ${animation} ${sc.imagePrompt || ""}`;
  const fastVisual = /(rapid|fast|quick|whip|action|impact|close.?up|punch|zoom|run|explosion|burst|shake|snappy|cepat|hentak)/i.test(visualCue);
  const slowVisual = /(wide|establish|slow|dolly|panoramic|atmospheric|calm|float|drift|tenang|lebar|panorama)/i.test(visualCue);
  const visualPace = fastVisual ? 0.84 : slowVisual ? 1.18 : 1;
  const textPace = n > 22 ? 1.12 : n < 7 ? 0.92 : 1;
  const themeEnergy = preset?.tone === "sinematik" || preset?.tone === "nostalgia" ? 0.04 : 0;
  return Math.max(1.2, roleBase * themePace * skillPace * rolePace * visualPace * textPace * (1 + themeEnergy));
}

function voLength() {
  const v = state.vo;
  if (!v.buffer) return 0;
  const avail = Math.max(0.5, v.buffer.duration - v.offset);
  return v.trim > 0 ? Math.min(avail, v.trim) : avail;
}

function voSegmentsTimeline() {
  const v = state.vo;
  if (!v.buffer || !v.segments) return null;
  const len = voLength();
  return v.segments.map(([a, b]) => [a - v.offset, b - v.offset]).filter(([a, b]) => b > 0 && a < len)
    .map(([a, b]) => [Math.max(0, a), Math.min(len, b)]);
}

function syncTimeline() {
  const scenes = state.scenes;
  if (!scenes.length) { state.duration = 0; state.cues = []; return; }
  const sk = skill();

  let aligned = null;
  if (state.vo.buffer) {
    const total = voLength();
    const segs = voSegmentsTimeline();
    if (state.vo.sync && segs && segs.length) {
      aligned = VoiceOver.align(scenes.map(sceneWords), segs, total);
    }
    if (aligned) {
      scenes.forEach((sc, i) => {
        sc.start = aligned.bounds[i].start;
        sc.end = aligned.bounds[i].end;
        const ws = sceneWords(sc);
        sc.words = ws.map((w, k) => ({ w, start: aligned.words[i][k].start, end: aligned.words[i][k].end }));
      });
      state.duration = total;
    } else {
      const base = scenes.map(autoSceneSeconds);
      const sum = base.reduce((a, b) => a + b, 0);
      let t = 0;
      scenes.forEach((sc, i) => { sc.start = t; t += base[i] * total / sum; sc.end = t; });
      state.duration = total;
    }
  } else {
    let lens = scenes.map(sc => (sc.durLock ? sc.durLock : autoSceneSeconds(sc)));
    if (!state.autoDur) {
      const target = Math.max(4, Number(state.manualDur) || 30);
      const locked = scenes.reduce((s, sc, i) => s + (sc.durLock ? lens[i] : 0), 0);
      const free = lens.reduce((s, l, i) => s + (scenes[i].durLock ? 0 : l), 0);
      const k = free > 0 ? Math.max(0.2, (target - locked) / free) : 1;
      lens = lens.map((l, i) => (scenes[i].durLock ? l : Math.max(1.2, l * k)));
    }
    let bounds = [0];
    lens.forEach(l => bounds.push(bounds[bounds.length - 1] + l));
    if (state.beatSync && state.musicOn) {
      const beat = 60 / (theme().music.bpm || 100);
      const step = beat * (theme().music.bpm > 110 ? 2 : 1);
      for (let i = 1; i < bounds.length; i++) {
        let b = Math.round(bounds[i] / step) * step;
        if (b < bounds[i - 1] + 1.4) b = Math.ceil((bounds[i - 1] + 1.4) / step) * step;
        bounds[i] = b;
      }
    }
    scenes.forEach((sc, i) => { sc.start = bounds[i]; sc.end = bounds[i + 1]; });
    state.duration = bounds[bounds.length - 1];
    // kata tanpa VO: dibagi rata (bobot huruf) di jendela bicara
    scenes.forEach(sc => {
      const ws = sceneWords(sc);
      const lead = Math.min(0.35, (sc.end - sc.start) * 0.1);
      const tail = Math.min(0.5, (sc.end - sc.start) * 0.15);
      const span = Math.max(0.3, sc.end - sc.start - lead - tail);
      const tw = ws.reduce((s, w) => s + wordWeight(w), 0) || 1;
      let t = sc.start + lead;
      sc.words = ws.map(w => { const d = wordWeight(w) / tw * span; const r = { w, start: t, end: t + d }; t += d; return r; });
    });
  }

  // caption: frase per scene
  const per = sk.wordsPerPhrase || 3;
  const cues = [];
  scenes.forEach(sc => {
    let cur = [];
    const flush = () => {
      if (!cur.length) return;
      cues.push({ start: cur[0].start, end: cur[cur.length - 1].end, words: cur, text: cur.map(x => x.w).join(" ") });
      cur = [];
    };
    sc.words.forEach(wd => {
      cur.push(wd);
      if (cur.length >= per || /[.,!?;:]$/.test(wd.w)) flush();
    });
    flush();
  });
  // perpanjang tampilan caption sampai frase berikutnya (maks 0.6 dtk)
  cues.forEach((q, i) => {
    const next = cues[i + 1];
    q.end = Math.min(next ? next.start : state.duration, q.end + 0.6);
  });
  state.cues = cues;
  state.time = Math.min(state.time, state.duration);
}

function project() {
  return {
    scenes: state.scenes,
    cues: state.cues,
    topic: state.topic || $("topic").value || "",
    animationMode: state.animationMode || "hybrid",
    theme: theme(),
    skill: skill(),
    duration: state.duration,
    subPos: state.subPos,
    subScale: Number(state.subScale) || 1,
    showProgress: state.showProgress,
    kickerDefault: "", // 4.0: theme labels are metadata only; never inject them into the video
    characterAnimation: state.characterAnimation !== false,
    brand: { name: state.brand.name, cta: state.brand.cta, watermark: state.brand.watermark, logoImg: state.logoImg }
  };
}

function audioOpts() {
  const P = project();
  return {
    duration: state.duration,
    style: theme(),
    skill: skill(),
    scenes: state.scenes,
    voBuffer: state.vo.buffer,
    voOffset: state.vo.offset,
    voDuration: state.vo.buffer ? voLength() : undefined,
    voSegments: state.vo.buffer ? voSegmentsTimeline() : null,
    musicOn: state.musicOn,
    musicVolume: Number(state.musicVol),
    sfxOn: state.sfxOn,
    sfxStyle: state.sfxStyle,
    sfxVolume: state.sfxVol,
    events: Engine.events(P)
  };
}

/* ------------------------------------------------------------------ */
/* Stage                                                               */
/* ------------------------------------------------------------------ */
function applyStageSize() {
  const { w, h } = dims(1080);
  const k = 960 / Math.max(w, h);
  stage.width = Math.round(w * k / 2) * 2;
  stage.height = Math.round(h * k / 2) * 2;
}

function draw() {
  Engine.draw(sctx, stage.width, stage.height, state.time, project());
  const d = state.duration || 0;
  $("timeLabel").textContent = `${fmtTime(state.time)} / ${fmtTime(d)}`;
  if (!seekDragging) $("seek").value = d ? Math.round((state.time / d) * 1000) : 0;
  updatePlayhead();
  $("emptyState").hidden = state.scenes.length > 0;
}

let drawQueued = false;
function requestDraw() {
  if (drawQueued) return;
  drawQueued = true;
  requestAnimationFrame(() => { drawQueued = false; if (!state.playing) draw(); });
}
MediaStore.onReady = () => { requestDraw(); renderTimeline(); };

/* ---------------- Preview ---------------- */
function play() {
  if (!state.scenes.length || state.rendering) return;
  if (state.time >= state.duration - 0.05 || state.poster) state.time = 0;
  state.poster = false;
  state.playFrom = state.time;
  state.playBase = AudioEngine.startPreview({ ...audioOpts(), from: state.time });
  state.playing = true;
  $("btnPlay").textContent = "❚❚";
  const ctx = AudioEngine.ensure();
  const loop = () => {
    if (!state.playing) return;
    state.time = Math.min(state.duration, state.playFrom + (ctx.currentTime - state.playBase));
    MediaStore.syncLive(state.scenes, state.time, true);
    draw();
    autoSelectWhilePlaying();
    if (state.time >= state.duration) { stop(); return; }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

function stop() {
  state.playing = false;
  AudioEngine.stopPreview();
  MediaStore.pauseAll();
  $("btnPlay").textContent = "▶";
  draw();
}

function restartIfPlaying() {
  if (state.playing) { stop(); play(); }
}

function autoSelectWhilePlaying() {
  const i = Engine.indexAt(state.scenes, state.time);
  if (i !== state.selected) { state.selected = i; markSelectedClip(); fillInspector(); }
}

$("btnPlay").addEventListener("click", () => (state.playing ? stop() : play()));
let seekDragging = false;
$("seek").addEventListener("input", e => {
  seekDragging = true;
  const wasPlaying = state.playing;
  if (wasPlaying) stop();
  state.time = (Number(e.target.value) / 1000) * state.duration;
  state.poster = false;
  draw();
  seekDragging = false;
});
document.addEventListener("keydown", e => {
  if (e.code === "Space" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) {
    e.preventDefault();
    state.playing ? stop() : play();
  }
});

/* ------------------------------------------------------------------ */
/* Timeline                                                            */
/* ------------------------------------------------------------------ */
function thumbOf(sc) {
  const m = sc.media;
  if (!m || !m.candidates?.length) return "";
  const c = m.candidates[m.index];
  return c ? (c.thumb || c.url) : "";
}

function renderTimeline() {
  const tl = $("timeline");
  const d = state.duration || 1;
  const width = Math.max(tl.clientWidth - 10, 300);
  const pxPerSec = Math.max(14, width / d);
  tl.innerHTML = state.scenes.map((sc, i) => {
    const w = Math.max(46, (sc.end - sc.start) * pxPerSec - 3);
    const thumb = thumbOf(sc);
    const st = MediaStore.status(sc);
    const type = SCENE_TYPES[sc.type] || SCENE_TYPES.point;
    return `<div class="clip ${i === state.selected ? "selected" : ""}" data-i="${i}" style="width:${w}px;${thumb ? `background-image:url('${esc(thumb)}')` : ""}">
      <div class="bar" style="background:${type.color}"></div>
      ${st === "error" ? '<span class="warn" title="gambar gagal dimuat">⚠</span>' : ""}
      <div class="lbl"><b>${i + 1} · ${esc(type.label)} · ${(sc.end-sc.start).toFixed(1)}s</b>${esc(RichText.strip(sc.headline || sc.text))}</div>
    </div>`;
  }).join("") + '<div class="playhead" id="playhead"></div>';
  tl.dataset.pps = pxPerSec;
  updatePlayhead();
}

function updatePlayhead() {
  const ph = $("playhead");
  const tl = $("timeline");
  if (!ph || !state.scenes.length) { if (ph) ph.style.display = "none"; return; }
  ph.style.display = "";
  const i = Engine.indexAt(state.scenes, state.time);
  const clip = tl.querySelector(`.clip[data-i="${i}"]`);
  if (!clip) return;
  const sc = state.scenes[i];
  const frac = Math.min(1, Math.max(0, (state.time - sc.start) / Math.max(0.01, sc.end - sc.start)));
  ph.style.left = `${clip.offsetLeft + frac * clip.offsetWidth}px`;
}

function markSelectedClip() {
  document.querySelectorAll(".clip").forEach(c => c.classList.toggle("selected", Number(c.dataset.i) === state.selected));
}

$("timeline").addEventListener("click", e => {
  const clip = e.target.closest(".clip");
  if (!clip) return;
  const i = Number(clip.dataset.i);
  const sc = state.scenes[i];
  if (state.playing) stop();
  state.selected = i;
  const rect = clip.getBoundingClientRect();
  const frac = (e.clientX - rect.left) / rect.width;
  state.time = sc.start + Math.max(0.05, Math.min(0.98, frac)) * (sc.end - sc.start);
  state.poster = false;
  markSelectedClip();
  fillInspector();
  draw();
});

$("legend").innerHTML = Object.values(SCENE_TYPES).map(t => `<span style="--c:${t.color}">${t.label}</span>`).join("");

function sceneChanged({ timeline = true, media = false } = {}) {
  syncTimeline();
  if (timeline) renderTimeline();
  if (media) fillGallery();
  refreshFullScript();
  requestDraw();
  saveSoon();
}

$("btnAddScene").addEventListener("click", () => {
  const at = state.selected >= 0 ? state.selected + 1 : state.scenes.length;
  const sc = blankScene({ type: "point", text: "Tulis narasi scene ini.", headline: "Judul *baru*" });
  state.scenes.splice(at, 0, sc);
  state.selected = at;
  sceneChanged();
  fillInspector();
  searchMediaFor(sc);
});
$("btnDupScene").addEventListener("click", () => {
  const sc = state.scenes[state.selected];
  if (!sc) return;
  const copy = { ...structuredClone({ ...sc, media: null }), id: newId(), media: sc.media ? { ...sc.media, candidates: [...sc.media.candidates] } : null };
  state.scenes.splice(state.selected + 1, 0, copy);
  state.selected++;
  sceneChanged();
  fillInspector();
});
$("btnDelScene").addEventListener("click", () => {
  if (state.selected < 0 || state.scenes.length <= 1) return;
  state.scenes.splice(state.selected, 1);
  state.selected = Math.min(state.selected, state.scenes.length - 1);
  sceneChanged();
  fillInspector();
});
function moveScene(dir) {
  const i = state.selected, j = i + dir;
  if (i < 0 || j < 0 || j >= state.scenes.length) return;
  [state.scenes[i], state.scenes[j]] = [state.scenes[j], state.scenes[i]];
  state.selected = j;
  sceneChanged();
  fillInspector();
}
$("btnMoveLeft").addEventListener("click", () => moveScene(-1));
$("btnMoveRight").addEventListener("click", () => moveScene(1));

function blankScene(o = {}) {
  return {
    id: newId(), type: "point", text: "", headline: "", kicker: "", stat: null, items: [],
    keywords: "", imagePrompt: "", media: { candidates: [], index: 0, query: "" }, durLock: null,
    start: 0, end: 0, words: [], ...o
  };
}

/* ------------------------------------------------------------------ */
/* Inspector                                                           */
/* ------------------------------------------------------------------ */
$("scType").innerHTML = Object.entries(SCENE_TYPES).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join("");

function fillInspector() {
  const sc = state.scenes[state.selected];
  $("inspEmpty").hidden = Boolean(sc);
  $("inspBody").hidden = !sc;
  if (!sc) return;
  $("inspTitle").textContent = `Scene ${state.selected + 1}`;
  $("inspTime").textContent = `${sc.start.toFixed(1)}–${sc.end.toFixed(1)} dtk`;
  $("scType").value = sc.type;
  $("scText").value = sc.text;
  $("scHeadline").value = sc.headline || "";
  $("scKicker").value = sc.kicker || "";
  if ($("scShot")) $("scShot").value = sc.shot || "";
  if ($("scAnimation")) $("scAnimation").value = sc.animation || "";
  $("statFields").hidden = sc.type !== "stat";
  $("listFields").hidden = sc.type !== "list";
  if (sc.type === "stat") {
    const st = sc.stat || {};
    $("stPrefix").value = st.prefix || "";
    $("stNum").value = st.num ?? "";
    $("stSuffix").value = (st.suffix || "").trim();
  }
  if (sc.type === "list") $("scItems").value = (sc.items || []).join("\n");
  $("scDurAuto").checked = !sc.durLock;
  $("scDur").value = (sc.durLock || sc.end - sc.start).toFixed(1);
  $("scDur").disabled = !sc.durLock || Boolean(state.vo.buffer);
  $("scDurAuto").disabled = Boolean(state.vo.buffer);
  $("scKeywords").value = sc.media?.query || sc.imagePrompt || sc.keywords || "";
  fillGallery();
}

function fillGallery() {
  const sc = state.scenes[state.selected];
  const g = $("gallery");
  if (!sc) { g.innerHTML = ""; return; }
  const m = sc.media || { candidates: [] };
  g.innerHTML = m.candidates.length
    ? m.candidates.map((c, k) => {
        const st = MediaStore.cache.get(c.url)?.status;
        return `<div class="g ${k === m.index ? "sel" : ""} ${st === "error" ? "bad" : ""}" data-k="${k}" style="background-image:url('${esc(c.thumb || c.url)}')" title="${esc(c.title || "")}"><span>${c.type === "video" ? "▶ " : ""}${esc(c.source || "")}</span></div>`;
      }).join("")
    : `<div class="none">${m.searching ? "⏳ Cloudflare FLUX sedang membuat gambar baru…" : m.error ? `⚠ Cloudflare FLUX gagal: ${esc(m.error)}. Periksa URL Worker dan kuota lalu coba lagi.` : "Belum ada gambar. Isi prompt lalu Generate."}</div>`;
  const cur = m.candidates[m.index];
  $("mediaCredit").innerHTML = cur ? `${esc(cur.credit || cur.source || "")}${cur.pageUrl ? ` · <a href="${esc(cur.pageUrl)}" target="_blank" rel="noopener">sumber</a>` : ""}` : "";
}

$("gallery").addEventListener("click", e => {
  const g = e.target.closest(".g");
  const sc = state.scenes[state.selected];
  if (!g || !sc) return;
  sc.media.index = Number(g.dataset.k);
  sc.media.locked = true;
  MediaStore.load(sc.media.candidates[sc.media.index]);
  fillGallery();
  renderTimeline();
  requestDraw();
  saveSoon();
});

function bindScene(id, fn, evt = "input") {
  $(id).addEventListener(evt, () => {
    const sc = state.scenes[state.selected];
    if (!sc) return;
    fn(sc, $(id));
    sceneChanged();
    $("inspTime").textContent = `${sc.start.toFixed(1)}–${sc.end.toFixed(1)} dtk`;
  });
}
bindScene("scType", (sc, el) => {
  sc.type = el.value;
  if (sc.type === "stat" && !sc.stat) {
    const st = SceneTyper.findStat(sc.text);
    sc.stat = st ? { num: st.num, decimals: st.decimals, prefix: st.prefix, suffix: st.suffix, isYear: st.isYear } : { num: 100, decimals: 0, prefix: "", suffix: "%" };
  }
  if (sc.type === "list" && !(sc.items || []).length) sc.items = SceneTyper.splitList(sc.text) || ["Butir pertama", "Butir kedua", "Butir ketiga"];
  fillInspector();
}, "change");
bindScene("scText", (sc, el) => { sc.text = el.value; });
bindScene("scHeadline", (sc, el) => { sc.headline = el.value; });
bindScene("scKicker", (sc, el) => { sc.kicker = el.value; });
bindScene("scShot", (sc, el) => { sc.shot = el.value; });
bindScene("scAnimation", (sc, el) => { sc.animation = el.value; });
bindScene("stNum", (sc, el) => {
  const n = Number(el.value);
  sc.stat = { ...(sc.stat || {}), num: Number.isFinite(n) ? n : 0, decimals: (String(el.value).split(".")[1] || "").length, isYear: false };
});
bindScene("stPrefix", (sc, el) => { sc.stat = { ...(sc.stat || { num: 0, decimals: 0 }), prefix: el.value ? `${el.value.trim()} ` : "" }; });
bindScene("stSuffix", (sc, el) => {
  const v = el.value.trim();
  sc.stat = { ...(sc.stat || { num: 0, decimals: 0 }), suffix: !v ? "" : v === "%" ? "%" : ` ${v}` };
});
bindScene("scItems", (sc, el) => { sc.items = el.value.split("\n").map(x => x.trim()).filter(Boolean).slice(0, 6); });
bindScene("scDurAuto", (sc, el) => {
  sc.durLock = el.checked ? null : Number((sc.end - sc.start).toFixed(1));
  $("scDur").disabled = el.checked;
}, "change");
bindScene("scDur", (sc, el) => {
  const v = Number(el.value);
  if (Number.isFinite(v) && v >= 1) sc.durLock = Math.min(30, v);
}, "change");

$("btnSearchMedia").addEventListener("click", () => {
  const sc = state.scenes[state.selected];
  if (!sc) return;
  searchMediaFor(sc, $("scKeywords").value.trim());
});
$("scKeywords").addEventListener("keydown", e => { if (e.key === "Enter") $("btnSearchMedia").click(); });
$("btnNoMedia").addEventListener("click", () => {
  const sc = state.scenes[state.selected];
  if (!sc) return;
  sc.media = { candidates: [], index: 0, query: sc.media?.query || "" };
  sceneChanged({ media: true });
});
$("mediaFile").addEventListener("change", e => {
  const f = e.target.files[0];
  const sc = state.scenes[state.selected];
  e.target.value = "";
  if (!f || !sc) return;
  const url = URL.createObjectURL(f);
  const type = f.type.startsWith("video") ? "video" : "image";
  sc.media = sc.media || { candidates: [], index: 0, query: "" };
  sc.media.candidates.unshift({ type, url, thumb: type === "image" ? url : "", source: "Unggahan", credit: f.name, title: f.name, local: true });
  sc.media.index = 0;
  sc.media.locked = true;
  MediaStore.load(sc.media.candidates[0]);
  sceneChanged({ media: true });
});

/* ------------------------------------------------------------------ */
/* Generate                                                            */
/* ------------------------------------------------------------------ */
function genStatus(html) { $("genStatus").innerHTML = html; }

async function searchMediaFor(sc, query) {
  const orient = orientation();
  const shotPrompt = [sc.imagePrompt, sc.shot ? `Camera shot: ${sc.shot}.` : "", $("preferVideo").checked && sc.animation ? `Action context: ${sc.animation}.` : ""].filter(Boolean).join(" ");
  const queries = query ? [query] : [shotPrompt, sc.keywords, state.topicKeywords, TextUtil.keywordsEN(sc.text, 2)].filter(Boolean);
  sc.media = sc.media || { candidates: [], index: 0, query: "" };
  sc.media.searching = true;
  if (state.scenes[state.selected] === sc) fillGallery();
  try {
    const r = await MediaSearch.searchScene(queries, { orientation: orient, preferVideo: $("preferVideo").checked, referenceImage: state.characterReference || "" });
    const keepLocal = sc.media.candidates.filter(c => c.local);
    sc.media = { candidates: [...keepLocal, ...r.candidates], index: 0, query: r.query, locked: false, error: "" };
    for (const cand of sc.media.candidates) {
      if (cand.source === "Gemini AI" && String(cand.url).startsWith("data:")) {
        const [meta, b64] = cand.url.split(",");
        const mime = (meta.match(/data:([^;]+)/) || [])[1] || "image/png";
        const bin = atob(b64); const bytes = new Uint8Array(bin.length);
        for (let i=0;i<bin.length;i++) bytes[i] = bin.charCodeAt(i);
        const assetKey = `image:${sc.id}`;
        try { await AssetDB.put(assetKey, new Blob([bytes], {type:mime})); cand.assetKey = assetKey; }
        catch (storageErr) { console.warn("Gemini image generated but IndexedDB persistence failed:", storageErr); }
      }
      MediaStore.load(cand);
    }
  } catch (err) {
    sc.media.searching = false;
    sc.media.error = err.message || "Gagal mengambil media.";
    console.error("Media generation failed:", err);
  }
  if (state.scenes[state.selected] === sc) fillGallery();
  renderTimeline();
  requestDraw();
  saveSoon();
}

async function generate() {
  const topic = $("topic").value.trim();
  if (!topic) { $("topic").focus(); return; }
  const useApprovedStoryboard = Boolean(
    storyboardDraft && storyboardDraft.topic === topic &&
    state.scenes.length >= 4 && $("approvedScript").value.trim()
  );
  if (state.scenes.length && !useApprovedStoryboard && !confirm("Buat ulang semua scene dari topik? Scene yang ada akan diganti.")) return;
  stop();
  state.topic = topic;
  MediaSearch.cache.clear();
  $("btnGenerate").disabled = true;
  setStatus(useApprovedStoryboard ? "Menyiapkan storyboard yang disetujui…" : "Menyusun script…", "busy");
  genStatus(useApprovedStoryboard ? "⏳ Memakai storyboard dan script yang sudah kamu setujui…" : "⏳ Menyusun script…");
  try {
    let srcNote = "";
    if (useApprovedStoryboard) {
      // Jangan buang storyboard yang sudah disetujui lalu membuat naskah baru.
      // Scene visual, aksi, kamera, dan prompt gambar harus tetap satu paket.
      state.scenes = state.scenes.map(sc => ({
        ...sc,
        media: sc.media || { candidates: [], index: 0, query: "" }
      }));
      state.topicKeywords = state.scenes.map(sc => sc.keywords || "").filter(Boolean).join(" ").slice(0, 180);
      srcNote = `✓ Storyboard ${storyboardDraft.providerLabel || storyboardDraft.model || "AI"} dipakai langsung; tidak dibuat ulang.`;
    } else {
      const target = state.vo.buffer ? voLength() : state.autoDur ? 0 : Number(state.manualDur);
      const res = await ScriptGenerator.generate({ topic, styleKey: state.theme, targetSec: target });
      state.topicKeywords = res.topicKeywords || "";
      state.scenes = res.scenes.map(s => blankScene({
        type: s.type, text: s.text, headline: s.headline, stat: s.stat || null, items: s.items || [],
        keywords: s.keywords || "", imagePrompt: s.imagePrompt || "", animation: s.animation || "", shot: s.shot || ""
      }));
      srcNote = `✓ Naskah dibuat oleh ${res.label || res.providerLabel || res.model || "AI"}.`;
    }
    state.characterReference = "";
    state.characterReferenceKey = "";
    state.selected = 0;
    syncTimeline();
    state.time = Math.min(1.3, state.duration);
    state.poster = true;
    renderTimeline();
    fillInspector();
    refreshFullScript();
    draw();
    state.sourceInfo = srcNote;
    const actionLabel = $("preferVideo").checked ? "Mencari klip video Pexels" : "Membuat ilustrasi 2D per scene dengan Cloudflare FLUX";
    genStatus(`${srcNote}<br>⏳ ${actionLabel} untuk ${state.scenes.length} scene…`);
    setStatus(`${actionLabel}…`, "busy");

    let next = 0, found = 0;
    const work = async () => {
      while (next < state.scenes.length) {
        const sc = state.scenes[next++];
        const had = (sc.media?.candidates || []).slice();
        await searchMediaFor(sc);
        if (had.length) sc.media.candidates = [...had, ...sc.media.candidates.filter(c => !had.some(h => h.url === c.url))];
        if (sc.media.candidates.length) found++;
      }
    };
    await Promise.all([work(), work(), work()]);
    const failed = state.scenes.filter(sc => sc.media?.error).length;
    genStatus(`${srcNote}<br>${found === state.scenes.length ? "✓" : "⚠"} Ilustrasi/klip tersedia untuk ${found}/${state.scenes.length} scene.${failed ? ` ${failed} scene gagal; buka tiap scene untuk melihat detail error media.` : ""}`);
    setStatus(failed ? `Selesai sebagian · ${found}/${state.scenes.length} visual` : `Siap · ${state.scenes.length} scene · ${state.duration.toFixed(1)} dtk`, failed ? "error" : "");
    fillInspector();

    if (ApiKeys.values.freesound) {
      try {
        const q = encodeURIComponent(`${theme().tone} background music`);
        const d = await fetchJsonTimeout(`https://freesound.org/apiv2/search/text/?query=${q}&filter=duration:[20 TO 240]&fields=previews&page_size=5&token=${encodeURIComponent(ApiKeys.values.freesound)}`);
        const url = d.results?.[0]?.previews?.["preview-hq-mp3"];
        if (url) await AudioEngine.loadBgm(url);
      } catch (_) {}
    }
  } catch (err) {
    console.error(err);
    genStatus(`✗ Gagal: ${esc(err.message)}`);
    setStatus("Gagal membuat video", "error");
  } finally {
    $("btnGenerate").disabled = false;
    saveSoon();
  }
}
// 4.0 staged production pipeline: research -> storyboard -> script approval -> audio/assets -> visual preview.
let storyboardDraft = null;

function renderResearch(result) {
  const links = (result.sources || []).map((src, i) => {
    const stage = (src.stages || []).join(" + ");
    return '<a href="' + esc(src.url) + '" target="_blank" rel="noopener">' +
      (i + 1) + ". " + esc(src.title) + ' <small>(' + esc(stage) + ')</small></a>';
  }).join("");
  const discovery = result.discoveryText || result.text || "";
  const verification = result.verificationText || "";
  $("researchOutput").innerHTML =
    '<strong>Verified Research Engine · ' + esc(result.model || "OpenRouter") + '</strong>' +
    '<p class="hint">Mode cepat: satu putaran Google Search grounding. Tautan sumber ditampilkan, tetapi keberadaan tautan bukan bukti otomatis untuk setiap klaim. Periksa manual angka, tanggal, kutipan, dan klaim penting sebelum publikasi.</p>' +
    '<h4>Penelusuran awal</h4><div class="research-section">' + esc(discovery) + '</div>' +
    (verification ? '<h4>Pemeriksaan silang</h4><div class="research-section">' + esc(verification) + '</div>' : '') +
    (links ? '<hr><strong>Sumber web (' + (result.sources || []).length + ')</strong><div class="research-sources">' + links + '</div>' : '');
  $("researchOutput").hidden = false;
}
function recommendMusic(topic, researchText) {
  const t = `${topic} ${researchText}`.toLowerCase();
  let mood = "cinematic documentary ambient instrumental";
  if (/misteri|kematian|kriminal|rahasia|gelap|tragedi|horror/.test(t)) mood = "dark suspense mystery cinematic";
  else if (/lucu|komedi|meme|brainrot|viral/.test(t)) mood = "playful quirky upbeat comedy";
  else if (/sejarah|kerajaan|perang|tokoh|diana|tragedi/.test(t)) mood = "historical epic orchestral documentary";
  else if (/psikologi|mental|otak|emosi|hubungan/.test(t)) mood = "emotional thoughtful piano ambient";
  else if (/teknologi|masa depan|ai|sains/.test(t)) mood = "futuristic electronic minimal";
  const q = encodeURIComponent(mood + " royalty free instrumental");
  $("musicRecommendation").textContent = `Mood yang disarankan: ${mood}. Pilih track yang durasinya cukup, periksa lisensi, lalu upload ke tab Audio. Rekomendasi ini berdasarkan topik dan bukan pemutaran otomatis.`;
  $("musicLinks").innerHTML = [
    ["Free Music Archive",`https://freemusicarchive.org/search/?quicksearch=${q}`],
    ["Pixabay Music",`https://pixabay.com/music/search/${encodeURIComponent(mood)}/`],
    ["Incompetech",`https://incompetech.com/music/royalty-free/music.html?genreID=0&s=${q}`],
    ["ccMixter",`https://ccmixter.org/search?search= ${q}`]
  ].map(([n,u])=>`<a href="${u}" target="_blank" rel="noopener">${n} ↗</a>`).join("");
  $("musicLinks").hidden = false;
}

$("btnStoryboard").addEventListener("click", async () => {
  const topic = $("topic").value.trim();
  if (!topic) { $("topic").focus(); return; }
  $("btnStoryboard").disabled = true; $("btnGenerate").disabled = true;
  state.topic = topic;
  $("storyboardStatus").textContent = "⏳ AI utama OpenRouter · Gemini otomatis menjadi cadangan…";
  setStatus("Membuat storyboard dengan AI utama/cadangan…", "busy");
  try {
    const target = state.autoDur ? 60 : Number(state.manualDur || 60);
    storyboardDraft = await StoryboardDirector.generate(topic, state.theme, target);
    const rows = storyboardDraft.scenes.map((sc,i)=>`${String(i+1).padStart(2,"0")} · ${sc.beat || "Scene"}\nNarasi: ${sc.narration || ""}\nVisual: ${sc.visual || ""}\nAksi karakter: ${sc.character_action || ""}\nLingkungan: ${sc.environment || ""}\nKamera: ${sc.camera || ""}\nFX: ${sc.fx || ""} · SFX: ${sc.sfx || ""}`).join("\n\n");
    $("storyboardOutput").textContent = rows; $("storyboardOutput").hidden = false;
    state.scenes = storyboardDraft.scenes.map((sc,i)=>blankScene({
      type:i===0?"hook":i===storyboardDraft.scenes.length-1?"cta":"point", text:String(sc.narration||""), headline:String(sc.headline||""),
      keywords:String(sc.keywords_en||""), imagePrompt:String(sc.image_prompt||[sc.environment,sc.visual].filter(Boolean).join(". ")), shot:String(sc.camera||"wide"),
      animation:[sc.character_action,sc.environment,sc.visual,sc.fx].filter(Boolean).join("; "), beat:sc.beat||"", sfxCue:sc.sfx||""
    }));
    state.selected=0; syncTimeline(); state.time=0; renderTimeline(); fillInspector(); refreshFullScript(); draw();
    $("approvedScript").value = state.scenes.map(sc=>sc.text).join("\n\n");
    $("btnApplyScript").disabled=false; $("scriptStatus").textContent="Storyboard siap. Edit atau upload script final, lalu tekan Terapkan script.";
    $("storyboardStatus").textContent=`✓ ${state.scenes.length} scene dibuat oleh ${storyboardDraft.providerLabel || storyboardDraft.model} langsung berdasarkan topik.${storyboardDraft.fallbackUsed ? " OpenRouter gagal, Gemini mengambil alih otomatis." : ""} Periksa klaim terbaru sebelum publikasi.`;
    recommendMusic(topic, topic); setStatus("Storyboard siap · menunggu persetujuan script");
  } catch(err) { $("storyboardStatus").textContent=`✗ ${err.message}`; setStatus("Storyboard gagal", "error"); }
  finally { $("btnStoryboard").disabled=false; $("btnGenerate").disabled=false; }
});

$("scriptUpload").addEventListener("change", async e => {
  const f=e.target.files?.[0]; e.target.value=""; if(!f)return;
  if(f.size>2*1024*1024){$("scriptStatus").textContent="File terlalu besar (maksimum 2 MB).";return;}
  $("approvedScript").value=await f.text(); $("scriptStatus").textContent=`File ${f.name} dimuat. Tekan Terapkan script untuk membagi narasi ke scene.`; $("btnApplyScript").disabled=false;
});
$("btnApplyScript").addEventListener("click",()=>{
  const raw=$("approvedScript").value.trim(); if(!raw||!state.scenes.length){$("scriptStatus").textContent="Buat storyboard dan isi script terlebih dahulu.";return;}
  let parts=raw.split(/\n\s*\n/).map(x=>x.trim()).filter(Boolean);
  if(parts.length<2){const sentences=raw.match(/[^.!?]+[.!?]+|[^.!?]+$/g)||[raw];parts=sentences.map(x=>x.trim()).filter(Boolean);}
  const n=state.scenes.length;
  if(parts.length!==n){const words=raw.split(/\s+/);const target=Math.ceil(words.length/n);parts=[];for(let i=0;i<words.length;i+=target)parts.push(words.slice(i,i+target).join(" "));}
  state.scenes.forEach((sc,i)=>{sc.text=parts[i]||"";}); syncTimeline(); refreshFullScript(); renderTimeline(); fillInspector(); draw();
  $("scriptStatus").textContent=`✓ Script diterapkan ke ${state.scenes.length} scene. Periksa tiap scene di timeline.`; $("btnGenerate").disabled=false; setStatus("Script final diterapkan"); saveSoon();
});

async function searchSfxAssets() {
  const q=$("sfxSearchQuery").value.trim(); if(!q)return;
  if(!ApiKeys.values.freesound){$("sfxSearchStatus").textContent="Masukkan Freesound API key pada tab API, lalu simpan.";return;}
  $("btnSfxSearch").disabled=true; $("sfxSearchStatus").textContent="Mencari aset SFX di Freesound…";
  try {
    const url=`https://freesound.org/apiv2/search/text/?query=${encodeURIComponent(q)}&fields=id,name,username,duration,license,previews,url&page_size=12&sort=score&token=${encodeURIComponent(ApiKeys.values.freesound)}`;
    const data=await fetchJsonTimeout(url,{},18000); const results=data.results||[];
    $("sfxResults").innerHTML=results.length?results.map(x=>`<div class="sfx-result"><div class="grow"><strong>${esc(x.name)}</strong><small>${esc(x.username)} · ${Number(x.duration||0).toFixed(1)}s · ${esc((x.license||"").split("/").pop())}</small><audio controls preload="none" src="${esc(x.previews?.["preview-hq-mp3"]||x.previews?.["preview-lq-mp3"]||"")}" style="width:100%;height:30px"></audio></div><a href="${esc(x.url||`https://freesound.org/s/${x.id}/`)}" target="_blank" rel="noopener">Sumber ↗</a></div>`).join(""):"Tidak ada hasil. Coba kata kunci lain.";
    $("sfxSearchStatus").textContent=`Ditemukan ${results.length} hasil. Preview di sini, lalu buka sumber untuk memeriksa dan mengunduh lisensi/aset.`;
  } catch(err){$("sfxSearchStatus").textContent=`Pencarian SFX gagal: ${err.message}`;}
  finally{$("btnSfxSearch").disabled=false;}
}
$("btnSfxSearch").addEventListener("click",searchSfxAssets);
$("sfxSearchQuery").addEventListener("keydown",e=>{if(e.key==="Enter")searchSfxAssets();});

async function generate() {
  if (!state.scenes.length) { $("scriptStatus").textContent="Selesaikan riset, storyboard, dan terapkan script sebelum membuat preview."; return; }
  if (!$("btnGenerate").disabled && !$("approvedScript").value.trim()) { $("scriptStatus").textContent="Script final belum diisi."; return; }
  stop(); state.topic=$("topic").value.trim()||state.topic; MediaStore.cache?.clear?.();
  $("btnGenerate").disabled=true; genStatus("⏳ Menyiapkan visual scene dan aset animasi…"); setStatus("Menyiapkan visual…","busy");
  try {
    let next=0,found=0; const work=async()=>{while(next<state.scenes.length){const sc=state.scenes[next++];await searchMediaFor(sc);if(sc.media?.candidates?.length)found++;}};
    await Promise.all([work(),work(),work()]);
    state.selected=0; syncTimeline(); renderTimeline(); fillInspector(); draw();
    genStatus(`✓ Preview siap. Aset visual tersedia untuk ${found}/${state.scenes.length} scene. Periksa animasi, tema, skill, musik, dan SFX sebelum render.`);
    setStatus(`Preview siap · ${state.scenes.length} scene · ${state.duration.toFixed(1)} dtk`); saveSoon();
  } catch(err){genStatus(`✗ ${esc(err.message)}`);setStatus("Gagal menyiapkan preview","error");}
  finally{$("btnGenerate").disabled=false;}
}
$("btnGenerate").addEventListener("click", generate);
if ($("characterAnimation")) $("characterAnimation").addEventListener("change", e => {
  state.characterAnimation = e.target.checked; requestDraw(); saveSoon();
});
if ($("animationMode")) $("animationMode").addEventListener("change", e => {
  state.animationMode = ["hybrid", "full2d", "static"].includes(e.target.value) ? e.target.value : "hybrid";
  requestDraw(); saveSoon();
});

/* ------------------------------------------------------------------ */
/* Panel kiri: tab, tema, skill, format                                */
/* ------------------------------------------------------------------ */
document.querySelectorAll(".tab").forEach(tab => tab.addEventListener("click", () => openTab(tab.dataset.tab)));
function openTab(name) {
  document.querySelectorAll(".tab").forEach(t => t.classList.toggle("active", t.dataset.tab === name));
  document.querySelectorAll(".pane").forEach(p => p.classList.toggle("active", p.dataset.pane === name));
  if (name === "skills" && !skillSearchDone) searchSkills(true);
}
$("linkSkills").addEventListener("click", e => { e.preventDefault(); openTab("skills"); });

function renderThemes() {
  $("themeGrid").innerHTML = Object.entries(STYLE_PRESETS).map(([k, t]) => `
    <button type="button" class="theme-card ${k === state.theme ? "active" : ""}" data-k="${k}">
      <span class="sw" style="background:linear-gradient(135deg,${t.bg[0]},${t.bg[1]})"><i style="background:${t.accent}"></i></span>
      <span style="font-family:${FONT_STACK[t.font]}">${esc(t.label)}</span>
    </button>`).join("");
}
$("themeGrid").addEventListener("click", e => {
  const b = e.target.closest(".theme-card");
  if (!b) return;
  state.theme = b.dataset.k;
  renderThemes();
  sceneChanged();
  restartIfPlaying();
});

function renderAspect() {
  document.querySelectorAll("#aspectChips .chip").forEach(c => c.classList.toggle("active", c.dataset.aspect === state.aspect));
}
$("aspectChips").addEventListener("click", e => {
  const c = e.target.closest(".chip");
  if (!c) return;
  state.aspect = c.dataset.aspect;
  renderAspect();
  applyStageSize();
  RichText.cache.clear();
  draw();
  saveSoon();
});

$("duration").addEventListener("change", e => { state.manualDur = Math.max(6, Math.min(180, Number(e.target.value) || 30)); sceneChanged(); });
$("autoDur").addEventListener("change", e => {
  state.autoDur = e.target.checked;
  $("duration").disabled = state.autoDur || Boolean(state.vo.buffer);
  sceneChanged();
  if (state.autoDur) $("duration").value = Math.round(state.duration);
});
$("beatSync").addEventListener("change", e => { state.beatSync = e.target.checked; sceneChanged(); });
$("topic").addEventListener("input", e => { state.topic = e.target.value; saveSoon(); });

/* ---------------- Skill ---------------- */
let bundledSkills = [];
let searchResults = [];
let skillSearchDone = false;

function populateSkillSelect() {
  const b = BUILTIN_SKILLS.map(s => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join("");
  const inst = SkillRegistry.installed.map(s => `<option value="${esc(s.id)}">${esc(s.name)}${s.repo ? ` · ${esc(s.repo)}` : ""}</option>`).join("");
  $("skillSelect").innerHTML = `<optgroup label="Bawaan">${b}</optgroup>${inst ? `<optgroup label="Terpasang">${inst}</optgroup>` : ""}`;
  if (!SkillRegistry.isInstalled(state.skillId)) state.skillId = BUILTIN_SKILLS[0].id;
  $("skillSelect").value = state.skillId;
  updateSkillDesc();
}
function updateSkillDesc() {
  const s = skill();
  $("skillDesc").innerHTML = `${state.tempSkill ? "<b>Mencoba:</b> " : ""}${esc(s.description || "")} <span class="tag">${esc(s.layout)}</span><span class="tag">${esc(s.transition)}</span>${state.tempSkill ? ' <button class="btn ghost tiny" id="btnEndTry" type="button">Selesai mencoba</button>' : ""}`;
  const b = $("btnEndTry");
  if (b) b.onclick = () => { state.tempSkill = null; onSkillChanged(); renderSkills(); };
}
function onSkillChanged() {
  RichText.cache.clear();
  updateSkillDesc();
  sceneChanged();
  restartIfPlaying();
}
$("skillSelect").addEventListener("change", e => { state.tempSkill = null; state.skillId = e.target.value; onSkillChanged(); renderSkills(); });

function skillCard(s) {
  const inst = SkillRegistry.isInstalled(s.id);
  const trying = state.tempSkill && state.tempSkill.id === s.id;
  const origin = s.repo ? `<a href="${esc(s.repoUrl)}" target="_blank" rel="noopener">${esc(s.repo)}</a>${s.stars ? ` · ★ ${s.stars}` : ""}` : "bawaan repo ini";
  return `<div class="skill-card ${trying ? "current" : ""}" data-id="${esc(s.id)}">
    <div class="skill-head"><strong>${esc(s.name)}</strong><span class="tag">${esc(s.layout)}</span></div>
    <div class="hint">${esc(s.description || "")}</div>
    <div class="hint">oleh ${esc(s.author || "?")} · ${origin}</div>
    <div class="actions">
      <button class="btn ghost tiny act-try" type="button">${trying ? "✓ Sedang dicoba" : "▶ Coba"}</button>
      ${inst ? '<button class="btn ghost tiny" type="button" disabled>✓ Terpasang</button>' : '<button class="btn secondary tiny act-install" type="button">+ Pasang</button>'}
    </div></div>`;
}
function renderSkills() {
  const list = [...bundledSkills, ...searchResults.filter(s => !bundledSkills.some(b => b.id === s.id))];
  $("skillResults").innerHTML = list.map(skillCard).join("");
  $("installedSkills").innerHTML = SkillRegistry.installed.length
    ? SkillRegistry.installed.map(s => `<div class="skill-card ${s.id === state.skillId ? "current" : ""}" data-id="${esc(s.id)}">
        <div class="skill-head"><strong>${esc(s.name)}</strong><span class="tag">${esc(s.layout)}</span></div>
        <div class="actions"><button class="btn ghost tiny act-use" type="button">Pakai</button><button class="btn ghost tiny act-remove" type="button">Hapus</button></div></div>`).join("")
    : '<p class="hint">Belum ada skill terpasang.</p>';
}
const findSkill = id => [...bundledSkills, ...searchResults, ...SkillRegistry.installed].find(s => s.id === id);
["skillResults", "installedSkills"].forEach(id => $(id).addEventListener("click", e => {
  const card = e.target.closest(".skill-card");
  const s = card && findSkill(card.dataset.id);
  if (!s) return;
  if (e.target.closest(".act-try")) {
    stop();
    state.tempSkill = s;
    onSkillChanged();
    renderSkills();
    if (state.scenes.length) { state.time = 0; play(); }
  } else if (e.target.closest(".act-install")) {
    SkillRegistry.install(s);
    state.tempSkill = null;
    state.skillId = s.id;
    populateSkillSelect();
    onSkillChanged();
    renderSkills();
  } else if (e.target.closest(".act-use")) {
    state.tempSkill = null;
    state.skillId = s.id;
    populateSkillSelect();
    onSkillChanged();
    renderSkills();
  } else if (e.target.closest(".act-remove")) {
    SkillRegistry.uninstall(s.id);
    if (state.skillId === s.id) state.skillId = BUILTIN_SKILLS[0].id;
    populateSkillSelect();
    onSkillChanged();
    renderSkills();
  }
}));

async function searchSkills(auto = false) {
  skillSearchDone = true;
  const q = $("skillQuery").value.trim();
  if (auto) {
    try {
      const c = JSON.parse(sessionStorage.getItem("mfpro_skill_search") || "null");
      if (c && Date.now() - c.at < 3600e3 && c.q === q) {
        searchResults = c.skills;
        $("skillStatus").textContent = `${c.skills.length} skill dari GitHub (tersimpan sementara).`;
        renderSkills();
        return;
      }
    } catch (_) {}
  }
  $("btnSkillSearch").disabled = true;
  $("skillStatus").textContent = "⏳ Mencari skill di GitHub…";
  try {
    const { repoCount, skills } = await SkillRegistry.searchGitHub(q);
    searchResults = skills;
    try { sessionStorage.setItem("mfpro_skill_search", JSON.stringify({ at: Date.now(), q, skills })); } catch (_) {}
    $("skillStatus").textContent = repoCount
      ? `Ditemukan ${skills.length} skill dari ${repoCount} repo bertopik motionforge-skill.`
      : `Belum ada repo publik bertopik "motionforge-skill"${q ? " untuk kata kunci itu" : ""}. Di bawah ini paket skill bawaan.`;
  } catch (err) {
    $("skillStatus").textContent = err.message;
  } finally {
    $("btnSkillSearch").disabled = false;
    renderSkills();
  }
}
$("btnSkillSearch").addEventListener("click", () => searchSkills(false));
$("skillQuery").addEventListener("keydown", e => { if (e.key === "Enter") searchSkills(false); });
$("btnSkillRepo").addEventListener("click", async () => {
  const repo = SkillRegistry.parseRepoInput($("skillRepo").value);
  if (!repo) return;
  $("btnSkillRepo").disabled = true;
  $("skillStatus").textContent = `⏳ Mengambil skill dari ${repo}…`;
  try {
    const skills = await SkillRegistry.loadFromRepo(repo);
    if (!skills.length) throw new Error(`Tidak ada motionforge-skills.json yang valid di ${repo}.`);
    searchResults = [...skills, ...searchResults.filter(s => !skills.some(k => k.id === s.id))];
    $("skillStatus").textContent = `✓ ${skills.length} skill dari ${repo}. Klik Coba atau Pasang.`;
  } catch (err) {
    $("skillStatus").textContent = err.message;
  } finally {
    $("btnSkillRepo").disabled = false;
    renderSkills();
  }
});

/* ---------------- Audio & VO ---------------- */
$("musicOn").addEventListener("change", e => { state.musicOn = e.target.checked; sceneChanged({ timeline: true }); restartIfPlaying(); });
let musicObjectUrl = null;
function updateMusicUi() {
  const has = Boolean(AudioEngine.bgmBuffer);
  $("btnMusicRemove").hidden = !has;
  $("musicStatus").textContent = has
    ? `♫ Musik aktif: ${AudioEngine.bgmName || "Track lokal"} · ${AudioEngine.bgmBuffer.duration.toFixed(1)} detik. Musik ini dipakai saat preview dan render.`
    : "Upload MP3, WAV, M4A atau OGG dari HP. Musik tersimpan lokal di browser dan dipakai saat preview maupun render.";
}
$("musicFile").addEventListener("change", async e => {
  const f = e.target.files && e.target.files[0]; e.target.value = ""; if (!f) return;
  if (f.size > 80 * 1024 * 1024) { $("musicStatus").textContent = "File terlalu besar. Maksimum 80 MB."; return; }
  try {
    stop(); setStatus("Memuat musik…", "busy");
    const blob = f.slice(0, f.size, f.type || "audio/mpeg");
    const buffer = await AudioEngine.ensure().decodeAudioData(await blob.arrayBuffer());
    await AssetDB.put("music:user", blob);
    AudioEngine.bgmBuffer = buffer; AudioEngine.bgmName = f.name; AudioEngine.bgmUrl = "indexeddb:music:user";
    if (musicObjectUrl) URL.revokeObjectURL(musicObjectUrl);
    musicObjectUrl = URL.createObjectURL(blob); updateMusicUi(); saveSoon(); restartIfPlaying();
    setStatus(`♫ Musik dimuat · ${buffer.duration.toFixed(1)} detik`);
  } catch (err) { $("musicStatus").textContent = `Musik gagal dibaca: ${err.message}`; setStatus("Gagal memuat musik", "error"); }
});
$("btnMusicRemove").addEventListener("click", async () => {
  stop(); AudioEngine.bgmBuffer = null; AudioEngine.bgmName = ""; AudioEngine.bgmUrl = null;
  if (musicObjectUrl) URL.revokeObjectURL(musicObjectUrl); musicObjectUrl = null;
  try { await AssetDB.put("music:user", new Blob([])); } catch (_) {}
  updateMusicUi(); restartIfPlaying(); setStatus("Musik upload dilepas");
});
$("musicVol").addEventListener("change", e => { state.musicVol = Number(e.target.value); saveSoon(); restartIfPlaying(); });
$("sfxOn").addEventListener("change", e => { state.sfxOn = e.target.checked; saveSoon(); restartIfPlaying(); });
$("sfxStyle").addEventListener("change", e => { state.sfxStyle = e.target.value; saveSoon(); restartIfPlaying(); });
$("sfxVol").addEventListener("input", e => { state.sfxVol = Number(e.target.value); saveSoon(); });
$("sfxVol").addEventListener("change", restartIfPlaying);

async function setVoBuffer(buffer, name) {
  state.vo.buffer = buffer;
  state.vo.name = name;
  const an = VoiceOver.analyze(buffer);
  state.vo.segments = an.segments;
  // potong hening di awal otomatis (sisakan 0,15 dtk)
  state.vo.offset = Math.max(0, Number((an.first - 0.15).toFixed(2)));
  const endTrim = an.last + 0.5;
  state.vo.trim = endTrim < buffer.duration - 0.3 ? Number((endTrim - state.vo.offset).toFixed(2)) : 0;
  updateVoUi();
  sceneChanged();
  setStatus(`VO "${name}" · ${voLength().toFixed(1)} dtk · ${an.segments.length} segmen bicara`);
}

function updateVoUi() {
  const has = Boolean(state.vo.buffer);
  $("btnVoRemove").hidden = !has;
  $("voTiming").hidden = !has;
  $("voSyncWrap").hidden = !has;
  $("voWaveWrap").hidden = !has;
  $("voOffset").value = state.vo.offset;
  $("voTrim").value = state.vo.trim;
  $("voSync").checked = state.vo.sync;
  $("duration").disabled = state.autoDur || has;
  $("voInfo").textContent = has
    ? `🎙 ${state.vo.name} — durasi video mengikuti VO (${voLength().toFixed(1)} dtk). Hening di awal & akhir dipotong otomatis.`
    : "Rekam narasi langsung dari mikrofon sambil membaca script, atau unggah file audio.";
  if (has) drawWave();
}

function drawWave() {
  const cv = $("voWave");
  const buf = state.vo.buffer;
  cv.width = cv.clientWidth * 2 || 600;
  const c = cv.getContext("2d");
  const { width: W, height: H } = cv;
  c.clearRect(0, 0, W, H);
  const data = buf.getChannelData(0);
  const step = Math.max(1, Math.floor(data.length / W));
  const dur = buf.duration;
  // segmen bicara
  c.fillStyle = "rgba(124,92,255,0.25)";
  (state.vo.segments || []).forEach(([a, b]) => c.fillRect(a / dur * W, 0, (b - a) / dur * W, H));
  c.fillStyle = "#b6a6ff";
  for (let x = 0; x < W; x++) {
    let mx = 0;
    for (let k = 0; k < step; k += 4) mx = Math.max(mx, Math.abs(data[x * step + k] || 0));
    const hh = Math.max(1, mx * H * 0.9);
    c.fillRect(x, (H - hh) / 2, 1, hh);
  }
  // jendela terpakai
  const a = state.vo.offset / dur * W;
  const b = (state.vo.offset + voLength()) / dur * W;
  c.fillStyle = "rgba(0,0,0,0.55)";
  c.fillRect(0, 0, a, H);
  c.fillRect(b, 0, W - b, H);
}

$("voFile").addEventListener("change", async e => {
  const f = e.target.files[0];
  e.target.value = "";
  if (!f) return;
  try {
    setStatus("Membaca audio…", "busy");
    const buf = await AudioEngine.ensure().decodeAudioData(await f.arrayBuffer());
    await setVoBuffer(buf, f.name);
  } catch (err) {
    setStatus(`Audio tidak bisa dibaca: ${err.message}`, "error");
  }
});
$("btnVoRemove").addEventListener("click", () => {
  stop();
  state.vo = { buffer: null, name: "", offset: 0, trim: 0, segments: null, sync: state.vo.sync };
  updateVoUi();
  sceneChanged();
});
["voOffset", "voTrim"].forEach(id => $(id).addEventListener("change", e => {
  const v = Math.max(0, Number(e.target.value) || 0);
  if (id === "voOffset") state.vo.offset = Math.min(v, (state.vo.buffer?.duration || 1) - 0.5);
  else state.vo.trim = v;
  updateVoUi();
  sceneChanged();
}));
$("voSync").addEventListener("change", e => { state.vo.sync = e.target.checked; sceneChanged(); });

let recording = false;
$("btnRecord").addEventListener("click", async () => {
  if (!recording) {
    if (!VoiceOver.supportsRecording()) { setStatus("Browser tidak mendukung rekam mikrofon", "error"); return; }
    try {
      stop();
      await VoiceOver.startRecording(level => { $("voMeter").firstElementChild.style.width = `${Math.round(level * 100)}%`; });
      recording = true;
      $("btnRecord").textContent = "■ Selesai rekam";
      $("btnRecord").classList.add("recording");
      $("voMeter").hidden = false;
      const tp = $("teleprompter");
      tp.hidden = !state.scenes.length;
      tp.innerHTML = state.scenes.map(s => `<p>${esc(RichText.strip(s.text))}</p>`).join("");
      setStatus("● Merekam… baca script dengan jeda singkat antar scene", "busy");
    } catch (err) {
      setStatus(`Mikrofon tidak bisa diakses: ${err.message}`, "error");
    }
  } else {
    recording = false;
    $("btnRecord").textContent = "● Rekam";
    $("btnRecord").classList.remove("recording");
    $("voMeter").hidden = true;
    $("teleprompter").hidden = true;
    try {
      const blob = await VoiceOver.stopRecording();
      const buf = await AudioEngine.ensure().decodeAudioData(await blob.arrayBuffer());
      await setVoBuffer(buf, "Rekaman mikrofon");
    } catch (err) {
      setStatus(`Rekaman gagal: ${err.message}`, "error");
    }
  }
});

/* ---------------- Brand ---------------- */
$("brandName").addEventListener("input", e => { state.brand.name = e.target.value; requestDraw(); saveSoon(); });
$("brandCta").addEventListener("input", e => { state.brand.cta = e.target.value; requestDraw(); saveSoon(); });
$("watermark").addEventListener("change", e => { state.brand.watermark = e.target.checked; requestDraw(); saveSoon(); });
$("showProgress").addEventListener("change", e => { state.showProgress = e.target.checked; requestDraw(); saveSoon(); });
$("subPos").addEventListener("change", e => { state.subPos = e.target.value; RichText.cache.clear(); requestDraw(); saveSoon(); });
$("subScale").addEventListener("change", e => { state.subScale = Number(e.target.value); requestDraw(); saveSoon(); });

function setLogo(dataUrl) {
  state.brand.logo = dataUrl || "";
  $("logoPreview").hidden = !dataUrl;
  if (!dataUrl) { state.logoImg = null; requestDraw(); return; }
  $("logoPreview").src = dataUrl;
  const img = new Image();
  img.onload = () => { state.logoImg = img; requestDraw(); };
  img.src = dataUrl;
}
$("logoFile").addEventListener("change", e => {
  const f = e.target.files[0];
  e.target.value = "";
  if (!f) return;
  const img = new Image();
  img.onload = () => {
    const s = 256 / Math.max(img.width, img.height);
    const cv = document.createElement("canvas");
    cv.width = Math.round(img.width * Math.min(1, s));
    cv.height = Math.round(img.height * Math.min(1, s));
    cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
    setLogo(cv.toDataURL("image/png"));
    URL.revokeObjectURL(img.src);
    saveSoon();
  };
  img.src = URL.createObjectURL(f);
});
$("btnLogoRemove").addEventListener("click", () => { setLogo(""); saveSoon(); });

/* ---------------- API ---------------- */
function fillKeys() {
  $("keyOpenRouter").value = ApiKeys.values.openrouter || "";
  $("keyGemini").value = ApiKeys.values.gemini || "";
  $("keyCloudflareWorker").value = ApiKeys.values.cloudflareWorker || "";
  $("keyPexels").value = ApiKeys.values.pexels;
  $("keyPixabay").value = ApiKeys.values.pixabay;
  $("keyFreesound").value = ApiKeys.values.freesound;
  const on = Object.entries(ApiKeys.values).filter(([, v]) => v).map(([k]) => k);
  $("keyStatus").textContent = `AI utama OpenRouter: ${ApiKeys.values.openrouter ? "tersimpan" : "belum diisi"} · Gemini cadangan: ${ApiKeys.values.gemini ? "tersimpan" : "belum diisi"} · FLUX Worker: ${ApiKeys.values.cloudflareWorker ? "URL tersimpan" : "belum dikonfigurasi"}. ${on.length ? `Konfigurasi tersimpan: ${on.join(", ")}.` : ""}`;
}
$("btnSaveKeys").addEventListener("click", () => {
  ApiKeys.values.openrouter = $("keyOpenRouter").value.trim();
  ApiKeys.values.gemini = $("keyGemini").value.trim();
  ApiKeys.values.cloudflareWorker = $("keyCloudflareWorker").value.trim();
  ApiKeys.values.pexels = $("keyPexels").value.trim();
  ApiKeys.values.pixabay = $("keyPixabay").value.trim();
  ApiKeys.values.freesound = $("keyFreesound").value.trim();
  ApiKeys.save();
  MediaSearch.cache.clear();
  fillKeys();
  $("keyStatus").textContent = `✓ Tersimpan. ${$("keyStatus").textContent}`;
});


/* ------------------------------------------------------------------ */
/* Script & Social Caption Studio                                      */
/* ------------------------------------------------------------------ */
function fullScriptText() {
  return state.scenes.map(sc => String(sc.text || "").replace(/\s+/g, " ").trim()).filter(Boolean).join("\n\n");
}
function activeScriptText() {
  return ($("fullScript")?.value || "").trim() || fullScriptText();
}
function refreshFullScript() {
  const el = $("fullScript");
  if (!el) return;
  const active = document.activeElement === el;
  if (!active) el.value = fullScriptText();
}
async function copyTextSafe(value, success) {
  const text = String(value || "").trim();
  if (!text) { setStatus("Belum ada teks untuk disalin", "error"); return; }
  try {
    await navigator.clipboard.writeText(text);
    setStatus(`✓ ${success}`);
  } catch (_) {
    const area = document.createElement("textarea");
    area.value = text; document.body.appendChild(area); area.select();
    try { document.execCommand("copy"); setStatus(`✓ ${success}`); }
    catch (_) { download(text, "teks-motionforge.txt", "text/plain"); }
    area.remove();
  }
}
$("btnCopyScript").addEventListener("click", () => copyTextSafe($("fullScript").value || fullScriptText(), "Full script disalin"));
$("btnDownloadScript").addEventListener("click", () => {
  const text = $("fullScript").value || fullScriptText();
  if (text.trim()) download(text, `${slug(state.topic)}-voice-over.txt`, "text/plain;charset=utf-8");
});
function captionFallbacks() {
  const topic = String(state.topic || "video ini").trim();
  const narration = activeScriptText();
  const first = narration.split(/[.!?…]\s/).find(Boolean) || topic;
  const short = first.length > 150 ? first.slice(0,147).trim() + "..." : first;
  const tags = [...new Set((topic.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) || []).filter(w => !["yang","dari","untuk","dengan","tentang","dalam","atau","pada"].includes(w)))].slice(0,4);
  const hashtag = [...tags.map(t => "#" + t.replace(/[^\p{L}\p{N}]/gu,"")), "#shorts", "#fyp", "#edukasi"].join(" ");
  return {
    youtube: `${short}\n\nTonton sampai akhir untuk memahami cerita lengkapnya.\n\n${hashtag} #YouTubeShorts`,
    instagram: `${short}\n\nSimpan postingan ini kalau kamu merasa informasinya bermanfaat, dan bagikan ke temanmu.\n\n${hashtag} #ReelsIndonesia #KontenEdukasi`,
    tiktok: `${short}\n\nKamu baru tahu atau sudah pernah dengar? Tulis pendapatmu di komentar!\n\n${hashtag} #TikTokIndonesia`
  };
}
async function generateSocialCaptions() {
  if (!state.scenes.length) { $("captionStatus").textContent = "Buat video terlebih dahulu agar caption sesuai dengan narasi."; return; }
  const btn = $("btnGenerateCaptions");
  btn.disabled = true;
  $("captionStatus").textContent = ApiKeys.values.openrouter ? "AI utama/cadangan sedang menyusun caption untuk 3 platform…" : "Menyusun caption lokal dari topik dan narasi…";
  const fallback = captionFallbacks();
  try {
    if (!ApiKeys.values.openrouter && !ApiKeys.values.gemini) throw new Error("Isi API key OpenRouter atau Gemini terlebih dahulu.");
    const prompt = `Buat caption publikasi Bahasa Indonesia berdasarkan topik dan naskah video. Jangan clickbait palsu atau menambah fakta baru. YouTube Shorts: hook, ringkasan, CTA, 3–5 hashtag termasuk #Shorts. Instagram Reels: hangat, ajakan simpan/bagikan, 5–8 hashtag. TikTok: singkat, conversational, pertanyaan pemancing komentar, 3–6 hashtag. Balas JSON dengan key youtube, instagram, tiktok, masing-masing string.\nTOPIK: ${state.topic}\nNASKAH:\n${activeScriptText().slice(0,9000)}`;
    const response = await AITextRouter.chatJSON(prompt, { json: true, temperature: 0.75, maxTokens: 2200, timeoutMs: 45000, validate: result => { if (!result?.youtube || !result?.instagram || !result?.tiktok) throw new Error("Format caption tidak lengkap."); } });
    const result = response.json;
    $("captionYoutube").value = result.youtube;
    $("captionInstagram").value = result.instagram;
    $("captionTiktok").value = result.tiktok;
    $("captionStatus").textContent = `✓ Caption dibuat melalui ${response.providerLabel || response.model}.${response.fallbackUsed ? " Gemini mengambil alih setelah OpenRouter gagal." : ""}`;
  } catch (err) {
    $("captionYoutube").value = fallback.youtube;
    $("captionInstagram").value = fallback.instagram;
    $("captionTiktok").value = fallback.tiktok;
    $("captionStatus").textContent = `AI tidak tersedia; caption lokal digunakan. ${err.message}`;
  } finally { btn.disabled = false; }
}
$("btnGenerateCaptions").addEventListener("click", generateSocialCaptions);
document.querySelectorAll("[data-copy-caption]").forEach(btn => btn.addEventListener("click", () => {
  const id = btn.dataset.copyCaption;
  copyTextSafe($(id).value, `${btn.textContent.replace("Copy ","")} disalin`);
}));
refreshFullScript();


/* ---------------- OpenRouter API diagnostics ---------------- */
$("btnTestOpenRouter").addEventListener("click", async () => {
  const key = String($("keyOpenRouter").value || "").trim();
  if (!key) { $("keyStatus").textContent = "Masukkan OpenRouter API key terlebih dahulu."; return; }
  const btn = $("btnTestOpenRouter"); btn.disabled = true;
  $("keyStatus").textContent = "Menguji koneksi OpenRouter · openrouter/free…";
  try {
    const response = await fetchJsonTimeout("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": "Bearer " + key,
        "Content-Type": "application/json",
        "HTTP-Referer": location.origin,
        "X-OpenRouter-Title": "MotionForge Pro"
      },
      body: JSON.stringify({
        model: "openrouter/free",
        messages: [{ role: "user", content: "Reply with exactly: MOTIONFORGE_OPENROUTER_OK" }],
        max_tokens: 96,
        temperature: 0,
        stream: false
      })
    }, 60000);
    const choice = response?.choices?.[0] || null;
    const message = choice?.message || {};
    const raw = message.content;
    const reply = Array.isArray(raw)
      ? raw.map(part => typeof part === "string" ? part : (part?.text || part?.content || "")).join("")
      : typeof raw === "string" ? raw
      : raw && typeof raw === "object" ? (raw.text || raw.content || "")
      : "";
    const usableReply = String(reply || message.refusal || "").trim();
    if (!usableReply) {
      const finish = choice?.finish_reason || choice?.native_finish_reason || "unknown";
      const fields = Object.keys(message).join(", ") || "tidak ada";
      const apiError = response?.error?.message || message?.error?.message || "";
      throw new Error(apiError || `HTTP berhasil, tetapi teks balasan kosong. Model: ${response?.model || "tidak diketahui"}; finish_reason: ${finish}; field message: ${fields}. Coba ulangi atau pilih model teks lain.`);
    }
    ApiKeys.values.openrouter = key;
    ApiKeys.save();
    $("keyStatus").textContent = `✓ OpenRouter terhubung · model: ${response.model || "openrouter/free"} · respons: “${usableReply.slice(0, 100)}” · key tersimpan di perangkat ini.`;
  } catch (err) {
    const status = err?.status ? ` (HTTP ${err.status})` : "";
    const detail = String(err?.message || "Kesalahan tidak diketahui").slice(0, 500);
    $("keyStatus").textContent = `✗ OpenRouter gagal${status}: ${detail}${ApiKeys.values.gemini ? " Gemini cadangan tersimpan; proses storyboard akan mencoba Gemini otomatis." : " Tambahkan Gemini API key agar tersedia cadangan otomatis."}`;
    console.error("OpenRouter connection test failed:", err);
  } finally { btn.disabled = false; }
});

$("btnTestAIRouter").addEventListener("click", async () => {
  const btn = $("btnTestAIRouter"); btn.disabled = true;
  $("keyStatus").textContent = "Menguji jalur AI utama → Gemini cadangan…";
  try {
    const result = await AITextRouter.chat(
      "Reply with exactly: MOTIONFORGE_AI_ROUTER_OK",
      { temperature: 0, maxTokens: 40, timeoutMs: 45000 }
    );
    $("keyStatus").textContent = `✓ Jalur AI berhasil · provider aktif: ${result.providerLabel || result.model}.${result.fallbackUsed ? " OpenRouter gagal dan Gemini mengambil alih otomatis." : " OpenRouter utama berhasil; Gemini siap sebagai cadangan."} Respons: “${result.text.slice(0, 80)}”.`;
  } catch (err) {
    $("keyStatus").textContent = `✗ OpenRouter dan Gemini sama-sama gagal: ${String(err?.message || err).slice(0, 500)}`;
    console.error("AI provider failover test failed:", err);
  } finally { btn.disabled = false; }
});

$("btnTestGemini").addEventListener("click", async () => {
  const key = String($("keyGemini").value || "").trim();
  if (!key) { $("keyStatus").textContent = "Masukkan Gemini API key terlebih dahulu."; return; }
  const btn = $("btnTestGemini"); btn.disabled = true;
  $("keyStatus").textContent = "Menguji Gemini cadangan · gemini-3.5-flash-lite…";
  try {
    const response = await fetchJsonTimeout(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: "Reply with exactly: MOTIONFORGE_GEMINI_OK" }] }],
          generationConfig: { temperature: 0, maxOutputTokens: 32 }
        })
      },
      45000
    );
    const reply = (response?.candidates?.[0]?.content?.parts || [])
      .filter(part => typeof part?.text === "string" && !part.thought)
      .map(part => part.text).join("").trim();
    if (!reply) {
      const reason = response?.candidates?.[0]?.finishReason || response?.promptFeedback?.blockReason || "respons kosong";
      throw new Error(`Gemini merespons tanpa teks: ${reason}`);
    }
    ApiKeys.values.gemini = key;
    ApiKeys.save();
    $("keyStatus").textContent = `✓ Gemini cadangan aktif · gemini-3.5-flash-lite · respons: “${reply.slice(0, 80)}”. Key tersimpan lokal.`;
  } catch (err) {
    const status = err?.status ? ` (HTTP ${err.status})` : "";
    $("keyStatus").textContent = `✗ Gemini gagal${status}: ${String(err?.message || err).slice(0, 500)}`;
    console.error("Gemini connection test failed:", err);
  } finally { btn.disabled = false; }
});

$("btnTestCloudflareImage").addEventListener("click", async () => {
  ApiKeys.values.cloudflareWorker = $("keyCloudflareWorker").value.trim();
  ApiKeys.save();
  const btn = $("btnTestCloudflareImage"); btn.disabled = true;
  $("keyStatus").textContent = "Menguji Cloudflare Workers AI · FLUX Schnell…";
  try {
    const data = await MediaSearch.cloudflareImage("A small red paper boat floating on a deep blue pond at sunrise, cinematic layered 2D illustration", "portrait");
    if (!data?.[0]?.url) throw new Error("Worker tidak mengembalikan gambar.");
    const img = document.createElement("img"); img.src = data[0].url; img.alt = "FLUX image test";
    img.style.cssText = "display:block;max-width:120px;max-height:160px;margin-top:8px;border-radius:8px";
    $("keyStatus").textContent = "✓ Cloudflare FLUX aktif. Gambar uji berhasil dibuat.";
    $("keyStatus").appendChild(document.createElement("br"));
    $("keyStatus").appendChild(img);
  } catch (err) {
    $("keyStatus").textContent = `✗ Cloudflare FLUX gagal: ${err.message}. Periksa URL Worker, binding AI, AI binding dan CORS.`;
  } finally { btn.disabled = false; }
});

/* ---------------- Upload musik lokal ---------------- */
/* ------------------------------------------------------------------ */
/* Render & ekspor                                                     */
/* ------------------------------------------------------------------ */
async function ensureFonts() {
  if (!document.fonts) return;
  const loads = Object.keys(FONT_STACK).map(k => document.fonts.load(R.font(k, 40)).catch(() => {}));
  await Promise.race([Promise.all(loads), new Promise(r => setTimeout(r, 5000))]);
  RichText.cache.clear();
}

function verifyDuration(url) {
  return new Promise(resolve => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.muted = true;
    v.onloadedmetadata = () => {
      if (v.duration === Infinity) {
        v.currentTime = 1e9;
        v.ontimeupdate = () => { v.ontimeupdate = null; resolve(v.duration); };
      } else resolve(v.duration);
    };
    v.onerror = () => resolve(null);
    v.src = url;
    setTimeout(() => resolve(null), 5000);
  });
}

function slug(s) {
  return String(s || "video").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "video";
}

function setBusy(b) {
  ["btnGenerate", "btnRender", "btnPlay", "btnThumb", "seek", "btnAddScene", "btnDupScene", "btnDelScene", "btnMoveLeft", "btnMoveRight", "renderRes", "renderFps"]
    .forEach(id => { $(id).disabled = b; });
}

async function render() {
  if (state.rendering || !state.scenes.length) return;
  stop();
  syncTimeline();
  state.rendering = true;
  state.cancel = false;
  setBusy(true);
  $("btnCancel").hidden = false;
  $("progressWrap").hidden = false;
  $("download").innerHTML = "";
  const progress = (p, label) => {
    $("progressBar").style.width = `${Math.round(p * 100)}%`;
    setStatus(`Render ${Math.round(p * 100)}% · ${label}`, "busy");
  };
  const short = Number($("renderRes").value) === 1080 ? 1080 : 720;
  const fps = Number($("renderFps").value) === 60 ? 60 : 30;
  const { w, h } = dims(short);
  const P = project();
  try {
    progress(0, "Memuat font & gambar…");
    await ensureFonts();
    await MediaStore.waitForScenes(state.scenes);
    const aopts = audioOpts();
    let result;
    if (Exporter.supportsWebCodecs()) {
      try {
        progress(0.01, "Mixing audio…");
        const audioBuffer = await AudioEngine.renderOffline(aopts);
        result = await Exporter.renderMp4({
          width: w, height: h, fps, duration: state.duration, audioBuffer,
          draw: (c, cw, ch, t) => Engine.draw(c, cw, ch, t, P),
          prepareFrame: t => MediaStore.seekForFrame(state.scenes, t),
          onProgress: progress,
          onFrame: cv => { sctx.drawImage(cv, 0, 0, stage.width, stage.height); },
          isCancelled: () => state.cancel
        });
      } catch (err) {
        if (state.cancel) throw err;
        console.warn("WebCodecs gagal, pakai perekaman real-time:", err);
        result = null;
      }
    }
    if (!result) {
      result = await Exporter.renderRealtime({
        width: w, height: h, fps, duration: state.duration, audioOpts: aopts,
        draw: (c, cw, ch, t) => { MediaStore.syncLive(state.scenes, t, true); Engine.draw(c, cw, ch, t, P); },
        onProgress: progress,
        onFrame: cv => { sctx.drawImage(cv, 0, 0, stage.width, stage.height); },
        isCancelled: () => state.cancel
      });
      MediaStore.pauseAll();
    }
    const url = URL.createObjectURL(result.blob);
    const name = `${slug(state.topic)}-${short}p.${result.ext}`;
    const real = await verifyDuration(url);
    const info = `${w}×${h} · ${fps} fps · ${result.info} · ${(result.blob.size / 1048576).toFixed(1)} MB${real ? ` · durasi ${real.toFixed(2)} dtk` : ""}`;
    $("download").innerHTML = `<a class="dl-link" href="${url}" download="${esc(name)}">⬇ Unduh ${esc(name)}</a>
      <p class="hint" id="renderInfo">${esc(info)}</p><video src="${url}" controls playsinline></video>`;
    setStatus(`✓ Video selesai · ${state.duration.toFixed(1)} dtk`);
    progress(1, "Selesai");
    setStatus(`✓ Video selesai · ${info}`);
  } catch (err) {
    console.error(err);
    setStatus(state.cancel ? "Render dibatalkan" : `Render gagal: ${err.message}`, state.cancel ? "" : "error");
  } finally {
    state.rendering = false;
    setBusy(false);
    $("btnCancel").hidden = true;
    draw();
  }
}
$("btnRender").addEventListener("click", render);
$("btnCancel").addEventListener("click", () => { state.cancel = true; });

function download(blobOrText, name, type) {
  const blob = blobOrText instanceof Blob ? blobOrText : new Blob([blobOrText], { type });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
$("btnSrt").addEventListener("click", () => state.cues.length && download(SubtitleExport.srt(state.cues), `${slug(state.topic)}.srt`, "text/plain"));
$("btnVtt").addEventListener("click", () => state.cues.length && download(SubtitleExport.vtt(state.cues), `${slug(state.topic)}.vtt`, "text/vtt"));
$("btnThumb").addEventListener("click", async () => {
  if (!state.scenes.length) return;
  await ensureFonts();
  const { w, h } = dims(1080);
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  Engine.draw(cv.getContext("2d"), w, h, state.time, project());
  cv.toBlob(b => b && download(b, `${slug(state.topic)}-thumbnail.png`), "image/png");
});
$("btnCredits").addEventListener("click", async () => {
  const lines = state.scenes.map((sc, i) => {
    const c = sc.media?.candidates?.[sc.media.index];
    return c ? `Scene ${i + 1}: ${c.title || ""} — ${c.credit || c.source}${c.pageUrl ? ` (${c.pageUrl})` : ""}` : null;
  }).filter(Boolean);
  const text = lines.length ? `Kredit gambar:\n${lines.join("\n")}` : "Tidak ada gambar dari internet.";
  try { await navigator.clipboard.writeText(text); setStatus("✓ Kredit gambar disalin"); }
  catch (_) { download(text, "kredit-gambar.txt", "text/plain"); }
});

/* ------------------------------------------------------------------ */
/* Simpan / muat                                                       */
/* ------------------------------------------------------------------ */
function serialize() {
  return {
    v: 1,
    topic: state.topic, theme: state.theme, skillId: state.skillId, aspect: state.aspect,
    autoDur: state.autoDur, manualDur: state.manualDur, beatSync: state.beatSync,
    musicOn: state.musicOn, musicVol: state.musicVol, sfxOn: state.sfxOn,
    sfxStyle: state.sfxStyle, sfxVol: state.sfxVol, characterAnimation: state.characterAnimation, animationMode: state.animationMode,
    characterReferenceKey: state.characterReferenceKey,
    brand: state.brand, subPos: state.subPos, subScale: state.subScale, showProgress: state.showProgress,
    topicKeywords: state.topicKeywords,
    scenes: state.scenes.map(sc => {
      const validCands = sc.media ? sc.media.candidates.filter(c => !c.local && (!String(c.url).startsWith("data:") || c.assetKey)).map(c => ({
        type:c.type, source:c.source, title:c.title, credit:c.credit, pageUrl:c.pageUrl,
        url:String(c.url).startsWith("data:") ? "" : c.url, assetKey:c.assetKey || ""
      })) : [];
      const curCand = sc.media?.candidates?.[sc.media.index];
      const chosenUrl = (!curCand || curCand.local || String(curCand.url).startsWith("data:")) ? null : curCand.url;
      return {
        id: sc.id, type: sc.type, text: sc.text, headline: sc.headline, kicker: sc.kicker, stat: sc.stat, items: sc.items,
        keywords: sc.keywords, imagePrompt: sc.imagePrompt, animation: sc.animation || "", shot: sc.shot || "", beat: sc.beat || "", sfxCue: sc.sfxCue || "", durLock: sc.durLock,
        media: sc.media ? { candidates: validCands, index: Math.max(0, sc.media.index || 0), query: sc.media.query, chosen: chosenUrl, chosenAssetKey: curCand?.assetKey || "" } : null
      };
    })
  };
}

async function restore(d) {
  if (!d || typeof d !== "object") return;
  for (const k of ["topic", "theme", "skillId", "aspect", "autoDur", "manualDur", "beatSync", "musicOn", "musicVol", "sfxOn", "sfxStyle", "sfxVol", "subPos", "subScale", "showProgress", "topicKeywords", "characterAnimation", "animationMode", "characterReferenceKey"]) {
    if (d[k] !== undefined) state[k] = d[k];
  }
  if (!STYLE_PRESETS[state.theme]) state.theme = DEFAULTS.theme;
  state.brand = { ...DEFAULTS.brand, ...(d.brand || {}) };
  state.scenes = await Promise.all((Array.isArray(d.scenes) ? d.scenes : []).map(async s => {
    const sc = blankScene({
      id: s.id || newId(), type: SCENE_TYPES[s.type] ? s.type : "point", text: String(s.text || ""), headline: String(s.headline || ""),
      kicker: String(s.kicker || ""), stat: s.stat || null, items: Array.isArray(s.items) ? s.items : [],
      keywords: String(s.keywords || ""), imagePrompt: String(s.imagePrompt || ""), animation: String(s.animation || ""), shot: String(s.shot || ""), beat: String(s.beat || ""), sfxCue: String(s.sfxCue || ""), durLock: Number(s.durLock) || null
    });
    if (s.media && Array.isArray(s.media.candidates)) {
      const cands = s.media.candidates.filter(c => c && (/^https?:/.test(c.url) || c.assetKey));
      for (const cand of cands) {
        if (!cand.url && cand.assetKey) {
          try { const blob = await AssetDB.get(cand.assetKey); if (blob) { cand.url = URL.createObjectURL(blob); cand.thumb = cand.url; } } catch (e) { console.warn("Asset restore failed", e); }
        }
      }
      const chosenIndex = s.media.chosenAssetKey ? cands.findIndex(c => c.assetKey === s.media.chosenAssetKey) : cands.findIndex(c => c.url === s.media.chosen);
      const idx = Math.max(0, chosenIndex);
      sc.media = { candidates: cands, index: idx, query: s.media.query || "", locked: Boolean(s.media.chosen || s.media.chosenAssetKey) };
    }
    return sc;
  }));
  setLogo(state.brand.logo);
}

let saveTimer = 0;
function saveSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(serialize())); } catch (_) {}
  }, 400);
}

function syncControls() {
  $("topic").value = state.topic;
  renderThemes();
  renderAspect();
  populateSkillSelect();
  $("duration").value = state.autoDur ? Math.round(state.duration || 30) : state.manualDur;
  $("autoDur").checked = state.autoDur;
  $("duration").disabled = state.autoDur || Boolean(state.vo.buffer);
  $("beatSync").checked = state.beatSync;
  $("musicOn").checked = state.musicOn;
  $("musicVol").value = state.musicVol;
  $("sfxOn").checked = state.sfxOn;
  $("sfxStyle").value = state.sfxStyle || "cinematic";
  $("sfxVol").value = state.sfxVol ?? 0.85;
  $("brandName").value = state.brand.name;
  $("brandCta").value = state.brand.cta;
  $("watermark").checked = state.brand.watermark;
  $("showProgress").checked = state.showProgress;
  if ($("characterAnimation")) $("characterAnimation").checked = state.characterAnimation !== false;
  if ($("animationMode")) $("animationMode").value = state.animationMode || "hybrid";
  $("subPos").value = state.subPos;
  $("subScale").value = String(state.subScale);
}

$("btnExportProject").addEventListener("click", () => download(JSON.stringify(serialize(), null, 2), `${slug(state.topic)}.motionforge.json`, "application/json"));
$("btnImport").addEventListener("click", () => $("importFile").click());
$("importFile").addEventListener("change", async e => {
  const f = e.target.files[0];
  e.target.value = "";
  if (!f) return;
  try {
    stop();
    await restore(JSON.parse(await f.text()));
    afterLoad();
    setStatus(`✓ Proyek "${state.topic}" dibuka`);
  } catch (err) {
    setStatus(`File proyek tidak valid: ${err.message}`, "error");
  }
});
$("btnReset").addEventListener("click", () => {
  if (!confirm("Reset proyek? Semua scene & pengaturan kembali ke awal (API key & skill terpasang tetap).")) return;
  stop();
  Object.assign(state, structuredClone(DEFAULTS));
  state.scenes = [];
  state.selected = -1;
  state.time = 0;
  state.tempSkill = null;
  state.characterReference = "";
  state.characterReferenceKey = "";
  state.vo = { buffer: null, name: "", offset: 0, trim: 0, segments: null, sync: true };
  setLogo("");
  try { localStorage.removeItem(STORE_KEY); } catch (_) {}
  afterLoad();
  updateVoUi();
  genStatus("");
  $("download").innerHTML = "";
  setStatus("Proyek direset");
});

function afterLoad() {
  syncTimeline();
  syncControls();
  applyStageSize();
  state.selected = state.scenes.length ? 0 : -1;
  if (state.scenes.length && state.time === 0) { state.time = Math.min(1.3, state.duration); state.poster = true; }
  renderTimeline();
  fillInspector();
  refreshFullScript();
  draw();
  saveSoon();
}

window.addEventListener("resize", () => { renderTimeline(); });

/* ------------------------------------------------------------------ */
/* Init                                                                */
/* ------------------------------------------------------------------ */
async function loadCharacterReference() {
  if (!state.characterReferenceKey) { state.characterReference = ""; return; }
  const refBlob = await AssetDB.get(state.characterReferenceKey);
  if (!refBlob) { state.characterReference = ""; return; }
  state.characterReference = await new Promise((resolve, reject) => {
    const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(refBlob);
  });
}

(async function init() {
  ApiKeys.load();
  fillKeys();
  SkillRegistry.loadInstalled();
  try { await restore(JSON.parse(localStorage.getItem(STORE_KEY) || "null")); } catch (_) {}
  try { await loadCharacterReference(); } catch (e) { console.warn("Character reference restore failed", e); }
  afterLoad();
  try {
    const savedMusic = await AssetDB.get("music:user");
    if (savedMusic && savedMusic.size) {
      AudioEngine.bgmBuffer = await AudioEngine.ensure().decodeAudioData(await savedMusic.arrayBuffer());
      AudioEngine.bgmUrl = "indexeddb:music:user"; AudioEngine.bgmName = "Musik upload tersimpan";
      musicObjectUrl = URL.createObjectURL(savedMusic);
    }
  } catch (e) { console.warn("Uploaded music restore failed", e); }
  updateMusicUi();
  updateVoUi();
  if (document.fonts) document.fonts.ready.then(() => { RichText.cache.clear(); requestDraw(); });
  bundledSkills = await SkillRegistry.loadBundled();
  renderSkills();
  setStatus(state.scenes.length ? `Proyek dimuat · ${state.scenes.length} scene` : "Siap — tulis topik lalu klik Buat Video");
})();
