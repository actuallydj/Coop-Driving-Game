'use strict';
/* All sound is synthesised with the Web Audio API - no audio files, fully offline. */

const Sfx = (function () {
  let ac = null, master = null, muted = false, engines = [], musicTimer = null, step = 0, noiseBuf = null;

  function init() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
    master = ac.createGain();
    master.gain.value = muted ? 0 : 0.6;
    master.connect(ac.destination);
    noiseBuf = ac.createBuffer(1, ac.sampleRate * 0.5, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }

  function tone(f, dur, type, vol, slide) {
    if (!ac) return;
    const t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, f + slide), t + dur);
    g.gain.setValueAtTime(vol || 0.12, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.03);
  }

  function noise(dur, vol, freq) {
    if (!ac) return;
    const t = ac.currentTime, s = ac.createBufferSource(), g = ac.createGain(), f = ac.createBiquadFilter();
    s.buffer = noiseBuf; f.type = 'lowpass'; f.frequency.value = freq || 900;
    g.gain.setValueAtTime(vol || 0.3, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(master);
    s.start(t); s.stop(t + dur);
  }

  function startEngines(n) {
    stopEngines();
    if (!ac) return;
    for (let i = 0; i < n; i++) {
      const o = ac.createOscillator(), o2 = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain();
      o.type = 'sawtooth'; o2.type = 'square';
      f.type = 'lowpass'; f.frequency.value = 600;
      g.gain.value = 0;
      o.connect(f); o2.connect(f); f.connect(g); g.connect(master);
      o.start(); o2.start();
      engines.push({ o, o2, g, f, base: i ? 48 : 40 });
    }
  }

  function setEngine(i, ratio, thr) {
    const e = engines[i];
    if (!e || !ac) return;
    const t = ac.currentTime, fr = e.base + ratio * 130 + Math.max(0, thr) * 14;
    e.o.frequency.setTargetAtTime(fr, t, 0.05);
    e.o2.frequency.setTargetAtTime(fr * 0.5, t, 0.05);
    e.f.frequency.setTargetAtTime(350 + ratio * 900, t, 0.05);
    e.g.gain.setTargetAtTime(0.028 + ratio * 0.05, t, 0.05);
  }

  function stopEngines() {
    for (const e of engines) { try { e.o.stop(); e.o2.stop(); e.g.disconnect(); } catch (x) { /* ignore */ } }
    engines = [];
  }

  const midi = n => 440 * Math.pow(2, (n - 69) / 12);
  const BASS = [33, 33, 45, 33, 36, 36, 48, 36, 31, 31, 43, 31, 28, 28, 40, 28];
  const ARP = [57, 60, 64, 69, 57, 60, 64, 69, 55, 59, 62, 67, 52, 55, 59, 64];

  function startMusic() {
    if (!ac || musicTimer) return;
    musicTimer = setInterval(() => {
      const i = step % 16;
      tone(midi(BASS[i]), 0.16, 'sawtooth', 0.05);
      if (step % 2 === 0) tone(midi(ARP[i] + 12), 0.1, 'square', 0.018);
      if (i % 4 === 0) tone(60, 0.12, 'sine', 0.16, -30);
      if (i % 8 === 4) noise(0.08, 0.05, 4000);
      step++;
    }, 135);
  }
  function stopMusic() { clearInterval(musicTimer); musicTimer = null; }

  return {
    init, startEngines, setEngine, stopEngines, startMusic, stopMusic,
    beep: () => tone(520, 0.18, 'square', 0.12),
    go: () => tone(1040, 0.5, 'square', 0.14),
    boost: () => { tone(300, 0.4, 'sawtooth', 0.1, 900); },
    crash: () => { noise(0.25, 0.35, 700); tone(110, 0.2, 'square', 0.1, -60); },
    finish: () => { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.3, 'triangle', 0.16), i * 120)); },
    lose: () => { [330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, 0.35, 'sawtooth', 0.1), i * 160)); },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.6;
      return muted;
    },
    get muted() { return muted; }
  };
})();
