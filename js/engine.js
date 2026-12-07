"use strict";
/* =========================================================================
   MotionForge Pro — engine.js
   Mesin motion graphic berbasis Canvas 2D:
   - 7 jenis scene: hook, point, stat, list, quote, media, cta
   - Animasi masuk & keluar per elemen (mask reveal, pop, slam, blur, …)
   - 8 transisi: fade, slide, zoom, wipe, glitch, whip, iris, none
   - Caption karaoke 9 gaya, watermark brand, progress, letterbox, grain
   Semua fungsi deterministik terhadap waktu t → preview = hasil render.
   ========================================================================= */

/* ------------------------------------------------------------------ */
/* Utilitas                                                            */
/* ------------------------------------------------------------------ */
const R = {
  clamp: (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)),
  lerp: (a, b, p) => a + (b - a) * p,
  outCubic: p => 1 - Math.pow(1 - p, 3),
  inCubic: p => p * p * p,
  inOutCubic: p => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2),
  outExpo: p => (p >= 1 ? 1 : 1 - Math.pow(2, -10 * p)),
  outBack: p => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2); },
  prog(t, start, dur) { return R.clamp((t - start) / Math.max(1e-4, dur)); },
  hash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0);
  },
  rand(seed) { // 0..1 deterministik
    let x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
  },
  rgba(hex, a) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "").trim());
    if (!m) return hex;
    const n = parseInt(m[1], 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  },
  isLight(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ""));
    if (!m) return false;
    const n = parseInt(m[1], 16);
    return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) > 160;
  },
  rr(c, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  },
  font(key, size, weight) {
    const w = weight || FONT_WEIGHT[key] || 700;
    return `${w} ${Math.max(1, Math.round(size))}px ${FONT_STACK[key] || FONT_STACK.inter}`;
  },
  fmtNum(n, decimals) {
    try {
      return n.toLocaleString("id-ID", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    } catch (_) {
      return n.toFixed(decimals);
    }
  }
};

/* ------------------------------------------------------------------ */
/* MediaStore: memuat gambar/video kandidat & berpindah otomatis       */
/* ------------------------------------------------------------------ */
const MediaStore = {
  cache: new Map(),
  onReady: null,

  load(cand) {
    if (!cand || !cand.url) return null;
    let entry = this.cache.get(cand.url);
    if (entry) return entry;
    entry = { status: "loading", el: null, type: cand.type };
    this.cache.set(cand.url, entry);
    const ok = () => { entry.status = "ready"; this.onReady && this.onReady(); };
    const fail = () => { entry.status = "error"; this.onReady && this.onReady(); };
    if (cand.type === "video") {
      const v = document.createElement("video");
      v.crossOrigin = "anonymous";
      v.muted = true;
      v.loop = true;
      v.playsInline = true;
      v.preload = "auto";
      v.onloadeddata = ok;
      v.onerror = fail;
      v.src = cand.url;
      v.load();
      entry.el = v;
    } else {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.decoding = "async";
      img.onload = ok;
      img.onerror = fail;
      img.src = cand.url;
      entry.el = img;
    }
    setTimeout(() => { if (entry.status === "loading") fail(); }, 20000);
    return entry;
  },

  forScene(scene) {
    const m = scene && scene.media;
    if (!m || !m.candidates || !m.candidates.length) return null;
    for (let guard = 0; guard < m.candidates.length; guard++) {
      const cand = m.candidates[m.index];
      if (!cand) return null;
      const entry = this.load(cand);
      if (entry.status === "error") {
        if (m.index < m.candidates.length - 1 && !m.locked) { m.index++; continue; }
        return null;
      }
      if (entry.status !== "ready") return null;
      const el = entry.el;
      const w = entry.type === "video" ? el.videoWidth : el.naturalWidth;
      const h = entry.type === "video" ? el.videoHeight : el.naturalHeight;
      if (!w || !h) return null;
      return { el, w, h, type: entry.type };
    }
    return null;
  },

  status(scene) {
    const m = scene && scene.media;
    if (!m || !m.candidates || !m.candidates.length) return "none";
    const e = this.load(m.candidates[m.index]);
    return e ? e.status : "none";
  },

  async waitForScenes(scenes, timeoutMs = 15000) {
    const start = performance.now();
    while (performance.now() - start < timeoutMs) {
      const pending = scenes.some(sc => {
        const m = sc.media;
        if (!m || !m.candidates?.length) return false;
        const entry = this.load(m.candidates[m.index]);
        if (entry.status === "error") { this.forScene(sc); return m.index < m.candidates.length - 1; }
        return entry.status === "loading";
      });
      if (!pending) return;
      await new Promise(r => setTimeout(r, 150));
    }
  },

  pauseAll() {
    for (const e of this.cache.values()) {
      if (e.type === "video" && e.el && !e.el.paused) { try { e.el.pause(); } catch (_) {} }
    }
  },

  // preview: putar video scene aktif, jeda lainnya
  syncLive(scenes, t, playing) {
    scenes.forEach(sc => {
      const md = this.forScene(sc);
      if (!md || md.type !== "video") return;
      const active = t >= sc.start - 0.6 && t <= sc.end + 0.6;
      const v = md.el;
      if (active && playing) {
        if (v.paused) {
          try { v.currentTime = Math.max(0, t - sc.start) % (v.duration || 10); } catch (_) {}
          v.play().catch(() => {});
        }
      } else if (!v.paused) v.pause();
    });
  },

  async seekForFrame(scenes, t) {
    const jobs = [];
    for (const sc of scenes) {
      if (t < sc.start - 1 || t > sc.end + 1) continue;
      const md = this.forScene(sc);
      if (!md || md.type !== "video") continue;
      const v = md.el;
      if (!Number.isFinite(v.duration) || v.duration <= 0) continue;
      const target = Math.max(0, t - sc.start) % v.duration;
      if (!v.paused) v.pause();
      if (Math.abs(v.currentTime - target) < 0.012) continue;
      jobs.push(new Promise(res => {
        const done = () => { v.removeEventListener("seeked", done); res(); };
        v.addEventListener("seeked", done);
        setTimeout(done, 700);
        try { v.currentTime = target; } catch (_) { done(); }
      }));
    }
    await Promise.all(jobs);
  }
};

/* ------------------------------------------------------------------ */
/* Teks kaya: *kata* = penekanan                                       */
/* ------------------------------------------------------------------ */
const RichText = {
  mc: null,
  cache: new Map(),

  measureCtx() {
    if (!this.mc) this.mc = document.createElement("canvas").getContext("2d");
    return this.mc;
  },

  parse(text, upper) {
    const out = [];
    let em = false;
    for (let raw of String(text || "").split(/\s+/).filter(Boolean)) {
      const starts = raw.startsWith("*");
      const ends = raw.length > 1 && raw.endsWith("*");
      if (starts) em = true;
      const clean = raw.replace(/\*/g, "");
      if (clean) out.push({ text: upper ? clean.toUpperCase() : clean, em });
      if (ends || (starts && raw.length > 1 && raw.endsWith("*"))) em = false;
    }
    return out;
  },

  strip(text) { return String(text || "").replace(/\*/g, ""); },

  /**
   * Susun teks agar muat: { size, lineH, lines:[{tokens:[{text,em,x,w}], w}], height, fontKey, weight }
   */
  layout(text, o) {
    const key = [text, o.fontKey, o.weight, Math.round(o.maxW), Math.round(o.maxSize), o.maxLines, o.upper, o.lh].join("|");
    const hit = this.cache.get(key);
    if (hit) return hit;
    const c = this.measureCtx();
    const tokens = this.parse(text, o.upper);
    const lh = o.lh || 1.1;
    let size = o.maxSize;
    const minSize = o.minSize || o.maxSize * 0.3;
    let result = null;
    for (let iter = 0; iter < 40; iter++) {
      c.font = R.font(o.fontKey, size, o.weight);
      const space = c.measureText(" ").width;
      const ws = tokens.map(t => c.measureText(t.text).width);
      const lines = [];
      let cur = [], curW = 0;
      tokens.forEach((t, i) => {
        const add = (cur.length ? space : 0) + ws[i];
        if (cur.length && curW + add > o.maxW) { lines.push({ tokens: cur, w: curW }); cur = []; curW = 0; }
        cur.push({ ...t, w: ws[i], x: curW + (cur.length ? space : 0) });
        curW += (cur.length > 1 ? space : 0) + ws[i];
      });
      if (cur.length) lines.push({ tokens: cur, w: curW });
      const widest = Math.max(0, ...ws);
      result = { size, lineH: size * lh, lines, height: lines.length * size * lh, fontKey: o.fontKey, weight: o.weight, space };
      if ((lines.length <= o.maxLines && widest <= o.maxW) || size <= minSize) break;
      size *= 0.93;
    }
    // seimbangkan baris (hindari 1 kata menggantung di baris terakhir)
    if (result.lines.length >= 2) {
      const last = result.lines[result.lines.length - 1];
      const prev = result.lines[result.lines.length - 2];
      if (last.tokens.length === 1 && prev.tokens.length >= 3) {
        const mv = prev.tokens.pop();
        const lt = prev.tokens[prev.tokens.length - 1];
        prev.w = lt.x + lt.w;
        last.tokens = [{ ...mv }, ...last.tokens];
        let cx = 0;
        last.tokens.forEach((t, i) => { t.x = cx; cx += t.w + (i < last.tokens.length - 1 ? result.space : 0); });
        last.w = cx;
      }
    }
    if (this.cache.size > 400) this.cache.clear();
    this.cache.set(key, result);
    return result;
  },

  /**
   * Gambar teks beranimasi.
   * o: { x, y (atas blok), align, lt, delay, anim, color, emColor, emBox:{bg,fg}, exitP, shadow, stroke, u }
   * return waktu (lokal) saat teks selesai muncul
   */
  draw(c, L, o) {
    const anim = o.anim || "rise";
    const exitP = o.exitP || 0;
    const lt = o.lt - (o.delay || 0);
    const u = o.u || 1000;
    let wi = 0;
    let totalChars = 0;
    L.lines.forEach(l => l.tokens.forEach(t => { totalChars += t.text.length + 1; }));
    let charCount = 0;
    const lastLine = L.lines.length - 1;
    let doneAt = 0;

    c.save();
    c.font = R.font(L.fontKey, L.size, L.weight);
    c.textBaseline = "middle";
    c.textAlign = "left";

    L.lines.forEach((line, li) => {
      const lx = o.align === "center" ? o.x - line.w / 2 : o.align === "right" ? o.x - line.w : o.x;
      const ly = o.y + li * L.lineH;
      const cy = ly + L.lineH / 2;

      let lineP = 1, clip = false, dy = 0, dx = 0, alpha = 1, blur = 0;
      if (anim === "rise") {
        lineP = R.outExpo(R.clamp((lt - li * 0.09) / 0.65));
        dy = (1 - lineP) * L.lineH * 1.05 - exitP * L.lineH * 1.1;
        clip = true;
        doneAt = Math.max(doneAt, li * 0.09 + 0.65);
      } else if (anim === "slide") {
        lineP = R.outCubic(R.clamp((lt - li * 0.1) / 0.5));
        dx = (1 - lineP) * -u * 0.08;
        alpha = lineP;
        doneAt = Math.max(doneAt, li * 0.1 + 0.5);
      } else if (anim === "blur") {
        lineP = R.outCubic(R.clamp((lt - li * 0.12) / 0.8));
        alpha = lineP;
        blur = (1 - lineP) * u * 0.014;
        dy = (1 - lineP) * L.lineH * 0.15;
        doneAt = Math.max(doneAt, li * 0.12 + 0.8);
      }
      if (anim !== "rise") {
        alpha *= 1 - exitP;
        dy -= exitP * L.lineH * 0.35;
      }

      c.save();
      if (clip) {
        c.beginPath();
        c.rect(lx - L.size, ly - L.size * 0.08, line.w + L.size * 2, L.lineH * 1.12);
        c.clip();
      }
      if (blur > 0.3 && "filter" in c) c.filter = `blur(${blur.toFixed(1)}px)`;

      line.tokens.forEach(tok => {
        let a = alpha, s = 1, text = tok.text, wdx = 0, wdy = 0;
        if (anim === "pop") {
          const p = R.clamp((lt - wi * 0.06) / 0.38);
          s = Math.max(0.01, R.outBack(p));
          a = Math.min(1, p * 3) * (1 - exitP);
          wdy = -exitP * L.lineH * 0.3;
          doneAt = Math.max(doneAt, wi * 0.06 + 0.38);
        } else if (anim === "slam") {
          const p = R.clamp((lt - wi * 0.11) / 0.24);
          s = R.lerp(2.3, 1, R.outCubic(p));
          a = (p > 0 ? Math.min(1, p * 2.5) : 0) * (1 - exitP);
          wdy = -exitP * L.lineH * 0.3;
          doneAt = Math.max(doneAt, wi * 0.11 + 0.24);
        } else if (anim === "fade") {
          const p = R.clamp((lt - wi * 0.07) / 0.45);
          a = R.outCubic(p) * (1 - exitP);
          wdy = (1 - R.outCubic(p)) * L.size * 0.25 - exitP * L.lineH * 0.3;
          doneAt = Math.max(doneAt, wi * 0.07 + 0.45);
        } else if (anim === "typewriter") {
          const shown = Math.floor(R.clamp(lt / 0.032, 0, 1e6)) - charCount;
          a = 1 - exitP;
          text = shown <= 0 ? "" : tok.text.slice(0, shown);
          doneAt = Math.max(doneAt, (charCount + tok.text.length) * 0.032);
        }
        charCount += tok.text.length + 1;
        wi++;
        if (!text || a <= 0.001) return;

        const wx = lx + dx + tok.x + wdx;
        const wy = cy + dy + wdy;
        c.globalAlpha = R.clamp(a);
        const cxw = wx + tok.w / 2;

        c.save();
        if (s !== 1) {
          c.translate(cxw, wy);
          c.scale(s, s);
          c.translate(-cxw, -wy);
        }
        // kotak penekanan
        let color = o.color;
        if (tok.em) {
          if (o.emBox) {
            const bp = R.outCubic(R.clamp((lt - (li * 0.09 + 0.35)) / 0.35));
            if (bp > 0) {
              const pad = L.size * 0.12;
              c.fillStyle = o.emBox.bg;
              R.rr(c, wx - pad, wy - L.size * 0.56, (tok.w + pad * 2) * bp, L.size * 1.1, L.size * 0.12);
              c.fill();
              if (bp > 0.5) color = o.emBox.fg;
              else color = o.emColor || o.color;
            } else color = o.emColor || o.color;
          } else color = o.emColor || o.color;
        }
        if (o.shadow) {
          c.shadowColor = "rgba(0,0,0,0.45)";
          c.shadowBlur = L.size * 0.18;
          c.shadowOffsetY = L.size * 0.04;
        }
        if (o.stroke) {
          c.lineWidth = L.size * 0.12;
          c.strokeStyle = o.stroke;
          c.lineJoin = "round";
          c.strokeText(text, wx, wy);
        }
        c.fillStyle = color;
        c.fillText(text, wx, wy);
        c.restore();
      });

      if (anim === "typewriter" && li === lastLine && lt < doneAt + 1.2 && Math.floor(lt * 2.5) % 2 === 0 && exitP < 0.5) {
        const last = line.tokens[line.tokens.length - 1];
        c.globalAlpha = 1;
        c.fillStyle = o.emColor || o.color;
        const typedLen = Math.min(1, R.clamp(lt / 0.032) / Math.max(1, totalChars));
        const cxp = lx + (typedLen >= 1 ? line.w : Math.min(line.w, line.w * typedLen)) + L.size * 0.08;
        c.fillRect(cxp, cy - L.size * 0.45, L.size * 0.08, L.size * 0.9);
        void last;
      }
      c.restore();
    });
    c.restore();
    return (o.delay || 0) + doneAt;
  }
};

/* ------------------------------------------------------------------ */
/* Engine                                                              */
/* ------------------------------------------------------------------ */
const Engine = {
  bufs: [],
  grain: null,

  buf(i, w, h) {
    let b = this.bufs[i];
    if (!b) { b = document.createElement("canvas"); this.bufs[i] = b; }
    if (b.width !== w || b.height !== h) { b.width = w; b.height = h; }
    return b;
  },

  look(theme, skill) {
    const upper = skill.textCase === "upper" ? true : skill.textCase === "normal" ? false : theme.upper;
    const decor = skill.decor && skill.decor !== "theme" ? skill.decor : theme.decor;
    const capMap = { bar: "box", line: "underline" };
    const cap = skill.captionStyle && skill.captionStyle !== "theme" ? skill.captionStyle : (capMap[theme.subBox] || theme.subBox);
    return {
      ...theme,
      accent: skill.accent || theme.accent,
      bg: skill.background || theme.bg,
      font: skill.font || theme.font,
      upper, decor, cap,
      fxProfile: skill.effectProfile && skill.effectProfile !== "auto" ? skill.effectProfile : (theme.fxProfile || "cinematic"),
      effectIntensity: R.clamp(skill.effectIntensity ?? 0.72),
      light: R.isLight(theme.bg[0])
    };
  },

  indexAt(scenes, t) {
    for (let i = scenes.length - 1; i >= 0; i--) if (t >= scenes[i].start) return i;
    return 0;
  },

  transDur(P, i) {
    const sk = P.skill;
    if (sk.transition === "none" || i <= 0) return 0;
    const a = P.scenes[i - 1], b = P.scenes[i];
    return Math.min(sk.transitionDuration ?? 0.5, (a.end - a.start) * 0.5, (b.end - b.start) * 0.5);
  },

  /**
   * P = { scenes, cues, theme, skill, duration, brand, subPos, subScale, kickerDefault }
   */
  draw(c, w, h, t, P) {
    const look = this.look(P.theme, P.skill);
    const u = Math.min(w, h);
    const env = { t, w, h, u, look, skill: P.skill, P, energy: P.skill.energy ?? 0.5,
      portrait: h > w * 1.15, landscape: w > h * 1.15,
      // MotionForge 3.4: full 2D animation replaces still-image scene media.
      full2D: P.animationMode === "full2d" };
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.fillStyle = look.bg[0];
    c.fillRect(0, 0, w, h);

    const scenes = P.scenes;
    if (!scenes.length) {
      this.drawBackground(c, env, null, t, 0, 1);
      c.restore();
      return;
    }

    const i = this.indexAt(scenes, t);
    // transisi di sekitar batas scene i (masuk) atau i+1 (keluar)
    let tr = null;
    const tdIn = this.transDur(P, i);
    if (tdIn > 0 && t < scenes[i].start + tdIn / 2) tr = { from: i - 1, to: i, td: tdIn, b: scenes[i].start };
    else if (i + 1 < scenes.length) {
      const tdOut = this.transDur(P, i + 1);
      if (tdOut > 0 && t >= scenes[i + 1].start - tdOut / 2) tr = { from: i, to: i + 1, td: tdOut, b: scenes[i + 1].start };
    }

    if (!tr) {
      this.drawScene(c, env, i, t);
    } else {
      const p = R.clamp((t - (tr.b - tr.td / 2)) / tr.td);
      const A = this.buf(0, w, h), B = this.buf(1, w, h);
      const ca = A.getContext("2d"), cb = B.getContext("2d");
      this.drawScene(ca, env, tr.from, t);
      this.drawScene(cb, env, tr.to, t);
      this.composite(c, env, A, B, p, P.skill.transition, tr.to);
    }

    this.drawOverlays(c, env, t, i);
    c.restore();
  },

  /* ---------------- Transisi ---------------- */
  composite(c, env, A, B, p, kind, seed) {
    const { w, h, look } = env;
    const e = R.inOutCubic(p);
    c.save();
    switch (kind) {
      case "slide": {
        const vertical = env.portrait;
        c.drawImage(A, vertical ? 0 : -e * w, vertical ? -e * h : 0);
        c.drawImage(B, vertical ? 0 : (1 - e) * w, vertical ? (1 - e) * h : 0);
        break;
      }
      case "zoom": {
        const sa = 1 + e * 0.6, sb = 1.4 - 0.4 * R.outCubic(p);
        c.save();
        c.translate(w / 2, h / 2); c.scale(sa, sa); c.translate(-w / 2, -h / 2);
        c.drawImage(A, 0, 0);
        c.restore();
        c.globalAlpha = R.clamp((p - 0.25) / 0.5);
        c.translate(w / 2, h / 2); c.scale(sb, sb); c.translate(-w / 2, -h / 2);
        c.drawImage(B, 0, 0);
        break;
      }
      case "wipe": {
        c.drawImage(p < 0.5 ? A : B, 0, 0);
        const sk = w * 0.35;
        const panel = (q, color) => {
          // q: 0..1 panel melintas dari kiri ke kanan
          const x0 = R.lerp(-w - sk, w + sk, q);
          c.fillStyle = color;
          c.beginPath();
          c.moveTo(x0, 0); c.lineTo(x0 + w + sk, 0); c.lineTo(x0 + w, h); c.lineTo(x0 - sk, h);
          c.closePath();
          c.fill();
        };
        panel(R.inOutCubic(R.clamp(p * 1.15)), look.accent);
        panel(R.inOutCubic(R.clamp(p * 1.15 - 0.12)), look.accent2 || look.accent);
        break;
      }
      case "glitch": {
        const src = p < 0.5 ? A : B;
        c.drawImage(src, 0, 0);
        const amt = Math.sin(p * Math.PI);
        const slices = 9;
        for (let k = 0; k < slices; k++) {
          const r1 = R.rand(seed * 31 + k * 7 + Math.floor(p * 12));
          if (r1 > amt * 0.95) continue;
          const sy = R.rand(seed + k * 13.1 + Math.floor(p * 9)) * h;
          const sh = h * (0.02 + 0.08 * R.rand(k * 3.3 + seed));
          const dx = (r1 - 0.5) * w * 0.25 * amt;
          c.drawImage(src, 0, sy, w, sh, dx, sy, w, sh);
        }
        c.globalCompositeOperation = "screen";
        c.globalAlpha = amt * 0.5;
        c.fillStyle = "#ff0044";
        c.fillRect(0, h * R.rand(seed + Math.floor(p * 10)), w, h * 0.012);
        c.fillStyle = "#00e5ff";
        c.fillRect(0, h * R.rand(seed * 2 + Math.floor(p * 10)), w, h * 0.008);
        break;
      }
      case "whip": {
        const ghosts = 6;
        const src = p < 0.5 ? A : B;
        const off = p < 0.5 ? -R.inCubic(p * 2) * w : (1 - R.outCubic((p - 0.5) * 2)) * w;
        const speed = Math.sin(p * Math.PI);
        c.fillStyle = look.bg[0];
        c.fillRect(0, 0, w, h);
        for (let g = ghosts; g >= 0; g--) {
          c.globalAlpha = g === 0 ? 1 : 0.18 * (1 - g / ghosts) * speed;
          c.drawImage(src, off + g * w * 0.035 * speed * (p < 0.5 ? 1 : -1), 0);
        }
        break;
      }
      case "flash": {
        const src = p < 0.5 ? A : B;
        const q = p < 0.5 ? p * 2 : (p - 0.5) * 2;
        c.save(); const zoom = 1 + Math.sin(q * Math.PI) * 0.16;
        c.translate(w / 2, h / 2); c.scale(zoom, zoom); c.translate(-w / 2, -h / 2);
        c.globalAlpha = p < 0.5 ? 1 - q * 0.18 : 0.82 + q * 0.18; c.drawImage(src, 0, 0); c.restore();
        const flash = Math.pow(Math.max(0, Math.sin(p * Math.PI)), 8);
        c.globalCompositeOperation = "screen"; c.globalAlpha = flash * 0.72; c.fillStyle = look.accent; c.fillRect(0, 0, w, h);
        break;
      }
      case "iris": {
        c.drawImage(A, 0, 0);
        const rmax = Math.hypot(w, h) / 2;
        const r = R.outCubic(p) * rmax;
        c.save();
        c.beginPath();
        c.arc(w / 2, h / 2, Math.max(0.1, r), 0, Math.PI * 2);
        c.clip();
        c.drawImage(B, 0, 0);
        c.restore();
        if (p < 0.98) {
          c.strokeStyle = look.accent;
          c.lineWidth = env.u * 0.018 * (1 - p);
          c.beginPath();
          c.arc(w / 2, h / 2, Math.max(0.1, r), 0, Math.PI * 2);
          c.stroke();
        }
        break;
      }
      case "none":
        c.drawImage(p < 0.5 ? A : B, 0, 0);
        break;
      default: { // fade
        c.drawImage(A, 0, 0);
        c.globalAlpha = R.outCubic(p);
        c.drawImage(B, 0, 0);
      }
    }
    c.restore();
  },

  /* ---------------- Satu scene ---------------- */
  drawScene(c, env, idx, t) {
    const P = env.P;
    const sc = P.scenes[idx];
    const dur = Math.max(0.5, sc.end - sc.start);
    const lt = t - sc.start;
    const isLast = idx === P.scenes.length - 1;
    const td = idx + 1 < P.scenes.length ? this.transDur(P, idx + 1) : 0;
    const exitLen = Math.max(0.25, Math.min(0.45, td * 0.6 + 0.15));
    const exitP = isLast ? 0 : R.inCubic(R.clamp((lt - (dur - td / 2 - exitLen)) / exitLen));
    const S = { sc, idx, dur, lt, exitP, prog: R.clamp(lt / dur, 0, 1.2), seed: R.hash(sc.id || String(idx)) };

    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.globalCompositeOperation = "source-over";
    c.fillStyle = env.look.bg[0];
    c.fillRect(0, 0, env.w, env.h);

    // guncangan kamera kecil di awal scene (energi tinggi)
    const shake = env.energy > 0.6 && lt >= 0 && lt < 0.3 && idx > 0 ? (1 - lt / 0.3) * env.u * 0.008 * env.energy : 0;
    if (shake) c.translate(Math.sin(lt * 90) * shake, Math.cos(lt * 70) * shake);

    const type = sc.type || "point";
    const fn = {
      hook: this.sceneHook, point: this.scenePoint, stat: this.sceneStat, list: this.sceneList,
      quote: this.sceneQuote, media: this.sceneMedia, cta: this.sceneCta
    }[type] || this.scenePoint;
    fn.call(this, c, env, S);
    if (env.P.animationMode !== "static" && env.P.characterAnimation !== false) this.drawAnimatedCharacter(c, env, S);
    // Lapisan efek khusus tema/skill: berbeda secara perilaku, bukan hanya warna.
    this.drawThemeFX(c, env, S);
    c.restore();
  },


  /* ---------------- Topic/theme-specific visual FX ----------------
     FX profile mengubah bahasa gerak visual per tema. Semua animasi
     deterministik terhadap waktu agar preview dan export tetap sama. */
  drawThemeFX(c, env, S) {
    const { w, h, u, look } = env;
    const profile = look.fxProfile || "cinematic";
    const intensity = R.clamp((look.effectIntensity ?? 0.72) * (0.55 + env.energy * 0.45));
    const t = Math.max(0, S.lt);
    const seed = S.seed || 1;
    const entry = R.clamp(t / 0.48);
    const kick = 1 - R.outCubic(entry);
    const accent = look.accent || "#ffffff";
    const accent2 = look.accent2 || "#ffffff";
    const stroke = Math.max(1, u * 0.0025);
    const rand = (n) => R.rand(seed + n * 17.31);

    c.save();
    c.globalCompositeOperation = "source-over";

    if (profile === "glitch") {
      // Scanline + digital tear + RGB displacement bars.
      c.globalAlpha = 0.12 * intensity;
      c.fillStyle = accent2;
      const step = Math.max(8, u * 0.018);
      for (let y = (Math.floor(t * 30) % step); y < h; y += step) c.fillRect(0, y, w, Math.max(1, u * 0.001));
      const pulse = Math.sin(t * 31 + seed) > 0.72 ? 1 : 0.25;
      for (let k = 0; k < 4; k++) {
        const y = (rand(k + Math.floor(t * 7)) * h) | 0;
        const x = Math.sin(t * 18 + k + seed) * w * 0.04;
        c.globalAlpha = pulse * intensity * (0.08 + rand(k) * 0.12);
        c.fillStyle = k % 2 ? "#ff2bd6" : "#00f5ff";
        c.fillRect(x, y, w * (0.18 + rand(k + 9) * 0.72), Math.max(2, u * 0.006));
      }
      if (kick > 0.15) {
        c.globalAlpha = kick * intensity * 0.13;
        c.fillStyle = "#ffffff"; c.fillRect(0, 0, w, h);
      }
    } else if (profile === "manga") {
      // Radial speed lines, halftone corner and impact burst.
      const cx = w * (0.5 + Math.sin(seed) * 0.12), cy = h * (0.38 + Math.cos(seed) * 0.08);
      c.strokeStyle = look.light ? "#111111" : "#ffffff";
      c.lineWidth = stroke;
      c.globalAlpha = intensity * 0.22;
      for (let k = 0; k < 42; k++) {
        const a = (k / 42) * Math.PI * 2;
        const r1 = u * (0.23 + rand(k) * 0.13);
        const r2 = r1 + u * (0.12 + rand(k + 70) * 0.18);
        c.beginPath(); c.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        c.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2); c.stroke();
      }
      c.globalAlpha = kick * intensity * 0.28;
      c.fillStyle = accent;
      c.beginPath();
      for (let k = 0; k < 24; k++) {
        const a = k * Math.PI / 12, r = u * (k % 2 ? 0.11 : 0.22);
        const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
        k ? c.lineTo(x, y) : c.moveTo(x, y);
      }
      c.closePath(); c.fill();
      c.globalAlpha = 0.12 * intensity; c.fillStyle = look.light ? "#111" : "#fff";
      for (let y = h * 0.05; y < h * 0.28; y += u * 0.018) for (let x = w * 0.72; x < w * 0.96; x += u * 0.018) {
        c.beginPath(); c.arc(x, y, u * 0.0018, 0, Math.PI * 2); c.fill();
      }
    } else if (profile === "hyperpop") {
      // Beat-like pulse rings and diagonal laser streaks.
      const pulse = 0.5 + 0.5 * Math.sin(t * 9.5 + seed);
      const cx = w * 0.5, cy = h * 0.48;
      c.lineWidth = stroke * 1.7;
      for (let k = 0; k < 5; k++) {
        const r = u * (0.08 + k * 0.075 + pulse * 0.025);
        c.globalAlpha = intensity * (0.2 - k * 0.025);
        c.strokeStyle = k % 2 ? accent2 : accent;
        c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.stroke();
      }
      c.globalAlpha = intensity * 0.16;
      for (let k = 0; k < 7; k++) {
        const x = ((t * u * (0.12 + k * 0.015) + rand(k) * w) % (w + u * 0.3)) - u * 0.15;
        c.strokeStyle = k % 2 ? accent : accent2; c.lineWidth = stroke * (1 + (k % 3));
        c.beginPath(); c.moveTo(x, 0); c.lineTo(x - h * 0.22, h); c.stroke();
      }
    } else if (profile === "sticker") {
      // Sticker burst, outlined stars and playful mini labels.
      const labels = ["WOW!", "POP!", "HEY!", "OMG!"];
      for (let k = 0; k < 5; k++) {
        const phase = (t * 0.72 + k * 0.23) % 1;
        const p = R.outBack(R.clamp(phase / 0.34));
        const x = w * (0.12 + rand(k) * 0.76);
        const y = h * (0.12 + rand(k + 20) * 0.72) - Math.sin(phase * Math.PI) * u * 0.045;
        const size = u * (0.018 + rand(k + 40) * 0.018) * p;
        c.save(); c.translate(x, y); c.rotate(Math.sin(t * 2 + k) * 0.16);
        c.globalAlpha = intensity * (phase < 0.82 ? 0.72 : (1 - phase) * 3.8);
        c.fillStyle = k % 2 ? accent : accent2;
        c.strokeStyle = "#ffffff"; c.lineWidth = Math.max(2, u * 0.004);
        c.beginPath();
        for (let j = 0; j < 10; j++) {
          const a = -Math.PI / 2 + j * Math.PI / 5, r = size * (j % 2 ? 0.58 : 1.15);
          j ? c.lineTo(Math.cos(a) * r, Math.sin(a) * r) : c.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        c.closePath(); c.fill(); c.stroke();
        if (k < 3) {
          c.font = `900 ${Math.max(10, size * 0.62)}px sans-serif`;
          c.textAlign = "center"; c.textBaseline = "middle"; c.lineWidth = Math.max(2, size * 0.1);
          c.strokeStyle = "#ffffff"; c.strokeText(labels[(k + Math.floor(t * 1.5)) % labels.length], 0, 0);
          c.fillStyle = "#171717"; c.fillText(labels[(k + Math.floor(t * 1.5)) % labels.length], 0, 0);
        }
        c.restore();
      }
    } else if (profile === "dream") {
      // Drifting bubbles, soft orbit rings and slow warped arcs.
      for (let k = 0; k < 9; k++) {
        const phase = t * (0.16 + rand(k) * 0.12) + rand(k + 3) * 8;
        const x = w * rand(k + 10) + Math.sin(phase) * u * 0.035;
        const y = (h * rand(k + 30) - t * u * (0.012 + rand(k + 50) * 0.018) + h) % h;
        const r = u * (0.012 + rand(k + 60) * 0.035);
        c.globalAlpha = intensity * 0.17;
        c.fillStyle = k % 2 ? accent : accent2;
        c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
        c.globalAlpha = intensity * 0.28; c.strokeStyle = "#ffffff"; c.lineWidth = stroke;
        c.beginPath(); c.arc(x - r * 0.25, y - r * 0.25, r * 0.68, Math.PI * 1.1, Math.PI * 1.8); c.stroke();
      }
      c.globalAlpha = intensity * 0.12; c.strokeStyle = accent2; c.lineWidth = u * 0.008;
      c.beginPath(); c.ellipse(w * 0.5, h * 0.5, w * (0.25 + Math.sin(t * 0.4) * 0.025), h * 0.34, Math.sin(t * 0.2) * 0.08, 0, Math.PI * 2); c.stroke();
    } else if (profile === "meme" || profile === "chaos") {
      // Reaction punctuation and absurd orbiting marks, with controlled density.
      const marks = profile === "chaos" ? ["?!", "💥", "???", "LOL"] : ["LOL", "BRUH", "?!", "HAH"];
      for (let k = 0; k < 4; k++) {
        const phase = (t * 0.9 + k * 0.29) % 1;
        const pop = Math.sin(Math.PI * R.clamp(phase / 0.72));
        const x = w * (0.1 + rand(k + 4) * 0.8) + Math.sin(t * 3 + k) * u * 0.018;
        const y = h * (0.14 + rand(k + 8) * 0.7) - pop * u * 0.035;
        c.save(); c.translate(x, y); c.rotate(Math.sin(t * 2.3 + k) * 0.12);
        c.globalAlpha = intensity * 0.65 * (phase < 0.85 ? 1 : (1 - phase) * 6.6);
        c.font = `900 ${u * (0.025 + rand(k + 18) * 0.018)}px sans-serif`;
        c.textAlign = "center"; c.textBaseline = "middle";
        c.lineWidth = u * 0.006; c.strokeStyle = "#ffffff"; c.strokeText(marks[k], 0, 0);
        c.fillStyle = k % 2 ? accent : accent2; c.fillText(marks[k], 0, 0);
        c.restore();
      }
      if (profile === "chaos") {
        c.globalAlpha = kick * intensity * 0.22; c.strokeStyle = accent; c.lineWidth = stroke * 2;
        const cx = w * 0.5, cy = h * 0.44;
        for (let k = 0; k < 16; k++) {
          const a = k * Math.PI / 8 + t * 2, r = u * (0.16 + kick * 0.12);
          c.beginPath(); c.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
          c.lineTo(cx + Math.cos(a) * (r + u * 0.055), cy + Math.sin(a) * (r + u * 0.055)); c.stroke();
        }
      }
    } else if (profile === "chrome" || profile === "liquid") {
      // Reflective sheen and flowing metallic ribbons.
      const sweep = ((t * 0.22 + 0.1) % 1.4) - 0.2;
      const x = sweep * (w + h) - h * 0.2;
      const grad = c.createLinearGradient(x - u * 0.12, 0, x + u * 0.12, h);
      grad.addColorStop(0, "rgba(255,255,255,0)");
      grad.addColorStop(0.48, `rgba(255,255,255,${0.13 * intensity})`);
      grad.addColorStop(0.52, `rgba(255,255,255,${0.24 * intensity})`);
      grad.addColorStop(1, "rgba(255,255,255,0)");
      c.globalAlpha = 1; c.fillStyle = grad; c.fillRect(0, 0, w, h);
      c.globalAlpha = intensity * (profile === "liquid" ? 0.22 : 0.13);
      c.strokeStyle = "#ffffff"; c.lineWidth = u * (profile === "liquid" ? 0.009 : 0.004);
      for (let k = 0; k < (profile === "liquid" ? 5 : 3); k++) {
        const yy = h * (0.18 + k * 0.16);
        c.beginPath();
        for (let x0 = 0; x0 <= w; x0 += u * 0.035) {
          const yy2 = yy + Math.sin(x0 / u * 4 + t * 2.1 + k) * u * (profile === "liquid" ? 0.035 : 0.012);
          x0 ? c.lineTo(x0, yy2) : c.moveTo(x0, yy2);
        }
        c.stroke();
      }
    } else if (profile === "toy") {
      // Bouncy toy-like shapes with squash/stretch rhythm.
      for (let k = 0; k < 5; k++) {
        const phase = (t * (0.75 + rand(k) * 0.25) + k * 0.21) % 1;
        const x = w * (0.12 + rand(k + 8) * 0.76);
        const bounce = Math.abs(Math.sin(phase * Math.PI * 2));
        const y = h * (0.2 + rand(k + 18) * 0.58) - bounce * u * 0.045;
        const size = u * (0.018 + rand(k + 28) * 0.02);
        c.globalAlpha = intensity * 0.48;
        c.fillStyle = k % 2 ? accent : accent2;
        c.save(); c.translate(x, y); c.rotate(Math.sin(t * 2 + k) * 0.3);
        c.beginPath();
        if (k % 2) c.arc(0, 0, size, 0, Math.PI * 2);
        else R.rr(c, -size, -size, size * 2, size * 2, size * 0.25);
        c.fill(); c.restore();
      }
    } else if (profile === "cinematic") {
      // Lens flare sweep for restrained documentary/cinematic looks.
      const x = ((t * 0.16) % 1.4 - 0.2) * w;
      const g = c.createRadialGradient(x, h * 0.28, 0, x, h * 0.28, u * 0.22);
      g.addColorStop(0, `rgba(255,255,255,${0.12 * intensity})`);
      g.addColorStop(1, "rgba(255,255,255,0)");
      c.fillStyle = g; c.fillRect(0, 0, w, h);
    }

    // Topic-aware accents: visual metaphor mengikuti isi scene, sementara
    // FX profile tetap menjaga identitas tema yang dipilih pengguna.
    const topic = [S.sc.text, S.sc.headline, S.sc.kicker, S.sc.keywords, S.sc.imagePrompt, S.sc.animation]
      .filter(Boolean).join(" ").toLowerCase();
    let motif = "";
    if (/(uang|duit|money|harga|bisnis|invest|ekonomi|profit|kaya|coin|crypto)/i.test(topic)) motif = "money";
    else if (/(otak|psikolog|pikiran|mental|emosi|overthinking|memori|brain|mind|anxiety|stress)/i.test(topic)) motif = "mind";
    else if (/(sejarah|kerajaan|perang|abad|kolonial|history|ancient|tokoh|presiden)/i.test(topic)) motif = "history";
    else if (/(sains|fisika|kimia|atom|ruang angkasa|planet|science|quantum|eksperimen)/i.test(topic)) motif = "science";
    else if (/(game|gaming|gamer|digital|teknologi|internet|aplikasi|coding|ai |artificial intelligence)/i.test(topic)) motif = "tech";
    else if (/(olahraga|sepak bola|basket|lari|atlet|sport|football|match)/i.test(topic)) motif = "sport";
    else if (/(cinta|hubungan|pacar|romantis|love|relationship|friendship|persahabatan)/i.test(topic)) motif = "heart";
    if (motif) {
      c.save();
      c.globalAlpha = intensity * 0.42;
      c.strokeStyle = accent2; c.fillStyle = accent; c.lineWidth = Math.max(2, u * 0.003);
      const x = w * (0.13 + rand(91) * 0.74);
      const y = h * (0.16 + rand(92) * 0.66);
      const r = u * 0.035;
      if (motif === "money") {
        for (let k = 0; k < 3; k++) {
          const yy = y + (k - 1) * r * 1.7 + Math.sin(t * 3 + k) * r * 0.3;
          c.beginPath(); c.ellipse(x + (k - 1) * r * 1.2, yy, r * 0.8, r, t * 0.7, 0, Math.PI * 2); c.fill(); c.stroke();
          c.fillStyle = "#ffffff"; c.font = `900 ${r}px sans-serif`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("$", x + (k - 1) * r * 1.2, yy);
          c.fillStyle = accent;
        }
      } else if (motif === "mind") {
        c.beginPath(); c.arc(x - r * 0.35, y, r * 0.72, 0, Math.PI * 2); c.arc(x + r * 0.35, y, r * 0.72, 0, Math.PI * 2); c.stroke();
        c.font = `900 ${r * 1.5}px sans-serif`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = "#ffffff"; c.fillText("?", x, y);
        for (let k = 0; k < 3; k++) { c.beginPath(); c.arc(x - r * 0.8 + k * r * 0.8, y + r * 1.15, r * (0.12 + k * 0.04), 0, Math.PI * 2); c.fill(); }
      } else if (motif === "history") {
        c.beginPath(); c.arc(x, y, r, Math.PI, Math.PI * 2); c.lineTo(x + r, y + r * 0.75); c.lineTo(x - r, y + r * 0.75); c.closePath(); c.stroke();
        for (let k = 0; k < 4; k++) { c.beginPath(); c.moveTo(x - r * 0.7 + k * r * 0.45, y + r * 0.05); c.lineTo(x - r * 0.7 + k * r * 0.45, y + r * 0.7); c.stroke(); }
      } else if (motif === "science") {
        for (let k = 0; k < 3; k++) { c.beginPath(); c.ellipse(x, y, r * 1.3, r * 0.48, k * Math.PI / 3 + t * 0.35, 0, Math.PI * 2); c.stroke(); }
        c.beginPath(); c.arc(x, y, r * 0.16, 0, Math.PI * 2); c.fill();
      } else if (motif === "tech") {
        c.strokeRect(x - r, y - r * 0.7, r * 2, r * 1.4);
        for (let k = 0; k < 4; k++) { c.fillRect(x - r * 0.65 + k * r * 0.42, y - r * 0.3, r * 0.18, r * 0.6 * (0.4 + rand(k + 99))); }
      } else if (motif === "sport") {
        c.beginPath(); c.arc(x, y, r * 0.75, 0, Math.PI * 2); c.stroke();
        c.beginPath(); c.moveTo(x - r * 0.6, y - r * 0.3); c.lineTo(x + r * 0.6, y + r * 0.3); c.moveTo(x + r * 0.6, y - r * 0.3); c.lineTo(x - r * 0.6, y + r * 0.3); c.stroke();
        for (let k = 0; k < 5; k++) { c.beginPath(); c.moveTo(x - r * (1.2 + k * 0.35), y + r * (k - 2) * 0.18); c.lineTo(x - r * (2 + k * 0.35), y + r * (k - 2) * 0.18); c.stroke(); }
      } else if (motif === "heart") {
        c.beginPath(); c.moveTo(x, y + r); c.bezierCurveTo(x - r * 2, y - r * 0.1, x - r, y - r * 1.6, x, y - r * 0.65); c.bezierCurveTo(x + r, y - r * 1.6, x + r * 2, y - r * 0.1, x, y + r); c.fill(); c.stroke();
      }
      c.restore();
    }

    c.restore();
  },

  /* ---------------- Procedural 2D character rig ----------------
     A real time-based vector character: torso/head, articulated limbs,
     walk cycle, breathing, blink and scene-aware gestures. */
  drawAnimatedCharacter(c, env, S) {
    const { w, h, u, look } = env;
    const t = Math.max(0, S.lt);
    const seed = S.seed || 1;
    const side = seed % 2 ? 1 : -1;
    const scale = u * 0.00078;
    const cx = w * (side > 0 ? 0.79 : 0.21);
    const ground = h * 0.88;
    const action = `${S.sc.animation || ""} ${S.sc.beat || ""} ${S.sc.headline || ""} ${S.sc.text || ""}`.toLowerCase();
    const walk = /walk|run|lari|berjalan|melangkah|mengejar|kabur/.test(action) || (!action && (S.sc.type === "media" || S.sc.type === "point"));
    const react = /react|shock|surprise|terkejut|kaget|menoleh|tak percaya|tidak percaya/.test(action) || (!action && (S.sc.type === "hook" || S.sc.type === "stat"));
    const think = /think|thinking|berpikir|memikirkan|merenung|bingung|overthinking|menganalisis/.test(action) || S.sc.type === "quote";
    const sad = /sad|sedih|menangis|kecewa|kehilangan|cemas|takut/.test(action);
    const celebrate = /celebrate|merayakan|senang|bahagia|tertawa|menang|berhasil|sukses|hore/.test(action);
    const gestureMode = /point|pointing|menunjuk|gesture|melambaikan|angkat|angkat tangan|menjelaskan/.test(action);
    const wave = /wave|melambai|dadah|sampai jumpa|follow|komentar/.test(action) || S.sc.type === "cta";
    const cycle = t * (walk ? 7.2 : 2.4) + seed % 6;
    const stride = walk ? Math.sin(cycle) : Math.sin(cycle) * 0.08;
    const bounce = walk ? Math.abs(Math.sin(cycle)) * u * 0.008 : Math.sin(t * 2.1 + seed) * u * 0.004;
    const blink = Math.pow(Math.max(0, Math.sin(t * 2.3 + seed * 0.01)), 36) > 0.88;
    const skin = "#E7AE83", hair = "#24202B", shirt = look.accent || "#3B82F6", pants = "#26354A", shoe = "#151923";
    const line = (x1,y1,x2,y2,width,color) => { c.strokeStyle=color; c.lineWidth=width; c.lineCap="round"; c.lineJoin="round"; c.beginPath(); c.moveTo(x1,y1); c.lineTo(x2,y2); c.stroke(); };
    const ellipse = (x,y,rx,ry,color) => { c.fillStyle=color; c.beginPath(); c.ellipse(x,y,rx,ry,0,0,Math.PI*2); c.fill(); };
    c.save(); c.globalAlpha *= 0.96; c.translate(cx, ground - bounce); c.scale(scale, scale);
    // Ground shadow
    c.globalAlpha *= 0.22; ellipse(0, 0, 92, 15, "#000000"); c.globalAlpha = 0.96;
    // Legs with alternating joints
    const legA = stride * 28, legB = -stride * 28;
    line(-20, -118, -24 + legA * 0.45, -62, 20, pants);
    line(-24 + legA * 0.45, -62, -30 + legA, -12, 16, pants);
    line(20, -118, 24 + legB * 0.45, -62, 20, pants);
    line(24 + legB * 0.45, -62, 30 + legB, -12, 16, pants);
    line(-30 + legA, -12, -7 + legA, -8, 15, shoe);
    line(30 + legB, -12, 53 + legB, -8, 15, shoe);
    // Torso and neck
    c.fillStyle=shirt; c.beginPath(); c.moveTo(-43,-222); c.quadraticCurveTo(-54,-205,-48,-133); c.quadraticCurveTo(0,-112,48,-133); c.quadraticCurveTo(54,-205,43,-222); c.quadraticCurveTo(0,-244,-43,-222); c.fill();
    c.fillStyle=skin; c.fillRect(-10,-244,20,24);
    // Arms: scene-aware gesture / walk swing
    const armSwing = walk ? stride * 22 : Math.sin(t * 2.5 + seed) * 8;
    const gesture = (react || gestureMode || celebrate || wave) ? Math.max(0, Math.sin(t * 2.0 + seed)) * (celebrate ? 52 : wave ? 46 : gestureMode ? 38 : 25) : 0;
    if (think) {
      line(-40,-211,-66-armSwing*.2,-169,17,shirt); line(-66-armSwing*.2,-169,-62,-130,13,skin);
      line(40,-211,58,-238,17,shirt); line(58,-238,25,-270,13,skin);
    } else if (sad) {
      line(-40,-211,-56,-171,17,shirt); line(-56,-171,-48,-132,13,skin);
      line(40,-211,56,-171,17,shirt); line(56,-171,49,-132,13,skin);
    } else if (celebrate || wave || react || gestureMode) {
      line(-40,-211,-65-armSwing*.25,-169,17,shirt); line(-65-armSwing*.25,-169,-62-armSwing,-127,13,skin);
      line(40,-211,64+gesture,-180-gesture,17,shirt); line(64+gesture,-180-gesture,72+gesture,-143-gesture,13,skin);
    } else {
      line(-40,-211,-65-armSwing*.35,-169,17,shirt); line(-65-armSwing*.35,-169,-62-armSwing,-127,13,skin);
      line(40,-211,64-armSwing*.25,-180,17,shirt); line(64-armSwing*.25,-180,72-armSwing,-143,13,skin);
    }
    // Head
    ellipse(0,-276,42,48,skin);
    // Hair cap and fringe
    c.fillStyle=hair; c.beginPath(); c.arc(0,-291,43,Math.PI,Math.PI*2); c.lineTo(40,-280); c.quadraticCurveTo(20,-302,4,-284); c.quadraticCurveTo(-15,-265,-39,-281); c.closePath(); c.fill();
    // Face direction and expression
    const eyeY=-280, eyeShift=side*2;
    if (blink) { line(-17,eyeY, -7,eyeY,4,"#30252A"); line(8,eyeY,18,eyeY,4,"#30252A"); }
    else { ellipse(-12+eyeShift,eyeY,3.4,5,"#30252A"); ellipse(13+eyeShift,eyeY,3.4,5,"#30252A"); }
    c.strokeStyle="#A85F54"; c.lineWidth=3; c.beginPath();
    if (react) c.arc(1,-258,8,0,Math.PI*2);
    else if (sad) c.arc(1,-249,10,Math.PI+0.15,Math.PI*2-0.15);
    else if (celebrate) c.arc(1,-264,11,0.12,Math.PI-0.12);
    else c.arc(1,-258,9,0.15,Math.PI-0.15);
    c.stroke();
    if (react || sad) {
      c.strokeStyle="#30252A"; c.lineWidth=3; c.lineCap="round";
      c.beginPath(); c.moveTo(-18,-292); c.lineTo(-7,-296); c.moveTo(8,-296); c.lineTo(19,-292); c.stroke();
    }
    // Small highlights and outline accents
    ellipse(-26,-260,5,3,"rgba(220,115,112,.35)"); ellipse(27,-260,5,3,"rgba(220,115,112,.35)");
    c.restore();
  },

  /* ---------------- Latar ---------------- */
  drawBackground(c, env, S, t, prog, alpha = 1) {
    const { w, h, u, look } = env;
    const g = c.createLinearGradient(0, 0, w * 0.4, h);
    g.addColorStop(0, look.bg[0]);
    g.addColorStop(1, look.bg[1]);
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    const seed = S ? S.seed : 1;
    const lt = S ? S.lt : t;
    // bentuk lembut bergerak
    c.save();
    c.globalAlpha = (look.light ? 0.35 : 0.22) * alpha;
    for (let k = 0; k < 3; k++) {
      const rx = R.rand(seed + k * 1.7), ry = R.rand(seed * 1.3 + k * 2.9);
      const x = w * (0.1 + 0.8 * rx) + Math.sin(lt * 0.4 + k) * u * 0.05;
      const y = h * (0.1 + 0.8 * ry) + Math.cos(lt * 0.35 + k * 2) * u * 0.05;
      const r = u * (0.35 + 0.25 * R.rand(seed + k));
      const rg = c.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, k % 2 ? look.accent : (look.accent2 || look.accent));
      rg.addColorStop(1, R.rgba(look.accent, 0) || "transparent");
      c.fillStyle = rg;
      c.fillRect(0, 0, w, h);
    }
    c.restore();
    this.drawDecor(c, env, lt, seed);
    if (env.full2D && S) this.drawFull2DStory(c, env, S);
  },

  /* ---------------- Full 2D story animation ----------------
     Vector-built characters and topic props are animated on every frame.
     This deliberately replaces uploaded stills in Full mode; no Ken Burns
     pan/zoom is used as a substitute for character animation. */
  drawFull2DStory(c, env, S, box) {
    const { w, h, u, look } = env;
    const t = Math.max(0, S.lt);
    const seed = S.seed || 1;
    const topic = `${env.P.topic || ""} ${S.sc.headline || ""} ${S.sc.body || ""} ${S.sc.text || ""}`.toLowerCase();
    const isMoney = /uang|duit|money|bisnis|ekonomi|harga|investasi|kaya|miskin|coin|cash/.test(topic);
    const isMind = /psikologi|otak|pikiran|overthinking|mental|emosi|stres|stress|anxiety|fokus|memori/.test(topic);
    const isHistory = /sejarah|history|kerajaan|perang|presiden|masa lalu|kolonial/.test(topic);
    const isTech = /teknologi|technology|digital|internet|ai|artificial|robot|gadget|komputer/.test(topic);
    const isLove = /cinta|hubungan|relationship|pasangan|teman|persahabatan|love|romantis/.test(topic);
    const isSport = /olahraga|sport|sepak bola|basket|lari|fitness|gym|atlet/.test(topic);
    const accent = look.accent || "#60a5fa", accent2 = look.accent2 || "#f472b6";
    const clip = box || [0, 0, w, h];
    c.save();
    c.beginPath(); c.rect(...clip); c.clip();
    const [bx, by, bw, bh] = clip;
    const scale = Math.min(bw / w, bh / h);
    const ox = bx + (bw - w * scale) / 2, oy = by + (bh - h * scale) / 2;
    c.translate(ox, oy); c.scale(scale, scale);
    // A moving illustrated environment: floor, parallax clouds and depth props.
    const floorY = h * 0.84;
    c.save(); c.globalAlpha = 0.22;
    c.fillStyle = look.light ? "#263247" : "#050816";
    c.beginPath(); c.ellipse(w * 0.5, floorY + u * 0.045, w * 0.62, u * 0.09, 0, 0, Math.PI * 2); c.fill();
    c.restore();
    for (let k = 0; k < 5; k++) {
      const x = ((R.rand(seed + k * 13) * w + t * u * (0.012 + k * 0.002)) % (w + u * 0.25)) - u * 0.12;
      const y = h * (0.12 + R.rand(seed + k * 29) * 0.42) + Math.sin(t * 0.8 + k) * u * 0.012;
      c.globalAlpha = 0.10; c.fillStyle = k % 2 ? accent : accent2;
      c.beginPath(); c.ellipse(x, y, u * (0.035 + (k % 3) * 0.012), u * 0.012, 0, 0, Math.PI * 2); c.fill();
    }
    c.globalAlpha = 1;
    // Choose a prop from this scene's actual meaning, not only from the global topic.
    const sceneCue = `${S.sc.beat || ""} ${S.sc.headline || ""} ${S.sc.text || ""} ${S.sc.imagePrompt || ""} ${S.sc.keywords || ""}`.toLowerCase();
    const prop = /tidur|sleep|jam|waktu|deadline|terlambat|pagi|malam/.test(sceneCue) ? "clock"
      : /emosi|marah|sedih|takut|cemas|mood|perasaan|ekspresi/.test(sceneCue) ? "mask"
      : /kebiasaan|rutinitas|jadwal|calendar|habit|konsisten|setiap hari/.test(sceneCue) ? "calendar"
      : /fokus|konsentrasi|target|tujuan|goal|prioritas/.test(sceneCue) ? "target"
      : /membaca|belajar|pengetahuan|ingatan|memori|lupa|buku/.test(sceneCue) ? "book"
      : /ide|inspirasi|solusi|pencerahan|menyadari|rahasia/.test(sceneCue) ? "bulb"
      : /mencari|meneliti|mengamati|bukti|petunjuk|misteri/.test(sceneCue) ? "magnifier"
      : /pidato|berbicara|komunikasi|percakapan|komentar|diskusi/.test(sceneCue) ? "speech"
      : /atom|sains|penelitian|eksperimen|molekul/.test(sceneCue) ? "atom"
      : /surat|dokumen|arsip|naskah|perjanjian/.test(sceneCue) ? "scroll"
      : isMoney ? "coin" : isMind ? "brain" : isHistory ? "crown" : isTech ? "phone" : isLove ? "heart" : isSport ? "ball" : ["star", "book", "lightning"][Math.floor(R.rand(seed) * 3)];
    const px = w * (S.idx % 2 ? 0.69 : 0.31), py = h * 0.40 + Math.sin(t * 2.1 + seed) * u * 0.025;
    const spin = t * (isMind ? 1.8 : 0.85) + seed;
    const pr = u * (isMind ? 0.105 : 0.085);
    c.save(); c.translate(px, py); c.rotate(Math.sin(spin) * 0.18);
    c.shadowColor = "rgba(0,0,0,.22)"; c.shadowBlur = u * 0.018; c.shadowOffsetY = u * 0.009;
    if (prop === "coin") {
      c.fillStyle = "#f7c948"; c.beginPath(); c.ellipse(0, 0, pr * (0.65 + 0.2 * Math.abs(Math.sin(t * 3))), pr, 0, 0, Math.PI * 2); c.fill();
      c.strokeStyle = "#fff0a8"; c.lineWidth = u * 0.009; c.stroke(); c.fillStyle = "#8a5a00"; c.font = `900 ${pr}px sans-serif`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("$", 0, 0);
    } else if (prop === "brain") {
      c.fillStyle = "#f28bb5"; c.strokeStyle = "#8f426d"; c.lineWidth = u * 0.008; c.beginPath();
      c.moveTo(0, pr * .75); c.bezierCurveTo(-pr * 1.4, pr * .5, -pr * 1.1, -pr * .9, -pr * .25, -pr * .7); c.bezierCurveTo(pr * .1, -pr * 1.2, pr * 1.15, -pr * .7, pr * .85, 0); c.bezierCurveTo(pr * 1.3, pr * .85, pr * .35, pr * 1.1, 0, pr * .75); c.fill(); c.stroke();
      c.strokeStyle = "#9e4c78"; c.beginPath(); c.moveTo(-pr*.25,-pr*.45); c.quadraticCurveTo(-pr*.65,0,-pr*.15,pr*.25); c.moveTo(pr*.25,-pr*.45); c.quadraticCurveTo(pr*.65,0,pr*.2,pr*.35); c.stroke();
    } else if (prop === "heart") {
      c.fillStyle = "#ff557f"; c.beginPath(); c.moveTo(0, pr*.8); c.bezierCurveTo(-pr*1.5,-pr*.1,-pr*.9,-pr*1.2,0,-pr*.55); c.bezierCurveTo(pr*.9,-pr*1.2,pr*1.5,-pr*.1,0,pr*.8); c.fill();
    } else if (prop === "phone") {
      c.fillStyle = "#20283a"; c.strokeStyle = "#a7f3ff"; c.lineWidth = u*.007; if (typeof R.rr === "function") R.rr(c,-pr*.58,-pr,pr*1.16,pr*2,pr*.18); else c.rect(-pr*.58,-pr,pr*1.16,pr*2); c.fill(); c.stroke(); c.fillStyle = accent; c.fillRect(-pr*.4,-pr*.65,pr*.8,pr*1.25);
    } else if (prop === "ball") {
      c.fillStyle = "#f8fafc"; c.beginPath(); c.arc(0,0,pr,0,Math.PI*2); c.fill(); c.strokeStyle = "#243047"; c.lineWidth = u*.006; c.stroke(); c.beginPath(); c.arc(0,0,pr*.55,0,Math.PI*2); c.stroke();
    } else if (prop === "crown") {
      c.fillStyle = "#f5c451"; c.beginPath(); c.moveTo(-pr,-pr*.2); c.lineTo(-pr*.8,-pr); c.lineTo(-pr*.25,-pr*.45); c.lineTo(0,-pr*1.15); c.lineTo(pr*.3,-pr*.45); c.lineTo(pr*.85,-pr); c.lineTo(pr,-pr*.2); c.lineTo(pr*.82,pr*.55); c.lineTo(-pr*.82,pr*.55); c.closePath(); c.fill();
    } else if (prop === "clock") {
      c.fillStyle = "#f8fafc"; c.strokeStyle = "#334155"; c.lineWidth = u*.008; c.beginPath(); c.arc(0,0,pr,0,Math.PI*2); c.fill(); c.stroke();
      c.strokeStyle = "#334155"; c.lineWidth = u*.009; c.lineCap = "round"; c.beginPath(); c.moveTo(0,0); c.lineTo(0,-pr*.58); c.moveTo(0,0); c.lineTo(pr*.48,pr*.2); c.stroke();
      c.fillStyle = accent; c.beginPath(); c.arc(0,0,u*.008,0,Math.PI*2); c.fill();
    } else if (prop === "mask") {
      c.fillStyle = "#f6c7a8"; c.strokeStyle = "#8b5362"; c.lineWidth = u*.007; c.beginPath(); c.ellipse(0,0,pr*.78,pr,0,0,Math.PI*2); c.fill(); c.stroke();
      c.fillStyle = "#30252a"; c.beginPath(); c.arc(-pr*.28,-pr*.18,u*.008,0,Math.PI*2); c.arc(pr*.28,-pr*.18,u*.008,0,Math.PI*2); c.fill();
      c.strokeStyle = "#a34e62"; c.lineWidth = u*.009; c.beginPath(); c.arc(0,pr*.15,pr*.28,0.15,Math.PI-.15); c.stroke();
    } else if (prop === "calendar") {
      c.fillStyle = "#fff"; c.strokeStyle = "#64748b"; c.lineWidth = u*.008; R.rr(c,-pr*.78,-pr*.78,pr*1.56,pr*1.58,pr*.15); c.fill(); c.stroke();
      c.fillStyle = accent; c.fillRect(-pr*.78,-pr*.78,pr*1.56,pr*.36);
      for(let row=0;row<2;row++)for(let col=0;col<3;col++){c.fillStyle=(row===1&&col===1)?accent2:"#94a3b8";c.beginPath();c.arc(-pr*.42+col*pr*.42, -pr*.12+row*pr*.43, pr*.075,0,Math.PI*2);c.fill();}
    } else if (prop === "target") {
      c.strokeStyle = "#f8fafc"; c.lineWidth = u*.012; for(let k=0;k<3;k++){c.beginPath();c.arc(0,0,pr*(1-k*.3),0,Math.PI*2);c.stroke();}
      c.strokeStyle = "#fb7185"; c.lineWidth = u*.012; c.beginPath(); c.moveTo(-pr*.85,pr*.8); c.lineTo(pr*.55,-pr*.55); c.stroke();
      c.fillStyle = "#fb7185"; c.beginPath(); c.moveTo(pr*.55,-pr*.55); c.lineTo(pr*.22,-pr*.5); c.lineTo(pr*.5,-pr*.22); c.closePath(); c.fill();
    } else if (prop === "book") {
      c.fillStyle = "#f8fafc"; c.strokeStyle = "#334155"; c.lineWidth = u*.008;
      c.beginPath(); c.moveTo(0,-pr*.72); c.quadraticCurveTo(-pr*.55,-pr, -pr,-pr*.65); c.lineTo(-pr,pr*.68); c.quadraticCurveTo(-pr*.45,pr*.42,0,pr*.75); c.quadraticCurveTo(pr*.45,pr*.42,pr,pr*.68); c.lineTo(pr,-pr*.65); c.quadraticCurveTo(pr*.55,-pr,0,-pr*.72); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(0,-pr*.68); c.lineTo(0,pr*.72); c.stroke();
    } else if (prop === "bulb") {
      c.fillStyle = "#ffe66d"; c.strokeStyle = "#a16207"; c.lineWidth = u*.008; c.beginPath(); c.arc(0,-pr*.15,pr*.68,0,Math.PI*2); c.fill(); c.stroke();
      c.fillStyle = "#64748b"; c.fillRect(-pr*.28,pr*.42,pr*.56,pr*.22); c.fillRect(-pr*.2,pr*.68,pr*.4,pr*.1);
      c.strokeStyle = "#ffe66d"; c.lineWidth = u*.008; for(let k=0;k<8;k++){const a=k*Math.PI/4;c.beginPath();c.moveTo(Math.cos(a)*pr*.9,Math.sin(a)*pr*.9);c.lineTo(Math.cos(a)*pr*1.18,Math.sin(a)*pr*1.18);c.stroke();}
    } else if (prop === "magnifier") {
      c.strokeStyle = "#dbeafe"; c.lineWidth = u*.025; c.beginPath(); c.arc(-pr*.12,-pr*.12,pr*.62,0,Math.PI*2); c.stroke();
      c.strokeStyle = "#f8fafc"; c.lineWidth = u*.06; c.beginPath(); c.moveTo(pr*.32,pr*.32); c.lineTo(pr*.95,pr*.95); c.stroke();
      c.fillStyle = "rgba(96,165,250,.22)"; c.beginPath(); c.arc(-pr*.12,-pr*.12,pr*.52,0,Math.PI*2); c.fill();
    } else if (prop === "speech") {
      c.fillStyle = "#f8fafc"; c.strokeStyle = "#334155"; c.lineWidth = u*.008; R.rr(c,-pr,-pr*.62,pr*2,pr*1.25,pr*.22); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(-pr*.35,pr*.55); c.lineTo(-pr*.72,pr*.95); c.lineTo(pr*.05,pr*.55); c.fill(); c.stroke();
      c.fillStyle = accent; for(let k=0;k<3;k++){c.beginPath();c.arc(-pr*.42+k*pr*.42,0,pr*.08,0,Math.PI*2);c.fill();}
    } else if (prop === "scroll") {
      c.fillStyle = "#f4dfb4"; c.strokeStyle = "#8b6b3e"; c.lineWidth = u*.008; R.rr(c,-pr*.7,-pr,pr*1.4,pr*2,pr*.12); c.fill(); c.stroke();
      c.fillStyle = "#8b6b3e"; c.fillRect(-pr*.7,-pr*.82,pr*1.4,pr*.12); c.fillRect(-pr*.7,pr*.7,pr*1.4,pr*.12);
      c.strokeStyle = "#b08b56"; c.lineWidth = u*.006; for(let k=0;k<3;k++){c.beginPath();c.moveTo(-pr*.42,-pr*.35+k*pr*.36);c.lineTo(pr*.42,-pr*.35+k*pr*.36);c.stroke();}
    } else if (prop === "atom") {
      c.strokeStyle = "#e0f2fe"; c.lineWidth = u*.008; for(let k=0;k<3;k++){c.save();c.rotate(k*Math.PI/3);c.beginPath();c.ellipse(0,0,pr,pr*.38,0,0,Math.PI*2);c.stroke();c.restore();}
      c.fillStyle = accent2; c.beginPath();c.arc(0,0,pr*.15,0,Math.PI*2);c.fill();
    } else if (prop === "lightning") {
      c.fillStyle = "#ffe66d"; c.beginPath(); c.moveTo(pr*.1,-pr); c.lineTo(-pr*.65,pr*.05); c.lineTo(-pr*.08,pr*.05); c.lineTo(-pr*.35,pr); c.lineTo(pr*.72,-pr*.2); c.lineTo(pr*.12,-pr*.2); c.closePath(); c.fill();
    } else {
      c.fillStyle = accent2; c.beginPath(); c.arc(0,0,pr*.8,0,Math.PI*2); c.fill(); c.fillStyle="#fff"; c.beginPath(); c.arc(-pr*.25,-pr*.15,pr*.12,0,Math.PI*2); c.arc(pr*.25,-pr*.15,pr*.12,0,Math.PI*2); c.fill();
    }
    c.restore();
    // Secondary orbiting particles and action streaks.
    for (let k = 0; k < 7; k++) {
      const a = t * (0.7 + k * .035) + seed + k * Math.PI * 2 / 7;
      const rr = u * (0.13 + 0.025 * Math.sin(t * 1.6 + k));
      c.globalAlpha = 0.45; c.fillStyle = k % 2 ? accent : accent2;
      c.beginPath(); c.arc(px + Math.cos(a) * rr, py + Math.sin(a) * rr * .62, u * .0045, 0, Math.PI * 2); c.fill();
    }
    c.globalAlpha = 1;
    // The shared character rig is composited by drawScene after this illustrated set.
    // Topic-specific action burst on scene changes; animation is continuous, not a still overlay.
    const impact = Math.max(0, 1 - t / .42) * (0.35 + env.energy * .65);
    if (impact > .01) {
      c.save(); c.globalAlpha = impact * .32; c.strokeStyle = accent2; c.lineWidth = u * .004;
      for(let k=0;k<18;k++){const a=k*Math.PI/9, r=u*(.12+impact*.08);c.beginPath();c.moveTo(w*.5+Math.cos(a)*r,h*.46+Math.sin(a)*r);c.lineTo(w*.5+Math.cos(a)*(r+u*.09),h*.46+Math.sin(a)*(r+u*.09));c.stroke();}
      c.restore();
    }
    c.restore();
  },

  drawDecor(c, env, lt, seed) {
    const { w, h, u, look } = env;
    const col = look.light ? "rgba(15,23,42,0.08)" : "rgba(255,255,255,0.07)";
    c.save();
    c.strokeStyle = col;
    c.fillStyle = col;
    switch (look.decor) {
      case "grid": {
        const s = u * 0.09;
        const off = (lt * u * 0.02) % s;
        c.lineWidth = Math.max(1, u * 0.0012);
        c.beginPath();
        for (let x = -s + off; x < w + s; x += s) { c.moveTo(x, 0); c.lineTo(x, h); }
        for (let y = -s + off; y < h + s; y += s) { c.moveTo(0, y); c.lineTo(w, y); }
        c.stroke();
        break;
      }
      case "dots": {
        const s = u * 0.06;
        const r = u * 0.004;
        const off = (lt * u * 0.015) % s;
        for (let y = -s + off; y < h + s; y += s) for (let x = -s; x < w + s; x += s) {
          c.beginPath(); c.arc(x + ((Math.round(y / s) % 2) * s) / 2, y, r, 0, Math.PI * 2); c.fill();
        }
        break;
      }
      case "rings": {
        const cx = w * (R.rand(seed) > 0.5 ? 0.85 : 0.15), cy = h * 0.18;
        c.lineWidth = u * 0.004;
        for (let k = 0; k < 5; k++) {
          const r = u * (0.1 + k * 0.09) + ((lt * u * 0.05) % (u * 0.09));
          c.globalAlpha = 1 - k / 5;
          c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.stroke();
        }
        break;
      }
      case "lines": {
        c.lineWidth = u * 0.003;
        const n = 7;
        for (let k = 0; k < n; k++) {
          const y = h * (k + 0.5) / n;
          const len = w * 0.25 * (0.5 + R.rand(seed + k));
          const x = ((lt * u * 0.08 * (0.5 + R.rand(k + seed))) + R.rand(k * 9 + seed) * w) % (w + len) - len;
          c.beginPath(); c.moveTo(x, y); c.lineTo(x + len, y); c.stroke();
        }
        break;
      }
      case "blobs": {
        c.globalAlpha = 0.6;
        for (let k = 0; k < 2; k++) {
          const x = w * (k ? 0.85 : 0.1) + Math.sin(lt * 0.5 + k * 3) * u * 0.04;
          const y = h * (k ? 0.85 : 0.12) + Math.cos(lt * 0.4 + k) * u * 0.04;
          c.fillStyle = R.rgba(k ? look.accent : (look.accent2 || look.accent), 0.12);
          c.beginPath();
          for (let a = 0; a <= 24; a++) {
            const ang = (a / 24) * Math.PI * 2;
            const r = u * 0.22 * (1 + 0.12 * Math.sin(ang * 3 + lt * 1.2 + k));
            const px = x + Math.cos(ang) * r, py = y + Math.sin(ang) * r;
            a ? c.lineTo(px, py) : c.moveTo(px, py);
          }
          c.fill();
        }
        break;
      }
      case "bursts": {
        const centers = [[w * 0.12, h * 0.22], [w * 0.88, h * 0.68], [w * 0.82, h * 0.16]];
        centers.forEach(([cx, cy], ci) => {
          const phase = (lt * (1.1 + ci * 0.17) + ci * 0.31) % 1;
          const radius = u * (0.025 + phase * 0.2);
          c.globalAlpha = (1 - phase) * 0.55; c.strokeStyle = ci % 2 ? (look.accent2 || look.accent) : look.accent; c.lineWidth = u * 0.003;
          for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6 + ci; c.beginPath(); c.moveTo(cx + Math.cos(a) * radius * 0.25, cy + Math.sin(a) * radius * 0.25); c.lineTo(cx + Math.cos(a) * (radius + u * 0.035), cy + Math.sin(a) * (radius + u * 0.035)); c.stroke(); }
          c.beginPath(); c.arc(cx, cy, radius, 0, Math.PI * 2); c.stroke();
        });
        c.globalAlpha = 0.18; c.fillStyle = look.accent;
        for (let k = 0; k < 18; k++) { const x = R.rand(seed + k * 13) * w; const y = (R.rand(seed + k * 7) * h + lt * u * (0.04 + R.rand(k) * 0.06)) % h; const r = u * (0.002 + R.rand(k + seed) * 0.004); c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); }
        break;
      }
      default: break;
    }
    c.restore();
  },

  // gambar media (cover) dengan gerak kamera; return true jika ada media
  drawMedia(c, env, S, box, opts = {}) {
    if (env.full2D) {
      this.drawBackground(c, env, S, S.lt, S.prog);
      return true; // animated 2D scene replaces uploaded still image
    }
    const md = MediaStore.forScene(S.sc);
    const [x, y, bw, bh] = box;
    if (!md) {
      // If an external illustration is unavailable, keep the shot visually rich:
      // draw the topic-aware procedural set, then let drawScene add the shared rig.
      this.drawBackground(c, env, S, S.lt, S.prog);
      if (env.P.animationMode === "hybrid") this.drawFull2DStory(c, env, S);
      return true;
    }
    const motion = opts.motion || env.skill.mediaMotion || "kenburns";
    const p = R.clamp((S.lt + 0.5) / (S.dur + 1));
    const dir = S.seed % 2 ? 1 : -1;
    let s = 1.04, dx = 0, dy = 0;
    if (motion === "kenburns") { s = 1.06 + 0.12 * p; dx = dir * 0.035 * p; dy = -0.02 * p; }
    else if (motion === "pan") { s = 1.2; dx = dir * (p - 0.5) * 0.13; }
    else if (motion === "float") { s = 1.08 + 0.015 * Math.sin(S.lt * 0.9); dx = 0.012 * Math.sin(S.lt * 0.7); dy = 0.012 * Math.cos(S.lt * 0.6); }
    else if (motion === "parallax") {
      const punch = env.energy * 0.14 * (1 - R.outCubic(R.clamp(S.lt / 0.7)));
      s = 1.05 + 0.07 * p + punch; dx = -dir * 0.03 * p;
    }
    const cover = Math.max(bw / md.w, bh / md.h) * s;
    const dw = md.w * cover, dh = md.h * cover;
    c.save();
    c.beginPath();
    if (opts.radius) R.rr(c, x, y, bw, bh, opts.radius); else c.rect(x, y, bw, bh);
    c.clip();
    try {
      c.drawImage(md.el, x + (bw - dw) / 2 + dx * bw, y + (bh - dh) / 2 + dy * bh, dw, dh);
    } catch (_) { c.restore(); return false; }
    c.restore();
    return true;
  },

  fullBleed(c, env, S, overlay, motion) {
    const { w, h, look } = env;
    const has = this.drawMedia(c, env, S, [0, 0, w, h], { motion });
    if (!has) this.drawBackground(c, env, S, S.lt, S.prog);
    if (has && overlay > 0) {
      const base = look.light ? "#0b1020" : look.bg[0];
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, R.rgba(base, overlay * 0.75));
      g.addColorStop(0.45, R.rgba(base, overlay * 0.55));
      g.addColorStop(1, R.rgba(base, Math.min(0.95, overlay * 1.25)));
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
    }
    return has;
  },

  /* ---------------- Elemen kecil ---------------- */
  textColors(env, onPhoto) {
    const { look } = env;
    if (onPhoto || !look.light) return { color: onPhoto ? "#ffffff" : look.text, em: look.accent };
    return { color: look.text, em: look.accent };
  },

  kicker(c, env, S, text, x, y, align, delay, onPhoto) {
    if (!text) return;
    const { u, look } = env;
    const p = R.outBack(R.clamp((S.lt - delay) / 0.45));
    if (p <= 0) return;
    const size = u * 0.04;
    c.save();
    c.font = R.font(env.look.font === "bebas" ? "montserrat" : "inter", size, 800);
    const label = text.toUpperCase();
    const tw = c.measureText(label).width;
    const padX = size * 0.75, bh = size * 1.9;
    const bw = tw + padX * 2;
    const bx = align === "center" ? x - bw / 2 : x;
    c.globalAlpha = R.clamp(p) * (1 - S.exitP);
    c.translate(bx + bw / 2, y + bh / 2);
    c.scale(p, p);
    c.translate(-(bx + bw / 2), -(y + bh / 2));
    c.fillStyle = look.accent;
    R.rr(c, bx, y, bw, bh, bh / 2);
    c.fill();
    c.fillStyle = R.isLight(look.accent) ? "#0b0b0f" : "#ffffff";
    c.textBaseline = "middle";
    c.fillText(label, bx + padX, y + bh / 2 + size * 0.04);
    c.restore();
    return bh;
  },

  underline(c, env, S, x, y, width, delay, align) {
    const p = R.outExpo(R.clamp((S.lt - delay) / 0.6));
    if (p <= 0) return;
    const { u, look } = env;
    const lw = width * p;
    const bx = align === "center" ? x - lw / 2 : x;
    c.save();
    c.globalAlpha = 1 - S.exitP;
    c.fillStyle = look.accent;
    R.rr(c, bx, y, lw, u * 0.012, u * 0.006);
    c.fill();
    c.restore();
  },

  headlineLayout(env, sc, maxW, maxSize, maxLines, fontKey) {
    const L = env.look;
    return RichText.layout(sc.headline || RichText.strip(sc.text).split(" ").slice(0, 4).join(" "), {
      fontKey: fontKey || L.font, weight: FONT_WEIGHT[fontKey || L.font], maxW, maxSize, maxLines,
      upper: L.upper, lh: (fontKey || L.font) === "bebas" ? 0.98 : 1.08, minSize: env.u * 0.04
    });
  },

  anim(env, fallback) {
    return env.skill.textAnimation || fallback || "rise";
  },

  headlineY(env, frac) {
    // posisi tengah headline yang aman dari caption
    const capBottom = env.P.subPos !== "top" && env.skill.showSubtitles !== false;
    return env.h * (frac ?? (env.portrait ? (capBottom ? 0.4 : 0.45) : 0.42));
  },

  defaultKicker(env, S) {
    const sc = S.sc;
    if (sc.kicker !== undefined && sc.kicker !== null && sc.kicker !== "") return sc.kicker === "-" ? "" : sc.kicker;
    const P = env.P;
    switch (sc.type) {
      case "hook": return P.kickerDefault || "";
      case "stat": return "Tahukah kamu?";
      case "list": return `${(sc.items || []).length} hal penting`;
      case "point": {
        const n = P.scenes.slice(0, S.idx + 1).filter(s => s.type === "point").length;
        return `Poin ${n}`;
      }
      default: return "";
    }
  },

  /* ================= Jenis scene ================= */

  sceneHook(c, env, S) {
    const { w, h, u, look, skill } = env;
    const onPhoto = this.fullBleed(c, env, S, Math.max(0.45, skill.overlay ?? 0.4), "parallax");
    const col = this.textColors(env, onPhoto);
    const maxW = w * (env.landscape ? 0.7 : 0.84);
    const L = this.headlineLayout(env, S.sc, maxW, u * (env.landscape ? 0.13 : 0.15), 4);
    const cy = this.headlineY(env);
    const top = cy - L.height / 2;
    const kick = this.defaultKicker(env, S);
    if (kick) this.kicker(c, env, S, kick, w / 2, top - u * 0.1, "center", 0.05, onPhoto);
    const end = RichText.draw(c, L, {
      x: w / 2, y: top, align: "center", lt: S.lt, delay: 0.2, anim: this.anim(env, "rise"),
      color: col.color, emColor: col.em, emBox: { bg: look.accent, fg: R.isLight(look.accent) ? "#0b0b0f" : "#fff" },
      exitP: S.exitP, shadow: onPhoto, u
    });
    this.underline(c, env, S, w / 2, top + L.height + u * 0.035, Math.min(maxW, u * 0.28), end - 0.1, "center");
  },

  scenePoint(c, env, S) {
    const layout = env.skill.layout || "kinetic";
    const fn = {
      kinetic: this.pointKinetic, explainer: this.pointExplainer, showcase: this.pointShowcase,
      story: this.pointStory, hud: this.pointHud, editorial: this.pointEditorial, quote: this.sceneQuote
    }[layout] || this.pointKinetic;
    fn.call(this, c, env, S);
  },

  pointKinetic(c, env, S) {
    const { w, u, look, skill } = env;
    const onPhoto = this.fullBleed(c, env, S, skill.overlay ?? 0.55);
    const col = this.textColors(env, onPhoto);
    const maxW = w * (env.landscape ? 0.72 : 0.86);
    const L = this.headlineLayout(env, S.sc, maxW, u * 0.135, 4);
    const cy = this.headlineY(env);
    const top = cy - L.height / 2;
    const kick = this.defaultKicker(env, S);
    if (kick) this.kicker(c, env, S, kick, w / 2, top - u * 0.1, "center", 0.05, onPhoto);
    RichText.draw(c, L, {
      x: w / 2, y: top, align: "center", lt: S.lt, delay: 0.15, anim: this.anim(env, "pop"),
      color: col.color, emColor: col.em, emBox: { bg: look.accent, fg: R.isLight(look.accent) ? "#0b0b0f" : "#fff" },
      exitP: S.exitP, shadow: onPhoto, u
    });
  },

  pointExplainer(c, env, S) {
    const { w, h, u, look } = env;
    this.drawBackground(c, env, S, S.lt, S.prog);
    const col = this.textColors(env, false);
    const n = env.P.scenes.slice(0, S.idx + 1).filter(s => s.type === "point").length;
    const m = u * 0.08;
    const num = String(n).padStart(2, "0");

    // nomor besar bergaris
    const np = R.outExpo(R.clamp((S.lt - 0.05) / 0.6));
    c.save();
    c.globalAlpha = np * (1 - S.exitP);
    c.font = R.font("archivo", u * 0.3, 400);
    c.textBaseline = "top";
    c.lineWidth = u * 0.006;
    c.strokeStyle = look.accent;
    const nx = m - (1 - np) * u * 0.1;
    const ny = env.portrait ? h * 0.1 : h * 0.12;
    c.strokeText(num, nx, ny);
    c.restore();

    let textTop, maxW, card;
    if (env.landscape) {
      maxW = w * 0.42;
      textTop = ny + u * 0.33;
      card = [w * 0.52, h * 0.14, w * 0.42, h * 0.62];
    } else {
      maxW = w - m * 2;
      textTop = ny + u * 0.33;
      const cardTop = textTop + u * 0.36;
      card = [m, cardTop, w - m * 2, Math.min(h * 0.36, h * 0.72 - cardTop)];
    }
    const L = this.headlineLayout(env, S.sc, maxW, u * 0.1, 3);
    RichText.draw(c, L, {
      x: m, y: textTop, align: "left", lt: S.lt, delay: 0.2, anim: this.anim(env, "rise"),
      color: col.color, emColor: col.em, exitP: S.exitP, u
    });

    // kartu foto melayang
    const cp = R.outCubic(R.clamp((S.lt - 0.35) / 0.7));
    if (cp > 0 && card[3] > u * 0.15) {
      const [cx, cyy, cw, ch] = card;
      const off = (1 - cp) * u * 0.25 + S.exitP * u * 0.15;
      const fl = Math.sin(S.lt * 1.2) * u * 0.006;
      c.save();
      c.globalAlpha = cp * (1 - S.exitP);
      c.translate(cx + cw / 2, cyy + ch / 2 + off + fl);
      c.rotate((S.seed % 2 ? -1 : 1) * 0.018);
      c.translate(-(cx + cw / 2), -(cyy + ch / 2));
      c.shadowColor = "rgba(0,0,0,0.35)";
      c.shadowBlur = u * 0.05;
      c.shadowOffsetY = u * 0.02;
      c.fillStyle = look.panel;
      R.rr(c, cx, cyy, cw, ch, u * 0.03);
      c.fill();
      c.shadowColor = "transparent";
      const inset = u * 0.012;
      if (!this.drawMedia(c, env, S, [cx + inset, cyy + inset, cw - inset * 2, ch - inset * 2], { radius: u * 0.024 })) {
        c.fillStyle = R.rgba(look.accent, 0.15);
        R.rr(c, cx + inset, cyy + inset, cw - inset * 2, ch - inset * 2, u * 0.024);
        c.fill();
      }
      c.restore();
    }
  },

  pointShowcase(c, env, S) {
    const { w, h, u, look } = env;
    this.drawBackground(c, env, S, S.lt, S.prog);
    const col = this.textColors(env, false);
    const L = this.headlineLayout(env, S.sc, w * (env.landscape ? 0.36 : 0.84), u * 0.09, 3);
    const p = R.outBack(R.clamp((S.lt - 0.1) / 0.7));
    let dev;
    if (env.landscape) {
      dev = { x: w * 0.46, y: h * 0.14, w: w * 0.48, h: h * 0.66, phone: false };
      RichText.draw(c, L, { x: w * 0.06, y: h * 0.42 - L.height / 2, align: "left", lt: S.lt, delay: 0.15,
        anim: this.anim(env, "pop"), color: col.color, emColor: col.em, exitP: S.exitP, u });
    } else {
      const top = h * 0.08;
      RichText.draw(c, L, { x: w / 2, y: top, align: "center", lt: S.lt, delay: 0.15,
        anim: this.anim(env, "pop"), color: col.color, emColor: col.em, exitP: S.exitP, u });
      const dh = Math.min(h * 0.5, h * 0.72 - (top + L.height + u * 0.06));
      const dw = Math.min(dh * 0.5, w * 0.6);
      dev = { x: (w - dw) / 2, y: top + L.height + u * 0.06, w: dw, h: dh, phone: true };
    }
    const fl = Math.sin(S.lt * 1.3) * u * 0.008;
    c.save();
    c.globalAlpha = R.clamp(p) * (1 - S.exitP);
    c.translate(dev.x + dev.w / 2, dev.y + dev.h / 2 + fl + (1 - p) * u * 0.15);
    c.scale(0.85 + 0.15 * p, 0.85 + 0.15 * p);
    c.translate(-(dev.x + dev.w / 2), -(dev.y + dev.h / 2));
    c.shadowColor = "rgba(0,0,0,0.45)";
    c.shadowBlur = u * 0.06;
    c.shadowOffsetY = u * 0.03;
    c.fillStyle = "#0b0b0f";
    const rad = dev.phone ? dev.w * 0.13 : u * 0.02;
    R.rr(c, dev.x, dev.y, dev.w, dev.h, rad);
    c.fill();
    c.shadowColor = "transparent";
    const bz = dev.phone ? dev.w * 0.04 : u * 0.012;
    const top = dev.phone ? bz : u * 0.045;
    const screen = [dev.x + bz, dev.y + top, dev.w - bz * 2, dev.h - top - bz];
    if (!this.drawMedia(c, env, S, screen, { radius: dev.phone ? dev.w * 0.1 : u * 0.008, motion: "float" })) {
      const g = c.createLinearGradient(0, screen[1], 0, screen[1] + screen[3]);
      g.addColorStop(0, look.accent); g.addColorStop(1, look.accent2 || look.bg[1]);
      c.fillStyle = g;
      R.rr(c, ...screen, dev.phone ? dev.w * 0.1 : u * 0.008);
      c.fill();
    }
    if (dev.phone) {
      c.fillStyle = "#0b0b0f";
      R.rr(c, dev.x + dev.w * 0.36, dev.y + bz * 1.6, dev.w * 0.28, bz * 1.3, bz);
      c.fill();
    } else {
      ["#ef4444", "#f59e0b", "#22c55e"].forEach((cc, k) => {
        c.fillStyle = cc;
        c.beginPath(); c.arc(dev.x + u * (0.025 + k * 0.022), dev.y + u * 0.022, u * 0.007, 0, Math.PI * 2); c.fill();
      });
    }
    c.restore();

    // chip kata kunci melayang
    const words = RichText.strip(S.sc.headline || "").split(/\s+|·/).filter(x => x.length > 2).slice(0, 3);
    words.forEach((wd, k) => {
      const cp = R.outBack(R.clamp((S.lt - 0.6 - k * 0.18) / 0.45));
      if (cp <= 0) return;
      const size = u * 0.03;
      c.save();
      c.font = R.font("inter", size, 700);
      const tw = c.measureText(wd).width + size * 1.6;
      const side = k % 2 ? 1 : -1;
      const x = dev.x + dev.w / 2 + side * (dev.w / 2 + u * 0.02) - (side < 0 ? tw : 0) + side * Math.sin(S.lt + k) * u * 0.006;
      const y = dev.y + dev.h * (0.2 + k * 0.28);
      c.globalAlpha = R.clamp(cp) * (1 - S.exitP);
      c.translate(x + tw / 2, y); c.scale(cp, cp); c.translate(-(x + tw / 2), -y);
      c.shadowColor = "rgba(0,0,0,0.25)"; c.shadowBlur = size * 0.6;
      c.fillStyle = k === 0 ? look.accent : "#ffffff";
      R.rr(c, x, y - size, tw, size * 2, size);
      c.fill();
      c.shadowColor = "transparent";
      c.fillStyle = k === 0 && !R.isLight(look.accent) ? "#fff" : "#0b0b0f";
      c.textBaseline = "middle";
      c.fillText(wd, x + size * 0.8, y + size * 0.05);
      c.restore();
    });
  },

  lowerThird(c, env, S, onPhoto, opts = {}) {
    const { w, h, u, look } = env;
    const col = this.textColors(env, onPhoto);
    const m = u * 0.075;
    const maxW = w * (env.landscape ? 0.6 : 0.84);
    const L = this.headlineLayout(env, S.sc, maxW, u * (opts.size || 0.1), 3);
    const capBottom = env.P.subPos === "bottom" && env.skill.showSubtitles !== false;
    const bottom = env.portrait ? h * (capBottom ? 0.66 : 0.8) : h * (capBottom ? 0.7 : 0.82);
    const top = bottom - L.height;
    const bp = R.outExpo(R.clamp((S.lt - 0.1) / 0.5));
    c.save();
    c.globalAlpha = 1 - S.exitP;
    c.fillStyle = look.accent;
    c.fillRect(m, top + L.height * (1 - bp), u * 0.012, L.height * bp);
    c.restore();
    const kick = this.defaultKicker(env, S);
    if (kick) this.kicker(c, env, S, kick, m + u * 0.035, top - u * 0.085, "left", 0.15, onPhoto);
    RichText.draw(c, L, {
      x: m + u * 0.035, y: top, align: "left", lt: S.lt, delay: 0.25, anim: this.anim(env, "rise"),
      color: col.color, emColor: col.em, exitP: S.exitP, shadow: onPhoto, u
    });
  },

  pointStory(c, env, S) {
    const onPhoto = this.fullBleed(c, env, S, env.skill.overlay ?? 0.35);
    this.lowerThird(c, env, S, onPhoto);
  },

  sceneMedia(c, env, S) {
    const onPhoto = this.fullBleed(c, env, S, Math.min(0.45, (env.skill.overlay ?? 0.35) * 0.8), env.skill.mediaMotion === "static" ? "kenburns" : undefined);
    this.lowerThird(c, env, S, onPhoto, { size: 0.085 });
  },

  pointHud(c, env, S) {
    const { w, h, u, look } = env;
    const onPhoto = this.fullBleed(c, env, S, env.skill.overlay ?? 0.5, "pan");
    const acc = look.accent;
    // scanline
    c.save();
    c.globalAlpha = 0.08;
    c.fillStyle = "#000";
    for (let y = 0; y < h; y += Math.max(2, u * 0.004)) c.fillRect(0, y, w, Math.max(1, u * 0.0016));
    c.restore();
    // sudut
    const m = u * 0.05, L = u * 0.08;
    const p = R.outExpo(R.clamp(S.lt / 0.5));
    c.save();
    c.strokeStyle = acc;
    c.lineWidth = u * 0.005;
    c.globalAlpha = 1 - S.exitP;
    const inset = (1 - p) * u * 0.06;
    [[m, m, 1, 1], [w - m, m, -1, 1], [m, h - m, 1, -1], [w - m, h - m, -1, -1]].forEach(([x, y, sx, sy]) => {
      x += sx * inset; y += sy * inset;
      c.beginPath(); c.moveTo(x, y + sy * L); c.lineTo(x, y); c.lineTo(x + sx * L, y); c.stroke();
    });
    // readout
    c.font = R.font("courier", u * 0.026, 700);
    c.fillStyle = acc;
    c.textBaseline = "top";
    const tc = (env.P.scenes[S.idx].start + Math.max(0, S.lt)).toFixed(2).padStart(6, "0");
    c.fillText(`SCN_${String(S.idx + 1).padStart(2, "0")} // T+${tc}`, m + u * 0.02, m + u * 0.02);
    if (Math.floor(S.lt * 2) % 2 === 0) {
      c.fillStyle = "#ef4444";
      c.beginPath(); c.arc(w - m - u * 0.03, m + u * 0.035, u * 0.011, 0, Math.PI * 2); c.fill();
    }
    c.restore();
    // headline dalam panel
    const col = this.textColors(env, onPhoto);
    const maxW = w * (env.landscape ? 0.6 : 0.8);
    const Lh = this.headlineLayout(env, S.sc, maxW, u * 0.1, 3);
    const cy = this.headlineY(env);
    const top = cy - Lh.height / 2;
    const bp = R.outExpo(R.clamp((S.lt - 0.1) / 0.5));
    c.save();
    c.globalAlpha = 0.85 * (1 - S.exitP);
    c.fillStyle = R.rgba("#000000", 0.45);
    const pw = (maxW + u * 0.08) * bp;
    R.rr(c, w / 2 - pw / 2, top - u * 0.04, pw, Lh.height + u * 0.08, u * 0.012);
    c.fill();
    c.strokeStyle = R.rgba(acc, 0.8);
    c.lineWidth = u * 0.003;
    c.stroke();
    c.restore();
    RichText.draw(c, Lh, { x: w / 2, y: top, align: "center", lt: S.lt, delay: 0.25, anim: this.anim(env, "typewriter"),
      color: col.color, emColor: acc, exitP: S.exitP, u });
  },

  pointEditorial(c, env, S) {
    const { w, h, u, look } = env;
    const serif = ["playfair", "dmserif", "lora"].includes(look.font) ? look.font : "dmserif";
    let photo, textBox;
    if (env.landscape) { photo = [0, 0, w * 0.5, h]; textBox = [w * 0.55, h * 0.2, w * 0.4]; }
    else { photo = [0, 0, w, h * 0.46]; textBox = [u * 0.08, h * 0.52, w - u * 0.16]; }
    c.fillStyle = look.light ? look.bg[0] : look.panel;
    c.fillRect(0, 0, w, h);
    const rp = R.outExpo(R.clamp(S.lt / 0.8));
    c.save();
    c.beginPath();
    if (env.landscape) c.rect(0, 0, photo[2] * rp, h); else c.rect(0, 0, w, photo[3] * rp);
    c.clip();
    if (!this.drawMedia(c, env, S, photo)) {
      const g = c.createLinearGradient(0, 0, photo[2], photo[3]);
      g.addColorStop(0, look.bg[1]); g.addColorStop(1, look.accent);
      c.fillStyle = g; c.fillRect(...photo);
    }
    c.restore();
    const col = this.textColors(env, false);
    const kick = this.defaultKicker(env, S);
    const [tx, ty, tw] = textBox;
    // label + garis
    const lp = R.outExpo(R.clamp((S.lt - 0.2) / 0.6));
    c.save();
    c.globalAlpha = 1 - S.exitP;
    c.fillStyle = look.accent;
    c.fillRect(tx, ty, u * 0.12 * lp, u * 0.006);
    c.font = R.font("inter", u * 0.026, 700);
    c.textBaseline = "top";
    c.globalAlpha = lp * (1 - S.exitP);
    c.fillText(`${String(S.idx + 1).padStart(2, "0")}  ${(kick || "").toUpperCase()}`, tx + u * 0.14, ty - u * 0.01);
    c.restore();
    const L = RichText.layout(S.sc.headline || "", { fontKey: serif, weight: FONT_WEIGHT[serif], maxW: tw,
      maxSize: u * 0.11, maxLines: 4, upper: false, lh: 1.08, minSize: u * 0.04 });
    RichText.draw(c, L, { x: tx, y: ty + u * 0.05, align: "left", lt: S.lt, delay: 0.3, anim: this.anim(env, "rise"),
      color: look.light ? look.text : "#ffffff", emColor: look.accent, exitP: S.exitP, u });
    void col;
  },

  sceneQuote(c, env, S) {
    const { w, h, u, look } = env;
    const onPhoto = this.fullBleed(c, env, S, Math.max(0.6, env.skill.overlay ?? 0.6));
    const serif = ["playfair", "dmserif", "lora"].includes(look.font) ? look.font : "playfair";
    const qp = R.outBack(R.clamp((S.lt - 0.05) / 0.5));
    const m = u * 0.09;
    const text = RichText.strip(S.sc.text).replace(/^[“"']|[”"']$/g, "");
    const maxW = w - m * 2;
    const L = RichText.layout(text, { fontKey: serif, weight: FONT_WEIGHT[serif], maxW,
      maxSize: u * 0.085, maxLines: env.portrait ? 7 : 5, upper: false, lh: 1.22, minSize: u * 0.035 });
    const top = h * (env.portrait ? 0.42 : 0.47) - L.height / 2;
    c.save();
    c.globalAlpha = R.clamp(qp) * (1 - S.exitP);
    c.font = R.font("playfair", u * 0.3, 700);
    c.fillStyle = look.accent;
    c.textBaseline = "alphabetic";
    c.translate(m, top);
    c.scale(qp, qp);
    c.fillText("“", -u * 0.01, u * 0.06);
    c.restore();

    // kata menyala mengikuti narasi
    const words = S.sc.words || [];
    const base = onPhoto || !look.light ? "#ffffff" : look.text;
    c.save();
    c.font = R.font(serif, L.size, FONT_WEIGHT[serif]);
    c.textBaseline = "middle";
    let wi = 0;
    const appear = R.clamp((S.lt - 0.15) / 0.6);
    L.lines.forEach((line, li) => {
      line.tokens.forEach(tok => {
        const wt = words[wi];
        const spoken = wt ? env.t >= wt.start : S.lt > 0.4 + wi * 0.25;
        c.globalAlpha = appear * (1 - S.exitP) * (spoken ? 1 : 0.35);
        c.fillStyle = spoken ? (tok.em ? look.accent : base) : base;
        c.fillText(tok.text, m + tok.x, top + li * L.lineH + L.lineH / 2 + (1 - R.outCubic(appear)) * u * 0.03);
        wi++;
      });
    });
    c.restore();
    const author = S.sc.kicker && S.sc.kicker !== "-" ? `— ${S.sc.kicker}` : "";
    if (author) {
      const ap = R.clamp((S.lt - 0.8) / 0.5);
      c.save();
      c.globalAlpha = ap * (1 - S.exitP);
      c.font = R.font("inter", u * 0.034, 700);
      c.fillStyle = look.accent;
      c.textBaseline = "top";
      c.fillText(author, m, top + L.height + u * 0.04);
      c.restore();
    }
  },

  sceneStat(c, env, S) {
    const { w, h, u, look } = env;
    const onPhoto = this.fullBleed(c, env, S, Math.max(0.7, env.skill.overlay ?? 0.7));
    const col = this.textColors(env, onPhoto);
    const st = S.sc.stat || { num: 0, decimals: 0, prefix: "", suffix: "" };
    const cp = R.outCubic(R.clamp((S.lt - 0.3) / 1.3));
    const from = st.isYear ? st.num - 40 : 0;
    const val = R.lerp(from, st.num, cp);
    const numStr = st.isYear ? String(Math.round(val)) : R.fmtNum(cp >= 1 ? st.num : val, st.decimals);
    const cy = this.headlineY(env, env.portrait ? 0.36 : 0.4);

    const kick = this.defaultKicker(env, S);
    // ukuran angka
    const fontKey = ["bebas", "archivo"].includes(look.font) ? look.font : "archivo";
    let size = u * (env.landscape ? 0.26 : 0.3);
    c.save();
    const sfx = st.suffix || "";
    const pre = st.prefix || "";
    const measure = () => {
      c.font = R.font(fontKey, size, 400);
      const nw = c.measureText(st.isYear ? String(st.num) : R.fmtNum(st.num, st.decimals)).width;
      c.font = R.font(fontKey, size * 0.42, 400);
      return nw + c.measureText(pre).width + c.measureText(sfx).width + u * 0.02;
    };
    while (measure() > w * 0.88 && size > u * 0.08) size *= 0.92;
    const total = measure();
    const appear = R.outBack(R.clamp((S.lt - 0.15) / 0.5));
    c.globalAlpha = R.clamp(appear) * (1 - S.exitP);
    c.translate(w / 2, cy);
    c.scale(0.7 + 0.3 * appear, 0.7 + 0.3 * appear);
    c.translate(-w / 2, -cy);
    let x = w / 2 - total / 2;
    c.textBaseline = "alphabetic";
    const baseY = cy + size * 0.36;
    c.fillStyle = look.accent;
    c.font = R.font(fontKey, size * 0.42, 400);
    if (pre) { c.fillText(pre, x, baseY - size * 0.02); x += c.measureText(pre).width + u * 0.01; }
    c.font = R.font(fontKey, size, 400);
    c.shadowColor = R.rgba(look.accent, 0.45);
    c.shadowBlur = u * 0.04;
    c.fillText(numStr, x, baseY);
    c.shadowColor = "transparent";
    c.font = R.font(fontKey, size, 400);
    x += c.measureText(st.isYear ? String(st.num) : R.fmtNum(st.num, st.decimals)).width + u * 0.01;
    c.font = R.font(fontKey, size * 0.42, 400);
    c.fillStyle = col.color;
    if (sfx) c.fillText(sfx.trim(), x, baseY - size * 0.02);
    c.restore();

    // bar/cincin progres
    const barW = Math.min(w * 0.7, u * 0.7);
    const bp = R.outCubic(R.clamp((S.lt - 0.3) / 1.3));
    const by = cy + size * 0.55;
    c.save();
    c.globalAlpha = R.clamp(appear) * (1 - S.exitP);
    c.fillStyle = R.rgba(onPhoto || !look.light ? "#ffffff" : "#000000", 0.15);
    R.rr(c, w / 2 - barW / 2, by, barW, u * 0.014, u * 0.007); c.fill();
    c.fillStyle = look.accent;
    const fillFrac = sfx === "%" ? R.clamp(st.num / 100) : 1;
    R.rr(c, w / 2 - barW / 2, by, barW * bp * fillFrac, u * 0.014, u * 0.007); c.fill();
    c.restore();

    if (kick) this.kicker(c, env, S, kick, w / 2, cy - size * 0.75 - u * 0.09, "center", 0.05, onPhoto);
    const L = this.headlineLayout(env, S.sc, w * 0.82, u * 0.075, 3);
    RichText.draw(c, L, { x: w / 2, y: by + u * 0.06, align: "center", lt: S.lt, delay: 0.7, anim: "rise",
      color: col.color, emColor: col.em, exitP: S.exitP, shadow: onPhoto, u });
  },

  listRevealTimes(sc, P) {
    // waktu (lokal) munculnya tiap butir, mengikuti narasi bila memungkinkan
    const items = sc.items || [];
    const dur = sc.end - sc.start;
    const words = (sc.words || []);
    const plain = RichText.strip(sc.text).toLowerCase().split(/\s+/).map(x => x.replace(/[^\p{L}\p{N}]/gu, ""));
    const fallbackGap = Math.min(0.7, Math.max(0.3, (dur - 1.2) / Math.max(1, items.length)));
    let lastT = 0.35;
    return items.map((it, k) => {
      const first = String(it).toLowerCase().split(/\s+/)[0].replace(/[^\p{L}\p{N}]/gu, "");
      let t = null;
      if (first && words.length === plain.length) {
        for (let j = 0; j < plain.length; j++) {
          if (plain[j] === first && words[j] && words[j].start - sc.start >= lastT - 0.05) { t = words[j].start - sc.start - 0.05; break; }
        }
      }
      if (t === null) t = 0.5 + k * fallbackGap;
      t = Math.max(lastT + 0.15, t);
      lastT = t;
      return t;
    });
  },

  sceneList(c, env, S) {
    const { w, h, u, look } = env;
    const onPhoto = this.fullBleed(c, env, S, Math.max(0.72, env.skill.overlay ?? 0.72));
    const col = this.textColors(env, onPhoto);
    const items = S.sc.items || [];
    const m = u * 0.08;
    const maxW = env.landscape ? Math.min(w - m * 2, w * 0.62) : w - m * 2;
    const L = this.headlineLayout(env, S.sc, maxW, u * 0.085, 2);
    const kick = this.defaultKicker(env, S);
    const capBottom = env.P.subPos !== "top" && env.skill.showSubtitles !== false;
    const limit = h * (capBottom ? (env.portrait ? 0.72 : 0.75) : 0.92);
    const gap = u * 0.02;
    const kickH = kick ? u * 0.08 : 0;
    const startMin = (env.landscape ? h * 0.08 : h * 0.1) + (env.skill.letterbox ? h * (env.portrait ? 0.07 : 0.1) : 0);
    let rowH = u * 0.13;
    const need = () => kickH + L.height + u * 0.04 + items.length * (rowH + gap);
    while (need() > limit - startMin && rowH > u * 0.07) rowH *= 0.94;
    let top = Math.max(startMin, Math.min(this.headlineY(env) - need() / 2, limit - need()));
    if (env.landscape) top = Math.max(startMin, (limit - need()) / 2 + startMin / 2);
    if (kick) { this.kicker(c, env, S, kick, m, top, "left", 0.05, onPhoto); top += kickH; }
    RichText.draw(c, L, { x: m, y: top, align: "left", lt: S.lt, delay: 0.1, anim: this.anim(env, "rise"),
      color: col.color, emColor: col.em, exitP: S.exitP, shadow: onPhoto, u });
    const times = this.listRevealTimes(S.sc, env.P);
    let y = top + L.height + u * 0.04;
    items.forEach((it, k) => {
      const p = R.outExpo(R.clamp((S.lt - times[k]) / 0.5));
      if (p <= 0) { y += rowH + gap; return; }
      const active = k === times.filter(tt => S.lt >= tt).length - 1;
      c.save();
      c.globalAlpha = R.clamp(p) * (1 - S.exitP);
      const x = m - (1 - p) * u * 0.12;
      c.fillStyle = R.rgba(onPhoto || !look.light ? "#ffffff" : "#000000", active ? 0.16 : 0.08);
      R.rr(c, x, y, maxW, rowH, rowH * 0.22);
      c.fill();
      // badge
      const r = rowH * 0.3;
      c.fillStyle = look.accent;
      c.beginPath(); c.arc(x + rowH * 0.5, y + rowH / 2, r, 0, Math.PI * 2); c.fill();
      c.fillStyle = R.isLight(look.accent) ? "#0b0b0f" : "#fff";
      c.font = R.font("inter", r * 1.1, 800);
      c.textAlign = "center"; c.textBaseline = "middle";
      c.fillText(String(k + 1), x + rowH * 0.5, y + rowH / 2 + r * 0.05);
      c.textAlign = "left";
      const fk = look.font === "bebas" ? "montserrat" : look.bodyFont || "inter";
      let fs = rowH * 0.38;
      const label = look.upper ? String(it).toUpperCase() : String(it);
      c.font = R.font(fk, fs, 700);
      while (c.measureText(label).width > maxW - rowH * 1.2 && fs > rowH * 0.2) { fs *= 0.92; c.font = R.font(fk, fs, 700); }
      c.fillStyle = active ? (onPhoto || !look.light ? "#ffffff" : look.text) : (onPhoto || !look.light ? "rgba(255,255,255,0.85)" : look.text);
      c.fillText(label, x + rowH * 0.95, y + rowH / 2 + fs * 0.04);
      c.restore();
      y += rowH + u * 0.02;
    });
  },

  sceneCta(c, env, S) {
    const { w, h, u, look } = env;
    this.drawBackground(c, env, S, S.lt, S.prog);
    // foto samar di belakang
    const md = MediaStore.forScene(S.sc);
    if (md) {
      c.save();
      c.globalAlpha = 0.22;
      if ("filter" in c) c.filter = `blur(${Math.round(u * 0.012)}px)`;
      this.drawMedia(c, env, S, [0, 0, w, h]);
      c.restore();
    }
    const col = this.textColors(env, false);
    const brand = env.P.brand || {};
    const cy = h * (env.portrait ? 0.3 : env.landscape ? 0.2 : 0.26);
    // avatar
    const ap = R.outBack(R.clamp((S.lt - 0.05) / 0.55));
    const ar = u * (env.landscape ? 0.075 : 0.1);
    const hasBrand = Boolean(brand.name || (brand.logoImg && brand.logoImg.naturalWidth));
    if (ap > 0 && hasBrand) {
      c.save();
      c.translate(w / 2, cy);
      c.scale(ap, ap);
      c.beginPath(); c.arc(0, 0, ar * 1.12, 0, Math.PI * 2);
      c.fillStyle = look.accent; c.fill();
      c.beginPath(); c.arc(0, 0, ar, 0, Math.PI * 2);
      c.save(); c.clip();
      if (brand.logoImg && brand.logoImg.complete && brand.logoImg.naturalWidth) {
        const im = brand.logoImg;
        const s = Math.max((ar * 2) / im.naturalWidth, (ar * 2) / im.naturalHeight);
        c.drawImage(im, -im.naturalWidth * s / 2, -im.naturalHeight * s / 2, im.naturalWidth * s, im.naturalHeight * s);
      } else {
        c.fillStyle = look.panel; c.fillRect(-ar, -ar, ar * 2, ar * 2);
        const initials = (brand.name || "MF").replace(/^@/, "").slice(0, 2).toUpperCase();
        c.fillStyle = look.accent;
        c.font = R.font("archivo", ar * 0.8, 400);
        c.textAlign = "center"; c.textBaseline = "middle";
        c.fillText(initials, 0, ar * 0.05);
      }
      c.restore();
      c.restore();
    }
    let y = hasBrand ? cy + ar * 1.4 : h * (env.portrait ? 0.3 : 0.26);
    if (brand.name) {
      const np = R.clamp((S.lt - 0.3) / 0.4);
      c.save();
      c.globalAlpha = np;
      c.font = R.font("inter", u * 0.038, 800);
      c.fillStyle = col.color;
      c.textAlign = "center"; c.textBaseline = "top";
      c.fillText(brand.name, w / 2, y);
      c.restore();
      y += u * 0.08;
    }
    const L = this.headlineLayout(env, S.sc, w * 0.82, u * (hasBrand ? 0.1 : 0.12), env.landscape ? 2 : 4);
    const end = RichText.draw(c, L, { x: w / 2, y, align: "center", lt: S.lt, delay: 0.35, anim: this.anim(env, "rise"),
      color: col.color, emColor: col.em, u });
    y += L.height + u * 0.06;

    // tombol + ikon
    const bp = R.outBack(R.clamp((S.lt - end + 0.1) / 0.5));
    if (bp > 0) {
      const label = (brand.cta || "IKUTI").toUpperCase();
      const fs = u * 0.042;
      c.save();
      c.font = R.font("inter", fs, 800);
      const bw = c.measureText(label).width + fs * 3;
      const bh = fs * 2.4;
      const pulse = 1 + Math.max(0, Math.sin((S.lt - end) * 5)) * 0.04;
      c.translate(w / 2, y + bh / 2);
      c.scale(bp * pulse, bp * pulse);
      c.shadowColor = R.rgba(look.accent, 0.5); c.shadowBlur = u * 0.04;
      c.fillStyle = look.accent;
      R.rr(c, -bw / 2, -bh / 2, bw, bh, bh / 2); c.fill();
      c.shadowColor = "transparent";
      c.fillStyle = R.isLight(look.accent) ? "#0b0b0f" : "#fff";
      c.textAlign = "center"; c.textBaseline = "middle";
      c.fillText(label, 0, fs * 0.05);
      c.restore();
      // ketukan jari (ripple)
      const tp = S.lt - end - 0.9;
      if (tp > 0 && tp < 1.2) {
        c.save();
        c.strokeStyle = col.color;
        c.lineWidth = u * 0.006;
        c.globalAlpha = 1 - tp / 1.2;
        c.beginPath(); c.arc(w / 2 + bw * 0.25, y + bh * 0.6, u * 0.02 + tp * u * 0.1, 0, Math.PI * 2); c.stroke();
        c.restore();
      }
      // ikon suka/simpan/bagikan
      const iy = y + bh + u * 0.1;
      if (!env.landscape) ["heart", "save", "share"].forEach((ic, k) => {
        const ip = R.outBack(R.clamp((S.lt - end - 0.2 - k * 0.12) / 0.4));
        if (ip <= 0) return;
        const ix = w / 2 + (k - 1) * u * 0.16;
        c.save();
        c.translate(ix, iy);
        c.scale(ip, ip);
        c.fillStyle = R.rgba(look.light ? "#000000" : "#ffffff", 0.12);
        c.beginPath(); c.arc(0, 0, u * 0.055, 0, Math.PI * 2); c.fill();
        c.fillStyle = k === 0 ? "#f43f5e" : col.color;
        c.strokeStyle = col.color;
        c.lineWidth = u * 0.006;
        const s = u * 0.022;
        if (ic === "heart") {
          c.beginPath();
          c.moveTo(0, s * 0.9);
          c.bezierCurveTo(-s * 1.6, -s * 0.2, -s * 0.7, -s * 1.3, 0, -s * 0.45);
          c.bezierCurveTo(s * 0.7, -s * 1.3, s * 1.6, -s * 0.2, 0, s * 0.9);
          c.fill();
        } else if (ic === "save") {
          c.beginPath();
          c.moveTo(-s * 0.7, -s); c.lineTo(s * 0.7, -s); c.lineTo(s * 0.7, s); c.lineTo(0, s * 0.45); c.lineTo(-s * 0.7, s);
          c.closePath(); c.stroke();
        } else {
          c.beginPath();
          c.moveTo(-s * 0.9, s * 0.8); c.lineTo(-s * 0.9, 0); c.quadraticCurveTo(-s * 0.9, -s * 0.5, -s * 0.2, -s * 0.5);
          c.lineTo(s * 0.5, -s * 0.5); c.stroke();
          c.beginPath(); c.moveTo(s * 0.1, -s); c.lineTo(s * 0.8, -s * 0.5); c.lineTo(s * 0.1, 0); c.stroke();
        }
        c.restore();
      });
    }
  },

  /* ---------------- Lapisan global ---------------- */
  drawOverlays(c, env, t, i) {
    const { w, h, u, look, skill, P } = env;
    // vignette
    const vg = c.createRadialGradient(w / 2, h / 2, u * 0.3, w / 2, h / 2, Math.hypot(w, h) * 0.62);
    vg.addColorStop(0, "rgba(0,0,0,0)");
    vg.addColorStop(1, `rgba(0,0,0,${look.light ? 0.12 : 0.35})`);
    c.fillStyle = vg;
    c.fillRect(0, 0, w, h);

    if (skill.letterbox) {
      const lp = R.outCubic(R.clamp(t / 0.8));
      const bh = (env.portrait ? h * 0.07 : h * 0.1) * lp;
      c.fillStyle = "#000";
      c.fillRect(0, 0, w, bh);
      c.fillRect(0, h - bh, w, bh);
    }
    if (skill.grain) this.drawGrain(c, env, t);

    // Punch accents for high-energy presets: a short radial burst on scene entry.
    const scFx = P.scenes[i];
    const localFx = Math.max(0, t - (scFx?.start || 0));
    if ((skill.energy ?? 0) >= 0.82 && localFx < 0.34) {
      const kick = 1 - localFx / 0.34; c.save();
      c.globalAlpha = kick * 0.24; c.fillStyle = look.accent; c.fillRect(0, 0, w, h);
      c.globalAlpha = kick * 0.72; c.strokeStyle = look.accent2 || "#fff"; c.lineWidth = u * 0.006;
      const cx = w * 0.5, cy = h * 0.48;
      for (let k = 0; k < 18; k++) { const a = k * Math.PI / 9 + localFx * 1.7; const r1 = u * (0.08 + localFx * 0.35), r2 = r1 + u * 0.07; c.beginPath(); c.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); c.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2); c.stroke(); }
      c.restore();
    }
    // caption
    const sc = P.scenes[i];
    const quoteLike = sc && (sc.type === "quote" || (sc.type === "point" && skill.layout === "quote"));
    if (skill.showSubtitles !== false && !quoteLike) this.drawCaptions(c, env, t);

    // progress
    if (P.duration > 0 && P.showProgress !== false) {
      const p = R.clamp(t / P.duration);
      c.fillStyle = R.rgba("#ffffff", 0.15);
      const ph = Math.max(3, u * 0.006);
      const py = skill.letterbox ? 0 : 0;
      c.fillRect(0, py, w, ph);
      c.fillStyle = look.accent;
      c.fillRect(0, py, w * p, ph);
    }

    // watermark brand
    const brand = P.brand || {};
    if (brand.name && brand.watermark !== false && !(sc && sc.type === "cta")) {
      c.save();
      const fs = u * 0.026;
      c.font = R.font("inter", fs, 700);
      const tw = c.measureText(brand.name).width;
      const r = fs * 0.9;
      const hasLogo = brand.logoImg && brand.logoImg.complete && brand.logoImg.naturalWidth;
      const bw = tw + (hasLogo ? r * 2 + fs * 0.6 : 0) + fs * 1.2;
      const x = w - bw - u * 0.04, y = u * 0.045 + (skill.letterbox ? (env.portrait ? h * 0.07 : h * 0.1) : 0);
      c.globalAlpha = 0.9;
      c.fillStyle = "rgba(0,0,0,0.35)";
      R.rr(c, x, y, bw, r * 2 + fs * 0.4, r + fs * 0.2);
      c.fill();
      let tx = x + fs * 0.6;
      if (hasLogo) {
        const im = brand.logoImg;
        c.save();
        c.beginPath(); c.arc(x + fs * 0.2 + r, y + r + fs * 0.2, r, 0, Math.PI * 2); c.clip();
        const s = Math.max((r * 2) / im.naturalWidth, (r * 2) / im.naturalHeight);
        c.drawImage(im, x + fs * 0.2 + r - im.naturalWidth * s / 2, y + fs * 0.2 + r - im.naturalHeight * s / 2, im.naturalWidth * s, im.naturalHeight * s);
        c.restore();
        tx = x + fs * 0.2 + r * 2 + fs * 0.4;
      }
      c.fillStyle = "#fff";
      c.textBaseline = "middle";
      c.fillText(brand.name, tx, y + r + fs * 0.2);
      c.restore();
    }
  },

  drawGrain(c, env, t) {
    if (!this.grain) {
      const g = document.createElement("canvas");
      g.width = g.height = 256;
      const gc = g.getContext("2d");
      const id = gc.createImageData(256, 256);
      let seed = 99;
      for (let k = 0; k < id.data.length; k += 4) {
        seed = (seed * 16807) % 2147483647;
        const v = seed & 255;
        id.data[k] = id.data[k + 1] = id.data[k + 2] = v;
        id.data[k + 3] = 255;
      }
      gc.putImageData(id, 0, 0);
      this.grain = g;
    }
    c.save();
    c.globalAlpha = 0.07;
    c.globalCompositeOperation = "overlay";
    const f = Math.floor(t * 24);
    const ox = (f * 73) % 256, oy = (f * 151) % 256;
    c.translate(-ox, -oy);
    c.fillStyle = c.createPattern(this.grain, "repeat");
    c.fillRect(0, 0, env.w + 256, env.h + 256);
    c.restore();
  },

  /* ---------------- Caption karaoke ---------------- */
  drawCaptions(c, env, t) {
    const { w, h, u, look, P } = env;
    const cue = (P.cues || []).find(q => t >= q.start && t < q.end + 0.05);
    if (!cue) return;
    const style = look.cap;
    const scale = P.subScale || 1;
    const upper = style === "slam" || style === "cyber" || look.upper;
    const fontKey = style === "typewriter" ? "courier" : style === "cyber" ? "grotesk" : style === "retro" ? "dmserif"
      : style === "comic" ? "fredoka" : (look.font === "bebas" || look.font === "archivo") ? look.font : "montserrat";
    let size = u * 0.058 * scale * (style === "slam" ? 1.15 : 1);
    const maxW = w * 0.86;
    const words = cue.words.map(x => (upper ? x.w.toUpperCase() : x.w));
    c.save();
    // susun baris (maks 2)
    let lines;
    for (let it = 0; it < 12; it++) {
      c.font = R.font(fontKey, size, FONT_WEIGHT[fontKey]);
      const sp = c.measureText(" ").width + size * (style === "slam" ? 0.4 : style === "outline" ? 0.22 : 0.12);
      lines = [];
      let cur = [], cw = 0;
      words.forEach((wd, k) => {
        const ww = c.measureText(wd).width;
        if (cur.length && cw + sp + ww > maxW) { lines.push({ items: cur, w: cw }); cur = []; cw = 0; }
        cur.push({ k, wd, ww, x: cw + (cur.length ? sp : 0) });
        cw += (cur.length > 1 ? sp : 0) + ww;
      });
      if (cur.length) lines.push({ items: cur, w: cw });
      if (lines.length <= 2) break;
      size *= 0.9;
    }
    const lh = size * 1.3;
    const pos = P.subPos || "bottom";
    const capY = pos === "top" ? h * 0.15 : pos === "middle" ? h * 0.6 : h * (env.portrait ? 0.79 : env.landscape ? 0.85 : 0.83);
    const top = capY - (lines.length * lh) / 2;
    const ap = R.outBack(R.clamp((t - cue.start) / 0.22));
    const cx = w / 2;
    c.translate(cx, capY);
    c.scale(0.92 + 0.08 * ap, 0.92 + 0.08 * ap);
    c.translate(-cx, -capY);
    c.globalAlpha = R.clamp(ap * 1.4);
    c.textBaseline = "middle";

    if (style === "comic") {
      const bw = Math.max(...lines.map(l => l.w)) + size * 1.2;
      c.save();
      c.translate(cx, capY); c.rotate(-0.02); c.translate(-cx, -capY);
      c.fillStyle = "#ffffff";
      c.strokeStyle = "#111827"; c.lineWidth = size * 0.1;
      R.rr(c, cx - bw / 2, top - size * 0.35, bw, lines.length * lh + size * 0.5, size * 0.3);
      c.fill(); c.stroke();
      c.restore();
    }
    if (style === "cyber") {
      const bw = Math.max(...lines.map(l => l.w)) + size * 1.2;
      c.fillStyle = "rgba(2,6,23,0.7)";
      c.fillRect(cx - bw / 2, top - size * 0.3, bw, lines.length * lh + size * 0.4);
      c.strokeStyle = look.accent; c.lineWidth = size * 0.06;
      const bx = cx - bw / 2, by = top - size * 0.3, bh = lines.length * lh + size * 0.4, L = size * 0.6;
      c.beginPath();
      c.moveTo(bx, by + L); c.lineTo(bx, by); c.lineTo(bx + L, by);
      c.moveTo(bx + bw - L, by + bh); c.lineTo(bx + bw, by + bh); c.lineTo(bx + bw, by + bh - L);
      c.stroke();
    }

    lines.forEach((line, li) => {
      const y = top + li * lh + lh / 2;
      const lx = cx - line.w / 2;
      line.items.forEach(it => {
        const wt = cue.words[it.k];
        const nextW = cue.words[it.k + 1];
        const active = t >= wt.start && (nextW ? t < nextW.start : t < cue.end + 0.05);
        const spoken = t >= wt.start;
        const x = lx + it.x;
        if (style === "typewriter" && !spoken) return;
        c.save();
        c.font = R.font(fontKey, size, FONT_WEIGHT[fontKey]);
        let fill = "#ffffff";
        let sc = 1;
        if (style === "box") {
          if (active) {
            c.fillStyle = look.accent;
            R.rr(c, x - size * 0.14, y - size * 0.62, it.ww + size * 0.28, size * 1.2, size * 0.18);
            c.fill();
            fill = R.isLight(look.accent) ? "#0b0b0f" : "#ffffff";
          }
          c.lineWidth = size * 0.14; c.strokeStyle = "rgba(0,0,0,0.55)"; c.lineJoin = "round";
          if (!active) c.strokeText(it.wd, x, y);
        } else if (style === "underline") {
          fill = look.light ? look.text : "#ffffff";
          if (!look.light) { c.shadowColor = "rgba(0,0,0,0.6)"; c.shadowBlur = size * 0.25; }
          if (active) { c.fillStyle = look.accent; c.fillRect(x, y + size * 0.55, it.ww, size * 0.1); }
          if (!spoken) c.globalAlpha *= 0.55;
        } else if (style === "outline" || style === "slam") {
          if (active) { fill = look.accent; sc = style === "slam" ? 1.12 : 1.06; }
          c.translate(x + it.ww / 2, y); c.scale(sc, sc); c.translate(-(x + it.ww / 2), -y);
          c.lineWidth = size * 0.2; c.strokeStyle = "#000"; c.lineJoin = "round";
          c.strokeText(it.wd, x, y);
        } else if (style === "glow") {
          fill = active ? look.accent : "#ffffff";
          c.shadowColor = active ? look.accent : "rgba(0,0,0,0.7)";
          c.shadowBlur = active ? size * 0.6 : size * 0.3;
          if (!spoken) c.globalAlpha *= 0.65;
        } else if (style === "comic") {
          fill = active ? (look.accent2 || "#ef4444") : "#111827";
          if (active) { sc = 1.1; c.translate(x + it.ww / 2, y); c.scale(sc, sc); c.translate(-(x + it.ww / 2), -y); }
        } else if (style === "typewriter") {
          fill = active ? look.accent : "#ffffff";
          c.fillStyle = "rgba(0,0,0,0.6)";
          c.fillRect(x - size * 0.08, y - size * 0.6, it.ww + size * 0.16, size * 1.2);
        } else if (style === "cyber") {
          fill = active ? look.accent : "#e2e8f0";
          if (active) { c.shadowColor = look.accent; c.shadowBlur = size * 0.5; }
        } else if (style === "retro") {
          c.fillStyle = "rgba(0,0,0,0.5)";
          c.fillText(it.wd, x + size * 0.06, y + size * 0.06);
          fill = active ? look.accent : "#fff7ed";
        }
        c.fillStyle = fill;
        c.fillText(it.wd, x, y);
        c.restore();
      });
    });
    c.restore();
  },

  /* ---------------- Event audio (pop daftar, ding angka) ---------------- */
  events(P) {
    const out = [];
    P.scenes.forEach(sc => {
      if (sc.type === "list") {
        this.listRevealTimes(sc, P).forEach(tt => out.push({ t: sc.start + tt, kind: "pop" }));
      } else if (sc.type === "stat") {
        out.push({ t: sc.start + 1.6, kind: "ding" });
      } else if (sc.type === "cta") {
        out.push({ t: sc.start + 0.1, kind: "pop" });
      }
    });
    return out.filter(e => e.t < P.duration - 0.2);
  }
};
