"use strict";
/* =========================================================================
   MotionForge Pro — vo.js
   - Rekam Voice Over langsung dari mikrofon
   - Analisis jeda bicara (deteksi segmen suara)
   - Penyelarasan scene & kata ke jeda bicara (auto-sync)
   ========================================================================= */

const VoiceOver = {
  rec: null,
  stream: null,
  chunks: [],
  meterRaf: 0,

  supportsRecording() {
    return Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
  },

  async startRecording(onLevel) {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    });
    const types = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"];
    const mimeType = types.find(t => MediaRecorder.isTypeSupported(t)) || "";
    this.rec = new MediaRecorder(this.stream, mimeType ? { mimeType } : undefined);
    this.chunks = [];
    this.rec.ondataavailable = e => e.data && e.data.size && this.chunks.push(e.data);
    this.rec.start(200);

    if (onLevel) {
      const ctx = AudioEngine.ensure();
      const src = ctx.createMediaStreamSource(this.stream);
      const an = ctx.createAnalyser();
      an.fftSize = 1024;
      src.connect(an);
      const data = new Float32Array(an.fftSize);
      const loop = () => {
        an.getFloatTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
        onLevel(Math.min(1, Math.sqrt(sum / data.length) * 4));
        this.meterRaf = requestAnimationFrame(loop);
      };
      loop();
      this._meterNodes = [src, an];
    }
  },

  async stopRecording() {
    cancelAnimationFrame(this.meterRaf);
    if (this._meterNodes) this._meterNodes.forEach(n => { try { n.disconnect(); } catch (_) {} });
    this._meterNodes = null;
    if (!this.rec) return null;
    const done = new Promise(r => { this.rec.onstop = r; });
    this.rec.stop();
    await done;
    this.stream.getTracks().forEach(t => t.stop());
    const blob = new Blob(this.chunks, { type: this.rec.mimeType || "audio/webm" });
    this.rec = null;
    this.stream = null;
    return blob;
  },

  /**
   * Deteksi segmen bicara pada AudioBuffer.
   * return { segments: [[a,b],...] (detik, waktu buffer), first, last }
   */
  analyze(buffer) {
    const sr = buffer.sampleRate;
    const hop = Math.round(sr * 0.02);
    const chs = [];
    for (let c = 0; c < buffer.numberOfChannels; c++) chs.push(buffer.getChannelData(c));
    const frames = Math.floor(buffer.length / hop);
    const db = new Float32Array(frames);
    for (let f = 0; f < frames; f++) {
      let sum = 0;
      const o = f * hop;
      for (let i = 0; i < hop; i++) {
        let v = 0;
        for (const ch of chs) v += ch[o + i];
        v /= chs.length;
        sum += v * v;
      }
      db[f] = 10 * Math.log10(sum / hop + 1e-12);
    }
    const sorted = Array.from(db).sort((a, b) => a - b);
    const floor = sorted[Math.floor(sorted.length * 0.1)] ?? -80;
    const peak = sorted[Math.floor(sorted.length * 0.97)] ?? -10;
    const thr = Math.max(floor + 6, floor + (peak - floor) * 0.32);

    let segs = [];
    let cur = null;
    for (let f = 0; f < frames; f++) {
      const on = db[f] > thr;
      const t = f * 0.02;
      if (on && !cur) cur = [t, t + 0.02];
      else if (on && cur) cur[1] = t + 0.02;
      else if (!on && cur && t - cur[1] > 0.2) { segs.push(cur); cur = null; }
    }
    if (cur) segs.push(cur);
    segs = segs.filter(s => s[1] - s[0] >= 0.08);
    // gabung celah sangat pendek
    const merged = [];
    for (const s of segs) {
      const last = merged[merged.length - 1];
      if (last && s[0] - last[1] < 0.18) last[1] = s[1];
      else merged.push([s[0], s[1]]);
    }
    return {
      segments: merged,
      first: merged.length ? merged[0][0] : 0,
      last: merged.length ? merged[merged.length - 1][1] : buffer.duration
    };
  },

  /**
   * Selaraskan scene & kata dengan segmen bicara.
   * scenes: [{words:[string]}]; segments: waktu timeline (sudah dikurangi offset)
   * return { bounds:[{start,end}], words:[[{start,end}]] }
   */
  align(sceneWords, segments, duration) {
    const segs = segments
      .map(([a, b]) => [Math.max(0, a), Math.min(duration, b)])
      .filter(([a, b]) => b - a > 0.02);
    const n = sceneWords.length;
    if (!segs.length || !n) return null;

    const weight = w => String(w).replace(/[^\p{L}\p{N}]/gu, "").length + 2;
    const sceneW = sceneWords.map(ws => ws.reduce((s, w) => s + weight(w), 0) || 1);
    const totalW = sceneW.reduce((a, b) => a + b, 0);

    // kumulatif durasi bicara
    const cum = [0];
    segs.forEach(([a, b], i) => cum.push(cum[i] + (b - a)));
    const S = cum[cum.length - 1];
    const speechToTime = p => {
      p = Math.max(0, Math.min(S, p));
      for (let i = 0; i < segs.length; i++) {
        if (p <= cum[i + 1] + 1e-9) return segs[i][0] + (p - cum[i]);
      }
      return segs[segs.length - 1][1];
    };

    // batas scene: cari jeda terdekat dengan posisi proporsional
    const gaps = []; // {pos (speech-time), time (tengah jeda), len}
    for (let i = 0; i < segs.length - 1; i++) {
      gaps.push({ pos: cum[i + 1], time: (segs[i][1] + segs[i + 1][0]) / 2, len: segs[i + 1][0] - segs[i][1] });
    }
    const boundaries = [0];
    let acc = 0;
    let lastPos = 0;
    for (let k = 1; k < n; k++) {
      acc += sceneW[k - 1];
      const p = (acc / totalW) * S;
      const tol = Math.max(0.9, S * 0.08);
      let best = null;
      for (const g of gaps) {
        if (g.pos <= lastPos + 0.3) continue;
        const d = Math.abs(g.pos - p) - Math.min(0.4, g.len * 0.3); // jeda panjang lebih disukai
        if (Math.abs(g.pos - p) <= tol && (!best || d < best.d)) best = { ...g, d };
      }
      if (best) {
        boundaries.push(best.time);
        lastPos = best.pos;
      } else {
        boundaries.push(speechToTime(p));
        lastPos = p;
      }
    }
    boundaries.push(duration);
    for (let k = 1; k < boundaries.length; k++) {
      if (boundaries[k] < boundaries[k - 1] + 0.6) boundaries[k] = Math.min(duration, boundaries[k - 1] + 0.6);
    }

    const bounds = [];
    const words = [];
    for (let k = 0; k < n; k++) {
      const a = boundaries[k], b = boundaries[k + 1];
      bounds.push({ start: a, end: b });
      // segmen bicara di dalam scene
      const inner = segs.map(([x, y]) => [Math.max(a, x), Math.min(b, y)]).filter(([x, y]) => y - x > 0.02);
      const ws = sceneWords[k];
      const total = inner.reduce((s, [x, y]) => s + (y - x), 0);
      if (!inner.length || !ws.length) {
        const span = Math.max(0.3, b - a - 0.4);
        let tt = a + 0.2;
        const tw = ws.reduce((s, w) => s + weight(w), 0) || 1;
        words.push(ws.map(w => { const d = (weight(w) / tw) * span; const r = { start: tt, end: tt + d }; tt += d; return r; }));
        continue;
      }
      const icum = [0];
      inner.forEach(([x, y], i) => icum.push(icum[i] + (y - x)));
      const toT = p => {
        for (let i = 0; i < inner.length; i++) if (p <= icum[i + 1] + 1e-9) return inner[i][0] + (p - icum[i]);
        return inner[inner.length - 1][1];
      };
      const tw = ws.reduce((s, w) => s + weight(w), 0) || 1;
      let p = 0;
      words.push(ws.map(w => {
        const d = (weight(w) / tw) * total;
        const r = { start: toT(p + 0.001), end: toT(p + d) };
        p += d;
        return r;
      }));
    }
    return { bounds, words };
  }
};
