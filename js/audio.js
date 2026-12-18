'use strict';
/* Sound design - everything is synthesised live with the Web Audio API (no audio files, fully offline).

   Each vehicle has its own engine voice:
     Hypercar   - quad electric motors: rising inverter whine + turbine air + sub hum
     Sports     - hybrid V8: distorted firing-rate growl, 6 gears, turbo whistle, blow-off valve
     SUV        - heavy EV: deep pulsing hum, chorus drone, road rumble
     Motorbike  - electric superbike: screaming buzz with vibrato and a high whine
     Truck      - hydrogen big-rig: chugging low pulse, 8 gears, turbo spool, air-brake hiss
   Plus per-player tyre squeal, wind, tunnel / underpass reverb, pass-by whooshes, boost, impacts,
   UI sounds and a sequenced darksynth soundtrack. */

const Sfx = (function () {
  let ac = null, master = null, comp = null, musicBus = null, sfxBus = null, engBus = null, revSend = null, noiseBuf = null;
  let muted = false, voices = [], players = [], musicState = null;

  /* ---------- setup ---------- */
  function init() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ac = null; return; }
    comp = ac.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.22;
    master = ac.createGain(); master.gain.value = muted ? 0 : 0.85;
    master.connect(comp); comp.connect(ac.destination);
    musicBus = gain(0.42, master); sfxBus = gain(0.9, master); engBus = gain(0.8, master);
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

  /* ---------- engine voices ---------- */
  const GEARS = { sports: [0, 0.16, 0.31, 0.46, 0.62, 0.8, 1.3], truck: [0, 0.09, 0.19, 0.3, 0.42, 0.55, 0.68, 0.83, 1.3] };

  function makeVoice(kind, pan) {
    const out = gain(0);
    let panner = null;
    if (ac.createStereoPanner) { panner = ac.createStereoPanner(); panner.pan.value = pan || 0; out.connect(panner); panner.connect(engBus); }
    else out.connect(engBus);
    const v = { kind, out, panner, src: [], n: {}, rpm: 0, gear: 1, lastThr: 0, shiftT: 0, prevGear: 1 };
    const keep = (...x) => { v.src.push(...x); return x[0]; };
    const n = v.n;
    if (kind === 'hyper') {
      n.wg = gain(0.09, out);
      n.w1 = keep(osc('sine', 300, n.wg)); n.w2 = keep(osc('triangle', 600, gain(0.4, n.wg)));
      n.pg = gain(0.012, out); n.pf = bq('bandpass', 3200, 4, n.pg); n.pw = keep(osc('square', 1400, n.pf));
      n.sg = gain(0.11, out); n.sf = bq('lowpass', 180, 1, n.sg); n.sub = keep(osc('sawtooth', 45, n.sf));
      n.tg = gain(0.02, out); n.tf = bq('bandpass', 1200, 1.4, n.tg); keep(noise(n.tf));
    } else if (kind === 'sports') {
      n.g = gain(0.13, out); n.lp = bq('lowpass', 900, 1.2, n.g); n.ws = shaper(6, n.lp);
      n.o1 = keep(osc('sawtooth', 60, n.ws)); n.o2 = keep(osc('square', 30, gain(0.6, n.ws))); n.o3 = keep(osc('sawtooth', 90.5, gain(0.35, n.ws)));
      n.eg = gain(0.012, out); n.e1 = keep(osc('sine', 800, n.eg));
      n.tug = gain(0, out); n.tu = keep(osc('sine', 2400, n.tug));
    } else if (kind === 'suv') {
      n.g = gain(0.12, out); n.lp = bq('lowpass', 500, 1, n.g);
      n.trem = gain(0.7, n.lp); n.lfo = keep(osc('sine', 6.5, gain(0.3, n.trem.gain)));
      n.h1 = keep(osc('triangle', 60, n.trem)); n.h2 = keep(osc('triangle', 60.4, gain(0.7, n.trem))); n.h3 = keep(osc('sawtooth', 30, gain(0.35, n.trem)));
      n.wg = gain(0.035, out); n.w = keep(osc('sine', 300, n.wg));
      n.rg = gain(0.05, out); n.rf = bq('lowpass', 260, 0.8, n.rg); keep(noise(n.rf));
    } else if (kind === 'bike') {
      n.g = gain(0.1, out); n.bp = bq('bandpass', 600, 3.5, n.g); n.ws = shaper(3, n.bp);
      n.o = keep(osc('sawtooth', 140, n.ws));
      n.vib = keep(osc('sine', 22, gain(6, n.o.frequency)));
      n.o2 = keep(osc('square', 280, gain(0.3, n.ws)));
      n.wg = gain(0.03, out); n.w = keep(osc('sine', 900, n.wg));
    } else { // truck
      n.g = gain(0.2, out); n.lp = bq('lowpass', 380, 1.4, n.g);
      n.chug = gain(0.6, n.lp); n.pulse = keep(osc('square', 14, gain(0.4, n.chug.gain)));
      n.o1 = keep(osc('square', 32, n.chug)); n.o2 = keep(osc('sawtooth', 48, gain(0.5, n.chug)));
      n.subg = gain(0.12, out); n.sub = keep(osc('sine', 24, n.subg));
      n.tug = gain(0, out); n.tu = keep(osc('sine', 1100, n.tug));
    }
    return v;
  }

  function gearRpm(v, sr, gears) {
    let g = 1;
    while (g < gears.length - 1 && sr > gears[g]) g++;
    const lo = gears[g - 1], hi = gears[g];
    const rpm = clamp(0.28 + 0.72 * (sr - lo) / (hi - lo), 0.22, 1.05);
    if (g !== v.prevGear) { if (g > v.prevGear) v.shiftT = 0.12; v.prevGear = g; }
    return rpm;
  }

  /* p: { sr (speed ratio), thr (-1..1), boost, level (0..1 overall volume), pan } */
  function driveVoice(v, p, dt) {
    const n = v.n, sr = clamp(p.sr, 0, 1.3), thr = Math.max(0, p.thr), boost = p.boost ? 1 : 0;
    set(v.out.gain, p.level, 0.05);
    if (v.panner && p.pan != null) set(v.panner.pan, clamp(p.pan, -1, 1), 0.05);
    v.shiftT = Math.max(0, v.shiftT - dt);
    const dip = v.shiftT > 0 ? 0.45 : 1;
    if (v.kind === 'hyper') {
      const f = 210 + 1650 * sr + thr * 70 + boost * 260;
      set(n.w1.frequency, f); set(n.w2.frequency, f * 2.01); set(n.pw.frequency, f * 3.3);
      set(n.wg.gain, 0.05 + 0.06 * sr + 0.03 * thr);
      set(n.pg.gain, 0.006 + 0.016 * thr); set(n.pf.frequency, 1800 + 3000 * sr);
      set(n.sub.frequency, 38 + 70 * sr); set(n.sg.gain, 0.08 + 0.05 * thr);
      set(n.tf.frequency, 600 + 3200 * sr); set(n.tg.gain, 0.012 + 0.07 * sr * sr + boost * 0.05);
    } else if (v.kind === 'sports') {
      const rpm = gearRpm(v, sr, GEARS.sports), f = 44 + 190 * rpm;
      set(n.o1.frequency, f, 0.02); set(n.o2.frequency, f / 2, 0.02); set(n.o3.frequency, f * 1.503, 0.02);
      set(n.lp.frequency, 400 + 2600 * rpm * (0.45 + 0.55 * thr) + boost * 800, 0.03);
      set(n.g.gain, (0.06 + 0.1 * thr + 0.03 * rpm) * dip, 0.02);
      set(n.e1.frequency, f * 9); set(n.eg.gain, 0.004 + 0.01 * sr);
      set(n.tu.frequency, 1500 + 2600 * rpm); set(n.tug.gain, 0.008 * thr * rpm + boost * 0.012);
      if (v.lastThr > 0.5 && thr < 0.1 && rpm > 0.55) blowOff(v.out);
    } else if (v.kind === 'suv') {
      const f = 48 + 140 * sr + thr * 10;
      set(n.h1.frequency, f); set(n.h2.frequency, f * 1.008); set(n.h3.frequency, f / 2);
      set(n.lfo.frequency, 5 + 9 * sr); set(n.lp.frequency, 300 + 900 * sr + 300 * thr);
      set(n.g.gain, 0.08 + 0.06 * thr + 0.03 * sr);
      set(n.w.frequency, 180 + 820 * sr); set(n.wg.gain, 0.01 + 0.035 * sr);
      set(n.rf.frequency, 160 + 400 * sr); set(n.rg.gain, 0.02 + 0.07 * sr);
    } else if (v.kind === 'bike') {
      const f = 120 + 720 * sr + thr * 40 + boost * 120;
      set(n.o.frequency, f, 0.03); set(n.o2.frequency, f * 2, 0.03); set(n.bp.frequency, f * 2.2);
      set(n.g.gain, 0.05 + 0.08 * thr + 0.02 * sr);
      set(n.w.frequency, f * 5); set(n.wg.gain, 0.008 + 0.025 * sr);
    } else {
      const rpm = gearRpm(v, sr, GEARS.truck), f = 26 + 58 * rpm;
      set(n.o1.frequency, f, 0.03); set(n.o2.frequency, f * 1.5, 0.03); set(n.pulse.frequency, f / 2, 0.03);
      set(n.sub.frequency, f / 2); set(n.lp.frequency, 220 + 700 * rpm * (0.5 + 0.5 * thr));
      set(n.g.gain, (0.12 + 0.1 * thr) * dip, 0.03); set(n.subg.gain, 0.08 + 0.06 * thr);
      set(n.tu.frequency, 700 + 2200 * rpm); set(n.tug.gain, 0.01 * thr * rpm + boost * 0.012);
      if (p.brakeStart) airBrake(v.out);
    }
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
  function blowOff(dest) { if (!ac) return; const t = ac.currentTime; burst(t, 0.28, 0.07, 'bandpass', 3400, 900, 2.5, dest); }
  function airBrake(dest) { if (!ac) return; const t = ac.currentTime; burst(t, 0.45, 0.06, 'highpass', 2600, 5000, 0.7, dest); }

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
      burst(t, 0.55, 0.13, 'bandpass', 2600, 500, 1.6, g);
      tone('sawtooth', 380, t, 0.5, 0.03, 220, g);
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
    whoosh() { const t = ac.currentTime; burst(t, 1.4, 0.12, 'bandpass', 200, 3000, 0.8); tone('sine', 40, t, 1.2, 0.2, 80); }
  };

  /* ---------- race audio ---------- */
  function startRace(list) {
    stopRace();
    if (!ac) return;
    list.forEach(e => {
      const v = makeVoice(e.type, e.pan || 0);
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
      set(p.skG.gain, clamp(s.slip, 0, 1) * 0.13, 0.03);
      set(p.skF.frequency, 1300 + 900 * clamp(s.sr, 0, 1), 0.05);
      set(p.wG.gain, 0.09 * Math.pow(clamp(s.sr, 0, 1.3), 2), 0.08);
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

  /* ---------- music: sequenced darksynth ---------- */
  const midi = n => 440 * Math.pow(2, (n - 69) / 12);
  const PROG = [[45, [57, 60, 64]], [41, [57, 60, 65]], [48, [55, 60, 64]], [43, [55, 59, 62]]];   // Am F C G
  const ARP = [0, 1, 2, 1, 2, 0, 1, 2];

  function startMusic(mode) {
    if (!ac) return;
    if (musicState && musicState.mode === mode) return;
    stopMusic();
    const bus = gain(mode === 'race' ? 0.55 : 1, musicBus), duck = gain(1, bus);
    const delay = ac.createDelay(1); delay.delayTime.value = 0.34;
    const fb = gain(0.35); delay.connect(fb); fb.connect(delay);
    const dlp = bq('lowpass', 2600, 0.5); delay.connect(dlp); dlp.connect(bus);
    musicState = { mode, bus, duck, delay, bpm: mode === 'race' ? 126 : 100, step: 0, next: ac.currentTime + 0.1, timer: null };
    musicState.timer = setInterval(schedule, 25);
  }

  function schedule() {
    const m = musicState; if (!m || !ac) return;
    const s16 = 60 / m.bpm / 4;
    while (m.next < ac.currentTime + 0.12) { playStep(m, m.step, m.next, s16); m.step++; m.next += s16; }
  }

  function playStep(m, step, t, s16) {
    const bar = Math.floor(step / 16) % 4, i = step % 16, ch = PROG[bar], race = m.mode === 'race';
    const intensity = race ? 1 : (Math.floor(step / 64) % 2 ? 0.8 : 0.55);
    // kick + sidechain duck
    if (i % 4 === 0 && (race || i % 8 === 0 || Math.floor(step / 128) % 2)) {
      const o = ac.createOscillator(), g = ac.createGain();
      o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
      env(g, t, 0.002, 0.55, 0.28); o.connect(g); g.connect(m.bus); o.start(t); o.stop(t + 0.35);
      m.duck.gain.setValueAtTime(0.35, t); m.duck.gain.linearRampToValueAtTime(1, t + s16 * 3);
    }
    // snare / clap
    if (i === 4 || i === 12) {
      burst(t, 0.18, 0.18 * intensity, 'bandpass', 1800, 900, 0.9, m.bus);
      const o = ac.createOscillator(), g = ac.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(140, t + 0.1);
      env(g, t, 0.002, 0.12 * intensity, 0.12); o.connect(g); g.connect(m.bus); o.start(t); o.stop(t + 0.2);
    }
    // hats
    if (race || i % 2 === 0) burst(t, i % 4 === 2 ? 0.07 : 0.03, (i % 4 === 2 ? 0.05 : 0.025) * intensity, 'highpass', 7000, null, 0.7, m.bus);
    // driving bass (darksynth 16ths)
    if (race ? i % 2 === 0 || i % 4 === 3 : i % 4 !== 1) {
      const o = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain();
      o.type = 'sawtooth'; o.frequency.value = midi(ch[0] + (i % 8 === 6 ? 12 : 0));
      f.type = 'lowpass'; f.Q.value = 6; f.frequency.setValueAtTime(1600 * intensity, t); f.frequency.exponentialRampToValueAtTime(140, t + s16 * 1.6);
      env(g, t, 0.003, 0.16, s16 * 1.8); o.connect(f); f.connect(g); g.connect(m.duck); o.start(t); o.stop(t + s16 * 2);
    }
    // arpeggio with tape delay
    if (i % 2 === 0) {
      const n = ch[1][ARP[(i / 2) % 8]] + 12 + (bar === 3 && i > 8 ? 2 : 0);
      const o = ac.createOscillator(), g = ac.createGain(), f = ac.createBiquadFilter();
      o.type = 'square'; o.frequency.value = midi(n); f.type = 'lowpass'; f.frequency.value = 2400;
      env(g, t, 0.004, 0.035 * intensity, s16 * 1.5); o.connect(f); f.connect(g); g.connect(m.duck); g.connect(m.delay);
      o.start(t); o.stop(t + s16 * 2);
    }
    // pad chords on the bar
    if (i === 0) {
      const dur = s16 * 16;
      ch[1].forEach(nn => [-8, 8].forEach(det => {
        const o = ac.createOscillator(), g = ac.createGain(), f = ac.createBiquadFilter();
        o.type = 'sawtooth'; o.frequency.value = midi(nn); o.detune.value = det;
        f.type = 'lowpass'; f.frequency.setValueAtTime(500, t); f.frequency.linearRampToValueAtTime(1400 * intensity, t + dur * 0.6);
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.016, t + dur * 0.3); g.gain.linearRampToValueAtTime(0.0001, t + dur);
        o.connect(f); f.connect(g); g.connect(m.duck); o.start(t); o.stop(t + dur + 0.05);
      }));
    }
    // riser every 8 bars in race mode
    if (race && step % 128 === 112) burst(t, s16 * 16, 0.05, 'bandpass', 300, 6000, 1.5, m.bus);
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
