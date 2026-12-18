'use strict';
/* Race engine: physics, AI, split screen rendering, HUD. */

const LAPS = 3;
const KEYMAPS = {
  p1solo: { up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'] },
  p1duo: { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'] },
  p2duo: { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'] }
};

function fmtTime(t) {
  if (t == null || !isFinite(t)) return '--:--.---';
  const m = Math.floor(t / 60), s = t - m * 60;
  return m + ':' + s.toFixed(3).padStart(6, '0');
}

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
    if (S && (e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) setPaused(!S.paused);
  });
  window.addEventListener('keyup', e => { keys[e.code] = false; });
  window.addEventListener('blur', () => { for (const k in keys) keys[k] = false; if (S && S.phase !== 'over') setPaused(true); });

  function setPaused(p) {
    if (!S || S.phase === 'over' || S.paused === p) return;
    S.paused = p;
    if (p) Sfx.stopEngines(); else Sfx.startEngines(S.humans.length);
    if (api.onPause) api.onPause(p);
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
        finishOrder: 0, boostT: 0, trail: [], dist: 0, thr: 0, steer: 0, braking: false, auto: human < 0,
        ai: { lane: Math.random() * 2 - 1, skill: 0.92 + Math.random() * 0.07, stuck: 0, rev: 0 },
        cam: { a: s.ang, x: s.x, y: s.y, h: null, fov: 66 }, h: s.h, fwd: 0, pitch: 0, sk: [null, null], wrong: 0, keymap: null
      };
    };
    const skinOf = (type, i) => SKINS[type.id][Math.max(0, Math.min(SKINS[type.id].length - 1, i | 0))];
    const humans = [];
    for (let i = 0; i < (duo ? 2 : 1); i++) {
      const type = CAR_TYPES.find(t => t.id === cfg.cars[i]);
      const c = mk(type, skinOf(type, (cfg.skins || [])[i]), duo ? 'PLAYER ' + (i + 1) : 'YOU', humanSlots[i], i);
      c.keymap = duo ? (i ? KEYMAPS.p2duo : KEYMAPS.p1duo) : KEYMAPS.p1solo;
      humans.push(c); cars.push(c);
    }
    const pool = CAR_TYPES.slice().sort(() => Math.random() - 0.5);
    aiSlots.forEach((slot, i) => {
      const type = pool[i % pool.length], taken = humans.map(h => h.skin.id);
      let sk = skinOf(type, Math.floor(Math.random() * 3));
      if (taken.includes(sk.id)) sk = skinOf(type, (SKINS[type.id].indexOf(sk) + 1) % 3);
      cars.push(mk(type, sk, 'CPU ' + (i + 1), slot, -1));
    });

    S = {
      cfg, def, track, half: def.width / 2, mode: cfg.mode, cars, humans, phase: 'countdown', cd: 3.2, t: 0,
      time: 0, paused: false, finishCount: 0, firstHumanFinish: null, humansFinished: 0, overT: 0,
      shake: 0, lastBeep: 4, results: null, firstFinish: null
    };
    if (gl3d) { Render3D.load(def, track); Render3D.setCars(cars); }
    Sfx.startEngines(humans.length);
    if (!running) { running = true; last = performance.now(); requestAnimationFrame(frame); }
  }

  function stop() { S = null; Sfx.stopEngines(); }

  /* ---------- control ---------- */
  const down = (list) => list.some(k => keys[k]);

  function humanInput(c) {
    const m = c.keymap;
    c.thr = (down(m.up) ? 1 : 0) - (down(m.down) ? 1 : 0);
    c.steer = (down(m.right) ? 1 : 0) - (down(m.left) ? 1 : 0);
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
    // rubber band against the leading human
    let ref = -1e9;
    for (const h of S.humans) if (!h.finished) ref = Math.max(ref, h.cum);
    if (ref < -1e8) for (const h of S.humans) ref = Math.max(ref, h.cum);
    const diff = c.cum - ref;
    const rb = diff > 22 ? 0.93 : diff < -22 ? 1.07 : 1 - (diff / 22) * 0.07;
    const target = c.type.maxSpeed * c.ai.skill * rb * (1 - Math.min(0.62, curv * 0.4));
    let thr = spd < target ? 1 : spd > target * 1.12 ? -1 : 0;
    // get unstuck
    if (spd < 25 && S.t > 1) c.ai.stuck += dt; else c.ai.stuck = 0;
    if (c.ai.stuck > 1.2) { c.ai.rev = 0.9; c.ai.stuck = 0; }
    if (c.ai.rev > 0) { c.ai.rev -= dt; thr = -1; steer = -steer; }
    c.thr = thr; c.steer = steer;
  }

  /* ---------- physics ---------- */
  function updateCar(c, dt) {
    const t = c.type, T = S.track, N = T.N, half = S.half;
    if (c.auto) aiControl(c, dt); else humanInput(c);

    const off = c.dist > half;
    let maxS = t.maxSpeed * (c.boostT > 0 ? 1.28 : 1);
    if (off) maxS = t.maxSpeed * (0.28 + 0.5 * t.offroad);
    let fx = Math.cos(c.a), fy = Math.sin(c.a);
    let fwd = c.vx * fx + c.vy * fy;
    const thr = c.thr;
    c.braking = thr < 0 && fwd > 8;
    if (thr > 0) {
      const r = Math.max(0, fwd) / maxS;
      fwd += thr * t.accel * (c.boostT > 0 ? 1.8 : 1) * Math.max(0, 1 - r * r) * dt;
    } else if (thr < 0) {
      if (fwd > 8) fwd -= t.brake * dt;
      else { fwd += thr * t.accel * 0.5 * dt; fwd = Math.max(fwd, -maxS * 0.3); }
    }
    fwd -= fwd * (thr === 0 ? 0.5 : 0.12) * dt;
    if (fwd > maxS) fwd -= (fwd - maxS) * Math.min(1, 3 * dt);
    // keep the velocity vector, then steer (this lets the car drift a little)
    const f0 = c.vx * fx + c.vy * fy, ovx = c.vx, ovy = c.vy;
    c.vx = fx * fwd + (ovx - fx * f0);
    c.vy = fy * fwd + (ovy - fy * f0);
    const sp = Math.abs(fwd);
    c.a += c.steer * t.turn * (1 - 0.3 * Math.min(1, sp / t.maxSpeed)) * Math.min(1, sp / 120) * (fwd >= 0 ? 1 : -1) * dt;
    fx = Math.cos(c.a); fy = Math.sin(c.a);
    const f2 = c.vx * fx + c.vy * fy, l2 = -c.vx * fy + c.vy * fx;
    const lat = l2 * Math.exp(-t.grip * (off ? 0.7 : 1) * dt);
    c.vx = fx * f2 - fy * lat; c.vy = fy * f2 + fx * lat;
    c.x += c.vx * dt; c.y += c.vy * dt;
    c.fwd = f2;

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
        if (vn > 140 && c.human >= 0) { Sfx.crash(); S.shake = Math.min(14, vn / 40); }
        if (vn > 60 && gl3d) for (let q = 0; q < 8; q++) Render3D.spark(c.x, c.h + 10, c.y, (Math.random() - 0.5) * 200, 60 + Math.random() * 120, (Math.random() - 0.5) * 200);
      }
      c.dist = wall;
    }

    // visual effects: skid marks, tyre smoke, boost sparks
    if (gl3d && S.phase !== 'countdown') {
      const spd2 = Math.hypot(c.vx, c.vy), slipping = (Math.abs(l2) > 75 && spd2 > 150) || (c.braking && spd2 > 300);
      for (let q = 0; q < 2; q++) {
        const side = q ? 1 : -1, wx = c.x - fx * t.len * 0.3 - fy * side * t.wid * 0.4, wy = c.y - fy * t.len * 0.3 + fx * side * t.wid * 0.4;
        if (slipping) {
          if (c.sk[q]) Render3D.skid(c.sk[q][0], c.sk[q][1], wx, wy, c.h + 0.8);
          c.sk[q] = [wx, wy];
          if (Math.random() < 0.45) Render3D.puff(wx, c.h + 3, wy, -c.vx * 0.08, -c.vy * 0.08);
        } else c.sk[q] = null;
      }
      if (c.boostT > 0 && Math.random() < 0.7) Render3D.spark(c.x - fx * t.len / 2, c.h + 8, c.y - fy * t.len / 2, -fx * 140 + (Math.random() - 0.5) * 60, 20 + Math.random() * 40, -fy * 140 + (Math.random() - 0.5) * 60, [0.5, 0.9, 1]);
    }

    // boost pads
    const latPos = (c.x - s.x) * s.nx + (c.y - s.y) * s.ny;
    for (const b of T.boosts) {
      let d = Math.abs(c.idx - b.idx); d = Math.min(d, N - d);
      if (d <= 2 && Math.abs(latPos - b.off) < 46) {
        if (c.boostT < 0.2 && c.human >= 0 && !c.auto) Sfx.boost();
        c.boostT = 1.3;
      }
    }
    if (c.boostT > 0) c.boostT -= dt;

    // wrong way
    const dotT = fx * s.tx + fy * s.ty;
    c.wrong = (dotT < -0.35 && sp > 60) ? c.wrong + dt : 0;

    // trail
    c.trail.push(c.x, c.y);
    if (c.trail.length > 36) c.trail.splice(0, 2);

    // laps
    const li = Math.floor(c.cum / N);
    if (li > c.lapIdx) {
      c.lapIdx = li;
      if (li >= 1) {
        c.lapTimes.push(S.t - c.lapStart); c.lapStart = S.t;
        if (li >= LAPS && !c.finished) {
          c.finished = true; c.finishTime = S.t; c.finishOrder = ++S.finishCount;
          if (S.firstFinish == null) S.firstFinish = S.t;
          if (c.human >= 0) {
            c.auto = true; S.humansFinished++;
            if (S.firstHumanFinish == null) S.firstHumanFinish = S.t;
            Sfx.finish();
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
        if (-rel > 90 && (a.human >= 0 || b.human >= 0)) { Sfx.crash(); S.shake = Math.min(10, -rel / 30); }
        if (-rel > 60 && gl3d) for (let q = 0; q < 6; q++) Render3D.spark((a.x + b.x) / 2, a.h + 10, (a.y + b.y) / 2, (Math.random() - 0.5) * 220, 50 + Math.random() * 100, (Math.random() - 0.5) * 220);
      }
    }
  }

  function standings() {
    return S.cars.slice().sort((a, b) =>
      (b.finished - a.finished) || (a.finished ? a.finishOrder - b.finishOrder : b.cum - a.cum));
  }

  /* ---------- main step ---------- */
  function step(dt) {
    if (S.phase === 'countdown') {
      S.cd -= dt;
      const n = Math.ceil(S.cd);
      if (n < S.lastBeep && n >= 1 && n <= 3) { Sfx.beep(); S.lastBeep = n; }
      if (S.cd <= 0) { S.phase = 'race'; S.t = 0; Sfx.go(); }
    } else {
      S.t += dt;
      for (let k = 0; k < 2; k++) {
        for (const c of S.cars) updateCar(c, dt / 2);
        collide();
      }
      S.humans.forEach((h, i) => Sfx.setEngine(i, Math.min(1.2, Math.hypot(h.vx, h.vy) / h.type.maxSpeed), h.auto ? 0 : h.thr));
      const solo = S.mode === 'solo';
      const done = solo ? S.humansFinished >= 1
        : (S.humansFinished >= 2 || (S.firstHumanFinish != null && S.t - S.firstHumanFinish > 20));
      const timeout = S.firstFinish != null && S.t - S.firstFinish > 40;
      if (S.phase === 'race' && (done || timeout)) finish();
    }
    S.shake *= Math.pow(0.02, dt);
    if (S.phase === 'over') {
      S.overT += dt;
      for (const c of S.cars) { c.auto = true; }
      for (const c of S.cars) updateCar(c, dt);
      collide();
      if (S.overT > 2.2 && !S.reported) { S.reported = true; Sfx.stopEngines(); if (api.onEnd) api.onEnd(S.results); }
    }
  }

  function finish() {
    S.phase = 'over'; S.overT = 0;
    const order = standings();
    const store = api.store, id = S.def.id;
    const rows = order.map((c, i) => ({
      rank: i + 1, name: c.name, color: c.color, car: c.type.name, human: c.human >= 0,
      time: c.finished ? c.finishTime : null, newRace: false, newLap: false,
      lap: c.lapTimes.length ? Math.min.apply(null, c.lapTimes) : null, cum: c.cum
    }));
    rows.forEach((r, i) => {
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

  /* ---------- rendering ---------- */
  function frame(now) {
    if (!S) { running = false; return; }
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!S.paused) { S.time += dt; step(dt); }
    render(dt);
  }

  function render(dt) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const duo = S.mode === 'duo';
    const views = duo
      ? [{ x: 0, y: 0, w: W / 2 - 2, h: H, car: S.humans[0] }, { x: W / 2 + 2, y: 0, w: W / 2 - 2, h: H, car: S.humans[1] }]
      : [{ x: 0, y: 0, w: W, h: H, car: S.humans[0] }];
    if (gl3d) Render3D.render(S, views, dt);
    const order = standings();
    for (const v of views) {
      ctx.save();
      ctx.beginPath(); ctx.rect(v.x, v.y, v.w, v.h); ctx.clip();
      drawOverlay(v, v.car);
      drawHud(v, v.car, order);
      ctx.restore();
    }
    if (duo) {
      ctx.fillStyle = S.def.theme.neon; ctx.globalAlpha = 0.9;
      ctx.fillRect(W / 2 - 2, 0, 4, H); ctx.globalAlpha = 1;
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (S.phase === 'countdown') {
      const n = Math.max(1, Math.ceil(S.cd)), f = S.cd - Math.floor(S.cd);
      bigText(String(Math.min(3, n)), W / 2, H / 2, 160, S.def.theme.neon, 0.5 + f * 0.5);
    } else if (S.phase === 'race' && S.t < 1) {
      bigText('GO!', W / 2, H / 2, 160, '#7cff3a', 1 - S.t);
    }
    if (S.phase === 'over') {
      bigText('FINISH', W / 2, H / 2, 120, S.def.theme.neon2, Math.min(1, S.overT * 2));
    }
  }

  /* screen-space polish on top of the 3D view: vignette + speed lines */
  function drawOverlay(v, car) {
    const cx = v.x + v.w / 2, cy = v.y + v.h * 0.5, sp = Math.hypot(car.vx, car.vy);
    const sf = Math.max(0, Math.min(1, (sp - car.type.maxSpeed * 0.55) / (car.type.maxSpeed * 0.6))) + (car.boostT > 0 ? 0.4 : 0);
    if (sf > 0.02) {
      ctx.strokeStyle = car.boostT > 0 ? '#9fe8ff' : '#ffffff'; ctx.lineWidth = 1.6; ctx.globalAlpha = Math.min(0.35, 0.22 * sf);
      ctx.beginPath();
      const seed = Math.floor(S.time * 14);
      for (let i = 0; i < 22; i++) {
        const a = ((i * 2.399 + seed * 0.7 + (i % 3)) % 6.2832), r1 = Math.min(v.w, v.h) * (0.36 + 0.14 * ((i * 7 + seed) % 5) / 5);
        const r2 = r1 + 40 + 120 * Math.min(1, sf);
        ctx.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); ctx.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
      }
      ctx.stroke(); ctx.globalAlpha = 1;
    }
    const vg = ctx.createRadialGradient(cx, cy, Math.min(v.w, v.h) * 0.4, cx, cy, Math.max(v.w, v.h) * 0.78);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.5)');
    ctx.fillStyle = vg; ctx.fillRect(v.x, v.y, v.w, v.h);
  }

  function bigText(str, x, y, size, col, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha; ctx.font = `italic 900 ${size}px Orbitron, "Segoe UI", system-ui, sans-serif`;
    ctx.shadowColor = col; ctx.shadowBlur = 40; ctx.fillStyle = col;
    ctx.fillText(str, x, y);
    ctx.shadowBlur = 0; ctx.fillStyle = '#fff'; ctx.globalAlpha = alpha * 0.85;
    ctx.fillText(str, x, y);
    ctx.restore();
  }

  function txt(str, x, y, size, col, align, glow) {
    ctx.font = `italic 800 ${size}px Orbitron, "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = align || 'left'; ctx.textBaseline = 'top';
    ctx.shadowColor = glow || col; ctx.shadowBlur = 10; ctx.fillStyle = col;
    ctx.fillText(str, x, y); ctx.shadowBlur = 0;
  }

  function drawHud(v, car, order) {
    const th = S.def.theme, pad = 18, small = Math.max(13, Math.min(18, v.w / 55));
    const rank = order.indexOf(car) + 1;
    // position
    txt(String(rank), v.x + pad, v.y + pad - 6, 64, th.neon);
    txt('/4', v.x + pad + (rank >= 10 ? 76 : 44), v.y + pad + 30, 24, '#ffffffb0');
    const lapShown = Math.min(LAPS, Math.max(1, car.lapIdx + 1));
    txt(`LAP ${lapShown}/${LAPS}`, v.x + pad, v.y + pad + 62, 22, '#ffffff');
    // time
    const tt = S.phase === 'countdown' ? 0 : S.t;
    txt(fmtTime(car.finished ? car.finishTime : tt), v.x + v.w / 2, v.y + pad, 24, th.neon2, 'center');
    // speed
    const kmh = Math.round(Math.hypot(car.vx, car.vy) * 0.5);
    txt(String(kmh), v.x + v.w - pad, v.y + v.h - pad - 56, 54, car.boostT > 0 ? '#ffe600' : '#ffffff', 'right');
    txt('KM/H', v.x + v.w - pad, v.y + v.h - pad - 14, 16, th.neon2, 'right');
    // boost bar
    if (car.boostT > 0) txt('BOOST', v.x + v.w - pad, v.y + v.h - pad - 82, 18, '#ffe600', 'right');
    // controls hint in first seconds
    if (S.t < 6 || S.phase === 'countdown') {
      const hint = S.mode === 'duo' ? (car.human === 0 ? 'W A S D' : '← ↑ ↓ →') : 'W A S D / ARROWS';
      txt(hint, v.x + v.w / 2, v.y + v.h - pad - 26, small + 2, '#ffffffc0', 'center');
    }
    if (car.wrong > 0.4) txt('WRONG WAY', v.x + v.w / 2, v.y + v.h * 0.25, 40, '#ff3050', 'center');
    if (car.finished) txt('FINISHED  P' + (car.finishOrder), v.x + v.w / 2, v.y + v.h * 0.3, 34, '#7cff3a', 'center');

    // minimap
    const T = S.track, b = T.bounds, mw = Math.min(150, v.w * 0.3), mh = mw * 0.8;
    const ms = Math.min((mw - 16) / (b.maxX - b.minX), (mh - 16) / (b.maxY - b.minY));
    const mx = v.x + v.w - mw - pad + 8, my = v.y + pad + 34;
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(mx - 8, my - 8, mw, mh);
    ctx.strokeStyle = th.neon; ctx.globalAlpha = 0.6; ctx.lineWidth = 1; ctx.strokeRect(mx - 8, my - 8, mw, mh);
    ctx.globalAlpha = 1;
    ctx.translate(mx + (mw - 16 - (b.maxX - b.minX) * ms) / 2, my + (mh - 16 - (b.maxY - b.minY) * ms) / 2);
    ctx.scale(ms, ms); ctx.translate(-b.minX, -b.minY);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = th.neon2; ctx.lineWidth = 6 / ms; ctx.stroke(T.path);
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
