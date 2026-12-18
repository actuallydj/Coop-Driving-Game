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

/* Point-in-polygon for water areas */
function inPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1], xj = poly[j][0], yj = poly[j][1];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function distToPoly(x, y, poly) {
  let m = 1e18;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const ax = poly[j][0], ay = poly[j][1], bx = poly[i][0], by = poly[i][1];
    const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    m = Math.min(m, Math.hypot(x - ax - dx * t, y - ay - dy * t));
  }
  return m;
}

/* The three circuits were designed as closed polygons with filleted corners and validated offline:
   no flat self-overlaps, >= 87 units clearance at every crossing, max grade ~11 %, min corner radius >= 120. */
const TRACKS = [
  {
    id: 'kabuki', name: 'Kabuki Nights', stars: 2, decor: 'city', width: 150,
    desc: 'Watson after midnight. A neon viaduct flies over the start straight and the market loop, a megablock tunnel, two canal bridges and a bay interchange.',
    theme: {
      sky1: '#0b0220', sky2: '#3d0b5e', sky3: '#ff2a6d', fog: '#2a0b4a', neon: '#ff2a6d', neon2: '#05d9e8', asphalt: '#17151f',
      accent: '#fcee09', ground: '#0a0814', grid: '#7a3cff', hazard: '#fcee09', rain: '#cfe8ff',
      water: '#031722', waterGlow: '#05d9e8',
      palette: ['#ff2a6d', '#05d9e8', '#fcee09', '#ff6a30', '#b24dff'],
      signs: ['NOODLE BAR', 'CYBERDOC', 'NEO BANK', 'BRAINDANCE', 'VOID TV', 'CHROME & CO', 'ネオン', 'サイバー', '歌舞伎', 'RIPPERDOC'],
      holo: 'koi'
    },
    pts: [[-764,0,0],[-520,0,0],[-275,0,0],[-35,0,0],[205,0,0],[445,0,0],[685,0,0],[912,-76,0],[1132,-30,0],[1360,0,0],[1529,150,0],[1530,381,1],[1529,625,17],[1368,765,33],[1125,765,49],[878,765,64],[630,759,77],[510,583,85],[510,334,93],[510,87,95],[510,-153,95],[510,-394,95],[510,-636,95],[510,-883,85],[505,-1130,68],[344,-1274,47],[106,-1275,24],[-128,-1275,15],[-329,-1165,8],[-340,-935,1],[-340,-698,0],[-216,-511,0],[27,-510,0],[269,-510,0],[511,-510,0],[753,-510,0],[995,-521,0],[1105,-721,0],[1105,-964,0],[1105,-1208,0],[1105,-1451,0],[1104,-1695,0],[950,-1866,0],[709,-1870,0],[469,-1870,0],[228,-1870,0],[-12,-1870,0],[-253,-1870,0],[-493,-1870,0],[-733,-1870,0],[-974,-1870,0],[-1214,-1870,0],[-1449,-1833,0],[-1530,-1614,0],[-1530,-1372,0],[-1499,-1138,0],[-1437,-921,0],[-1530,-714,0],[-1530,-465,0],[-1530,-216,0],[-1414,-17,0],[-1172,0,0],[-927,0,0]],
    water: [[[-1062,-2805],[-808,-2805],[-808,1615],[-1062,1615]],[[212,357],[1105,323],[2040,382],[2252,1020],[1870,1615],[425,1658],[85,1020]]],
    tunnels: [{"a":0.6873,"b":0.7357}]
  },
  {
    id: 'pacifica', name: 'Pacifica Bay', stars: 2, decor: 'harbor', width: 170,
    desc: 'Sunset over the bay. Corkscrew up the spiral ramp, soar across the cable-stayed sea bridge, then thread the container yard and the cargo tunnel.',
    theme: {
      sky1: '#0a0c2a', sky2: '#4a1850', sky3: '#ff8a3a', fog: '#2a1636', neon: '#00e5ff', neon2: '#ff7a1a', asphalt: '#121a26',
      accent: '#ffffff', ground: '#080f1a', grid: '#2b7bff', hazard: '#ffb000', rain: '#bfe8ff',
      water: '#04162c', waterGlow: '#ff7a1a',
      palette: ['#00e5ff', '#ff7a1a', '#2b7bff', '#ff2bd6'],
      signs: ['PORT 07', 'CARGO ONLY', 'TIDE CORP', 'DOCK 12', 'SHIPYARD', 'HARBOR CTRL', '港', 'ミナト', 'MILITECH', 'NO DIVING'],
      holo: 'ring'
    },
    pts: [[-1084,0,0],[-840,0,0],[-596,0,0],[-352,0,0],[-108,0,0],[136,0,0],[381,0,0],[606,-56,0],[648,-288,12],[606,-520,34],[378,-576,52],[150,-520,70],[108,-285,89],[108,-38,100],[108,207,108],[108,451,116],[108,697,127],[108,942,134],[108,1184,130],[108,1424,110],[108,1667,88],[108,1916,68],[214,2105,50],[456,2124,27],[698,2124,7],[940,2124,0],[1174,2089,0],[1231,1859,0],[1422,1764,0],[1666,1752,0],[1764,1545,0],[1764,1304,0],[1764,1063,0],[1764,822,0],[1764,580,0],[1764,339,0],[1764,98,0],[1764,-143,0],[1764,-385,0],[1764,-626,0],[1764,-867,0],[1652,-1069,0],[1410,-1080,0],[1169,-1080,0],[928,-1080,0],[687,-1080,0],[445,-1080,0],[204,-1080,0],[-37,-1080,0],[-278,-1080,0],[-520,-1080,0],[-761,-1080,0],[-1001,-1059,0],[-1080,-837,0],[-1086,-607,0],[-1286,-504,0],[-1532,-503,0],[-1656,-317,0],[-1637,-89,0],[-1429,0,0]],
    water: [[[-2088,324],[936,302],[1440,504],[1476,1512],[792,1692],[-432,1800],[-2088,1872]]],
    tunnels: [{"a":0.5278,"b":0.5779}]
  },
  {
    id: 'badlands', name: 'Badlands Refinery', stars: 3, decor: 'toxic', width: 145,
    desc: 'A knotted desert highway. Three flyovers, so you dive under the road you just flew over. Dam bridges across an acid lake and a canyon tunnel.',
    theme: {
      sky1: '#10061a', sky2: '#4a1f2a', sky3: '#ff8a3a', fog: '#3a1a22', neon: '#7cff3a', neon2: '#ff6a00', asphalt: '#19131a',
      accent: '#b24dff', ground: '#120b0c', grid: '#5b2f50', hazard: '#ff6a00', rain: '#ffd8b0',
      water: '#0b2a08', waterGlow: '#7cff3a',
      palette: ['#7cff3a', '#ff6a00', '#b24dff', '#00e5ff'],
      signs: ['DANGER', 'REACTOR 3', 'NO ENTRY', 'BIOHAZARD', 'CLEANUP', 'MELTDOWN', '危険', '立入禁止', 'BIOTECHNICA', 'PETROCHEM'],
      holo: 'warning'
    },
    pts: [[-466,388,31],[-585,177,58],[-679,-44,80],[-747,-272,88],[-786,-500,88],[-794,-736,88],[-728,-965,85],[-800,-1194,81],[-697,-1381,74],[-514,-1524,66],[-351,-1691,57],[-137,-1784,47],[97,-1792,38],[315,-1714,28],[495,-1569,20],[632,-1381,12],[724,-1169,6],[778,-938,2],[796,-699,0],[781,-462,0],[737,-234,0],[666,-7,9],[567,213,32],[444,422,58],[299,614,80],[135,785,88],[-44,933,88],[-249,1048,88],[-450,1150,85],[-625,1293,81],[-854,1224,74],[-1087,1219,66],[-1307,1140,56],[-1490,996,47],[-1607,794,37],[-1641,564,28],[-1600,335,19],[-1499,123,11],[-1357,-62,5],[-1180,-222,1],[-979,-354,0],[-763,-457,0],[-541,-530,0],[-308,-578,11],[-67,-599,35],[175,-593,62],[413,-560,82],[642,-500,88],[853,-408,88],[1064,-305,88],[1284,-256,85],[1350,-26,80],[1507,142,73],[1606,353,65],[1641,582,56],[1601,810,46],[1479,1009,36],[1292,1149,27],[1069,1222,18],[833,1236,11],[600,1200,5],[372,1122,1],[158,1010,0],[-37,871,0],[-210,712,1],[-366,531,14]],
    water: [[[-700,-300],[100,-700],[900,-300],[1000,500],[300,900],[-600,600]]],
    tunnels: [{"a":0.8137,"b":0.8655}]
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
  track.water = def.water || [];
  const wet = (x, y) => track.water.some(w => inPoly(x, y, w));
  samples.forEach(s => {
    s.tunnel = false;
    s.water = wet(s.x, s.y) || wet(s.x + s.nx * def.width * 0.6, s.y + s.ny * def.width * 0.6) || wet(s.x - s.nx * def.width * 0.6, s.y - s.ny * def.width * 0.6);
  });
  track.tunnels = (def.tunnels || []).map(t => ({ a: idxOfU(t.a), b: idxOfU(t.b) }));
  track.tunnels.forEach(t => { for (let i = t.a; i !== (t.b + 1) % N; i = (i + 1) % N) samples[i].tunnel = true; });
  // 'covered' = something above the road (tunnel roof or a flyover): used for echo/reverb and decor
  for (let i = 0; i < N; i++) {
    const s = samples[i]; s.covered = s.tunnel;
    if (s.covered) continue;
    for (let j = 0; j < N; j += 2) {
      const dj = Math.min(Math.abs(j - i), N - Math.abs(j - i));
      if (dj > 25 && samples[j].h > s.h + 40 && Math.hypot(samples[j].x - s.x, samples[j].y - s.y) < def.width / 2 + WALL + 25) { s.covered = true; break; }
    }
  }
  const straight = (i, w, lim) => { for (let d = -w; d <= w; d++) if (Math.abs(samples[(i + d + N) % N].curv) > lim) return false; return true; };
  const pick = (count, start, gap, pred) => {
    const out = [];
    for (let k = Math.floor(N * start); k < N + Math.floor(N * start) && out.length < count; k++) {
      const i = k % N;
      if (!pred(i)) continue;
      if (out.some(j => { const d = Math.abs(j - i); return Math.min(d, N - d) < N * gap; })) continue;
      out.push(i);
    }
    return out;
  };
  const offs = [0, 0.3, -0.3, 0.15, -0.15];
  track.boosts = def.boosts ? def.boosts.map(b => ({ idx: idxOfU(b.u), off: b.off * def.width / 2 }))
    : pick(4, 0.06, 0.18, i => straight(i, 6, 0.2) && !samples[i].tunnel).map((idx, k) => ({ idx, off: offs[k % offs.length] * def.width / 2 }));
  track.gantryIdx = pick(7, 0.12, 0.09, i => straight(i, 3, 0.3) && samples[i].h < 8 && !samples[i].tunnel && !samples[i].water);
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
  const W = T.water;
  const wetD = (x, y) => { let m = 1e18; for (const w of W) { if (inPoly(x, y, w)) return -1; m = Math.min(m, distToPoly(x, y, w)); } return m; };
  const clear = (x, y, r, gap, inWater) => {
    const wd = wetD(x, y);
    if (inWater ? !(wd < 0 && W.some(w => distToPoly(x, y, w) > r + 20)) : (wd < 0 || wd < r + 10)) return false;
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
  const attempts = 7000;
  for (let k = 0; k < attempts && items.length < 480; k++) {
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
      const roll = W.length && wetD(x, y) < 0 ? 0.95 : rng() * 0.86;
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
        const w = R(620, 900), d = R(150, 210), r = Math.hypot(w, d) / 2;
        if (!clear(x, y, r, 80, true)) continue;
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
