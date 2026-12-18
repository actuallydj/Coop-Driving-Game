'use strict';
/* Race engine: physics, AI, phases (intro flyover -> countdown -> race -> finish), split screen, audio mix, HUD. */

const LAPS = 3;
// CPU rivals, named after the CPU Miis from Wii Sports
const CPU_NAMES = ['MATT', 'SARAH', 'LUCÍA', 'TAKUMI', 'AKIRA', 'HIROMASA', 'RIN', 'SAKURA', 'ELISA', 'CHRIS', 'ABBY', 'STEPH',
  'THEO', 'TOMMY', 'GABI', 'PIERRE', 'HARU', 'SHINNOSUKE', 'RYAN', 'EMILY', 'VINCENZO', 'ALEX', 'HAYLEY', 'MIYU', 'NELLY', 'SILKE', 'MARISA', 'FRITZ'];
const KEYMAPS = {
  p1solo: { up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], hb: ['Space', 'ShiftLeft', 'ShiftRight'] },
  p1duo: { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'], hb: ['Space', 'ShiftLeft'] },
  p2duo: { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], hb: ['ShiftRight', 'Enter', 'Numpad0', 'NumpadEnter'] }
};

function fmtTime(t) {
  if (t == null || !isFinite(t)) return '--:--.---';
  const m = Math.floor(t / 60), s = t - m * 60;
  return m + ':' + s.toFixed(3).padStart(6, '0');
}
const ordinal = n => n + (['TH', 'ST', 'ND', 'RD'][(n % 100 > 10 && n % 100 < 14) ? 0 : Math.min(n % 10, 4) % 4] || 'TH');

const Game = (function () {
  const canvas = document.getElementById('game');
  const hud = document.getElementById('hud');
  const ctx = hud.getContext('2d');
  let gl3d = false;
  try { Render3D.init(canvas); gl3d = true; } catch (e) { gl3d = false; }
  let W = 0, H = 0, dpr = 1, S = null, last = 0, running = false;
  const keys = {};
  const api = { onPause: null, onEnd: null, store: null };
  api.webgl = () => gl3d;

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    hud.width = Math.round(W * dpr); hud.height = Math.round(H * dpr);
    hud.style.width = W + 'px'; hud.style.height = H + 'px';
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    if (gl3d) Render3D.resize(W, H, dpr);
  }
  window.addEventListener('resize', resize);
  resize();

  window.addEventListener('keydown', e => {
    keys[e.code] = true;
    if (S && S.phase !== 'over' && (e.code.startsWith('Arrow') || e.code === 'Space')) e.preventDefault();
    if (S && S.phase === 'podium') { if (!e.repeat && ['Space', 'Enter', 'Escape', 'NumpadEnter'].includes(e.code)) S.podT = Podium.DURATION; return; }
    if (S && (e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) setPaused(!S.paused);
    if (S && S.phase === 'intro' && !S.paused && !e.repeat && ['Space', 'Enter', 'KeyW', 'ArrowUp', 'NumpadEnter'].includes(e.code)) S.introT = 0;
  });
  window.addEventListener('keyup', e => { keys[e.code] = false; });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; if (S && S.phase !== 'over' && S.phase !== 'podium') setPaused(true); });

  function setPaused(p) {
    if (!S || S.phase === 'over' || S.phase === 'podium' || S.paused === p) return;
    S.paused = p;
    if (p) Sfx.stopRace(); else startAudio();
    if (api.onPause) api.onPause(p);
  }

  function startAudio() {
    const list = S.cars.map(c => ({
      type: c.type.id, role: c.human >= 0 ? 'p' + c.human : 'ai',
      pan: S.mode === 'duo' && c.human >= 0 ? (c.human ? 0.55 : -0.55) : 0
    }));
    // humans first so their extra layers line up with S.humans
    list.sort((a, b) => (a.role === 'ai') - (b.role === 'ai'));
    S.audioOrder = S.cars.slice().sort((a, b) => (a.human < 0) - (b.human < 0));
    Sfx.startRace(S.mode === 'duo' ? list.filter(e => e.role !== 'ai') : list);
  }

  /* ---------- race setup ---------- */
  function start(cfg) {
    const def = TRACKS[cfg.track], track = getTrack(def);
    const duo = cfg.mode === 'duo';
    const humanSlots = duo ? [2, 3] : [2];
    const aiSlots = [0, 1, 2, 3].filter(s => !humanSlots.includes(s));
    const cars = [];
    const mk = (type, skin, name, slot, human) => {
      const row = slot >> 1, side = (slot & 1) ? 1 : -1, back = 4 + row * 3;
      const idx = (track.N - back) % track.N, s = track.samples[idx], off = side * def.width * 0.18;
      return {
        type, skin, color: skin.hud, name, human, x: s.x + s.nx * off, y: s.y + s.ny * off, a: s.ang, vx: 0, vy: 0,
        idx, cum: -back, lapIdx: -1, lapStart: 0, lapTimes: [], finished: false, finishTime: null,
        finishOrder: 0, boostT: 0, dist: 0, thr: 0, steer: 0, hb: false, braking: false, wasBraking: false, slip: 0, auto: human < 0,
        ai: { lane: Math.random() * 2 - 1, skill: 0.92 + Math.random() * 0.07, stuck: 0, rev: 0 },
        cam: { a: s.ang, x: s.x, y: s.y, h: null, fov: 66 }, h: s.h, fwd: 0, pitch: 0, sk: [null, null], wrong: 0, keymap: null,
        toast: null, rel: {}
      };
    };
    const drvOf = i => DRIVERS[Math.max(0, Math.min(DRIVERS.length - 1, i | 0))];
    const skinOf = (type, i) => SKINS[type.id][Math.max(0, Math.min(SKINS[type.id].length - 1, i | 0))];
    const humans = [];
    for (let i = 0; i < (duo ? 2 : 1); i++) {
      const type = CAR_TYPES.find(t => t.id === cfg.cars[i]);
      const c = mk(type, skinOf(type, (cfg.skins || [])[i]), duo ? 'PLAYER ' + (i + 1) : 'YOU', humanSlots[i], i);
      c.keymap = duo ? (i ? KEYMAPS.p2duo : KEYMAPS.p1duo) : KEYMAPS.p1solo;
      c.driver = drvOf((cfg.drivers || [])[i] != null ? cfg.drivers[i] : i);
      humans.push(c); cars.push(c);
    }
    const pool = CAR_TYPES.slice().sort(() => Math.random() - 0.5);
    const names = CPU_NAMES.slice().sort(() => Math.random() - 0.5);
    const freeDrivers = DRIVERS.filter(d => !humans.some(h => h.driver === d) && !d.special).sort(() => Math.random() - 0.5);
    aiSlots.forEach((slot, i) => {
      const type = pool[i % pool.length], taken = humans.map(h => h.skin.id);
      let sk = skinOf(type, Math.floor(Math.random() * 3));
      if (taken.includes(sk.id)) sk = skinOf(type, (SKINS[type.id].indexOf(sk) + 1) % 3);
      const cpu = mk(type, sk, names[i], slot, -1); cpu.driver = freeDrivers[i % freeDrivers.length]; cars.push(cpu);
    });

    S = {
      cfg, def, track, half: def.width / 2, mode: cfg.mode, cars, humans,
      phase: gl3d ? 'intro' : 'countdown', introT: gl3d ? Render3D.INTRO : 0, cd: 3.2, t: 0,
      time: 0, paused: false, finishCount: 0, firstHumanFinish: null, humansFinished: 0, overT: 0,
      shake: 0, camKick: 0, slow: 0, lastBeep: 4, results: null, firstFinish: null
    };
    if (gl3d) { Render3D.load(def, track); Render3D.setCars(cars); }
    startAudio();
    Sfx.startMusic('race');
    if (S.phase === 'intro') Sfx.whoosh();
    if (!running) { running = true; last = performance.now(); requestAnimationFrame(frame); }
  }

  function stop() { S = null; Sfx.stopRace(); Sfx.startMusic('menu'); if (typeof Podium !== 'undefined') Podium.stop(); }

  /* ---------- control ---------- */
  const down = (list) => list.some(k => keys[k]);

  function humanInput(c, dt) {
    const m = c.keymap;
    c.thr = (down(m.up) ? 1 : 0) - (down(m.down) ? 1 : 0);
    const target = (down(m.right) ? 1 : 0) - (down(m.left) ? 1 : 0);
    // quick but not binary: snappy turn-in, even snappier return / counter-steer
    const rate = (target === 0 || Math.sign(target) !== Math.sign(c.steer)) ? 16 : 10;
    c.steer += Math.max(-rate * dt, Math.min(rate * dt, target - c.steer));
    c.hb = down(m.hb);
  }

  function aiControl(c, dt) {
    const T = S.track, N = T.N, half = S.half;
    const spd = Math.hypot(c.vx, c.vy);
    const look = Math.round(5 + spd / 60);
    const s = T.samples[(c.idx + look) % N];
    const lane = c.ai.lane * half * 0.5;
    const tx = s.x + s.nx * lane, ty = s.y + s.ny * lane;
    let steer = Math.max(-1, Math.min(1, angDiff(Math.atan2(ty - c.y, tx - c.x), c.a) * 2.4));
    const a1 = T.samples[(c.idx + 2) % N].ang, a2 = T.samples[(c.idx + 2 + look + 6) % N].ang;
    const curv = Math.abs(angDiff(a2, a1)) * (2.4 / c.type.turn);
    let ref = -1e9;
    for (const h of S.humans) if (!h.finished) ref = Math.max(ref, h.cum);
    if (ref < -1e8) for (const h of S.humans) ref = Math.max(ref, h.cum);
    const diff = c.cum - ref;
    const rb = diff > 22 ? 0.93 : diff < -22 ? 1.07 : 1 - (diff / 22) * 0.07;
    const target = c.type.maxSpeed * c.ai.skill * rb * (1 - Math.min(0.62, curv * 0.4));
    let thr = spd < target ? 1 : spd > target * 1.12 ? -1 : 0;
    if (spd < 25 && S.t > 1) c.ai.stuck += dt; else c.ai.stuck = 0;
    if (c.ai.stuck > 1.2) { c.ai.rev = 0.9; c.ai.stuck = 0; }
    if (c.ai.rev > 0) { c.ai.rev -= dt; thr = -1; steer = -steer; }
    c.thr = thr; c.steer = steer; c.hb = false;
  }

  /* ---------- physics ---------- */
  function updateCar(c, dt) {
    const t = c.type, T = S.track, N = T.N, half = S.half;
    if (c.auto) aiControl(c, dt); else humanInput(c, dt);

    const off = c.dist > half;
    let maxS = t.maxSpeed * (c.boostT > 0 ? 1.28 : 1);
    if (off) maxS = t.maxSpeed * (0.28 + 0.5 * t.offroad);
    let fx = Math.cos(c.a), fy = Math.sin(c.a);
    let fwd = c.vx * fx + c.vy * fy;
    const thr = c.thr, hb = c.hb && Math.abs(fwd) > 60;
    c.wasBraking = c.braking;
    c.braking = (thr < 0 && fwd > 8) || hb;
    if (thr > 0) {
      const r = Math.max(0, fwd) / maxS;
      fwd += thr * t.accel * (c.boostT > 0 ? 1.8 : 1) * Math.max(0, 1 - r * r) * dt;
    } else if (thr < 0) {
      if (fwd > 8) fwd -= t.brake * dt;
      else { fwd += thr * t.accel * 0.5 * dt; fwd = Math.max(fwd, -maxS * 0.3); }
    }
    fwd -= fwd * (thr === 0 ? 0.5 : 0.12) * dt;
    if (hb) fwd -= fwd * 0.55 * dt;
    if (fwd > maxS) fwd -= (fwd - maxS) * Math.min(1, 3 * dt);
    const f0 = c.vx * fx + c.vy * fy, ovx = c.vx, ovy = c.vy;
    c.vx = fx * fwd + (ovx - fx * f0);
    c.vy = fy * fwd + (ovy - fy * f0);
    const sp = Math.abs(fwd);
    c.a += c.steer * t.turn * (hb ? 1.45 : 1) * (1 - 0.3 * Math.min(1, sp / t.maxSpeed)) * Math.min(1, sp / 90) * (fwd >= 0 ? 1 : -1) * dt;
    fx = Math.cos(c.a); fy = Math.sin(c.a);
    const f2 = c.vx * fx + c.vy * fy, l2 = -c.vx * fy + c.vy * fx;
    const lat = l2 * Math.exp(-t.grip * (off ? 0.7 : 1) * (hb ? 0.18 : 1) * dt);
    c.vx = fx * f2 - fy * lat; c.vy = fy * f2 + fx * lat;
    c.x += c.vx * dt; c.y += c.vy * dt;
    c.fwd = f2;
    c.slip = Math.max(0, (Math.abs(l2) - 55) / 220) + ((thr < 0 && f2 > 300) ? 0.25 : 0);
    c.drift = hb && Math.abs(l2) > 70;

    // track position
    const n = nearestSample(T, c.x, c.y, c.idx);
    let di = n.idx - c.idx;
    if (di > N / 2) di -= N; else if (di < -N / 2) di += N;
    c.cum += di; c.idx = n.idx; c.dist = n.d;
    const s = T.samples[c.idx];
    {
      const proj = (c.x - s.x) * s.tx + (c.y - s.y) * s.ty, nb = T.samples[(c.idx + (proj > 0 ? 1 : -1) + N) % N];
      c.h = s.h + (nb.h - s.h) * Math.min(1, Math.abs(proj) / 30);
      const a2 = T.samples[(c.idx + 2) % N], b2 = T.samples[(c.idx - 2 + N) % N];
      c.pitch = Math.atan2(a2.h - b2.h, 120) * ((fx * s.tx + fy * s.ty) >= 0 ? 1 : -1);
    }
    const wall = half + WALL;
    if (c.dist > wall) {
      const dx = c.x - s.x, dy = c.y - s.y, d = c.dist || 1, nx = dx / d, ny = dy / d;
      c.x = s.x + nx * wall; c.y = s.y + ny * wall;
      const vn = c.vx * nx + c.vy * ny;
      if (vn > 0) {
        c.vx -= vn * nx * 1.5; c.vy -= vn * ny * 1.5;
        c.vx *= 0.92; c.vy *= 0.92;
        if (c.human >= 0) {
          if (vn > 140) { Sfx.crash(vn / 500); S.shake = Math.min(14, vn / 40); S.camKick = Math.min(18, vn / 30); if (gl3d) { Render3D.flash('#ffffff', Math.min(0.35, vn / 1500)); Render3D.aberration(0.012); } }
          else if (vn > 50) Sfx.scrape();
        }
        if (vn > 60 && gl3d) for (let q = 0; q < 10; q++) Render3D.spark(c.x, c.h + 10, c.y, (Math.random() - 0.5) * 220, 60 + Math.random() * 140, (Math.random() - 0.5) * 220);
      }
      c.dist = wall;
    }

    // visual effects: skid marks, tyre smoke, boost sparks
    if (gl3d && S.phase !== 'countdown' && S.phase !== 'intro') {
      const spd2 = Math.hypot(c.vx, c.vy), slipping = (Math.abs(l2) > 75 && spd2 > 150) || (c.braking && spd2 > 300);
      for (let q = 0; q < 2; q++) {
        const side = q ? 1 : -1, wx = c.x - fx * t.len * 0.3 - fy * side * t.wid * 0.4, wy = c.y - fy * t.len * 0.3 + fx * side * t.wid * 0.4;
        if (slipping) {
          if (c.sk[q]) Render3D.skid(c.sk[q][0], c.sk[q][1], wx, wy, c.h + 0.8);
          c.sk[q] = [wx, wy];
          if (Math.random() < 0.5) Render3D.puff(wx, c.h + 3, wy, -c.vx * 0.08, -c.vy * 0.08);
        } else c.sk[q] = null;
      }
      if (c.boostT > 0 && Math.random() < 0.8) Render3D.spark(c.x - fx * t.len / 2, c.h + 8, c.y - fy * t.len / 2, -fx * 160 + (Math.random() - 0.5) * 60, 20 + Math.random() * 40, -fy * 160 + (Math.random() - 0.5) * 60, [0.5, 0.9, 1]);
    }

    // boost pads
    const latPos = (c.x - s.x) * s.nx + (c.y - s.y) * s.ny;
    for (const b of T.boosts) {
      let d = Math.abs(c.idx - b.idx); d = Math.min(d, N - d);
      if (d <= 2 && Math.abs(latPos - b.off) < 46) {
        if (c.boostT < 0.2 && c.human >= 0 && !c.auto) {
          Sfx.boost(); S.camKick = 22;
          if (gl3d) { Render3D.flash(S.def.theme.accent, 0.22); Render3D.aberration(0.01); }
          c.toast = { text: 'BOOST', t: 1.1, col: S.def.theme.accent };
        }
        c.boostT = 1.3;
      }
    }
    if (c.boostT > 0) c.boostT -= dt;

    // wrong way
    const dotT = fx * s.tx + fy * s.ty;
    c.wrong = (dotT < -0.35 && sp > 60) ? c.wrong + dt : 0;

    // laps
    const li = Math.floor(c.cum / N);
    if (li > c.lapIdx) {
      c.lapIdx = li;
      if (li >= 1) {
        const lt = S.t - c.lapStart;
        c.lapTimes.push(lt); c.lapStart = S.t;
        if (c.human >= 0 && li < LAPS) {
          const rec = api.store ? api.store.getBest(S.def.id) : {};
          const best = rec.lap != null && lt < rec.lap;
          c.toast = { text: li === LAPS - 1 ? 'FINAL LAP' : 'LAP ' + (li + 1), sub: fmtTime(lt) + (best ? '  TRACK RECORD' : ''), t: 2.2, col: best ? '#fcee09' : S.def.theme.neon2 };
          Sfx.play('select');
        }
        if (li >= LAPS && !c.finished) {
          c.finished = true; c.finishTime = S.t; c.finishOrder = ++S.finishCount;
          if (S.firstFinish == null) S.firstFinish = S.t;
          if (c.human >= 0) {
            c.auto = true; S.humansFinished++;
            if (S.firstHumanFinish == null) S.firstHumanFinish = S.t;
            const won = c.finishOrder === 1;
            Sfx.finish(won); S.slow = 1.5;
            if (gl3d) { Render3D.flash('#ffffff', 0.45); Render3D.aberration(0.015); }
          }
        }
      }
    }
  }

  function collide() {
    const cars = S.cars;
    for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i], b = cars[j];
      if (Math.abs(a.h - b.h) > 30) continue;
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), min = (a.type.radius + b.type.radius) * 0.95;
      if (d >= min || d === 0) continue;
      const nx = dx / d, ny = dy / d, ia = 1 / a.type.mass, ib = 1 / b.type.mass, ov = min - d;
      a.x -= nx * ov * ia / (ia + ib); a.y -= ny * ov * ia / (ia + ib);
      b.x += nx * ov * ib / (ia + ib); b.y += ny * ov * ib / (ia + ib);
      const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rel < 0) {
        const J = -(1.35) * rel / (ia + ib);
        a.vx -= J * ia * nx; a.vy -= J * ia * ny; b.vx += J * ib * nx; b.vy += J * ib * ny;
        if (-rel > 90 && (a.human >= 0 || b.human >= 0)) {
          Sfx.crash(-rel / 450); S.shake = Math.min(10, -rel / 30); S.camKick = Math.min(14, -rel / 30);
          if (gl3d) { Render3D.flash('#ffffff', Math.min(0.25, -rel / 1600)); Render3D.aberration(0.008); }
        }
        if (-rel > 60 && gl3d) for (let q = 0; q < 8; q++) Render3D.spark((a.x + b.x) / 2, a.h + 10, (a.y + b.y) / 2, (Math.random() - 0.5) * 240, 50 + Math.random() * 120, (Math.random() - 0.5) * 240);
      }
    }
  }

  function standings() {
    return S.cars.slice().sort((a, b) =>
      (b.finished - a.finished) || (a.finished ? a.finishOrder - b.finishOrder : b.cum - a.cum));
  }

  /* ---------- audio mix each frame ---------- */
  function mixAudio(dt) {
    if (!S.audioOrder) return;
    const ref = S.humans[0], list = S.mode === 'duo' ? S.audioOrder.filter(c => c.human >= 0) : S.audioOrder;
    const voices = list.map(c => {
      const sr = Math.hypot(c.vx, c.vy) / c.type.maxSpeed, idle = S.phase === 'intro' || S.phase === 'countdown';
      const p = { sr, thr: idle ? (c.human >= 0 && down(c.keymap.up) ? 0.6 : 0) : c.thr, boost: c.boostT > 0, brakeStart: c.braking && !c.wasBraking && sr > 0.3 };
      if (idle && p.thr > 0) p.sr = 0.12 + Math.random() * 0.04;    // revving on the grid
      if (c.human >= 0) { p.level = S.mode === 'duo' ? 0.75 : 1; p.pan = null; }
      else {
        const dx = c.x - ref.x, dy = c.y - ref.y, d = Math.hypot(dx, dy) + (Math.abs(c.h - ref.h) * 2);
        p.level = 0.38 * Math.pow(Math.max(0, 1 - d / 750), 1.6);
        p.pan = Math.sin(angDiff(Math.atan2(dy, dx), ref.a)) * Math.min(1, d / 120);
      }
      return p;
    });
    const players = S.humans.map(h => ({ slip: S.phase === 'race' || S.phase === 'over' ? h.slip : 0, sr: Math.hypot(h.vx, h.vy) / h.type.maxSpeed }));
    let covered = 0;
    S.humans.forEach(h => { if (S.track.samples[h.idx].covered) covered += 1 / S.humans.length; });
    Sfx.update({ voices, players, covered }, dt);
    // pass-by whooshes
    if (S.phase === 'race') for (const h of S.humans) for (const o of S.cars) {
      if (o === h) continue;
      const dx = o.x - h.x, dy = o.y - h.y, fx = Math.cos(h.a), fy = Math.sin(h.a);
      const lon = dx * fx + dy * fy, side = -dx * fy + dy * fx, prev = h.rel[o.name];
      h.rel[o.name] = lon;
      if (prev != null && Math.sign(prev) !== Math.sign(lon) && Math.abs(side) < 90 && S.time - (h.lastPass || -9) > 0.7 && Math.hypot(o.vx - h.vx, o.vy - h.vy) > 60 && Math.abs(o.h - h.h) < 30) {
        h.lastPass = S.time;
        Sfx.passBy(Math.max(-1, Math.min(1, side / 80)) * (S.mode === 'duo' ? 0.5 : 1));
      }
    }
  }

  /* ---------- main step ---------- */
  function step(dt) {
    if (S.phase === 'intro') {
      S.introT -= dt;
      if (S.introT <= 0) { S.phase = 'countdown'; S.cd = 3.2; S.lastBeep = 4; }
    } else if (S.phase === 'countdown') {
      S.cd -= dt;
      const n = Math.ceil(S.cd);
      if (n < S.lastBeep && n >= 1 && n <= 3) { Sfx.beep(n); S.lastBeep = n; }
      if (S.cd <= 0) { S.phase = 'race'; S.t = 0; Sfx.go(); if (gl3d) Render3D.flash('#ffffff', 0.18); }
    } else if (S.phase !== 'podium') {
      S.t += dt;
      for (let k = 0; k < 2; k++) {
        for (const c of S.cars) updateCar(c, dt / 2);
        collide();
      }
      const solo = S.mode === 'solo';
      const done = solo ? S.humansFinished >= 1
        : (S.humansFinished >= 2 || (S.firstHumanFinish != null && S.t - S.firstHumanFinish > 20));
      const timeout = S.firstFinish != null && S.t - S.firstFinish > 40;
      if (S.phase === 'race' && (done || timeout)) finish();
    }
    S.shake *= Math.pow(0.02, dt);
    S.camKick *= Math.pow(0.03, dt);
    for (const h of S.humans) if (h.toast) { h.toast.t -= dt; if (h.toast.t <= 0) h.toast = null; }
    if (S.phase === 'over') {
      S.overT += dt;
      if (S.overT > 3.2 && !S.reported) {
        Sfx.stopRace();
        const top = standings().slice(0, 3).map((c, i) => ({ place: i + 1, name: c.name, driver: c.driver, type: c.type, skin: c.skin, color: c.color, human: c.human >= 0 }));
        if (gl3d && Render3D.startPodium(top, S.def)) { S.phase = 'podium'; S.podT = 0; S.podium = top; }
        else { S.reported = true; if (api.onEnd) api.onEnd(S.results); }
      }
    } else if (S.phase === 'podium') {
      S.podT += dt;
      if (S.podT >= Podium.DURATION && !S.reported) { S.reported = true; Podium.stop(); if (api.onEnd) api.onEnd(S.results); }
    }
  }

  function finish() {
    S.phase = 'over'; S.overT = 0;
    for (const c of S.cars) c.auto = true;
    const order = standings();
    const store = api.store, id = S.def.id;
    const rows = order.map((c, i) => ({
      rank: i + 1, name: c.name, color: c.color, car: c.type.name, human: c.human >= 0,
      time: c.finished ? c.finishTime : null, newRace: false, newLap: false,
      lap: c.lapTimes.length ? Math.min.apply(null, c.lapTimes) : null, cum: c.cum
    }));
    rows.forEach(r => {
      if (!r.human || r.time == null) return;
      const rec = store.getBest(id);
      if (rec.race == null || r.time < rec.race) { rec.race = r.time; r.newRace = true; }
      if (r.lap != null && (rec.lap == null || r.lap < rec.lap)) { rec.lap = r.lap; r.newLap = true; }
      store.setBest(id, rec);
    });
    let win = false, title;
    if (S.mode === 'solo') {
      win = order[0].human >= 0;
      title = win ? 'VICTORY' : 'DEFEAT';
    } else {
      const w = order.find(c => c.human >= 0);
      win = true; title = w.name + ' WINS';
    }
    if (!win) Sfx.lose();
    S.results = { title, win, rows, mode: S.mode, track: S.def, cfg: S.cfg, place: order.findIndex(c => c.human >= 0) + 1 };
  }

  /* ---------- frame ---------- */
  function frame(now) {
    if (!S) { running = false; return; }
    requestAnimationFrame(frame);
    const raw = Math.min(0.05, (now - last) / 1000); last = now;
    let dt = raw;
    if (!S.paused) {
      if (S.slow > 0) { S.slow -= raw; dt = raw * (S.slow > 0.4 ? 0.3 : 1 - 0.7 * Math.max(0, S.slow) / 0.4); }
      S.time += dt; step(dt);
      mixAudio(raw);
    } else dt = 0;
    render(dt, raw);
  }

  function render(dt, raw) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (S.phase === 'podium') { if (!S.reported) { Render3D.renderPodium(dt); drawPodium(); } return; }
    const duo = S.mode === 'duo';
    const views = duo
      ? [{ x: 0, y: 0, w: W / 2 - 2, h: H, car: S.humans[0] }, { x: W / 2 + 2, y: 0, w: W / 2 - 2, h: H, car: S.humans[1] }]
      : [{ x: 0, y: 0, w: W, h: H, car: S.humans[0] }];
    if (gl3d) Render3D.render(S, views, dt, S.paused ? 0 : raw);
    const order = standings();
    for (const v of views) {
      ctx.save();
      ctx.beginPath(); ctx.rect(v.x, v.y, v.w, v.h); ctx.clip();
      drawOverlay(v, v.car);
      if (S.phase !== 'intro') drawHud(v, v.car, order);
      ctx.restore();
    }
    if (duo) {
      ctx.fillStyle = S.def.theme.neon; ctx.globalAlpha = 0.9;
      ctx.fillRect(W / 2 - 2, 0, 4, H); ctx.globalAlpha = 1;
    }
    if (S.phase === 'intro') drawIntro();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (S.phase === 'countdown') drawCountdown();
    else if (S.phase === 'race' && S.t < 1) bigText('GO!', W / 2, H * 0.42, 150, '#7cff3a', 1 - S.t);
    if (S.phase === 'over') bigText('FINISH', W / 2, H * 0.3, 110, S.def.theme.neon2, Math.min(1, S.overT * 2) * Math.max(0, 1 - (S.overT - 2.4)));
    if (S.phase === 'over' || S.slow > 0) letterbox(Math.min(1, (S.overT || 0) * 2 + (S.slow > 0 ? 1 : 0)));
  }

  /* lower-third captions + titles over the podium cinematic */
  function drawPodium() {
    const inf = Podium.info(); if (!inf) return;
    const t = inf.t, th = S.def.theme;
    letterbox(1);
    const lb = H * 0.09;
    ctx.save();
    if (inf.place) {
      const e = S.podium[inf.place - 1];
      const st = inf.place === 3 ? 3.2 : inf.place === 2 ? 5.9 : 8.0, en = inf.place === 3 ? 5.9 : inf.place === 2 ? 8.0 : 11.5;
      const a = Math.min(1, (t - st) * 3) * Math.min(1, (en - t) * 3), sl = (1 - Math.min(1, (t - st) * 2.5)) * 60;
      if (e && a > 0) {
        const col = ['#ffd23a', '#cfe3ff', '#ff8a4a'][inf.place - 1], x = Math.max(24, W * 0.06) - sl, y = H - lb - 40;
        ctx.globalAlpha = a; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = 'rgba(6,3,18,.6)'; ctx.fillRect(x - 12, y - 86, Math.min(560, W * 0.7), 104);
        ctx.fillStyle = col; ctx.fillRect(x - 12, y - 86, 6, 104);
        ctx.font = `italic 900 ${Math.min(56, W / 16)}px Orbitron, sans-serif`; ctx.fillStyle = col; ctx.shadowColor = col; ctx.shadowBlur = 18;
        ctx.fillText(ordinal(inf.place), x + 8, y - 30); ctx.shadowBlur = 0;
        const w0 = ctx.measureText(ordinal(inf.place)).width;
        ctx.font = `900 ${Math.min(34, W / 26)}px Orbitron, sans-serif`; ctx.fillStyle = '#fff'; ctx.fillText(e.name, x + 26 + w0, y - 32);
        ctx.font = '600 15px "Segoe UI", system-ui, sans-serif'; ctx.fillStyle = '#d8d0f0';
        ctx.fillText(e.driver.name.toUpperCase() + '  ·  ' + e.type.name + (inf.place === 1 ? '  ·  WINNER' : ''), x + 10, y + 2);
      }
    } else if (t < 3.2) {
      const a = Math.min(1, t * 2) * Math.min(1, (3.2 - t) * 2);
      ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = '700 15px Orbitron, sans-serif'; ctx.fillStyle = th.neon2; ctx.fillText(S.def.name.toUpperCase() + '  //  PODIUM', W / 2, lb + 40);
    } else if (t > 12) {
      const a = Math.min(1, (t - 12) * 2);
      bigText(S.results && S.results.title || 'FINISH', W / 2, H * 0.22, Math.min(90, W / 11), th.neon2, a);
    }
    ctx.restore();
    ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic'; ctx.font = '700 13px Orbitron, sans-serif'; ctx.fillStyle = '#ffffffa0';
    ctx.fillText('SPACE / ENTER  SKIP', W - 24, H - lb * 0.4);
  }

  function letterbox(k) {
    const h = H * 0.09 * k;
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, h); ctx.fillRect(0, H - h, W, h);
  }

  function drawIntro() {
    const th = S.def.theme, t = Render3D.INTRO - S.introT, a = Math.min(1, t * 1.5) * Math.min(1, S.introT * 2);
    letterbox(1);
    ctx.save(); ctx.globalAlpha = a;
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    const x = Math.max(24, W * 0.06), y = H * 0.74;
    ctx.fillStyle = th.neon; ctx.fillRect(x, y - 92, 6, 112);
    ctx.font = '700 15px Orbitron, sans-serif'; ctx.fillStyle = th.neon2; ctx.fillText('NIGHT CITY  //  CIRCUIT ' + (S.cfg.track + 1) + ' OF ' + TRACKS.length, x + 22, y - 72);
    ctx.font = `900 ${Math.min(64, W / 14)}px Orbitron, sans-serif`; ctx.fillStyle = '#fff'; ctx.shadowColor = th.neon; ctx.shadowBlur = 24;
    ctx.fillText(S.def.name.toUpperCase(), x + 20, y - 14);
    ctx.shadowBlur = 0; ctx.font = '600 15px "Segoe UI", system-ui, sans-serif'; ctx.fillStyle = '#d8d0f0';
    wrapText(S.def.desc, x + 22, y + 14, Math.min(640, W * 0.8), 20);
    ctx.textAlign = 'right'; ctx.font = '700 13px Orbitron, sans-serif'; ctx.fillStyle = '#ffffffb0';
    ctx.fillText('SPACE / ENTER  SKIP', W - 24, H - H * 0.09 - 14);
    ctx.restore();
  }
  function wrapText(str, x, y, maxW, lh) {
    const words = str.split(' '); let line = '';
    for (const w of words) {
      const test = line ? line + ' ' + w : w;
      if (ctx.measureText(test).width > maxW && line) { ctx.fillText(line, x, y); y += lh; line = w; } else line = test;
    }
    if (line) ctx.fillText(line, x, y);
  }

  function drawCountdown() {
    const th = S.def.theme, n = Math.max(1, Math.ceil(S.cd)), f = S.cd - Math.floor(S.cd);
    const lit = 4 - Math.min(3, n), cx = W / 2, cy = H * 0.2;
    for (let i = 0; i < 3; i++) {
      const on = i < lit, x = cx + (i - 1) * 70;
      ctx.beginPath(); ctx.arc(x, cy, 22, 0, 7);
      ctx.fillStyle = on ? '#ff2a4a' : 'rgba(30,10,30,.8)'; ctx.shadowColor = '#ff2a4a'; ctx.shadowBlur = on ? 30 : 0; ctx.fill();
      ctx.shadowBlur = 0; ctx.lineWidth = 3; ctx.strokeStyle = th.neon; ctx.stroke();
    }
    bigText(String(Math.min(3, n)), W / 2, H * 0.42, 150, th.neon, 0.5 + f * 0.5);
  }

  /* screen-space polish on top of the 3D view: speed lines (+ vignette when there is no post-processing) */
  function drawOverlay(v, car) {
    const cx = v.x + v.w / 2, cy = v.y + v.h * 0.5, sp = Math.hypot(car.vx, car.vy);
    const sf = Math.max(0, Math.min(1, (sp - car.type.maxSpeed * 0.55) / (car.type.maxSpeed * 0.6))) + (car.boostT > 0 ? 0.5 : 0);
    if (sf > 0.02 && S.phase !== 'intro') {
      ctx.strokeStyle = car.boostT > 0 ? '#9fe8ff' : '#ffffff'; ctx.lineWidth = 1.6; ctx.globalAlpha = Math.min(0.4, 0.24 * sf);
      ctx.beginPath();
      const seed = Math.floor(S.time * 14);
      for (let i = 0; i < 26; i++) {
        const a = ((i * 2.399 + seed * 0.7 + (i % 3)) % 6.2832), r1 = Math.min(v.w, v.h) * (0.38 + 0.14 * ((i * 7 + seed) % 5) / 5);
        const r2 = r1 + 40 + 140 * Math.min(1, sf);
        ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
      }
      ctx.stroke(); ctx.globalAlpha = 1;
    }
    if (!(gl3d && Render3D.postOn())) {
      const vg = ctx.createRadialGradient(cx, cy, Math.min(v.w, v.h) * 0.4, cx, cy, Math.max(v.w, v.h) * 0.78);
      vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.5)');
      ctx.fillStyle = vg; ctx.fillRect(v.x, v.y, v.w, v.h);
    }
  }

  function bigText(str, x, y, size, col, alpha) {
    if (alpha <= 0) return;
    ctx.save();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.globalAlpha = alpha; ctx.font = `italic 900 ${size}px Orbitron, "Segoe UI", system-ui, sans-serif`;
    ctx.shadowColor = col; ctx.shadowBlur = 40; ctx.fillStyle = col;
    ctx.fillText(str, x, y);
    ctx.shadowBlur = 0; ctx.fillStyle = '#fff'; ctx.globalAlpha = alpha * 0.85;
    ctx.fillText(str, x, y);
    ctx.restore();
  }

  function txt(str, x, y, size, col, align, glow, weight) {
    ctx.font = `italic ${weight || 800} ${size}px Orbitron, "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = align || 'left'; ctx.textBaseline = 'top';
    ctx.shadowColor = glow || col; ctx.shadowBlur = 10; ctx.fillStyle = col;
    ctx.fillText(str, x, y); ctx.shadowBlur = 0;
  }

  function panel(x, y, w, h, col) {
    ctx.save();
    ctx.fillStyle = 'rgba(6,3,18,.55)';
    ctx.beginPath(); ctx.moveTo(x + 10, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + h - 10); ctx.lineTo(x + w - 10, y + h); ctx.lineTo(x, y + h); ctx.lineTo(x, y + 10); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = col; ctx.globalAlpha = 0.7; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.globalAlpha = 1; ctx.fillStyle = col; ctx.fillRect(x, y + 12, 3, h - 24);
    ctx.restore();
  }

  function drawHud(v, car, order) {
    const th = S.def.theme, pad = 18, sc = Math.max(0.7, Math.min(1, v.w / 1100));
    const rank = order.indexOf(car) + 1;
    // position + lap panel
    panel(v.x + pad - 6, v.y + pad - 6, 210 * sc, 132 * sc, th.neon);
    txt(String(rank), v.x + pad + 6, v.y + pad, 66 * sc, th.neon);
    txt(ordinal(rank).replace(/^\d+/, ''), v.x + pad + 6 + 46 * sc, v.y + pad + 8 * sc, 20 * sc, th.neon);
    txt('/ ' + S.cars.length, v.x + pad + 6 + 46 * sc, v.y + pad + 34 * sc, 18 * sc, '#ffffffa0');
    const lapShown = Math.min(LAPS, Math.max(1, car.lapIdx + 1));
    txt(`LAP ${lapShown}/${LAPS}`, v.x + pad + 104 * sc, v.y + pad + 10 * sc, 18 * sc, '#ffffff');
    const lapT = S.phase === 'race' && !car.finished ? S.t - car.lapStart : 0;
    txt(fmtTime(lapT), v.x + pad + 104 * sc, v.y + pad + 36 * sc, 14 * sc, '#d8d0f0', 'left', null, 600);
    const best = car.lapTimes.length ? Math.min.apply(null, car.lapTimes) : null;
    txt('BEST ' + fmtTime(best), v.x + pad + 6, v.y + pad + 82 * sc, 13 * sc, th.accent, 'left', null, 600);
    const rec = api.store ? api.store.getBest(S.def.id) : {};
    txt('REC  ' + fmtTime(rec.lap), v.x + pad + 6, v.y + pad + 102 * sc, 13 * sc, '#ffffff90', 'left', null, 600);
    // total time
    const tt = S.phase === 'countdown' ? 0 : S.t;
    txt(fmtTime(car.finished ? car.finishTime : tt), v.x + v.w / 2, v.y + pad, 26 * sc, th.neon2, 'center');
    // speed gauge
    const kmh = Math.round(Math.hypot(car.vx, car.vy) * 0.5), maxK = car.type.maxSpeed * 0.5 * 1.3;
    const gx = v.x + v.w - pad - 86 * sc, gy = v.y + v.h - pad - 86 * sc, R = 74 * sc;
    ctx.save();
    ctx.fillStyle = 'rgba(6,3,18,.5)'; ctx.beginPath(); ctx.arc(gx, gy, R + 10 * sc, 0, 7); ctx.fill();
    const segs = 30, a0 = Math.PI * 0.75, a1 = Math.PI * 2.25, fill = Math.min(1, kmh / maxK);
    for (let i = 0; i < segs; i++) {
      const f = i / segs, aa = a0 + (a1 - a0) * f, ab = aa + (a1 - a0) / segs * 0.7;
      ctx.beginPath(); ctx.arc(gx, gy, R, aa, ab);
      ctx.lineWidth = 9 * sc;
      ctx.strokeStyle = f < fill ? (f > 0.82 ? '#ff2a4a' : f > 0.6 ? th.accent : th.neon2) : 'rgba(255,255,255,.12)';
      ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = f < fill ? 8 : 0;
      ctx.stroke();
    }
    ctx.restore();
    txt(String(kmh), gx, gy - 24 * sc, 40 * sc, car.boostT > 0 ? th.accent : '#ffffff', 'center');
    txt('KM/H', gx, gy + 20 * sc, 12 * sc, th.neon2, 'center', null, 600);
    if (car.boostT > 0) txt('BOOST', gx, gy + 40 * sc, 14 * sc, th.accent, 'center');
    else if (car.drift) txt('DRIFT', gx, gy + 40 * sc, 14 * sc, th.neon, 'center');
    // controls hint at the start
    if (S.t < 6 || S.phase === 'countdown') {
      const hint = S.mode === 'duo' ? (car.human === 0 ? 'W A S D   ·   SPACE DRIFT' : '← ↑ ↓ →   ·   R-SHIFT / ENTER DRIFT') : 'W A S D / ARROWS   ·   SPACE DRIFT';
      txt(hint, v.x + v.w / 2, v.y + v.h - pad - 30, 14 * sc, '#ffffffc0', 'center', null, 600);
    }
    if (car.toast) {
      const a = Math.min(1, car.toast.t * 3);
      ctx.save(); ctx.globalAlpha = a;
      txt(car.toast.text, v.x + v.w / 2, v.y + v.h * 0.2, 40 * sc, car.toast.col, 'center');
      if (car.toast.sub) txt(car.toast.sub, v.x + v.w / 2, v.y + v.h * 0.2 + 50 * sc, 16 * sc, '#ffffff', 'center', null, 600);
      ctx.restore();
    }
    if (car.wrong > 0.4) txt('WRONG WAY', v.x + v.w / 2, v.y + v.h * 0.3, 40 * sc, '#ff3050', 'center');
    if (car.finished) txt('FINISHED  ' + ordinal(car.finishOrder), v.x + v.w / 2, v.y + v.h * 0.36, 32 * sc, '#7cff3a', 'center');

    // minimap
    const T = S.track, b = T.bounds, mw = Math.min(170, v.w * 0.28), mh = mw * 0.85;
    const ms = Math.min((mw - 16) / (b.maxX - b.minX), (mh - 16) / (b.maxY - b.minY));
    const mx = v.x + v.w - mw - pad + 8, my = v.y + pad + 40;
    panel(mx - 8, my - 8, mw, mh, th.neon2);
    ctx.save();
    ctx.beginPath(); ctx.rect(mx - 8, my - 8, mw, mh); ctx.clip();
    ctx.translate(mx + (mw - 16 - (b.maxX - b.minX) * ms) / 2, my + (mh - 16 - (b.maxY - b.minY) * ms) / 2);
    ctx.scale(ms, ms); ctx.translate(-b.minX, -b.minY);
    ctx.fillStyle = 'rgba(40,140,220,.35)';
    for (const w of T.water) { ctx.beginPath(); w.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); ctx.fill(); }
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 10 / ms; ctx.stroke(T.path);
    ctx.strokeStyle = th.neon2; ctx.lineWidth = 5 / ms; ctx.stroke(T.path);
    // raised sections drawn on top, brighter
    ctx.strokeStyle = th.neon; ctx.lineWidth = 5 / ms; ctx.beginPath();
    let on = false;
    for (let i = 0; i <= T.N; i++) {
      const s = T.samples[i % T.N];
      if (s.h > 40) { if (!on) { ctx.moveTo(s.x, s.y); on = true; } else ctx.lineTo(s.x, s.y); } else on = false;
    }
    ctx.stroke();
    const s0 = T.samples[0]; ctx.fillStyle = '#fff'; ctx.fillRect(s0.x - 3 / ms, s0.y - 3 / ms, 6 / ms, 6 / ms);
    for (const c of S.cars) {
      ctx.fillStyle = c.color; ctx.beginPath(); ctx.arc(c.x, c.y, (c === car ? 6 : 4) / ms, 0, 7); ctx.fill();
      if (c === car) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5 / ms; ctx.stroke(); }
    }
    ctx.restore();
  }

  api.start = start; api.stop = stop; api.setPaused = setPaused;
  api.restart = () => { if (S) start(S.cfg); };
  api.active = () => !!S;
  return api;
})();
