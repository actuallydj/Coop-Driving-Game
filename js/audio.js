'use strict';
/* Sound design - everything is synthesised live with the Web Audio API (no audio files, fully offline).

   Each vehicle has its own layered engine voice (see ENG below for the tuning):
     Hypercar   - smooth electric sweep, turbine spool, beating sci-fi shimmer, regen whine when coasting
     Sports     - hybrid V8 growl + firing-rate burble, 6 gears with clunks, turbo spool, overrun crackles, blow-off
     SUV        - deep chorused hum, slow low thrum, 3 gears, regen whine
     Motorbike  - high-revving rasp with a single-cylinder thump, light crackles on lift-off, regen
     Truck      - low big-rig chug + diesel-style clatter, 7 gears with clunks, turbo spool, air-brake hiss
   Engines run quiet, filtered and with slow drift; rivals are muffled with distance, the player's engine is chorus-widened.
   Plus tyre squeal, wind, tunnel reverb, pass-bys, impacts, UI sounds and a melodic future-techno soundtrack. */

const Sfx = (function () {
  let ac = null, master = null, comp = null, musicBus = null, musicRev = null, sfxBus = null, engBus = null, revSend = null, noiseBuf = null;
  let muted = false, voices = [], players = [], musicState = null;

  /* ---------- setup ---------- */
  function init() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ac = null; return; }
    comp = ac.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.22;
    master = ac.createGain(); master.gain.value = muted ? 0 : 0.85;
    master.connect(comp); comp.connect(ac.destination);
    musicBus = gain(0.5, master); sfxBus = gain(0.85, master);
    // engines: much quieter overall, and everything above ~3.2 kHz rolled off so nothing whines or buzzes
    const engLP = bq('lowpass', 3200, 0.5, master), engShelf = bq('highshelf', 1400, 0.7, engLP); engShelf.gain.value = -7;
    engBus = gain(0.21, engShelf);   // engines sit well under music + effects
    const mrev = ac.createConvolver(); mrev.buffer = impulse(3.2, 3.2); musicRev = gain(0.28); musicRev.connect(mrev); mrev.connect(musicBus);
    const reverb = ac.createConvolver(); reverb.buffer = impulse(2.2, 2.8);
    revSend = gain(0.06); revSend.connect(reverb); reverb.connect(master);
    engBus.connect(revSend); sfxBus.connect(revSend);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  function gain(v, dest) { const g = ac.createGain(); g.gain.value = v; if (dest) g.connect(dest); return g; }
  function osc(type, f, dest) { const o = ac.createOscillator(); o.type = type; o.frequency.value = f; if (dest) o.connect(dest); o.start(); return o; }
  function bq(type, f, Q, dest) { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = Q || 0.7; if (dest) b.connect(dest); return b; }
  function noise(dest) { const s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.loopStart = Math.random(); if (dest) s.connect(dest); s.start(); return s; }
  function shaper(k, dest) {
    const w = ac.createWaveShaper(), n = 1024, c = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = (1 + k) * x / (1 + k * Math.abs(x)); }
    w.curve = c; w.oversample = '2x'; if (dest) w.connect(dest); return w;
  }
  function impulse(sec, decay) {
    const len = Math.floor(ac.sampleRate * sec), b = ac.createBuffer(2, len, ac.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay) * (i < 400 ? i / 400 : 1);
    }
    return b;
  }
  const set = (p, v, tc) => p.setTargetAtTime(v, ac.currentTime, tc || 0.04);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /* ---------- engine voices ----------
     Every engine is built from the same layered recipe, tuned per vehicle:
       body    - 2-3 detuned oscillators (soft saturation) through a low-pass that opens with throttle + rpm
       tone    - one quieter harmonic (character colour) through a band-pass
       air     - filtered noise that grows with speed (wind, intake, tyres)
       sub     - a sine an octave below for weight
       pulse   - noise amplitude-modulated at the firing rate: V8 burble, diesel clatter, single-cylinder thump
       spool   - turbo / turbine whoosh (resonant noise that tracks rpm x load)
       regen   - electric cars: soft falling whine when coasting or braking
       shimmer - hypercar: faint beating sci-fi overtone
     plus one-shot details: gear-change clunk, overrun crackles, blow-off valve, air brake,
     slow pitch drift and flutter so nothing drones, distance muffling for rivals and a chorus-widened stereo image for players. */
  const GEARS = { sports: [0, 0.16, 0.31, 0.46, 0.62, 0.8, 1.3], truck: [0, 0.1, 0.21, 0.33, 0.46, 0.6, 0.76, 1.3], suv: [0, 0.3, 0.62, 1.3] };
  const ENG = {
    hyper:  { w: ['triangle', 'sawtooth', 'sine'], f: [62, 330], tr: 1.5, tt: 'sine', tq: 2.5, tg: 0.035, lp: [380, 2300], air: [900, 0.045], sub: 0.09, sat: 1.2, det: 7, gears: null,
              pulse: null, spool: [900, 2600, 0.03], regen: 0.02, shimmer: 0.008, crackle: 0, flutter: [0.7, 0.04] },
    sports: { w: ['sawtooth', 'sawtooth', 'square'], f: [40, 205], tr: 2, tt: 'triangle', tq: 3, tg: 0.03, lp: [260, 1900], air: [650, 0.03], sub: 0.11, sat: 3, det: 11, gears: 'sports',
              pulse: { bp: 380, q: 1.2, rate: 0.5, g: 0.09 }, spool: [1400, 3200, 0.018], regen: 0, shimmer: 0, crackle: 1, flutter: [13, 0.12] },
    suv:    { w: ['triangle', 'triangle', 'sawtooth'], f: [44, 150], tr: 3, tt: 'sine', tq: 4, tg: 0.02, lp: [240, 1100], air: [320, 0.05], sub: 0.12, sat: 1, det: 14, gears: 'suv',
              pulse: { bp: 160, q: 0.8, rate: 0.25, g: 0.05 }, spool: null, regen: 0.025, shimmer: 0, crackle: 0, flutter: [5.5, 0.12] },
    bike:   { w: ['sawtooth', 'triangle'], f: [78, 470], tr: 2, tt: 'triangle', tq: 5, tg: 0.025, lp: [500, 2600], air: [1200, 0.035], sub: 0.05, sat: 2, det: 6, gears: null,
              pulse: { bp: 900, q: 1.5, rate: 0.5, g: 0.05 }, spool: null, regen: 0.012, shimmer: 0, crackle: 0.6, flutter: [0.7, 0.04] },
    truck:  { w: ['sawtooth', 'square', 'triangle'], f: [28, 92], tr: 1.5, tt: 'sawtooth', tq: 2, tg: 0.03, lp: [180, 900], air: [260, 0.04], sub: 0.15, sat: 2.5, det: 9, gears: 'truck',
              pulse: { bp: 1300, q: 2, rate: 0.5, g: 0.07 }, spool: [700, 2000, 0.03], regen: 0, shimmer: 0, crackle: 0, flutter: [9, 0.12] }
  };

  function makeVoice(kind, pan, wide) {
    const P = ENG[kind] || ENG.sports, out = gain(0);
    const v = { kind, P, out, panner: null, src: [], n: {}, gear: 1, lastThr: 0, shiftT: 0, prevGear: 1, rpmS: 0, crackT: 0, upshift: false };
    const keep = (...x) => { v.src.push(...x); return x[0]; };
    const n = v.n;
    // output: distance low-pass -> panner (+ chorus side copies for players)
    n.dist = bq('lowpass', 12000, 0.5); out.connect(n.dist);
    if (ac.createStereoPanner) {
      v.panner = ac.createStereoPanner(); v.panner.pan.value = pan || 0; n.dist.connect(v.panner); v.panner.connect(engBus);
      if (wide) {
        const lfo = keep(osc('sine', 0.23, null)), lg = gain(0.0016, null); lfo.connect(lg);
        [[-0.75, 0.011], [0.75, 0.017]].forEach(([pp, dt]) => {
          const d = ac.createDelay(0.05); d.delayTime.value = dt; lg.connect(d.delayTime);
          const g = gain(0.28), sp = ac.createStereoPanner(); sp.pan.value = clamp((pan || 0) + pp, -1, 1);
          n.dist.connect(d); d.connect(g); g.connect(sp); sp.connect(engBus);
        });
      }
    } else n.dist.connect(engBus);

    n.bg = gain(0.1, null); n.lp = bq('lowpass', 400, 1.1, n.bg); n.ws = shaper(P.sat, n.lp);
    n.body = P.w.map((w, k) => { const o = keep(osc(w, P.f[0], gain(k ? 0.55 : 0.8, n.ws))); o.detune.value = (k - (P.w.length - 1) / 2) * P.det; return o; });
    n.fl = gain(0.85, out); n.bg.connect(n.fl);
    n.d2 = keep(osc('sine', P.flutter[0], gain(P.flutter[1], n.fl.gain)));
    n.d1 = keep(osc('sine', 0.13 + Math.random() * 0.1, null)); n.d1g = gain(9, null); n.d1.connect(n.d1g); n.body.forEach(o => n.d1g.connect(o.detune));
    n.tg = gain(0, out); n.tf = bq('bandpass', 800, P.tq, n.tg); n.tone = keep(osc(P.tt, P.f[0] * P.tr, n.tf));
    n.ag = gain(0, out); n.af = bq('bandpass', P.air[0], 0.9, n.ag); keep(noise(n.af));
    n.sg = gain(P.sub, out); n.sub = keep(osc('sine', P.f[0] / 2, n.sg));
    if (P.pulse) {   // firing-rate texture
      n.pg = gain(0, out); n.am = gain(0.5, n.pg); n.pf = bq('bandpass', P.pulse.bp, P.pulse.q, n.am); keep(noise(n.pf));
      n.pm = keep(osc('square', P.f[0] * P.pulse.rate, gain(0.5, n.am.gain)));
    }
    if (P.spool) { n.spg = gain(0, out); n.spf = bq('bandpass', P.spool[0], 9, n.spg); keep(noise(n.spf)); }
    if (P.regen) { n.rg = gain(0, out); n.rf = bq('lowpass', 1400, 0.7, n.rg); n.rgo = keep(osc('triangle', 400, n.rf)); }
    if (P.shimmer) {
      n.shg = gain(0, out); const f = bq('lowpass', 2600, 0.7, n.shg);
      n.sh1 = keep(osc('sine', 600, f)); n.sh2 = keep(osc('sine', 603, f));
    }
    return v;
  }

  function gearRpm(v, sr, gears) {
    let g = 1;
    while (g < gears.length - 1 && sr > gears[g]) g++;
    const lo = gears[g - 1], hi = gears[g];
    const rpm = clamp(0.3 + 0.7 * (sr - lo) / (hi - lo), 0.25, 1.02);
    if (g !== v.prevGear) { if (g > v.prevGear) { v.shiftT = 0.14; v.upshift = true; } v.prevGear = g; }
    return rpm;
  }

  function clunk(v) { const t = ac.currentTime; burst(t, 0.07, 0.05, 'lowpass', 260, 90, 1, v.out); tone('sine', 70, t, 0.08, 0.05, 45, v.out); }
  function crackle(v) { const t = ac.currentTime + Math.random() * 0.03; burst(t, 0.025 + Math.random() * 0.03, 0.04 + Math.random() * 0.05, 'bandpass', 500 + Math.random() * 900, 200, 1.2, v.out); }

  /* p: { sr (speed ratio), thr (-1..1), boost, level (0..1 overall volume), pan } */
  function driveVoice(v, p, dt) {
    const n = v.n, P = v.P, sr = clamp(p.sr, 0, 1.3), thr = Math.max(0, p.thr), brake = p.thr < 0 ? 1 : 0, boost = p.boost ? 1 : 0;
    set(v.out.gain, p.level, 0.06);
    if (v.panner && p.pan != null) set(v.panner.pan, clamp(p.pan, -1, 1), 0.06);
    set(n.dist.frequency, p.pan == null ? 12000 : 700 + 9000 * Math.min(1, p.level / 0.35), 0.1);   // far rivals sound muffled
    v.shiftT = Math.max(0, v.shiftT - dt);
    const rpmT = P.gears ? gearRpm(v, sr, GEARS[P.gears]) : clamp(0.08 + 0.92 * sr, 0, 1.15);
    v.rpmS += (rpmT - v.rpmS) * Math.min(1, dt * (v.shiftT > 0 ? 18 : 6));      // smooth, no zipper
    const r = v.rpmS, load = 0.35 + 0.65 * thr, dip = v.shiftT > 0 ? 0.6 : 1;
    const f = P.f[0] + (P.f[1] - P.f[0]) * r + boost * (P.f[1] - P.f[0]) * 0.12;
    n.body.forEach(o => set(o.frequency, f, 0.03));
    set(n.sub.frequency, f / 2, 0.03);
    set(n.tone.frequency, f * P.tr, 0.03); set(n.tf.frequency, f * P.tr, 0.05);
    set(n.lp.frequency, P.lp[0] + (P.lp[1] - P.lp[0]) * r * load + boost * 400, 0.05);
    set(n.bg.gain, (0.05 + 0.07 * load + 0.02 * r) * dip, 0.04);
    set(n.tg.gain, P.tg * (0.3 + 0.7 * r) * (0.5 + 0.5 * thr) + boost * P.tg * 0.6, 0.06);
    set(n.af.frequency, P.air[0] * (0.6 + 1.4 * sr), 0.08); set(n.ag.gain, P.air[1] * (0.15 + sr * sr) + boost * 0.02, 0.08);
    set(n.sg.gain, P.sub * (0.6 + 0.4 * load), 0.08);
    if (P.pulse) {
      set(n.pm.frequency, f * P.pulse.rate, 0.03);
      // most audible at low rpm / on throttle (burble, clatter), fades as revs climb
      set(n.pg.gain, P.pulse.g * (0.35 + 0.65 * load) * (1 - 0.55 * r) * dip, 0.05);
      set(n.pf.frequency, P.pulse.bp * (0.8 + 0.6 * r), 0.05);
    }
    if (P.spool) {
      const sp = clamp(r * thr, 0, 1);
      set(n.spf.frequency, P.spool[0] + (P.spool[1] - P.spool[0]) * sp + boost * 500, 0.12);
      set(n.spg.gain, P.spool[2] * sp * sp + boost * P.spool[2] * 0.7, 0.15);
    }
    if (P.regen) {
      const rg = (thr < 0.1 && sr > 0.15) ? (0.5 + 0.5 * brake) * Math.min(1, sr * 1.5) : 0;
      set(n.rgo.frequency, 180 + 900 * sr, 0.08); set(n.rg.gain, P.regen * rg, 0.2);
    }
    if (P.shimmer) {
      set(n.sh1.frequency, f * 3, 0.05); set(n.sh2.frequency, f * 3 + 2 + 4 * r, 0.05);
      set(n.shg.gain, P.shimmer * (0.3 + 0.7 * r) * (0.4 + 0.6 * thr) + boost * P.shimmer, 0.1);
    }
    // one-shot details (only near the listener)
    if (p.level > 0.15) {
      if (v.upshift && thr > 0.3) clunk(v);
      if (P.crackle && v.lastThr > 0.5 && thr < 0.1 && r > 0.5) v.crackT = 0.7 * P.crackle;
      if (v.crackT > 0) { v.crackT -= dt; if (Math.random() < dt * 16) crackle(v); }
      if (v.kind === 'sports' && v.lastThr > 0.5 && thr < 0.1 && r > 0.6) blowOff(v.out);
      if (v.kind === 'truck' && p.brakeStart) airBrake(v.out);
    }
    v.upshift = false;
    v.lastThr = thr;
  }

  function killVoice(v) {
    try { set(v.out.gain, 0, 0.05); } catch (e) { /* ignore */ }
    const t = ac.currentTime + 0.3;
    v.src.forEach(s => { try { s.stop(t); } catch (e) { /* ignore */ } });
    setTimeout(() => { try { v.out.disconnect(); if (v.panner) v.panner.disconnect(); } catch (e) { /* ignore */ } }, 500);
  }

  /* per-human extras: tyre squeal + wind */
  function makePlayerLayer(pan) {
    const out = gain(1);
    if (ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = pan; out.connect(p); p.connect(sfxBus); }
    else out.connect(sfxBus);
    const skG = gain(0, out), skF = bq('bandpass', 1600, 5, skG), skF2 = bq('peaking', 2600, 3, skF);
    skF2.gain.value = 8;
    const sk = noise(skF2);
    const skAM = osc('sine', 30, gain(0.0, skG.gain));
    const wG = gain(0, out), wF = bq('bandpass', 700, 0.6, wG), w = noise(wF);
    return { out, skG, skF, sk, skAM, wG, wF, w };
  }

  /* ---------- one-shots ---------- */
  function env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  function tone(type, f, t, dur, vol, slideTo, dest) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
    env(g, t, 0.005, vol, dur); o.connect(g); g.connect(dest || sfxBus); o.start(t); o.stop(t + dur + 0.05);
    return o;
  }
  function burst(t, dur, vol, type, f0, f1, Q, dest) {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf; f.type = type || 'lowpass'; f.Q.value = Q || 0.8;
    f.frequency.setValueAtTime(f0, t); if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    env(g, t, 0.004, vol, dur); s.connect(f); f.connect(g); g.connect(dest || sfxBus);
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  function blowOff(dest) { if (!ac) return; const t = ac.currentTime; burst(t, 0.25, 0.035, 'bandpass', 2400, 700, 2, dest); }
  function airBrake(dest) { if (!ac) return; const t = ac.currentTime; burst(t, 0.4, 0.03, 'bandpass', 2200, 3600, 0.9, dest); }

  const shots = {
    beep(n) { const t = ac.currentTime; tone('sine', 880, t, 0.16, 0.16); tone('square', 1760, t, 0.06, 0.03); tone('sine', 440, t, 0.25, 0.08); },
    go() {
      const t = ac.currentTime;
      [523, 659, 784, 1046].forEach(f => tone('sawtooth', f, t, 0.7, 0.05));
      tone('sine', 1760, t, 0.5, 0.12); burst(t, 0.6, 0.12, 'highpass', 800, 6000, 0.7); tone('sine', 60, t, 0.5, 0.35, 30);
    },
    boost() {
      const t = ac.currentTime;
      burst(t, 0.9, 0.16, 'bandpass', 400, 5000, 1.2);
      tone('sawtooth', 120, t, 0.8, 0.06, 900); tone('sine', 55, t, 0.6, 0.35, 28);
      tone('sine', 2200, t + 0.05, 0.5, 0.03, 5200);
    },
    crash(k) {
      const t = ac.currentTime, v = clamp(k, 0.2, 1);
      burst(t, 0.3, 0.4 * v, 'lowpass', 2400, 200, 0.6);
      tone('sine', 70, t, 0.3, 0.4 * v, 35);
      [523, 1340, 2210, 3170].forEach((f, i) => tone('sine', f * (0.9 + Math.random() * 0.2), t, 0.35 + i * 0.1, 0.035 * v));
    },
    scrape() { const t = ac.currentTime; burst(t, 0.18, 0.08, 'bandpass', 3000, 1500, 3); },
    passBy(pan) {
      if (!ac) return;
      const t = ac.currentTime, g = gain(1);
      if (ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.setValueAtTime(clamp(pan, -1, 1), t); p.pan.linearRampToValueAtTime(-clamp(pan, -1, 1) * 0.5, t + 0.5); g.connect(p); p.connect(sfxBus); }
      else g.connect(sfxBus);
      burst(t, 0.6, 0.09, 'bandpass', 1800, 400, 1.2, g);
      tone('triangle', 300, t, 0.5, 0.02, 190, g);
    },
    finish(win) {
      const t = ac.currentTime;
      const chord = win ? [523, 659, 784, 1046, 1318] : [440, 523, 659];
      chord.forEach((f, i) => { tone('sawtooth', f, t + i * 0.08, 1.4, 0.04); tone('sine', f * 2, t + i * 0.08, 1.2, 0.03); });
      burst(t, 1.6, 0.08, 'highpass', 1500, 8000, 0.5);
      tone('sine', 55, t, 1.0, 0.4, 40);
    },
    lose() { const t = ac.currentTime; [392, 311, 262, 196].forEach((f, i) => tone('sawtooth', f, t + i * 0.22, 0.5, 0.06)); tone('sine', 50, t, 1.2, 0.3, 30); },
    hover() { const t = ac.currentTime; tone('sine', 1800, t, 0.05, 0.03); },
    select() { const t = ac.currentTime; tone('square', 660, t, 0.08, 0.04); tone('sine', 1320, t + 0.05, 0.14, 0.06); },
    /* ---- podium ---- */
    cheer(k) {   // crowd: several band-passed noise layers with a slow swell + a few whistles
      const t = ac.currentTime, v = clamp(k == null ? 1 : k, 0.2, 1.2);
      [[700, 0.5, 0.11], [1200, 0.8, 0.08], [2300, 1.2, 0.04]].forEach(([f, q, g0], i) => {
        const s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain(), am = ac.createOscillator(), amg = ac.createGain();
        s.buffer = noiseBuf; s.loop = true; fl.type = 'bandpass'; fl.frequency.value = f; fl.Q.value = q;
        am.frequency.value = 3 + i * 2.3; amg.gain.value = g0 * v * 0.25; am.connect(amg); amg.connect(g.gain);
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(g0 * v, t + 0.6); g.gain.setValueAtTime(g0 * v, t + 1.8); g.gain.linearRampToValueAtTime(0.0001, t + 3.6);
        s.connect(fl); fl.connect(g); g.connect(sfxBus); g.connect(revSend); s.start(t, Math.random()); s.stop(t + 3.7); am.start(t); am.stop(t + 3.7);
      });
      for (let i = 0; i < 4 * v; i++) { const tt = t + 0.3 + Math.random() * 1.6, f = 1800 + Math.random() * 900; tone('sine', f, tt, 0.35, 0.018, f * 1.35); }
    },
    pop() { const t = ac.currentTime; tone('sine', 1100, t, 0.07, 0.3, 180); burst(t, 0.06, 0.25, 'highpass', 2000, null, 0.7); tone('sine', 90, t, 0.12, 0.2, 50); },
    fizz(d) {
      const t = ac.currentTime, dur = d || 2, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
      s.buffer = noiseBuf; s.loop = true; f.type = 'highpass'; f.frequency.setValueAtTime(5200, t); f.frequency.linearRampToValueAtTime(3200, t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.09, t + 0.05); g.gain.linearRampToValueAtTime(0.05, t + dur * 0.7); g.gain.linearRampToValueAtTime(0.0001, t + dur);
      s.connect(f); f.connect(g); g.connect(sfxBus); s.start(t, Math.random()); s.stop(t + dur + 0.05);
    },
    rattle() { const t = ac.currentTime; for (let i = 0; i < 10; i++) burst(t + i * 0.11, 0.06, 0.05, 'bandpass', 2600 + (i % 2) * 600, null, 2); },
    womp() {   // sad "wah-wah" for third place
      const t = ac.currentTime;
      [[311, 294], [294, 277], [277, 262], [262, 233]].forEach(([a, b], i) => {
        const o = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain(), lf = ac.createOscillator(), lg = ac.createGain();
        const st = t + i * 0.42, d = i === 3 ? 1.1 : 0.38;
        o.type = 'sawtooth'; o.frequency.setValueAtTime(a, st); o.frequency.linearRampToValueAtTime(b, st + d);
        f.type = 'lowpass'; f.Q.value = 6; f.frequency.setValueAtTime(400, st); f.frequency.linearRampToValueAtTime(1300, st + 0.12); f.frequency.linearRampToValueAtTime(350, st + d);
        if (i === 3) { lf.frequency.value = 6; lg.gain.value = 6; lf.connect(lg); lg.connect(o.frequency); }
        g.gain.setValueAtTime(0.0001, st); g.gain.linearRampToValueAtTime(0.05, st + 0.04); g.gain.linearRampToValueAtTime(0.0001, st + d);
        o.connect(f); f.connect(g); g.connect(sfxBus); o.start(st); o.stop(st + d + 0.05); lf.start(st); lf.stop(st + d + 0.05);
      });
    },
    hmph() { const t = ac.currentTime; burst(t, 0.25, 0.06, 'bandpass', 500, 300, 3); tone('triangle', 160, t, 0.25, 0.04, 120); },
    shutter() { const t = ac.currentTime; burst(t, 0.02, 0.05, 'highpass', 4000, null, 0.7); burst(t + 0.05, 0.03, 0.035, 'highpass', 3000, null, 0.7); },
    whoosh() { const t = ac.currentTime; burst(t, 1.4, 0.12, 'bandpass', 200, 3000, 0.8); tone('sine', 40, t, 1.2, 0.2, 80); }
  };

  /* ---------- race audio ---------- */
  function startRace(list) {
    stopRace();
    if (!ac) return;
    list.forEach(e => {
      const v = makeVoice(e.type, e.pan || 0, e.role !== 'ai');
      v.role = e.role; voices.push(v);
      if (e.role !== 'ai') players.push(Object.assign(makePlayerLayer(e.pan || 0), { voice: v }));
    });
  }

  /* state: { voices: [{sr, thr, boost, level, pan, brakeStart}], players: [{slip, sr}], covered: 0..1 } */
  function update(state, dt) {
    if (!ac) return;
    voices.forEach((v, i) => state.voices[i] && driveVoice(v, state.voices[i], dt));
    players.forEach((p, i) => {
      const s = state.players[i]; if (!s) return;
      set(p.skG.gain, clamp(s.slip, 0, 1) * 0.07, 0.05);
      set(p.skF.frequency, 1300 + 900 * clamp(s.sr, 0, 1), 0.05);
      set(p.wG.gain, 0.06 * Math.pow(clamp(s.sr, 0, 1.3), 2), 0.08);
      set(p.wF.frequency, 400 + 2400 * clamp(s.sr, 0, 1.3), 0.08);
    });
    set(revSend.gain, 0.06 + 0.55 * clamp(state.covered || 0, 0, 1), 0.12);
  }

  function stopRace() {
    voices.forEach(killVoice); voices = [];
    players.forEach(p => {
      try { set(p.skG.gain, 0); set(p.wG.gain, 0); const t = ac.currentTime + 0.3; p.sk.stop(t); p.w.stop(t); p.skAM.stop(t); } catch (e) { /* ignore */ }
    });
    players = [];
    if (revSend) set(revSend.gain, 0.06);
  }

  /* ---------- music: melodic future-techno ----------
     Am9 - Fmaj7 - Cmaj7 - Em7, 122 bpm in the race (100 in the menu). A 32-bar arrangement loops:
     intro (pads + arp) -> groove (kick, rolling bass, hats) -> full (+ claps, bell lead) -> breakdown + riser.
     Everything is soft-edged: sines, triangles and low-passed saws, dotted-8th delay and a long reverb. */
  const midi = n => 440 * Math.pow(2, (n - 69) / 12);
  const PROG = [
    [45, [57, 60, 64, 67, 71]],   // Am9
    [41, [57, 60, 64, 65, 69]],   // Fmaj7
    [48, [55, 59, 60, 64, 67]],   // Cmaj7
    [40, [55, 59, 62, 64, 67]]    // Em7
  ];
  const ARP = [0, 2, 4, 2, 1, 3, 4, 3, 0, 2, 4, 5, 4, 2, 3, 1];
  const LEAD = [[0, 76], [3, 74], [6, 72], [10, 71], [12, 72], [14, 67]];   // bell motif (step, note), every 2 bars

  function startMusic(mode) {
    if (!ac) return;
    mode = mode === 'race' ? 'race' : 'menu';
    if (musicState && musicState.mode === mode) return;
    stopMusic();
    const race = mode === 'race', bpm = race ? 122 : 100;
    const bus = gain(race ? 0.85 : 0.75, musicBus), duck = gain(1, bus);
    const beat = 60 / bpm, delay = ac.createDelay(2); delay.delayTime.value = beat * 0.75;
    const fb = gain(0.38); delay.connect(fb);
    const dlp = bq('lowpass', 2200, 0.5); fb.connect(dlp); dlp.connect(delay);
    const dOut = gain(0.55, bus); delay.connect(dOut);
    bus.connect(musicRev);
    musicState = { mode, race, bus, duck, delay, bpm, step: 0, next: ac.currentTime + 0.15, timer: null };
    musicState.timer = setInterval(schedule, 25);
  }

  function schedule() {
    const m = musicState; if (!m || !ac) return;
    const s16 = 60 / m.bpm / 4;
    while (m.next < ac.currentTime + 0.15) { playStep(m, m.step, m.next, s16); m.step++; m.next += s16; }
  }

  function note(type, f, t, a, peak, d, dest, lp, det) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.value = f; if (det) o.detune.value = det;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
    if (lp) { const fl = ac.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = lp; o.connect(fl); fl.connect(g); } else o.connect(g);
    (Array.isArray(dest) ? dest : [dest]).forEach(x => g.connect(x));
    o.start(t); o.stop(t + a + d + 0.05);
  }

  function playStep(m, step, t, s16) {
    const barAbs = Math.floor(step / 16), i = step % 16, ch = PROG[barAbs % 4];
    const sec = Math.floor((barAbs % 32) / 8);           // 0 intro, 1 groove, 2 full, 3 breakdown
    const race = m.race;
    const kickOn = race ? (sec === 1 || sec === 2 || (sec === 0 && barAbs % 32 >= 4)) : false;
    const full = race && sec === 2;
    // kick (round, low) + gentle sidechain pump
    if (kickOn && i % 4 === 0) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.frequency.setValueAtTime(115, t); o.frequency.exponentialRampToValueAtTime(44, t + 0.11);
      env(g, t, 0.003, 0.42, 0.3); o.connect(g); g.connect(m.bus); o.start(t); o.stop(t + 0.4);
      m.duck.gain.setValueAtTime(0.55, t); m.duck.gain.linearRampToValueAtTime(1, t + s16 * 3.2);
    }
    // hats: soft closed 16ths, open hat on the off-beat
    if (race && sec !== 3 && i % 4 === 2) burst(t, 0.09, 0.022, 'highpass', 8000, null, 0.7, m.bus);
    else if (race && (sec === 1 || sec === 2) && i % 2 === 1) burst(t, 0.025, 0.009, 'highpass', 9500, null, 0.7, m.bus);
    else if (!race && i % 4 === 2) burst(t, 0.05, 0.008, 'highpass', 9000, null, 0.7, m.bus);
    // clap with reverb on 2 and 4
    if (full && (i === 4 || i === 12)) { burst(t, 0.16, 0.05, 'bandpass', 1500, 1100, 1, m.bus); burst(t, 0.12, 0.03, 'bandpass', 1500, 1100, 1, m.delay); }
    // rolling off-beat bass (sine + low-passed saw)
    if ((race && sec !== 3 && sec !== 0 && (i % 4 === 2 || i % 4 === 3)) || (!race && i % 8 === 0)) {
      const f = midi(ch[0]), d = s16 * (race ? 0.9 : 6);
      note('sine', f, t, 0.005, 0.16, d, m.duck);
      note('sawtooth', f, t, 0.005, 0.05, d, m.duck, 420);
    }
    // arpeggio: soft triangle plucks through the dotted-8th delay, filter breathing over the phrase
    if (i % 2 === 0 || (race && sec >= 1 && sec <= 2)) {
      const k = ARP[i % 16] % ch[1].length, nn = ch[1][k] + 12;
      const lp = 900 + 1500 * (0.5 + 0.5 * Math.sin(step / 64 * Math.PI));
      note('triangle', midi(nn), t, 0.004, race ? 0.03 : 0.022, s16 * 1.4, [m.duck, m.delay], lp);
    }
    // warm pad on every bar: three detuned low-passed saws per chord tone, slow swell
    if (i === 0) {
      const dur = s16 * 16;
      ch[1].slice(0, 4).forEach(nn => [-9, 0, 9].forEach(det => {
        const o = ac.createOscillator(), g = ac.createGain(), f = ac.createBiquadFilter();
        o.type = 'sawtooth'; o.frequency.value = midi(nn); o.detune.value = det;
        f.type = 'lowpass'; f.frequency.setValueAtTime(500, t); f.frequency.linearRampToValueAtTime(sec === 3 ? 1600 : 1000, t + dur * 0.6);
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.0075, t + dur * 0.35); g.gain.linearRampToValueAtTime(0.0001, t + dur * 1.05);
        o.connect(f); f.connect(g); g.connect(m.duck); o.start(t); o.stop(t + dur * 1.1);
      }));
    }
    // bell lead (full section, and softly in the menu)
    if ((full || (!race && sec >= 2)) && barAbs % 2 === 0) {
      for (const [st, nn] of LEAD) if (st === i) {
        const f = midi(nn - (barAbs % 4 === 2 ? 3 : 0));
        note('sine', f, t, 0.003, 0.035, s16 * 5, [m.bus, m.delay]);
        note('sine', f * 2.01, t, 0.002, 0.012, s16 * 2, [m.bus, m.delay]);
      }
    }
    // riser + snare roll at the end of the breakdown
    if (race && barAbs % 32 === 30 && i === 0) burst(t, s16 * 32, 0.035, 'bandpass', 300, 5000, 1.2, m.bus);
    if (race && barAbs % 32 === 31 && i % (i < 8 ? 4 : i < 12 ? 2 : 1) === 0) burst(t, 0.08, 0.012 + 0.002 * i, 'bandpass', 1600, 1200, 1, m.bus);
  }

  function stopMusic() {
    if (!musicState) return;
    clearInterval(musicState.timer);
    const b = musicState.bus; try { set(b.gain, 0, 0.15); setTimeout(() => b.disconnect(), 800); } catch (e) { /* ignore */ }
    musicState = null;
  }

  function play(name, a) { if (!ac) return; try { shots[name](a); } catch (e) { /* ignore */ } }

  return {
    init, startRace, update, stopRace, startMusic, stopMusic, play,
    beep: n => play('beep', n), go: () => play('go'), boost: () => play('boost'), crash: k => play('crash', k == null ? 0.6 : k),
    finish: w => play('finish', w), lose: () => play('lose'), passBy: p => play('passBy', p), scrape: () => play('scrape'),
    hover: () => play('hover'), select: () => play('select'), whoosh: () => play('whoosh'),
    // compatibility with older calls
    startEngines() { }, stopEngines() { stopRace(); }, setEngine() { },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.setTargetAtTime(muted ? 0 : 0.85, ac.currentTime, 0.02);
      return muted;
    },
    get muted() { return muted; }
  };
})();
