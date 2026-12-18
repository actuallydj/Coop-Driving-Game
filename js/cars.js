'use strict';
/* Car definitions + procedural HD 2D top-down car art (no image files needed). */

const CAR_TYPES = [
  {
    id: 'hyper', name: 'Hypercar', tag: 'Insane top speed. Nervous in tight corners.',
    maxSpeed: 650, accel: 300, turn: 2.2, grip: 5.0, brake: 720, mass: 1.0, offroad: 0.35,
    radius: 15, len: 50, wid: 21,
    ui: { 'Top speed': 5, 'Acceleration': 3, 'Handling': 3, 'Weight': 2, 'Off-road': 1 }
  },
  {
    id: 'sports', name: 'Sports Car', tag: 'Explosive acceleration out of every corner.',
    maxSpeed: 560, accel: 560, turn: 2.5, grip: 6.2, brake: 760, mass: 1.0, offroad: 0.45,
    radius: 14, len: 46, wid: 20,
    ui: { 'Top speed': 4, 'Acceleration': 5, 'Handling': 4, 'Weight': 2, 'Off-road': 2 }
  },
  {
    id: 'suv', name: 'SUV', tag: 'Tough all-rounder. Barely slows down off-road.',
    maxSpeed: 500, accel: 380, turn: 2.4, grip: 7.5, brake: 700, mass: 1.7, offroad: 0.9,
    radius: 16, len: 48, wid: 25,
    ui: { 'Top speed': 3, 'Acceleration': 3, 'Handling': 3, 'Weight': 4, 'Off-road': 5 }
  },
  {
    id: 'bike', name: 'Motorbike', tag: 'Slices through corners like nothing else.',
    maxSpeed: 490, accel: 430, turn: 3.5, grip: 10, brake: 650, mass: 0.5, offroad: 0.5,
    radius: 9, len: 36, wid: 10,
    ui: { 'Top speed': 3, 'Acceleration': 4, 'Handling': 5, 'Weight': 1, 'Off-road': 2 }
  },
  {
    id: 'truck', name: 'Truck', tag: 'Slow to start, but bulldozes the competition.',
    maxSpeed: 475, accel: 285, turn: 2.05, grip: 6, brake: 640, mass: 3.2, offroad: 0.8,
    radius: 21, len: 66, wid: 28,
    ui: { 'Top speed': 2, 'Acceleration': 1, 'Handling': 1, 'Weight': 5, 'Off-road': 4 }
  }
];


/* ---------- skins: 3 colourways + 1 HdM Stuttgart skin per vehicle ----------
   HdM colours: crimson red, white and near-black (values from the public brand colour listing, not official artwork). */
const HDM_SKIN = { id: 'hdm', name: 'HdM Stuttgart', body: '#e51433', accent: '#ffffff', hud: '#ff3050', pat: 'hdm', special: true };
const SKINS = {
  hyper: [
    { id: 'neon', name: 'Magenta Phantom', body: '#ff2bd6', accent: '#00e5ff', hud: '#ff2bd6', pat: 'none' },
    { id: 'void', name: 'Void Black', body: '#14141f', accent: '#00e5ff', hud: '#00e5ff', pat: 'bars' },
    { id: 'solar', name: 'Solar Flare', body: '#fcee09', accent: '#ff003c', hud: '#fcee09', pat: 'stripes' },
    HDM_SKIN
  ],
  sports: [
    { id: 'cyan', name: 'Cyber Cyan', body: '#00c8e8', accent: '#ff2bd6', hud: '#00e5ff', pat: 'none' },
    { id: 'chrome', name: 'Midnight Chrome', body: '#2a2f48', accent: '#7cff3a', hud: '#7cff3a', pat: 'bars' },
    { id: 'inferno', name: 'Inferno', body: '#ff6a00', accent: '#fcee09', hud: '#ff8a20', pat: 'stripes' },
    HDM_SKIN
  ],
  suv: [
    { id: 'toxic', name: 'Toxic Green', body: '#5fd62a', accent: '#b24dff', hud: '#7cff3a', pat: 'none' },
    { id: 'gunmetal', name: 'Gunmetal', body: '#3a3f52', accent: '#ff6a00', hud: '#ff8a20', pat: 'bars' },
    { id: 'riot', name: 'Riot Red', body: '#ff003c', accent: '#fcee09', hud: '#ff3a60', pat: 'stripes' },
    HDM_SKIN
  ],
  bike: [
    { id: 'violet', name: 'Violet Fang', body: '#a23dff', accent: '#00e5ff', hud: '#b24dff', pat: 'none' },
    { id: 'blackout', name: 'Blackout', body: '#101018', accent: '#ff2bd6', hud: '#ff2bd6', pat: 'stripes' },
    { id: 'hazard', name: 'Hazard', body: '#fcee09', accent: '#10101a', hud: '#fcee09', pat: 'bars' },
    HDM_SKIN
  ],
  truck: [
    { id: 'steel', name: 'Steel Mill', body: '#4a5675', accent: '#00e5ff', hud: '#00e5ff', pat: 'none' },
    { id: 'rust', name: 'Rust Hauler', body: '#a8441c', accent: '#fcee09', hud: '#ff8a20', pat: 'stripes' },
    { id: 'freight', name: 'Neon Freight', body: '#d41fb2', accent: '#fcee09', hud: '#ff2bd6', pat: 'bars' },
    HDM_SKIN
  ]
};

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const t = amt < 0 ? 0 : 255, p = Math.abs(amt);
  r = Math.round(r + (t - r) * p); g = Math.round(g + (t - g) * p); b = Math.round(b + (t - b) * p);
  return `rgb(${r},${g},${b})`;
}

function rr(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function wheelsAt(c, pts, w, h, steer) {
  c.fillStyle = '#06060b';
  for (const p of pts) {
    c.save(); c.translate(p[0], p[1]);
    if (p[0] > 8) c.rotate((steer || 0) * 0.45);
    rr(c, -w / 2, -h / 2, w, h, 1.5); c.fill();
    c.fillStyle = '#2a2d3c'; c.fillRect(-w / 2 + 1.5, -0.4, w - 3, 0.8); c.fillStyle = '#06060b';
    c.restore();
  }
}
function mirrors(c, x, y, col) {
  c.fillStyle = shade(col, -0.35);
  c.fillRect(x, -y - 1.5, 3, 3); c.fillRect(x, y - 1.5, 3, 3);
}
function exhausts(c, x, y, col) {
  c.fillStyle = '#15151d'; c.strokeStyle = col; c.lineWidth = 0.7;
  for (const sy of [-y, y]) { c.beginPath(); c.arc(x, sy, 2, 0, 7); c.fill(); c.stroke(); }
}

function bodyGrad(c, col, y0, y1) {
  const g = c.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, shade(col, -0.5));
  g.addColorStop(0.5, shade(col, 0.1));
  g.addColorStop(1, shade(col, -0.5));
  return g;
}

function glass(c, x, y, w, h, r) {
  const g = c.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, '#0b2a44'); g.addColorStop(1, '#03101c');
  c.fillStyle = g; rr(c, x, y, w, h, r); c.fill();
  c.strokeStyle = 'rgba(120,230,255,.55)'; c.lineWidth = 0.7; c.stroke();
}

function carLights(c, t, o, hx, hy, tx, ty) {
  c.fillStyle = '#fffbd0';
  c.fillRect(hx - 1, -hy - 2, 3, 4); c.fillRect(hx - 1, hy - 2, 3, 4);
  c.fillStyle = o.braking ? '#ff6070' : '#c0102a';
  c.fillRect(tx - 1, -ty - 2, 2.5, 4); c.fillRect(tx - 1, ty - 2, 2.5, 4);
  if (o.braking) {
    c.globalAlpha = 0.45; c.fillStyle = '#ff1030';
    c.beginPath(); c.arc(tx - 2, -ty, 6, 0, 7); c.arc(tx - 2, ty, 6, 0, 7); c.fill();
    c.globalAlpha = 1;
  }
}

const CAR_DRAW = {
  hyper(c, col, o, t) {
    wheelsAt(c, [[-15, -11.5], [-15, 11.5], [14, -11], [14, 11]], 10, 4, o.steer);
    const top = [[25, 0], [19, -4.5], [9, -9], [-6, -10.5], [-18, -10], [-24, -7.5]];
    c.beginPath();
    top.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]));
    for (let i = top.length - 1; i >= 0; i--) c.lineTo(top[i][0], -top[i][1]);
    c.closePath();
    c.fillStyle = bodyGrad(c, col, -10.5, 10.5); c.fill();
    c.strokeStyle = shade(col, 0.45); c.lineWidth = 0.9; c.stroke();
    c.fillStyle = 'rgba(255,255,255,.5)'; c.fillRect(-24, -1, 49, 2);
    c.fillStyle = '#050509'; c.fillRect(-4, -9.5, 7, 2.2); c.fillRect(-4, 7.3, 7, 2.2);
    glass(c, -11, -5, 19, 10, 4);
    c.fillStyle = '#07070d'; rr(c, -29, -11.5, 6.5, 23, 1.5); c.fill();
    c.strokeStyle = col; c.lineWidth = 1; c.stroke();
    mirrors(c, 3, 11, col); exhausts(c, -24, 3.5, col);
    c.strokeStyle = 'rgba(0,0,0,.4)'; c.lineWidth = 0.6; c.beginPath(); c.moveTo(10, -7); c.lineTo(10, 7); c.moveTo(-14, -8); c.lineTo(-14, 8); c.stroke();
    carLights(c, t, o, 22, 4.5, -23, 7);
  },
  sports(c, col, o, t) {
    wheelsAt(c, [[-14, -10.5], [-14, 10.5], [14, -10.5], [14, 10.5]], 9, 4, o.steer);
    rr(c, -23, -9.5, 46, 19, 8);
    c.fillStyle = bodyGrad(c, col, -9.5, 9.5); c.fill();
    c.strokeStyle = shade(col, 0.45); c.lineWidth = 0.9; c.stroke();
    c.fillStyle = 'rgba(255,255,255,.35)'; c.fillRect(-23, -1.2, 46, 2.4);
    glass(c, -9, -6.5, 17, 13, 4.5);
    c.fillStyle = '#07070d'; rr(c, -25, -9, 3.5, 18, 1); c.fill();
    c.strokeStyle = col; c.lineWidth = 0.9; c.stroke();
    c.strokeStyle = 'rgba(0,0,0,.45)'; c.lineWidth = 0.8;
    c.beginPath(); c.moveTo(11, -6); c.lineTo(20, -4); c.moveTo(11, 6); c.lineTo(20, 4); c.stroke();
    mirrors(c, 6, 10.5, col); exhausts(c, -23, 5, col);
    c.strokeStyle = 'rgba(255,255,255,.22)'; c.lineWidth = 0.8; c.beginPath(); c.moveTo(-20, -8); c.lineTo(18, -7.5); c.stroke();
    carLights(c, t, o, 20, 6, -22, 6.5);
  },
  suv(c, col, o, t) {
    wheelsAt(c, [[-15, -12.5], [-15, 12.5], [15, -12.5], [15, 12.5]], 11, 5, o.steer);
    rr(c, -24, -12, 48, 24, 5);
    c.fillStyle = bodyGrad(c, col, -12, 12); c.fill();
    c.strokeStyle = shade(col, 0.45); c.lineWidth = 0.9; c.stroke();
    glass(c, -12, -8.5, 23, 17, 3);
    c.strokeStyle = '#111'; c.lineWidth = 1.4;
    c.beginPath(); c.moveTo(-9, -6); c.lineTo(8, -6); c.moveTo(-9, 6); c.lineTo(8, 6); c.stroke();
    c.fillStyle = '#e8fbff'; c.fillRect(21, -10, 2.5, 20);       // light bar
    c.fillStyle = 'rgba(255,255,255,.3)'; c.fillRect(14, -11, 6, 22);
    mirrors(c, 11, 13.5, col); exhausts(c, -24, 7, col);
    c.strokeStyle = 'rgba(0,0,0,.4)'; c.lineWidth = 0.6; c.beginPath(); c.moveTo(-14, -11.5); c.lineTo(-14, 11.5); c.moveTo(0, -11.5); c.lineTo(0, 11.5); c.stroke();
    carLights(c, t, o, 22, 9, -23, 9.5);
  },
  bike(c, col, o, t) {
    c.fillStyle = '#05050a';
    rr(c, 10, -2.2, 10, 4.4, 2); c.fill();           // front wheel
    rr(c, -19, -2.8, 11, 5.6, 2); c.fill();          // rear wheel
    c.strokeStyle = col; c.lineWidth = 2.6; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-15, 0); c.lineTo(15, 0); c.stroke();
    c.fillStyle = bodyGrad(c, col, -4, 4);
    c.beginPath(); c.ellipse(4, 0, 9, 4, 0, 0, 7); c.fill();       // tank
    c.strokeStyle = '#d0d4e0'; c.lineWidth = 1.5;                   // handlebar
    c.beginPath(); c.moveTo(8, -6.5); c.lineTo(9.5, 0); c.lineTo(8, 6.5); c.stroke();
    c.fillStyle = '#10121c';                                        // rider
    c.beginPath(); c.ellipse(-4, 0, 4.5, 7, 0, 0, 7); c.fill();
    c.strokeStyle = col; c.lineWidth = 0.8; c.stroke();
    c.fillStyle = '#e8f6ff';
    c.beginPath(); c.arc(-0.5, 0, 3.6, 0, 7); c.fill();             // helmet
    c.fillStyle = col; c.fillRect(-2.5, -0.8, 5, 1.6);
    c.fillStyle = '#fffbd0'; c.fillRect(19, -1.5, 2.5, 3);
    c.fillStyle = o.braking ? '#ff6070' : '#c0102a'; c.fillRect(-19.5, -1.5, 2, 3);
  },
  truck(c, col, o, t) {
    wheelsAt(c, [[-24, -14.5], [-24, 14.5], [-12, -14.5], [-12, 14.5], [20, -14], [20, 14]], 11, 5, o.steer);
    // cargo container
    rr(c, -33, -13.5, 40, 27, 2.5);
    c.fillStyle = '#1a1c2c'; c.fill();
    c.strokeStyle = col; c.lineWidth = 1.2; c.stroke();
    c.strokeStyle = 'rgba(255,255,255,.18)'; c.lineWidth = 0.8;
    for (let x = -28; x < 6; x += 5) { c.beginPath(); c.moveTo(x, -12); c.lineTo(x, 12); c.stroke(); }
    c.fillStyle = col; c.globalAlpha = 0.5; c.fillRect(-33, -2, 40, 4); c.globalAlpha = 1;
    // cab
    rr(c, 8, -12.5, 25, 25, 5);
    c.fillStyle = bodyGrad(c, col, -12.5, 12.5); c.fill();
    c.strokeStyle = shade(col, 0.45); c.lineWidth = 0.9; c.stroke();
    glass(c, 20, -9.5, 9, 19, 2.5);
    c.fillStyle = '#0a0a12'; c.fillRect(30, -8, 3, 16);             // grille
    mirrors(c, 27, 14.5, col);
    c.fillStyle = '#15151d'; c.strokeStyle = col; c.lineWidth = 0.7;
    for (const sy of [-9, 9]) { c.beginPath(); c.arc(10, sy, 2.2, 0, 7); c.fill(); c.stroke(); }
    carLights(c, t, o, 31, 10, -33, 10);
  }
};

/* Draw a car centered on the origin, facing +x. */
function drawCar(c, t, color, o) {
  o = o || {};
  c.save();
  // neon underglow
  c.save();
  c.scale(1, (t.wid * 1.5) / (t.len * 1.25));
  const g = c.createRadialGradient(0, 0, 2, 0, 0, t.len * 0.75);
  g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
  c.globalAlpha = o.boost ? 0.85 : 0.5; c.fillStyle = g;
  c.beginPath(); c.arc(0, 0, t.len * 0.75, 0, 7); c.fill();
  c.restore();
  // headlight beam
  if (o.beam) {
    const hx = t.len / 2 - 2;
    const bg = c.createLinearGradient(hx, 0, hx + 150, 0);
    bg.addColorStop(0, 'rgba(255,250,200,.28)'); bg.addColorStop(1, 'rgba(255,250,200,0)');
    c.fillStyle = bg;
    c.beginPath(); c.moveTo(hx, -t.wid * 0.3); c.lineTo(hx + 150, -t.wid * 1.6);
    c.lineTo(hx + 150, t.wid * 1.6); c.lineTo(hx, t.wid * 0.3); c.fill();
  }
  // boost flame
  if (o.boost) {
    const fl = 14 + Math.random() * 12, bx = -t.len / 2;
    const fg = c.createLinearGradient(bx, 0, bx - fl, 0);
    fg.addColorStop(0, 'rgba(255,255,255,.95)'); fg.addColorStop(0.4, color); fg.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = fg;
    c.beginPath(); c.moveTo(bx, -t.wid * 0.25); c.lineTo(bx - fl, 0); c.lineTo(bx, t.wid * 0.25); c.fill();
  }
  c.globalAlpha = 1;
  CAR_DRAW[t.id](c, color, o, t);
  c.restore();
}
