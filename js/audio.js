"use strict";
/* =========================================================================
   MotionForge Pro — audio.js
   Semua audio dijadwalkan sekaligus (deterministik), sehingga Preview dan
   Render memakai mix yang persis sama:
   - Musik latar synth per gaya (pad, arpeggio, bass, drum)
   - BGM dari Freesound (opsional, jika ada kunci & CORS diizinkan)
   - SFX transisi per skill
   - Voice Over (dengan offset awal / potong akhir)
   ========================================================================= */

const AudioEngine = {
  ctx: null,
  live: null, // graph yang sedang diputar untuk preview
  bgmBuffer: null,
  bgmUrl: null,
  bgmName: "",
  noiseCache: new WeakMap(),

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC({ latencyHint: "interactive" });
    }
    if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
    return this.ctx;
  },

  async loadBgm(url) {
    if (!url) {
      this.bgmBuffer = null;
      this.bgmUrl = null;
      this.bgmName = "";
      return;
    }
    if (url === this.bgmUrl && this.bgmBuffer) return;
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const ab = await res.arrayBuffer();
      this.bgmBuffer = await this.ensure().decodeAudioData(ab);
      this.bgmUrl = url;
    } catch (_) {
      this.bgmBuffer = null;
      this.bgmUrl = null;
    }
  },

  noise(ctx) {
    if (this.noiseCache.has(ctx)) return this.noiseCache.get(ctx);
    const len = ctx.sampleRate * 1;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let seed = 1234567;
    for (let i = 0; i < len; i++) {
      seed = (seed * 16807) % 2147483647;
      d[i] = (seed / 2147483647) * 2 - 1;
    }
    this.noiseCache.set(ctx, buf);
    return buf;
  },

  midiHz(m) {
    return 440 * Math.pow(2, (m - 69) / 12);
  },

  /**
   * Menjadwalkan seluruh audio ke `dest`.
   * opts: { from, duration, base, style, skill, scenes, voBuffer, voOffset, voDuration, musicOn, sfxOn }
   */
  buildGraph(ctx, dest, opts) {
    const { from = 0, duration, base = ctx.currentTime + 0.05, style, skill, scenes = [] } = opts;
    const nodes = [];
    const at = t => base + (t - from);
    const keep = n => { nodes.push(n); return n; };

    const master = keep(ctx.createGain());
    master.gain.value = 0.9;
    const comp = keep(ctx.createDynamicsCompressor());
    comp.threshold.value = -12;
    comp.ratio.value = 4;
    master.connect(comp);
    comp.connect(dest);

    const hasVo = Boolean(opts.voBuffer);

    /* ---------------- Musik ---------------- */
    if (opts.musicOn !== false) {
      const musicBus = keep(ctx.createGain());
      const vol = opts.musicVolume ?? 1;
      const segs = opts.voSegments || null;
      // dengan segmen bicara: musik penuh saat jeda, turun hanya saat ada suara
      const level = (hasVo && !segs ? 0.3 : 0.85) * vol;
      musicBus.gain.setValueAtTime(0, at(Math.max(from, 0)));
      musicBus.gain.linearRampToValueAtTime(level, at(Math.max(from, 0)) + 0.6);
      const fadeStart = Math.max(from, duration - 1.6);
      musicBus.gain.setValueAtTime(level, at(fadeStart));
      musicBus.gain.linearRampToValueAtTime(0.0001, at(duration));
      if (hasVo && segs && segs.length) {
        const duck = keep(ctx.createGain());
        const low = 0.3;
        duck.gain.setValueAtTime(1, at(Math.max(from, 0)));
        for (const [a, b] of segs) {
          if (b < from || a > duration) continue;
          const ta = Math.max(from, a - 0.15), tb = Math.max(from, b + 0.05);
          duck.gain.setValueAtTime(1, at(ta));
          duck.gain.linearRampToValueAtTime(low, at(Math.max(ta, a)) + 0.12);
          duck.gain.setValueAtTime(low, at(tb));
          duck.gain.linearRampToValueAtTime(1, at(tb) + 0.35);
        }
        musicBus.connect(duck);
        duck.connect(master);
      } else {
        musicBus.connect(master);
      }

      if (this.bgmBuffer) {
        const src = keep(ctx.createBufferSource());
        src.buffer = this.bgmBuffer;
        src.loop = true;
        const g = keep(ctx.createGain());
        g.gain.value = 0.8;
        src.connect(g);
        g.connect(musicBus);
        src.start(at(from), from % Math.max(0.1, this.bgmBuffer.duration));
        src.stop(at(duration) + 0.05);
      } else {
        this.scheduleSynthMusic(ctx, musicBus, style.music, from, duration, at, keep);
      }
    }

    /* ---------------- SFX transisi ---------------- */
    if (opts.sfxOn !== false) {
      const sfxBus = keep(ctx.createGain());
      const intensity = Math.max(0, Math.min(1.5, Number(opts.sfxVolume ?? 0.85)));
      sfxBus.gain.value = (hasVo ? 0.62 : 0.9) * intensity;
      sfxBus.connect(master);
      scenes.forEach((sc, i) => {
        const styleKey = opts.sfxStyle || "cinematic";
        const kind = this.directorSfx(styleKey, sc, i, skill.sfx);
        const lead = kind === "whoosh" || kind === "riser" ? 0.16 : 0;
        const t = i === 0 ? 0.02 : sc.start - lead;
        if (t < from - 0.01 || t > duration) return;
        this.playSfx(ctx, sfxBus, kind, at(t), i === 0, keep);
      });
    }
    /* ---------------- SFX elemen (pop daftar, ding angka) ---------------- */
    if (opts.sfxOn !== false && opts.events && opts.events.length) {
      const evBus = keep(ctx.createGain());
      evBus.gain.value = (hasVo ? 0.48 : 0.72) * Math.max(0, Math.min(1.5, Number(opts.sfxVolume ?? 0.85)));
      evBus.connect(master);
      for (const ev of opts.events) {
        if (ev.t < from - 0.01 || ev.t > duration) continue;
        this.playSfx(ctx, evBus, ev.kind, at(ev.t), false, keep);
      }
    }

    /* ---------------- Voice Over ---------------- */
    if (hasVo) {
      const remaining = (opts.voDuration ?? duration) - from;
      if (remaining > 0.02) {
        const src = keep(ctx.createBufferSource());
        src.buffer = opts.voBuffer;
        const g = keep(ctx.createGain());
        g.gain.value = 1;
        src.connect(g);
        g.connect(master);
        src.start(at(from), (opts.voOffset || 0) + from, remaining);
      }
    }

    return {
      stop() {
        for (const n of nodes) {
          try { if (typeof n.stop === "function") n.stop(); } catch (_) {}
          try { n.disconnect(); } catch (_) {}
        }
      }
    };
  },

  scheduleSynthMusic(ctx, bus, m, from, duration, at, keep) {
    const beat = 60 / m.bpm;
    const bar = beat * 4;
    const scale = m.scale === "minor" ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11];
    const tone = deg => {
      const oct = Math.floor(deg / 7);
      return m.root + scale[((deg % 7) + 7) % 7] + oct * 12;
    };
    const chord = d => [tone(d), tone(d + 2), tone(d + 4)];
    const noise = this.noise(ctx);

    const padFilter = keep(ctx.createBiquadFilter());
    padFilter.type = "lowpass";
    padFilter.frequency.value = 1100;
    padFilter.Q.value = 0.4;
    padFilter.connect(bus);

    const env = (g, t0, a, peak, hold, rel) => {
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(peak, t0 + a);
      g.gain.setValueAtTime(peak, t0 + a + hold);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + hold + rel);
    };

    const note = (dest, type, midi, t, a, peak, hold, rel, detune = 0) => {
      if (t + a + hold + rel < from || t > duration) return;
      const o = keep(ctx.createOscillator());
      const g = keep(ctx.createGain());
      o.type = type;
      o.frequency.value = this.midiHz(midi);
      o.detune.value = detune;
      o.connect(g);
      g.connect(dest);
      const t0 = Math.max(t, from);
      env(g, at(t0), a, peak, Math.max(0, hold - (t0 - t)), rel);
      o.start(at(t0));
      o.stop(at(t0) + a + hold + rel + 0.05);
    };

    const perc = (kind, t, level) => {
      if (t < from || t > duration) return;
      const T = at(t);
      if (kind === "kick" || kind === "boom") {
        const o = keep(ctx.createOscillator());
        const g = keep(ctx.createGain());
        o.type = "sine";
        const long = kind === "boom";
        o.frequency.setValueAtTime(long ? 90 : 150, T);
        o.frequency.exponentialRampToValueAtTime(long ? 32 : 45, T + (long ? 0.8 : 0.14));
        g.gain.setValueAtTime(level, T);
        g.gain.exponentialRampToValueAtTime(0.0001, T + (long ? 1.6 : 0.3));
        o.connect(g);
        g.connect(bus);
        o.start(T);
        o.stop(T + (long ? 1.7 : 0.35));
      } else {
        const s = keep(ctx.createBufferSource());
        s.buffer = noise;
        const f = keep(ctx.createBiquadFilter());
        const g = keep(ctx.createGain());
        if (kind === "snare") {
          f.type = "bandpass";
          f.frequency.value = 1800;
          g.gain.setValueAtTime(level, T);
          g.gain.exponentialRampToValueAtTime(0.0001, T + 0.16);
        } else {
          f.type = "highpass";
          f.frequency.value = 7000;
          g.gain.setValueAtTime(level, T);
          g.gain.exponentialRampToValueAtTime(0.0001, T + 0.045);
        }
        s.connect(f);
        f.connect(g);
        g.connect(bus);
        s.start(T, (t * 0.37) % 0.8);
        s.stop(T + 0.2);
      }
    };

    const totalBars = Math.ceil(duration / bar) + 1;
    for (let b = 0; b < totalBars; b++) {
      const t = b * bar;
      const deg = m.prog[b % m.prog.length];
      const notes = chord(deg);

      // Pad
      if (m.pad > 0) {
        notes.forEach((n, i) => {
          note(padFilter, "sawtooth", n, t, 0.35, 0.028 * m.pad, bar - 0.35, 0.9, i * 6 - 6);
          note(padFilter, "triangle", n + 12, t, 0.5, 0.02 * m.pad, bar - 0.5, 0.9);
        });
      }

      // Bass
      const bassNote = notes[0] - 12;
      const bassHit = (tt, len, lvl = 0.16) => note(bus, "triangle", bassNote, tt, 0.01, lvl, len, 0.12);
      if (m.bass === "whole") bassHit(t, bar - 0.2, 0.14);
      else if (m.bass === "quarters") for (let k = 0; k < 4; k++) bassHit(t + k * beat, beat * 0.6);
      else if (m.bass === "eighths") for (let k = 0; k < 8; k++) bassHit(t + k * beat / 2, beat * 0.3, 0.13);
      else if (m.bass === "bounce") {
        bassHit(t, beat * 0.4);
        note(bus, "triangle", bassNote + 12, t + beat * 1.5, 0.01, 0.12, beat * 0.25, 0.1);
        bassHit(t + beat * 2, beat * 0.4);
        note(bus, "triangle", bassNote + 7, t + beat * 3.5, 0.01, 0.12, beat * 0.25, 0.1);
      }

      // Arpeggio
      if (m.arp) {
        const steps = 4 * m.arp.rate;
        const pattern = [notes[0] + 12, notes[1] + 12, notes[2] + 12, notes[1] + 12];
        for (let k = 0; k < steps; k++) {
          const tt = t + k * (beat / m.arp.rate);
          note(bus, m.arp.type, pattern[k % pattern.length], tt, 0.005, 0.07 * m.arp.level * 4, 0.02, beat / m.arp.rate * 0.9);
        }
      }

      // Drum
      for (let k = 0; k < 4; k++) {
        const bt = t + k * beat;
        if (m.kick === "four") perc("kick", bt, 0.55);
        if (m.kick === "half" && (k === 0 || k === 2)) perc("kick", bt, 0.5);
        if (m.kick === "lofi" && (k === 0 || k === 2)) perc("kick", bt, 0.4);
        if ((m.kick === "four" || m.kick === "lofi") && (k === 1 || k === 3)) perc("snare", bt, m.kick === "lofi" ? 0.12 : 0.18);
        if (m.hat === "eighths") { perc("hat", bt, 0.06); perc("hat", bt + beat / 2, 0.045); }
        if (m.hat === "offbeat") perc("hat", bt + beat / 2, 0.06);
        if (m.hat === "tick") for (let q = 0; q < 4; q++) perc("hat", bt + q * beat / 4, 0.025);
      }
      if (m.kick === "boom" && b % 2 === 0) perc("boom", t, 0.5);
    }
  },

  directorSfx(style, scene, index, fallback) {
    const type = scene?.type || "point";
    const text = `${scene?.text || ""} ${scene?.headline || ""} ${scene?.shot || ""} ${scene?.animation || ""} ${scene?.sfxCue || ""}`.toLowerCase();
    const skillId = String(scene?.skillId || fallback || "").toLowerCase();
    // Scene-aware SFX: storyboard action cues take priority over generic transition sounds.
    if (/(explosion|ledakan|blast|bom|meledak)/.test(text)) return "boom";
    if (/(impact|bentur|tabrak|jatuh|crash|punch|pukul|hantam)/.test(text)) return "impact";
    if (/(footstep|langkah|berjalan|berlari|running)/.test(text)) return "tick";
    if (/(glitch|digital|error|signal|scanline)/.test(text)) return "digital";
    if (/(magic|sihir|portal|sparkle|ajaib)/.test(text)) return "riser";
    if (/(coin|koin|uang|emas|rupiah|angka|statistik)/.test(text) || type === "stat") return "coin";
    if (/(boing|bounce|melompat|loncat|pegas|kartun)/.test(text)) return "bounce";
    if (/(pop|muncul|popup|membesar)/.test(text)) return "pop";
    if (style === "rhythm") return type === "hook" ? "kick" : type === "stat" ? "snare" : type === "cta" ? "clap" : "tick";
    if (style === "digital" || /glitch|cyber|digital/.test(skillId)) {
      if (/(error|gagal|salah|warning)/.test(text)) return "error";
      if (type === "stat") return "zap";
      return index % 2 ? "laser" : "digital";
    }
    if (style === "playful" || /meme|cartoon|elastic|toycore/.test(skillId)) {
      if (/(bonk|jatuh|tabrak|salah|fail)/.test(text)) return "bonk";
      if (type === "hook") return "scratch";
      if (type === "stat" || type === "list") return "coin";
      if (type === "cta") return "levelup";
      return index % 2 ? "bounce" : "pop";
    }
    if (style === "minimal") return index === 0 ? "softwhoosh" : "click";
    if (/(uang|harga|rp |rupiah|persen|%|juta|ribu|angka|data)/.test(text) || type === "stat") return "coin";
    if (type === "hook") return style === "auto" ? "scratch" : "impact";
    if (type === "cta") return "levelup";
    if (type === "quote") return "riser";
    if (type === "list") return "tick";
    if (/(laser|tembak|game|gameplay|teknologi|robot)/.test(text)) return "laser";
    return index % 3 === 1 ? "softwhoosh" : "whoosh";
  },

  playSfx(ctx, dest, kind, T, isIntro, keep) {
    const noise = this.noise(ctx);
    if (kind === "impact") {
      // Layered cinematic hit: low-frequency impact + filtered noise transient.
      const o = keep(ctx.createOscillator()), og = keep(ctx.createGain());
      o.type = "sine";
      o.frequency.setValueAtTime(105, T);
      o.frequency.exponentialRampToValueAtTime(34, T + 0.62);
      og.gain.setValueAtTime(isIntro ? 0.32 : 0.25, T);
      og.gain.exponentialRampToValueAtTime(0.0001, T + 0.78);
      o.connect(og); og.connect(dest); o.start(T); o.stop(T + 0.82);
      const n = keep(ctx.createBufferSource()), f = keep(ctx.createBiquadFilter()), ng = keep(ctx.createGain());
      n.buffer = noise; f.type = "highpass"; f.frequency.setValueAtTime(900, T);
      f.frequency.exponentialRampToValueAtTime(6500, T + 0.045);
      ng.gain.setValueAtTime(0.0001, T); ng.gain.linearRampToValueAtTime(0.19, T + 0.008);
      ng.gain.exponentialRampToValueAtTime(0.0001, T + 0.22);
      n.connect(f); f.connect(ng); ng.connect(dest); n.start(T); n.stop(T + 0.24);
    } else if (kind === "riser") {
      const n = keep(ctx.createBufferSource()), f = keep(ctx.createBiquadFilter()), g = keep(ctx.createGain());
      n.buffer = noise; f.type = "bandpass"; f.Q.value = 0.7;
      f.frequency.setValueAtTime(220, T); f.frequency.exponentialRampToValueAtTime(5200, T + 0.72);
      g.gain.setValueAtTime(0.0001, T); g.gain.linearRampToValueAtTime(0.12, T + 0.62);
      g.gain.exponentialRampToValueAtTime(0.0001, T + 0.82);
      n.connect(f); f.connect(g); g.connect(dest); n.start(T); n.stop(T + 0.85);
    } else if (kind === "digital") {
      const o = keep(ctx.createOscillator()), g = keep(ctx.createGain());
      o.type = "square"; o.frequency.setValueAtTime(1250, T);
      o.frequency.exponentialRampToValueAtTime(420, T + 0.09);
      g.gain.setValueAtTime(0.0001, T); g.gain.linearRampToValueAtTime(0.075, T + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, T + 0.13);
      o.connect(g); g.connect(dest); o.start(T); o.stop(T + 0.14);
    } else if (kind === "bounce") {
      [0, 0.075].forEach((off, i) => {
        const o = keep(ctx.createOscillator()), g = keep(ctx.createGain());
        o.type = "sine"; o.frequency.setValueAtTime(i ? 760 : 440, T + off);
        o.frequency.exponentialRampToValueAtTime(i ? 380 : 220, T + off + 0.11);
        g.gain.setValueAtTime(0.0001, T + off); g.gain.linearRampToValueAtTime(i ? 0.07 : 0.12, T + off + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, T + off + 0.15);
        o.connect(g); g.connect(dest); o.start(T + off); o.stop(T + off + 0.16);
      });
    } else if (kind === "whoosh" || kind === "softwhoosh") {
      const s = keep(ctx.createBufferSource());
      s.buffer = noise;
      const f = keep(ctx.createBiquadFilter());
      f.type = "bandpass";
      f.Q.value = 1.2;
      f.frequency.setValueAtTime(350, T);
      f.frequency.exponentialRampToValueAtTime(3200, T + 0.32);
      const g = keep(ctx.createGain());
      g.gain.setValueAtTime(0.0001, T);
      g.gain.linearRampToValueAtTime(kind === "softwhoosh" ? 0.12 : (isIntro ? 0.25 : 0.4), T + 0.18);
      g.gain.exponentialRampToValueAtTime(0.0001, T + 0.45);
      s.connect(f);
      f.connect(g);
      g.connect(dest);
      s.start(T);
      s.stop(T + 0.5);
    } else if (kind === "click") {
      const o = keep(ctx.createOscillator());
      const g = keep(ctx.createGain());
      o.type = "sine";
      o.frequency.setValueAtTime(1400, T);
      o.frequency.exponentialRampToValueAtTime(700, T + 0.05);
      g.gain.setValueAtTime(0.22, T);
      g.gain.exponentialRampToValueAtTime(0.0001, T + 0.08);
      o.connect(g);
      g.connect(dest);
      o.start(T);
      o.stop(T + 0.1);
    } else if (kind === "pop") {
      const o = keep(ctx.createOscillator());
      const g = keep(ctx.createGain());
      o.type = "sine";
      o.frequency.setValueAtTime(520, T);
      o.frequency.exponentialRampToValueAtTime(980, T + 0.06);
      g.gain.setValueAtTime(0.0001, T);
      g.gain.linearRampToValueAtTime(0.2, T + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, T + 0.12);
      o.connect(g);
      g.connect(dest);
      o.start(T);
      o.stop(T + 0.14);
    } else if (kind === "ding") {
      [1318.5, 1975.5].forEach((f, i) => {
        const o = keep(ctx.createOscillator());
        const g = keep(ctx.createGain());
        o.type = "sine";
        o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, T);
        g.gain.linearRampToValueAtTime(i ? 0.06 : 0.14, T + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, T + 0.9);
        o.connect(g);
        g.connect(dest);
        o.start(T);
        o.stop(T + 0.95);
      });
    } else if (kind === "tick") {
      const o = keep(ctx.createOscillator());
      const g = keep(ctx.createGain());
      o.type = "square";
      o.frequency.value = 2400;
      g.gain.setValueAtTime(0.05, T);
      g.gain.exponentialRampToValueAtTime(0.0001, T + 0.03);
      o.connect(g);
      g.connect(dest);
      o.start(T);
      o.stop(T + 0.04);
    } else if (kind === "boom") {
      const o = keep(ctx.createOscillator());
      const g = keep(ctx.createGain());
      o.type = "sine";
      o.frequency.setValueAtTime(70, T);
      o.frequency.exponentialRampToValueAtTime(30, T + 1);
      g.gain.setValueAtTime(isIntro ? 0.35 : 0.5, T);
      g.gain.exponentialRampToValueAtTime(0.0001, T + 1.4);
      o.connect(g);
      g.connect(dest);
      o.start(T);
      o.stop(T + 1.5);
    } else if (kind === "bonk") {
      const o = keep(ctx.createOscillator()), g = keep(ctx.createGain());
      o.type = "triangle"; o.frequency.setValueAtTime(190, T);
      o.frequency.exponentialRampToValueAtTime(58, T + 0.22);
      g.gain.setValueAtTime(0.0001, T); g.gain.linearRampToValueAtTime(0.34, T + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, T + 0.28);
      o.connect(g); g.connect(dest); o.start(T); o.stop(T + 0.3);
    } else if (kind === "scratch") {
      const n = keep(ctx.createBufferSource()), f = keep(ctx.createBiquadFilter()), g = keep(ctx.createGain());
      n.buffer = noise; f.type = "bandpass"; f.Q.value = 2.5;
      f.frequency.setValueAtTime(4200, T); f.frequency.exponentialRampToValueAtTime(500, T + 0.24);
      g.gain.setValueAtTime(0.0001, T); g.gain.linearRampToValueAtTime(0.24, T + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, T + 0.28);
      n.connect(f); f.connect(g); g.connect(dest); n.start(T); n.stop(T + 0.3);
    } else if (kind === "coin" || kind === "levelup") {
      const notes = kind === "coin" ? [990, 1480] : [523, 659, 784, 1046];
      notes.forEach((hz, i) => {
        const o = keep(ctx.createOscillator()), g = keep(ctx.createGain()), t = T + i * (kind === "coin" ? 0.055 : 0.075);
        o.type = "sine"; o.frequency.setValueAtTime(hz, t);
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.12, t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
        o.connect(g); g.connect(dest); o.start(t); o.stop(t + 0.26);
      });
    } else if (kind === "laser" || kind === "zap" || kind === "error") {
      const o = keep(ctx.createOscillator()), g = keep(ctx.createGain());
      o.type = kind === "error" ? "sawtooth" : "square";
      const startHz = kind === "laser" ? 1800 : kind === "zap" ? 900 : 260;
      const endHz = kind === "laser" ? 180 : kind === "zap" ? 180 : 90;
      o.frequency.setValueAtTime(startHz, T); o.frequency.exponentialRampToValueAtTime(endHz, T + 0.16);
      g.gain.setValueAtTime(0.0001, T); g.gain.linearRampToValueAtTime(0.1, T + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, T + 0.19);
      o.connect(g); g.connect(dest); o.start(T); o.stop(T + 0.2);
    } else if (kind === "kick" || kind === "snare" || kind === "clap") {
      if (kind === "kick") {
        const o = keep(ctx.createOscillator()), g = keep(ctx.createGain());
        o.type = "sine"; o.frequency.setValueAtTime(145, T); o.frequency.exponentialRampToValueAtTime(42, T + 0.16);
        g.gain.setValueAtTime(0.28, T); g.gain.exponentialRampToValueAtTime(0.0001, T + 0.2);
        o.connect(g); g.connect(dest); o.start(T); o.stop(T + 0.22);
      } else {
        const n = keep(ctx.createBufferSource()), f = keep(ctx.createBiquadFilter()), g = keep(ctx.createGain());
        n.buffer = noise; f.type = "highpass"; f.frequency.value = kind === "clap" ? 1300 : 1800;
        g.gain.setValueAtTime(0.0001, T); g.gain.linearRampToValueAtTime(kind === "clap" ? 0.2 : 0.14, T + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, T + (kind === "clap" ? 0.16 : 0.1));
        n.connect(f); f.connect(g); g.connect(dest); n.start(T); n.stop(T + 0.18);
      }
    }
  },

  /* ---------------- Preview ---------------- */
  startPreview(opts) {
    this.stopPreview();
    const ctx = this.ensure();
    const base = ctx.currentTime + 0.08;
    this.live = this.buildGraph(ctx, ctx.destination, { ...opts, base });
    return base;
  },

  stopPreview() {
    if (this.live) {
      this.live.stop();
      this.live = null;
    }
  },

  /* ---------------- Render offline (mix ke AudioBuffer) ---------------- */
  async renderOffline(opts, sampleRate = 48000) {
    const length = Math.ceil(opts.duration * sampleRate);
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const off = new OAC(2, length, sampleRate);
    this.buildGraph(off, off.destination, { ...opts, from: 0, base: 0 });
    return off.startRendering();
  }
};
