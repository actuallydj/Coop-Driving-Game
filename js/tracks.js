'use strict';
/* Track data: closed 3D spline loops (x, y on the ground plane, h = deck height) plus decor placement data.
   World units: 1 unit ~ 9 cm (a car is ~50 units long, a road ~150 units wide). */

const WALL = 34;   // distance from the road edge to the crash barrier

function angDiff(a, b) {
  return ((a - b + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
}

function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

/* Figure-8 style loop: the second pass crosses OVER the first one (bridge / underpass). */
function lemniscate(o) {
  const pts = [], c = Math.cos(o.rot), s = Math.sin(o.rot);
  for (let i = 0; i < o.n; i++) {
    const t = o.t0 + i / o.n * Math.PI * 2;
    const att = Math.pow(Math.sin(2 * t), 2);
    const x = o.a * Math.cos(t) + o.wig * att * Math.sin(o.k * t);
    const y = o.b * Math.sin(t) * Math.cos(t) + o.wig * att * Math.cos(o.k * t + 1);
    let bump = Math.max(0, 1 - Math.abs(angDiff(t, 1.5 * Math.PI)) / o.hw);
    bump = bump * bump * (3 - 2 * bump);
    const h = o.H * bump + o.U * att * (0.5 + 0.5 * Math.sin(3 * t + (o.ph || 0)));
    pts.push([x * c - y * s, x * s + y * c, h]);
  }
  return pts;
}

const TRACKS = [
  {
    id: 'downtown', name: 'Neon Downtown', stars: 2, decor: 'city', width: 150,
    desc: 'Rain-soaked megacity. Chicanes between neon towers, a sky-bridge flyover that crosses over the road you just drove, and a pitch-black underpass.',
    theme: {
      sky1: '#12033a', sky2: '#6a1070', sky3: '#ff4a8a', fog: '#3a0f5a', neon: '#ff2bd6', neon2: '#00e5ff', asphalt: '#1a1824',
      accent: '#fcee09', ground: '#0b0816', grid: '#7a3cff', hazard: '#fcee09', rain: '#cfe8ff',
      palette: ['#ff2bd6', '#00e5ff', '#fcee09', '#ff6a30'],
      signs: ['NOODLE BAR', 'CYBERDOC', 'NEO BANK', 'HYPER LINE', 'VOID TV', 'CHROME & CO', 'ネオン', 'サイバー']
    },
    pts: lemniscate({ a: 1950, b: 1300, n: 52, wig: 150, k: 6, H: 88, U: 26, t0: 0.55, rot: 0, hw: 0.8 }),
    boosts: [{ u: 0.05, off: 0 }, { u: 0.3, off: 0.3 }, { u: 0.45, off: -0.3 }, { u: 0.9, off: 0.2 }],
    tunnels: [{ a: 0.345, b: 0.42 }],
    gantries: [0.07, 0.25, 0.47, 0.84, 0.95]
  },
  {
    id: 'harbor', name: 'Chrome Harbor', stars: 2, decor: 'harbor', width: 170,
    desc: 'A container port at night. Climb the cable-stayed sea bridge, dive through a cargo tunnel and fight three savage hairpins under giant gantry cranes.',
    theme: {
      sky1: '#020a1c', sky2: '#06345a', sky3: '#ff7a3a', fog: '#0a3050', neon: '#00e5ff', neon2: '#ff7a1a', asphalt: '#121c28',
      accent: '#ffffff', ground: '#07121e', grid: '#2b7bff', hazard: '#ffb000', rain: '#bfe8ff',
      palette: ['#00e5ff', '#ff7a1a', '#2b7bff', '#ff2bd6'],
      signs: ['PORT 07', 'CARGO ONLY', 'TIDE CORP', 'DOCK 12', 'SHIPYARD', 'HARBOR CTRL', '港', 'ミナト']
    },
    pts: [[0, 0, 0], [800, 60, 30], [1600, -90, 150], [2300, 0, 150], [2950, 310, 95], [2250, 640, 20], [1600, 640, 0],
      [1100, 520, 0], [600, 680, 0], [250, 620, 0], [-260, 900, 0], [300, 1220, 0], [1000, 1280, 0], [1500, 1150, 0],
      [2000, 1280, 0], [2350, 1220, 0], [2950, 1510, 0], [2250, 1840, 0], [1500, 1850, 0], [1100, 1720, 0],
      [700, 1870, 0], [0, 1800, 0], [-600, 1820, 0], [-1000, 1500, 0], [-1050, 900, 0], [-1000, 300, 0],
      [-700, -200, 0], [-300, -100, 0]],
    boosts: [{ u: 0.03, off: 0 }, { u: 0.33, off: 0.25 }, { u: 0.5, off: -0.25 }, { u: 0.78, off: 0 }],
    tunnels: [{ a: 0.455, b: 0.515 }],
    gantries: [0.34, 0.56, 0.66, 0.74, 0.87, 0.96],
    towers: true
  },
  {
    id: 'toxic', name: 'Toxic Spire', stars: 3, decor: 'toxic', width: 140,
    desc: 'A leaking reactor district. Relentless snaking bends, a pipe-bridge flyover high above the acid and a collapsed-pipe tunnel. No place to rest.',
    theme: {
      sky1: '#08020f', sky2: '#2a0a30', sky3: '#7cff3a', fog: '#1d0a2a', neon: '#7cff3a', neon2: '#ff6a00', asphalt: '#171219',
      accent: '#b24dff', ground: '#0b0710', grid: '#5b2f80', hazard: '#ff6a00', rain: '#d8ffc0',
      palette: ['#7cff3a', '#ff6a00', '#b24dff', '#00e5ff'],
      signs: ['DANGER', 'REACTOR 3', 'NO ENTRY', 'BIOHAZARD', 'CLEANUP', 'MELTDOWN', '危険', '立入禁止']
    },
    pts: lemniscate({ a: 1400, b: 1950, n: 56, wig: 120, k: 6, H: 118, U: 40, t0: 0.3, rot: 0.55, hw: 0.85, ph: 1 }),
    boosts: [{ u: 0.03, off: 0 }, { u: 0.2, off: 0.2 }, { u: 0.55, off: -0.2 }, { u: 0.9, off: 0.1 }],
    tunnels: [{ a: 0.27, b: 0.335 }],
    gantries: [0.1, 0.4, 0.8, 0.93]
  }
];

function buildTrack(def) {
  const P = def.pts, n = P.length, fine = [];
  const STEP = 40;
  for (let i = 0; i < n; i++) {
    const p0 = P[(i - 1 + n) % n], p1 = P[i], p2 = P[(i + 1) % n], p3 = P[(i + 2) % n];
    for (let s = 0; s < STEP; s++) {
      const t = s / STEP, t2 = t * t, t3 = t2 * t;
      const f = k => 0.5 * ((2 * p1[k]) + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 +
        (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3);
      fine.push({ x: f(0), y: f(1), h: Math.max(0, f(2)), u: (i * STEP + s) / (n * STEP) });
    }
  }
  const cum = [0];
  for (let i = 1; i <= fine.length; i++) {
    const a = fine[i - 1], b = fine[i % fine.length];
    cum.push(cum[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const L = cum[fine.length], N = Math.round(L / 30), step = L / N;
  const samples = [];
  let j = 0;
  for (let k = 0; k < N; k++) {
    const d = k * step;
    while (cum[j + 1] < d) j++;
    const a = fine[j], b = fine[(j + 1) % fine.length];
    const f = (d - cum[j]) / ((cum[j + 1] - cum[j]) || 1);
    samples.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, h: a.h + (b.h - a.h) * f, u: a.u + (b.u - a.u) * f });
  }
  // light smoothing removes kinks that the spline leaves in tight corners
  for (let pass = 0; pass < 6; pass++) {
    const nx = samples.map((s, i) => {
      const a = samples[(i - 1 + N) % N], c = samples[(i + 1) % N];
      return { x: (a.x + 2 * s.x + c.x) / 4, y: (a.y + 2 * s.y + c.y) / 4 };
    });
    for (let i = 0; i < N; i++) { samples[i].x = nx[i].x; samples[i].y = nx[i].y; }
  }
  let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
  for (let k = 0; k < N; k++) {
    const s = samples[k], pr = samples[(k - 1 + N) % N], nx = samples[(k + 1) % N];
    const tx = nx.x - pr.x, ty = nx.y - pr.y, l = Math.hypot(tx, ty) || 1;
    s.tx = tx / l; s.ty = ty / l; s.nx = -s.ty; s.ny = s.tx; s.ang = Math.atan2(s.ty, s.tx);
    minX = Math.min(minX, s.x); maxX = Math.max(maxX, s.x);
    minY = Math.min(minY, s.y); maxY = Math.max(maxY, s.y);
  }
  for (let k = 0; k < N; k++) samples[k].curv = angDiff(samples[(k + 4) % N].ang, samples[(k - 4 + N) % N].ang);

  const path = new Path2D();
  samples.forEach((s, i) => i ? path.lineTo(s.x, s.y) : path.moveTo(s.x, s.y));
  path.closePath();

  const track = { samples, N, length: L, path, bounds: { minX, minY, maxX, maxY } };
  const idxOfU = u => { let b = 0, bd = 1e9; for (let k = 0; k < N; k++) { const d = Math.abs(samples[k].u - u); if (d < bd) { bd = d; b = k; } } return b; };
  track.idxOfU = idxOfU;
  track.boosts = def.boosts.map(b => ({ idx: idxOfU(b.u), off: b.off * def.width / 2 }));
  track.tunnels = (def.tunnels || []).map(t => ({ a: idxOfU(t.a), b: idxOfU(t.b) }));
  samples.forEach(s => { s.tunnel = false; });
  track.tunnels.forEach(t => { for (let i = t.a; i <= t.b; i++) samples[i].tunnel = true; });
  track.decor = buildDecor(def, track);
  return track;
}

function getTrack(def) {
  if (!def._built) def._built = buildTrack(def);
  return def._built;
}

/* nearest centre-line sample, searched around a hint index */
function nearestSample(T, x, y, hint) {
  const N = T.N, S = T.samples;
  let best = 1e18, bi = hint;
  for (let k = -14; k <= 14; k++) {
    const i = (hint + k + N) % N, s = S[i];
    const dx = x - s.x, dy = y - s.y, d = dx * dx + dy * dy;
    if (d < best) { best = d; bi = i; }
  }
  return { idx: bi, d: Math.sqrt(best) };
}

/* Placement data for scenery. Every item keeps clear of ALL parts of the road (including crossing passes). */
function buildDecor(def, T) {
  const rng = mulberry32(def.id.length * 7919 + def.pts.length * 104729);
  const R = (a, b) => a + rng() * (b - a);
  const half = def.width / 2, th = def.theme, b = T.bounds, M = 1500;
  const items = [];
  const minD = (x, y) => {
    let m = 1e18;
    for (let i = 0; i < T.N; i += 2) {
      const s = T.samples[i], d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
      if (d < m) m = d;
    }
    return Math.sqrt(m);
  };
  const clear = (x, y, r, gap) => {
    if (minD(x, y) < half + WALL + (gap == null ? 90 : gap) + r) return false;
    for (const it of items) if (Math.hypot(it.x - x, it.y - y) < it.r + r + 14) return false;
    return true;
  };
  const faceTo = (x, y) => {
    let m = 1e18, bs = null;
    for (let i = 0; i < T.N; i += 2) {
      const s = T.samples[i], d = (s.x - x) * (s.x - x) + (s.y - y) * (s.y - y);
      if (d < m) { m = d; bs = s; }
    }
    const dx = bs.x - x, dy = bs.y - y;
    return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'px' : 'nx') : (dy > 0 ? 'pz' : 'nz');
  };
  const kind = def.decor;
  const attempts = 5200;
  for (let k = 0; k < attempts && items.length < 460; k++) {
    const x = R(b.minX - M, b.maxX + M), y = R(b.minY - M, b.maxY + M);
    if (kind === 'city') {
      const w = R(120, 300), d = R(120, 300), r = Math.hypot(w, d) / 2;
      if (!clear(x, y, r, 40)) continue;
      const near = minD(x, y) < half + 420;
      const hgt = near ? R(220, 620) : (rng() < 0.12 ? R(1100, 2100) : R(320, 1200));
      const it = { t: 'bld', x, y, w, d, hgt, r, pal: Math.floor(rng() * th.palette.length), ph: rng() * 6 };
      if (rng() < 0.55) {
        const face = faceTo(x, y);
        it.sign = {
          face, y: R(70, Math.min(hgt - 60, 520)), w: R(110, 200), h: R(50, 80),
          text: th.signs[Math.floor(rng() * th.signs.length)], ci: Math.floor(rng() * th.palette.length),
          vertical: rng() < 0.35
        };
      }
      items.push(it);
    } else if (kind === 'harbor') {
      const roll = rng();
      if (roll < 0.5) {
        const cols = 3 + Math.floor(rng() * 4), rows = 2 + Math.floor(rng() * 3), tiers = 1 + Math.floor(rng() * 3);
        const rot = rng() < 0.5 ? 0 : Math.PI / 2;
        const w = cols * 70, d = rows * 30, r = Math.hypot(w, d) / 2;
        if (!clear(x, y, r, 30)) continue;
        const cc = [];
        for (let i = 0; i < cols * rows * tiers; i++) cc.push(Math.floor(rng() * 7));
        items.push({ t: 'stack', x, y, cols, rows, tiers, rot, cc, r });
      } else if (roll < 0.62) {
        const r = 230;
        if (!clear(x, y, r, 60)) continue;
        items.push({ t: 'crane', x, y, rot: rng() < 0.5 ? 0 : Math.PI / 2, r });
      } else if (roll < 0.72) {
        const rr = R(80, 150);
        if (!clear(x, y, rr, 40)) continue;
        items.push({ t: 'tank', x, y, rad: rr, hgt: R(110, 240), r: rr });
      } else if (roll < 0.86) {
        const w = R(300, 520), d = R(160, 260), r = Math.hypot(w, d) / 2;
        if (!clear(x, y, r, 40)) continue;
        items.push({ t: 'ware', x, y, w, d, hgt: R(90, 150), r, ci: Math.floor(rng() * th.palette.length) });
      } else {
        const w = R(760, 980), d = R(170, 220), r = Math.hypot(w, d) / 2;
        if (!clear(x, y, r, 60)) continue;
        items.push({ t: 'ship', x, y, w, d, hgt: R(90, 130), r, rot: rng() < 0.5 ? 0 : Math.PI / 2, ci: Math.floor(rng() * th.palette.length) });
      }
    } else {
      const roll = rng();
      if (roll < 0.2) {
        const rad = R(80, 170);
        if (!clear(x, y, rad, 40)) continue;
        items.push({ t: 'reactor', x, y, rad, hgt: R(260, 640), ci: Math.floor(rng() * 2), r: rad });
      } else if (roll < 0.32) {
        const rad = R(110, 190);
        if (!clear(x, y, rad, 40)) continue;
        items.push({ t: 'tower', x, y, rad, hgt: R(380, 760), r: rad });
      } else if (roll < 0.52) {
        const rad = R(110, 300);
        if (!clear(x, y, rad, 20)) continue;
        items.push({ t: 'pool', x, y, rad, r: rad, ph: rng() * 6 });
      } else if (roll < 0.68) {
        const rad = R(40, 90);
        if (!clear(x, y, rad, 30)) continue;
        items.push({ t: 'crystal', x, y, rad, hgt: R(220, 520), ci: 2 + Math.floor(rng() * 2), r: rad, ang: rng() * 6 });
      } else if (roll < 0.78) {
        if (!clear(x, y, 60, 30)) continue;
        items.push({ t: 'barrels', x, y, r: 60, ang: rng() * 6 });
      } else if (roll < 0.88) {
        if (!clear(x, y, 40, 40)) continue;
        items.push({ t: 'stack', x, y, rad: 30, hgt: R(500, 900), r: 40, ph: rng() * 6 });
      } else {
        const len = R(300, 600), rot = rng() < 0.5 ? 0 : Math.PI / 2;
        const ex = Math.cos(rot) * len / 2, ey = Math.sin(rot) * len / 2;
        if (!clear(x, y, 30, 30) || !clear(x + ex, y + ey, 20, 30) || !clear(x - ex, y - ey, 20, 30)) continue;
        items.push({ t: 'pipe', x, y, len, rot, z: R(40, 120), r: len / 2 });
      }
    }
  }
  return items;
}
