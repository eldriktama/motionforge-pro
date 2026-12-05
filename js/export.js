"use strict";
/* =========================================================================
   MotionForge Studio — export.js
   1) Jalur utama: WebCodecs + mp4-muxer → render frame-by-frame (bukan
      real-time), durasi tepat, tidak terganggu tab berpindah, hasil .mp4.
   2) Cadangan: MediaRecorder real-time (browser lama) + perbaikan metadata
      durasi WebM.
   3) Ekspor subtitle SRT / VTT.
   ========================================================================= */

const Exporter = {
  supportsWebCodecs() {
    return typeof VideoEncoder !== "undefined" && typeof AudioEncoder !== "undefined" &&
      typeof VideoFrame !== "undefined" && typeof AudioData !== "undefined" && typeof Mp4Muxer !== "undefined";
  },

  async pickVideoCodec(w, h, fps, bitrate) {
    const candidates = [
      { codec: "avc1.640028", mux: "avc" },
      { codec: "avc1.4d0028", mux: "avc" },
      { codec: "avc1.42e028", mux: "avc" },
      { codec: "avc1.640033", mux: "avc" },
      { codec: "vp09.00.40.08", mux: "vp9" },
      { codec: "av01.0.08M.08", mux: "av1" }
    ];
    for (const cand of candidates) {
      const config = { codec: cand.codec, width: w, height: h, bitrate, framerate: fps };
      if (cand.mux === "avc") config.avc = { format: "avc" };
      try {
        const res = await VideoEncoder.isConfigSupported(config);
        if (res.supported) return { ...cand, config: res.config || config };
      } catch (_) {}
    }
    return null;
  },

  async pickAudioCodec(sampleRate) {
    const candidates = [{ codec: "mp4a.40.2", mux: "aac" }, { codec: "opus", mux: "opus" }];
    for (const cand of candidates) {
      const config = { codec: cand.codec, sampleRate, numberOfChannels: 2, bitrate: 160000 };
      try {
        const res = await AudioEncoder.isConfigSupported(config);
        if (res.supported) return { ...cand, config };
      } catch (_) {}
    }
    return null;
  },

  /**
   * opts: { width, height, fps, duration, draw(ctx,w,h,t), prepareFrame(t), audioBuffer, onProgress(p, label), onFrame(canvas), isCancelled() }
   */
  async renderMp4(opts) {
    const { width, height, fps, duration } = opts;
    const w = width - (width % 2);
    const h = height - (height % 2);
    const bitrate = Math.round(w * h * fps * 0.14); // ±8,7 Mbps untuk 1080×1920@30
    const vc = await this.pickVideoCodec(w, h, fps, bitrate);
    if (!vc) throw new Error("Browser tidak mendukung encoder video WebCodecs.");
    const sampleRate = 48000;
    const ac = opts.audioBuffer ? await this.pickAudioCodec(sampleRate) : null;

    const target = new Mp4Muxer.ArrayBufferTarget();
    const muxer = new Mp4Muxer.Muxer({
      target,
      video: { codec: vc.mux, width: w, height: h, frameRate: fps },
      audio: ac ? { codec: ac.mux, sampleRate, numberOfChannels: 2 } : undefined,
      fastStart: "in-memory",
      firstTimestampBehavior: "offset"
    });

    let encodeError = null;
    const venc = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: e => { encodeError = e; }
    });
    venc.configure(vc.config);

    /* ---- audio ---- */
    if (ac && opts.audioBuffer) {
      opts.onProgress && opts.onProgress(0.02, "Meng-encode audio…");
      const aenc = new AudioEncoder({
        output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
        error: e => { encodeError = e; }
      });
      aenc.configure(ac.config);
      const buf = opts.audioBuffer;
      const L = buf.getChannelData(0);
      const Rch = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L;
      const total = Math.min(buf.length, Math.ceil(duration * sampleRate));
      const block = 4800;
      for (let off = 0; off < total; off += block) {
        const n = Math.min(block, total - off);
        const data = new Float32Array(n * 2);
        data.set(L.subarray(off, off + n), 0);
        data.set(Rch.subarray(off, off + n), n);
        const ad = new AudioData({
          format: "f32-planar", sampleRate, numberOfFrames: n, numberOfChannels: 2,
          timestamp: Math.round((off / sampleRate) * 1e6), data
        });
        aenc.encode(ad);
        ad.close();
      }
      await aenc.flush();
      aenc.close();
    }

    /* ---- video ---- */
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { alpha: false });
    const totalFrames = Math.max(1, Math.round(duration * fps));
    const frameDur = 1e6 / fps;

    for (let i = 0; i < totalFrames; i++) {
      if (opts.isCancelled && opts.isCancelled()) {
        try { venc.close(); } catch (_) {}
        throw new Error("Render dibatalkan.");
      }
      if (encodeError) throw encodeError;
      const t = i / fps;
      if (opts.prepareFrame) await opts.prepareFrame(t);
      opts.draw(ctx, w, h, t);
      const frame = new VideoFrame(canvas, { timestamp: Math.round(i * frameDur), duration: Math.round(frameDur) });
      venc.encode(frame, { keyFrame: i % (fps * 2) === 0 });
      frame.close();

      while (venc.encodeQueueSize > 6) await new Promise(r => setTimeout(r, 4));
      if (i % 6 === 0) {
        opts.onProgress && opts.onProgress(0.05 + 0.93 * (i / totalFrames), `Frame ${i + 1}/${totalFrames}`);
        if (opts.onFrame && i % 12 === 0) opts.onFrame(canvas);
        await new Promise(r => setTimeout(r, 0)); // beri waktu UI
      }
    }
    await venc.flush();
    venc.close();
    if (encodeError) throw encodeError;
    muxer.finalize();
    opts.onProgress && opts.onProgress(1, "Selesai");
    return {
      blob: new Blob([target.buffer], { type: "video/mp4" }),
      ext: "mp4",
      info: `${vc.mux.toUpperCase()}${ac ? " + " + ac.mux.toUpperCase() : ""}`
    };
  },

  /* ---------------- Cadangan: MediaRecorder real-time ---------------- */
  async renderRealtime(opts) {
    const { width, height, fps, duration } = opts;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    opts.draw(ctx, width, height, 0);

    const types = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
    const mimeType = types.find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || "";
    const actx = AudioEngine.ensure();
    await actx.resume().catch(() => {});
    const dest = actx.createMediaStreamDestination();
    const stream = new MediaStream([...canvas.captureStream(fps).getVideoTracks(), ...dest.stream.getAudioTracks()]);
    const rec = new MediaRecorder(stream, { mimeType: mimeType || undefined, videoBitsPerSecond: 8_000_000 });
    const chunks = [];
    rec.ondataavailable = ev => ev.data && ev.data.size && chunks.push(ev.data);
    const stopped = new Promise(r => { rec.onstop = r; });

    rec.start(250);
    const base = actx.currentTime + 0.1;
    const graph = AudioEngine.buildGraph(actx, dest, { ...opts.audioOpts, from: 0, base });

    await new Promise(resolve => {
      const step = () => {
        const t = actx.currentTime - base;
        if (opts.isCancelled && opts.isCancelled()) return resolve();
        opts.draw(ctx, width, height, Math.max(0, Math.min(duration, t)));
        opts.onProgress && opts.onProgress(Math.max(0, t / duration), "Merekam real-time — jangan pindah tab");
        if (opts.onFrame) opts.onFrame(canvas);
        if (t >= duration + 0.15) return resolve();
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
    rec.stop();
    await stopped;
    graph.stop();
    stream.getTracks().forEach(tr => tr.stop());
    if (opts.isCancelled && opts.isCancelled()) throw new Error("Render dibatalkan.");

    const type = rec.mimeType || mimeType || "video/webm";
    let blob = new Blob(chunks, { type });
    const ext = type.includes("mp4") ? "mp4" : "webm";
    if (ext === "webm") blob = await this.fixWebmDuration(blob, duration * 1000);
    return { blob, ext, info: "MediaRecorder" };
  },

  /* ---------------- Perbaikan durasi WebM (EBML) ---------------- */
  async fixWebmDuration(blob, durationMs) {
    try {
      const buf = new Uint8Array(await blob.arrayBuffer());
      const readVint = pos => {
        const first = buf[pos];
        let len = 1;
        let mask = 0x80;
        while (len <= 8 && !(first & mask)) { len++; mask >>= 1; }
        if (len > 8) return null;
        let val = first & (mask - 1);
        let allOnes = val === mask - 1;
        for (let i = 1; i < len; i++) {
          val = val * 256 + buf[pos + i];
          if (buf[pos + i] !== 0xff) allOnes = false;
        }
        return { len, val, unknown: allOnes };
      };
      const readId = pos => {
        const first = buf[pos];
        let len = 1;
        let mask = 0x80;
        while (len <= 4 && !(first & mask)) { len++; mask >>= 1; }
        let id = 0;
        for (let i = 0; i < len; i++) id = id * 256 + buf[pos + i];
        return { id, len };
      };
      const elementAt = pos => {
        const id = readId(pos);
        const size = readVint(pos + id.len);
        return { id: id.id, headerLen: id.len + size.len, dataStart: pos + id.len + size.len, size: size.val, unknown: size.unknown, sizeLen: size.len, idLen: id.len, pos };
      };

      // EBML header lalu Segment
      let pos = 0;
      const ebml = elementAt(pos);
      if (ebml.id !== 0x1a45dfa3) return blob;
      pos = ebml.dataStart + ebml.size;
      const seg = elementAt(pos);
      if (seg.id !== 0x18538067) return blob;

      // cari Info di dalam Segment
      let p = seg.dataStart;
      let info = null;
      while (p < buf.length) {
        const el = elementAt(p);
        if (el.id === 0x1549a966) { info = el; break; }
        if (el.unknown) break;
        p = el.dataStart + el.size;
      }
      if (!info) return blob;

      // baca anak Info
      let timecodeScale = 1000000;
      const children = [];
      let q = info.dataStart;
      const infoEnd = info.dataStart + info.size;
      while (q < infoEnd) {
        const el = elementAt(q);
        const end = el.dataStart + el.size;
        if (el.id === 0x2ad7b1) {
          let v = 0;
          for (let i = el.dataStart; i < end; i++) v = v * 256 + buf[i];
          timecodeScale = v || 1000000;
        }
        if (el.id !== 0x4489) children.push(buf.subarray(q, end));
        q = end;
      }
      const durVal = (durationMs * 1e6) / timecodeScale;
      const durEl = new Uint8Array(11);
      durEl[0] = 0x44; durEl[1] = 0x89; durEl[2] = 0x88;
      new DataView(durEl.buffer).setFloat64(3, durVal, false);

      const bodyLen = children.reduce((a, c) => a + c.length, 0) + durEl.length;
      const encodeSize8 = n => {
        const out = new Uint8Array(8);
        out[0] = 0x01;
        let v = n;
        for (let i = 7; i >= 1; i--) { out[i] = v % 256; v = Math.floor(v / 256); }
        return out;
      };
      const infoHeader = new Uint8Array([0x15, 0x49, 0xa9, 0x66, ...encodeSize8(bodyLen)]);
      const newInfo = new Uint8Array(infoHeader.length + bodyLen);
      newInfo.set(infoHeader, 0);
      let o = infoHeader.length;
      for (const ch of children) { newInfo.set(ch, o); o += ch.length; }
      newInfo.set(durEl, o);

      const before = buf.subarray(0, info.pos);
      const after = buf.subarray(infoEnd);
      let segHeaderFix = null;
      if (!seg.unknown) {
        const delta = newInfo.length - (infoEnd - info.pos);
        segHeaderFix = new Uint8Array([0x18, 0x53, 0x80, 0x67, ...encodeSize8(seg.size + delta)]);
      }
      if (segHeaderFix) {
        const pre = buf.subarray(0, seg.pos);
        const segBodyBefore = buf.subarray(seg.dataStart, info.pos);
        return new Blob([pre, segHeaderFix, segBodyBefore, newInfo, after], { type: blob.type });
      }
      return new Blob([before, newInfo, after], { type: blob.type });
    } catch (_) {
      return blob;
    }
  }
};

/* ---------------- Subtitle SRT / VTT ---------------- */
const SubtitleExport = {
  ts(seconds, sep) {
    const ms = Math.round(Math.max(0, seconds) * 1000);
    const hh = String(Math.floor(ms / 3600000)).padStart(2, "0");
    const mm = String(Math.floor((ms % 3600000) / 60000)).padStart(2, "0");
    const ss = String(Math.floor((ms % 60000) / 1000)).padStart(2, "0");
    return `${hh}:${mm}:${ss}${sep}${String(ms % 1000).padStart(3, "0")}`;
  },
  srt(cues) {
    return cues.map((c, i) => `${i + 1}\n${this.ts(c.start, ",")} --> ${this.ts(Math.max(c.start + 0.05, c.end), ",")}\n${c.phrase}`).join("\n\n") + "\n";
  },
  vtt(cues) {
    return "WEBVTT\n\n" + cues.map((c, i) => `cue-${i + 1}\n${this.ts(c.start, ".")} --> ${this.ts(Math.max(c.start + 0.05, c.end), ".")}\n${c.phrase}`).join("\n\n") + "\n";
  }
};
