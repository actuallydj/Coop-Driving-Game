'use strict';
/* Driver characters ("player skins"): stylised cyberpunk racers built from primitives, with an animatable rig.
   Used for the driver picker (portrait previews) and the winners' podium.
   Units match the race world (a car is ~50 long), so a driver is ~22 tall. The character faces +z.
   Rig sign convention: for side s (+1 = character's left = +x, -1 = right = -x), raising an arm sideways
   outward is shoulder.rotation.z = s * angle; swinging it forward is shoulder.rotation.x = -angle. */

const DRIVERS = [
  { id: 'ronin', name: 'Neon Ronin', suit: '#17161f', jacket: '#0d0d12', accent: '#ff2a4a', skin: '#c98e6b', hair: '#0a0a0c', hairStyle: 'topknot', face: 'visor', body: 'bomber', extras: ['katana', 'scarf'] },
  { id: 'netrunner', name: 'Netrunner', suit: '#2a0f4a', jacket: null, accent: '#00f0ff', skin: '#e8c4a8', hair: '#b04cff', hairStyle: 'bob', face: 'goggles', body: 'bodysuit', extras: ['cables'] },
  { id: 'chrome', name: 'Chrome Saint', suit: '#c9ced8', jacket: null, accent: '#7cfffb', skin: '#c9ced8', hair: null, hairStyle: 'none', head: 'chrome', face: 'slit', body: 'chrome', extras: ['halo'] },
  { id: 'voltage', name: 'Voltage', suit: '#1b1b24', jacket: '#ffd400', accent: '#39ff6a', skin: '#f0c8a8', hair: '#e8f4ff', hairStyle: 'undercut', face: 'eyes', body: 'bomber', extras: ['stripes'] },
  { id: 'corpo', name: 'Corpo Shark', suit: '#e9e6ef', jacket: '#e9e6ef', accent: '#ffc23a', skin: '#8a5a3c', hair: '#111111', hairStyle: 'slick', face: 'monocle', body: 'suit', extras: [] },
  { id: 'nomad', name: 'Dust Nomad', suit: '#3c3226', jacket: '#8a5a2c', accent: '#ff8a1a', skin: '#b07a50', hair: '#3a2a1a', hairStyle: 'slick', face: 'mask', body: 'coat', extras: ['goggles-up'] },
  { id: 'punk', name: 'Glitch Punk', suit: '#3a0d2a', jacket: '#101010', accent: '#ff2bd6', skin: '#f2d0b8', hair: '#ff2bd6', hairStyle: 'mohawk', face: 'tattoo', body: 'vest', extras: [] },
  { id: 'diva', name: 'Holo Diva', suit: '#1a0f30', jacket: '#7a4cff', accent: '#ff7ad9', skin: '#d9a07a', hair: '#ff8ad8', hairStyle: 'long', face: 'ledmask', body: 'coat', extras: [] },
  { id: 'merc', name: 'Iron Merc', suit: '#2c333b', jacket: '#4a5560', accent: '#ffae00', skin: '#a8724c', hair: null, hairStyle: 'none', head: 'helmet', face: 'none', body: 'armor', extras: ['antenna'] },
  { id: 'hdm', name: 'HdM Racer', suit: '#e51433', jacket: '#e51433', accent: '#ffffff', skin: '#e0b090', hair: null, hairStyle: 'none', head: 'helmet', face: 'none', body: 'racesuit', extras: [], special: true }
];

const Drivers = (function () {
  const T = THREE;
  const previewCache = {};
  let previewR = null;

  function std(c, rough, metal, extra) {
    return new T.MeshStandardMaterial(Object.assign({ color: new T.Color(c), roughness: rough == null ? 0.6 : rough, metalness: metal || 0 }, extra || {}));
  }
  function glowMat(c) { return new T.MeshBasicMaterial({ color: new T.Color(c) }); }
  function mesh(parent, geo, mat, x, y, z, sx, sy, sz, rx, ry, rz) {
    const m = new T.Mesh(geo, mat);
    m.position.set(x || 0, y || 0, z || 0);
    if (sx != null) m.scale.set(sx, sy == null ? sx : sy, sz == null ? sx : sz);
    if (rx || ry || rz) m.rotation.set(rx || 0, ry || 0, rz || 0);
    parent.add(m); return m;
  }
  const BOX = new T.BoxGeometry(1, 1, 1);
  const cyl = (rt, rb, h, seg, open) => new T.CylinderGeometry(rt, rb, h, seg || 12, 1, !!open);
  const sph = (r, ws, hs) => new T.SphereGeometry(r, ws || 16, hs || 12);
  const cap = (r, frac) => new T.SphereGeometry(r, 18, 10, 0, Math.PI * 2, 0, Math.PI * frac);

  function hdmTexture() {
    const c = document.createElement('canvas'); c.width = 128; c.height = 64;
    const g = c.getContext('2d');
    g.fillStyle = '#e51433'; g.fillRect(0, 0, 128, 64);
    g.fillStyle = '#fff'; g.font = '900 40px Orbitron, Arial Black, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('HdM', 64, 34);
    const t = new T.CanvasTexture(c); if (T.sRGBEncoding) t.encoding = T.sRGBEncoding; return t;
  }

  function build(d) {
    const g = new T.Group();
    const metalBody = d.body === 'chrome';
    const M = {
      suit: metalBody ? std(d.suit, 0.18, 1) : std(d.suit, d.body === 'racesuit' ? 0.45 : 0.62, 0.05),
      jacket: d.jacket ? std(d.jacket, d.body === 'bomber' ? 0.4 : 0.55, d.body === 'armor' ? 0.6 : 0.08) : null,
      skin: d.head === 'chrome' ? std(d.skin, 0.15, 1) : std(d.skin, 0.62, 0),
      hair: d.hair ? std(d.hair, 0.45, 0.05) : null,
      boot: std('#0c0b10', 0.4, 0.3),
      glove: std(metalBody ? d.suit : '#121118', 0.45, metalBody ? 1 : 0.1),
      accent: glowMat(d.accent),
      dark: std('#08070c', 0.2, 0.6)
    };
    const J = M.jacket || M.suit;
    const rig = { root: g };

    // ---- hips + legs ----
    const hips = new T.Group(); hips.position.y = 10.9; g.add(hips); rig.hips = hips;
    mesh(hips, cyl(1.95, 1.75, 2.3), M.suit, 0, 0.25, 0, 1, 1, 0.72);
    mesh(hips, BOX, M.dark, 0, 0.85, 0, 3.9, 0.45, 2.8);                 // belt
    mesh(hips, BOX, M.accent, 0, 0.85, 1.42, 1.0, 0.35, 0.05);           // buckle glow
    for (const s of [1, -1]) {
      const hip = new T.Group(); hip.position.set(s * 1.1, -0.4, 0); hips.add(hip);
      mesh(hip, cyl(0.98, 0.8, 5, 10), M.suit, 0, -2.5, 0);
      const knee = new T.Group(); knee.position.y = -5; hip.add(knee);
      mesh(knee, sph(0.82, 10, 8), M.suit, 0, 0, 0);
      mesh(knee, cyl(0.8, 0.62, 4.6, 10), M.suit, 0, -2.3, 0);
      mesh(knee, BOX, M.boot, 0, -4.85, 0.35, 1.55, 1.3, 2.7);
      mesh(knee, BOX, M.accent, 0, -5.45, 0.35, 1.6, 0.14, 2.75);
      if (d.body === 'armor' || d.body === 'racesuit') mesh(knee, BOX, d.body === 'armor' ? J : M.accent, 0, -0.2, 0.7, 1.1, 1.4, 0.4);
      if (s > 0) { rig.lHip = hip; rig.lKnee = knee; } else { rig.rHip = hip; rig.rKnee = knee; }
    }

    // ---- torso ----
    const spine = new T.Group(); spine.position.y = 0.9; hips.add(spine); rig.spine = spine;
    mesh(spine, cyl(2.3, 1.8, 6.2, 14), M.suit, 0, 3.1, 0, 1, 1, 0.64);
    const body = d.body;
    if (body === 'bomber' || body === 'coat' || body === 'suit' || body === 'armor' || body === 'racesuit') {
      mesh(spine, cyl(2.5, 2.05, 5.6, 14), J, 0, 3.4, 0, 1, 1, 0.7);
      if (body !== 'racesuit') mesh(spine, cyl(1.3, 1.6, 0.9, 12), J, 0, 6.35, -0.1, 1, 1, 0.85);   // collar
    }
    if (body === 'bomber') {
      mesh(spine, BOX, M.dark, 0, 3.4, 1.72, 0.18, 5.2, 0.1);              // zip
      mesh(spine, cyl(2.15, 2.15, 0.7, 14), M.suit, 0, 0.75, 0, 1, 1, 0.72); // ribbed hem
      if (d.extras.includes('stripes')) { mesh(spine, BOX, M.dark, 0, 4.6, 0, 5.12, 0.45, 3.6); }
      mesh(spine, BOX, M.accent, 1.1, 4.9, 1.66, 0.9, 0.28, 0.05);
    }
    if (body === 'suit') {
      mesh(spine, BOX, std('#1c1c22', 0.5, 0), 0, 4.6, 1.62, 1.1, 3.0, 0.1);   // shirt
      mesh(spine, BOX, M.accent, 0, 4.4, 1.7, 0.42, 2.8, 0.08);                 // gold tie
      mesh(spine, BOX, J, -0.9, 4.4, 1.72, 0.5, 3.4, 0.1, 0, 0, -0.35); mesh(spine, BOX, J, 0.9, 4.4, 1.72, 0.5, 3.4, 0.1, 0, 0, 0.35);
    }
    if (body === 'coat') {
      mesh(hips, cyl(2.15, 3.0, 7.2, 14, true), new T.MeshStandardMaterial({ color: J.color, roughness: 0.55, side: T.DoubleSide }), 0, -2.7, -0.15, 1, 1, 0.8);
      mesh(spine, BOX, M.accent, 0, 3.6, 1.8, 0.12, 5, 0.06);
    }
    if (body === 'vest') {
      mesh(spine, cyl(2.45, 2.0, 5.4, 14), J, 0, 3.6, 0, 1, 1, 0.7);
      for (const s of [1, -1]) for (let k = 0; k < 3; k++) mesh(spine, new T.ConeGeometry(0.28, 1.1, 6), M.boot, s * (2.3 - k * 0.35), 6.4 + (k === 1 ? 0.2 : 0), -0.2 + k * 0.4, 1, 1, 1, 0, 0, -s * 0.5);
      mesh(spine, BOX, M.accent, 0, 2.6, 1.72, 2.6, 0.22, 0.05);
    }
    if (body === 'bodysuit') {
      for (const s of [1, -1]) mesh(spine, BOX, M.accent, s * 1.25, 3.3, 1.32, 0.12, 5.2, 0.05, 0, 0, s * 0.1);
      mesh(spine, BOX, M.accent, 0, 5.2, 1.4, 2.2, 0.12, 0.05);
    }
    if (body === 'chrome') {
      mesh(spine, BOX, M.accent, 0, 4.2, 1.42, 0.7, 0.7, 0.06, 0, 0, Math.PI / 4);    // core light
      for (let k = 0; k < 4; k++) mesh(spine, BOX, M.dark, 0, 1.2 + k * 0.6, 1.2, 2.6 - k * 0.2, 0.12, 0.3);   // abdominal seams
    }
    if (body === 'armor') {
      mesh(spine, BOX, J, 0, 4.5, 1.25, 4.2, 3.2, 1.0);
      mesh(spine, BOX, M.accent, 0, 4.7, 1.78, 2.2, 0.3, 0.05);
      mesh(spine, BOX, M.dark, 0, 2.2, 1.2, 3.4, 1.4, 0.8);
    }
    if (body === 'racesuit') {
      for (const s of [1, -1]) mesh(spine, BOX, M.accent, s * 1.4, 3.4, 1.62, 0.35, 5.4, 0.08);
      const t = hdmTexture();
      mesh(spine, new T.PlaneGeometry(2.0, 1.0), new T.MeshBasicMaterial({ map: t }), 0, 4.8, 1.77);
      mesh(spine, cyl(1.2, 1.4, 0.8, 12), M.suit, 0, 6.3, 0, 1, 1, 0.85);
    }

    // ---- neck + head ----
    const neck = new T.Group(); neck.position.y = 6.3; spine.add(neck); rig.neck = neck;
    mesh(neck, cyl(0.66, 0.78, 1.2, 10), M.skin, 0, 0.45, 0);
    const head = new T.Group(); head.position.y = 1.0; neck.add(head); rig.head = head;
    const H = 1.6;                                                               // head centre height in head space
    if (d.head === 'helmet') {
      const shell = d.body === 'racesuit' ? M.suit : J;
      mesh(head, sph(2.05, 20, 14), shell, 0, H, -0.05, 1, 1.05, 1.08);
      mesh(head, new T.CylinderGeometry(2.08, 2.08, 1.3, 20, 1, true, -1.1, 2.2), std('#0a0a14', 0.05, 0.9, { side: T.DoubleSide }), 0, H + 0.1, 0, 1, 1, 1.09);
      mesh(head, BOX, M.accent, 0, H + 2.05, 0, 0.35, 0.2, 3.6);                // crest stripe
      mesh(head, BOX, M.accent, 0, H - 0.65, 2.05, 1.6, 0.12, 0.1);             // chin light
    } else {
      mesh(head, sph(1.7, 18, 14), M.skin, 0, H, 0, 0.92, 1.08, 1.0);
      mesh(head, sph(0.32, 8, 6), M.skin, 0, H - 0.1, 1.68, 1, 1, 0.8);         // nose
      for (const s of [1, -1]) mesh(head, sph(0.35, 8, 6), M.skin, s * 1.55, H, 0, 0.5, 1, 0.8);   // ears
      const face = d.face;
      if (face === 'eyes' || face === 'tattoo' || face === 'monocle' || face === 'ledmask') {
        for (const s of [1, -1]) mesh(head, BOX, std('#111', 0.3, 0), s * 0.55, H + 0.35, 1.5, 0.42, 0.22, 0.12);
        for (const s of [1, -1]) mesh(head, BOX, M.hair || M.dark, s * 0.55, H + 0.75, 1.48, 0.6, 0.14, 0.12, 0, 0, s * -0.12);   // brows
      }
      if (face === 'visor') mesh(head, new T.CylinderGeometry(1.62, 1.62, 0.55, 20, 1, true, -1.15, 2.3), new T.MeshBasicMaterial({ color: d.accent, side: T.DoubleSide }), 0, H + 0.35, 0.02);
      if (face === 'goggles' || d.extras.includes('goggles-up')) {
        const up = face !== 'goggles', y = H + (up ? 1.2 : 0.35), z = up ? 1.25 : 1.48;
        for (const s of [1, -1]) {
          mesh(head, cyl(0.48, 0.48, 0.45, 12), M.boot, s * 0.58, y, z, 1, 1, 1, Math.PI / 2 - (up ? 0.5 : 0), 0, 0);
          mesh(head, new T.CircleGeometry(0.38, 12), M.accent, s * 0.58, y + (up ? 0.12 : 0), z + 0.24, 1, 1, 1, up ? -0.5 : 0, 0, 0);
        }
        mesh(head, new T.TorusGeometry(1.62, 0.1, 6, 24), M.boot, 0, y, 0, 1, 1, 1, Math.PI / 2 - (up ? 0.5 : 0), 0, 0);
      }
      if (face === 'monocle') { mesh(head, new T.TorusGeometry(0.42, 0.07, 6, 16), std('#d4a640', 0.2, 1), -0.55, H + 0.35, 1.6); mesh(head, new T.CircleGeometry(0.36, 14), new T.MeshBasicMaterial({ color: d.accent, transparent: true, opacity: 0.55 }), -0.55, H + 0.35, 1.62); }
      if (face === 'mask') {
        mesh(head, BOX, M.boot, 0, H - 0.55, 1.2, 2.0, 1.3, 1.2);
        for (const s of [1, -1]) { mesh(head, cyl(0.42, 0.42, 0.7, 10), std('#3a3a40', 0.4, 0.6), s * 0.9, H - 0.75, 1.75, 1, 1, 1, Math.PI / 2 - 0.3, 0, s * 0.4); mesh(head, new T.CircleGeometry(0.3, 10), M.accent, s * 0.98, H - 0.87, 2.1, 1, 1, 1, -0.3, s * 0.4, 0); }
        for (const s of [1, -1]) mesh(head, BOX, M.accent, s * 0.55, H + 0.35, 1.52, 0.5, 0.2, 0.1);
      }
      if (face === 'ledmask') {
        mesh(head, new T.CylinderGeometry(1.66, 1.6, 1.0, 20, 1, true, -1.2, 2.4), M.boot, 0, H - 0.6, 0.02);
        for (let k = -3; k <= 3; k++) mesh(head, BOX, M.accent, k * 0.3, H - 0.55 + (Math.abs(k) % 2) * 0.12, 1.62 - Math.abs(k) * 0.05, 0.16, 0.16 + (3 - Math.abs(k)) * 0.06, 0.06);
      }
      if (face === 'tattoo') for (const s of [1, -1]) { mesh(head, BOX, glowMat('#00f0ff'), s * 0.95, H - 0.3, 1.32, 0.08, 0.9, 0.05, 0, s * 0.5, 0); mesh(head, BOX, glowMat('#00f0ff'), s * 0.85, H - 0.65, 1.38, 0.45, 0.08, 0.05, 0, s * 0.5, 0); }
      if (d.head === 'chrome') {
        mesh(head, new T.CylinderGeometry(1.6, 1.6, 0.3, 20, 1, true, -1.0, 2.0), M.accent, 0, H + 0.35, 0.02);
        mesh(head, BOX, M.dark, 0, H - 0.6, 1.52, 1.0, 0.1, 0.1);
      }
      // hair
      const hs = d.hairStyle, hm = M.hair;
      if (hs === 'topknot') { mesh(head, cap(1.78, 0.5), hm, 0, H + 0.05, -0.08, 0.95, 1.1, 1.02); mesh(head, sph(0.6, 10, 8), hm, 0, H + 2.0, -0.6); mesh(head, cyl(0.25, 0.25, 0.5, 8), M.accent, 0, H + 1.65, -0.45); }
      if (hs === 'bob' || hs === 'long') {
        mesh(head, cap(1.86, 0.55), hm, 0, H + 0.05, -0.05, 0.97, 1.1, 1.04);
        for (const s of [1, -1]) mesh(head, BOX, hm, s * 1.55, H - 0.35, -0.15, 0.55, hs === 'long' ? 3.6 : 2.4, 2.8);
        mesh(head, BOX, hm, 0, H - (hs === 'long' ? 1.3 : 0.35), -1.45, 3.4, hs === 'long' ? 4.4 : 2.4, 0.7);
        mesh(head, BOX, hm, 0, H + 1.05, 1.2, 2.6, 0.7, 0.8, -0.35, 0, 0);       // fringe
      }
      if (hs === 'undercut') { mesh(head, cap(1.8, 0.36), hm, 0, H + 0.2, -0.05, 0.95, 1.15, 1.02); mesh(head, BOX, hm, 0.2, H + 1.85, 0.6, 2.4, 0.9, 2.6, -0.3, 0, 0.12); }
      if (hs === 'slick') mesh(head, cap(1.8, 0.47), hm, 0, H + 0.05, -0.18, 0.96, 1.1, 1.06);
      if (hs === 'mohawk') for (let k = 0; k < 6; k++) { const a = -0.9 + k * 0.42; mesh(head, new T.ConeGeometry(0.36, 1.9 - Math.abs(k - 2.5) * 0.15, 6), hm, 0, H + Math.cos(a) * 1.75 + 0.6, Math.sin(a) * 1.75 - 0.1, 1, 1, 1, a * 0.9, 0, 0); }
    }
    if (d.extras.includes('halo')) mesh(head, new T.TorusGeometry(1.4, 0.09, 6, 30), M.accent, 0, H + 2.6, -0.3, 1, 1, 1, Math.PI / 2 - 0.25, 0, 0);
    if (d.extras.includes('antenna')) { mesh(head, cyl(0.06, 0.06, 2.6, 5), M.dark, 1.3, H + 2.3, -0.6, 1, 1, 1, 0, 0, -0.2); mesh(head, sph(0.18, 6, 5), M.accent, 1.55, H + 3.55, -0.6); }
    if (d.extras.includes('cables')) for (const s of [1, -1]) mesh(neck, cyl(0.12, 0.12, 3.2, 5), M.accent, s * 0.7, 1.4, -1.4, 1, 1, 1, 0.9, 0, s * 0.2);
    if (d.extras.includes('scarf')) { mesh(neck, new T.TorusGeometry(1.0, 0.42, 8, 16), std(d.accent, 0.7, 0), 0, 0.1, 0, 1, 1, 1, Math.PI / 2, 0, 0); mesh(neck, BOX, std(d.accent, 0.7, 0), 0.5, -1.6, -1.1, 0.8, 3.2, 0.2, 0.2, 0, -0.15); }
    if (d.extras.includes('katana')) {
      const k = new T.Group(); k.position.set(0, 3.5, -1.5); k.rotation.z = 0.75; spine.add(k);
      mesh(k, BOX, M.boot, 0, 0, 0, 0.4, 9, 0.35); mesh(k, BOX, M.accent, 0, -4.6, 0, 0.42, 0.15, 0.4); mesh(k, BOX, std('#333', 0.5, 0.2), 0, 5.4, 0, 0.32, 2.2, 0.3);
    }

    // ---- arms ----
    for (const s of [1, -1]) {
      const sh = new T.Group(); sh.position.set(s * 2.75, 5.6, 0); spine.add(sh);
      mesh(sh, sph(0.98, 12, 10), J, 0, 0, 0);
      if (body === 'armor' || body === 'vest') mesh(sh, sph(1.35, 12, 8, 0), body === 'armor' ? J : M.boot, s * 0.2, 0.35, 0, 1, 0.7, 1.1);
      const sleeve = (body === 'vest') ? M.skin : J;
      mesh(sh, cyl(0.74, 0.62, 3.8, 10), sleeve, 0, -1.9, 0);
      if (body === 'bodysuit' || body === 'racesuit') mesh(sh, BOX, M.accent, s * 0.66, -1.9, 0, 0.06, 3.4, 0.2);
      const el = new T.Group(); el.position.y = -3.8; sh.add(el);
      mesh(el, sph(0.64, 10, 8), sleeve, 0, 0, 0);
      mesh(el, cyl(0.64, 0.52, 3.5, 10), body === 'vest' ? M.skin : J, 0, -1.75, 0);
      mesh(el, cyl(0.58, 0.58, 0.35, 10), M.accent, 0, -3.25, 0);                // glowing cuff
      const hand = new T.Group(); hand.position.y = -3.7; el.add(hand);
      mesh(hand, sph(0.62, 10, 8), d.head === 'chrome' ? M.suit : M.glove, 0, -0.2, 0.05, 0.85, 1.25, 0.75);
      if (s > 0) { rig.lSh = sh; rig.lEl = el; rig.lHand = hand; } else { rig.rSh = sh; rig.rEl = el; rig.rHand = hand; }
    }

    g.traverse(o => { if (o.isMesh) { o.castShadow = false; } });
    g.userData.rig = rig;
    rest(rig);
    return g;
  }

  /* neutral standing pose */
  function rest(r) {
    r.hips.position.set(0, 10.9, 0); r.hips.rotation.set(0, 0, 0);
    r.spine.rotation.set(0, 0, 0); r.neck.rotation.set(0, 0, 0); r.head.rotation.set(0, 0, 0);
    r.lSh.rotation.set(0, 0, 0.1); r.rSh.rotation.set(0, 0, -0.1);
    r.lEl.rotation.set(-0.15, 0, 0); r.rEl.rotation.set(-0.15, 0, 0);
    r.lHip.rotation.set(0, 0, 0.03); r.rHip.rotation.set(0, 0, -0.03);
    r.lKnee.rotation.set(0, 0, 0); r.rKnee.rotation.set(0, 0, 0);
  }

  /* soft studio reflection map (neon softboxes) so chrome and gloss read well; cached per renderer */
  function envFor(renderer) {
    if (renderer.__drvEnv !== undefined) return renderer.__drvEnv;
    let tex = null;
    try {
      const es = new T.Scene();
      const geo = new T.SphereGeometry(100, 24, 12), cols = [], pos = geo.attributes.position, c = new T.Color();
      for (let i = 0; i < pos.count; i++) { const y = pos.getY(i) / 100; c.set(y > 0 ? 0x2a1450 : 0x06040c).lerp(new T.Color(0x120a24), 1 - Math.abs(y)); cols.push(c.r, c.g, c.b); }
      geo.setAttribute('color', new T.Float32BufferAttribute(cols, 3));
      es.add(new T.Mesh(geo, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide })));
      const box = (col, x, y, z, sx, sy, sz) => { const m = new T.Mesh(new T.BoxGeometry(sx, sy, sz), new T.MeshBasicMaterial({ color: col })); m.position.set(x, y, z); es.add(m); };
      box(0xffffff, 0, 80, 20, 60, 4, 40); box(0xff2bd6, -80, 20, 0, 4, 50, 60); box(0x00e5ff, 80, 25, -10, 4, 50, 60); box(0xffb070, 0, 10, 90, 70, 20, 4);
      const pm = new T.PMREMGenerator(renderer);
      tex = pm.fromScene(es, 0.04).texture; pm.dispose();
    } catch (e) { tex = null; }
    renderer.__drvEnv = tex;
    return tex;
  }

  /* portrait image for the picker - data URL or null */
  function preview(d) {
    if (previewCache[d.id]) return previewCache[d.id];
    try {
      if (!previewR) {
        previewR = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
        previewR.setSize(200, 220, false);
        previewR.setClearColor(0x000000, 0);
        if (T.sRGBEncoding) previewR.outputEncoding = T.sRGBEncoding;
        previewR.toneMapping = T.ACESFilmicToneMapping;
      }
      const sc = new T.Scene();
      sc.add(new T.HemisphereLight(0xcfc0ff, 0x201030, 1.0));
      const l1 = new T.DirectionalLight(0xff2bd6, 1.1); l1.position.set(-30, 10, 20); sc.add(l1);
      const l2 = new T.DirectionalLight(0x00e5ff, 1.2); l2.position.set(30, 15, -10); sc.add(l2);
      const l3 = new T.DirectionalLight(0xffffff, 0.9); l3.position.set(8, 25, 30); sc.add(l3);
      const e = envFor(previewR); if (e) sc.environment = e;
      const ch = build(d);
      const r = ch.userData.rig;
      r.rSh.rotation.z = -0.25; r.lSh.rotation.set(-0.2, 0, 0.35); r.lEl.rotation.x = -1.3; r.head.rotation.set(-0.05, 0.25, 0); r.spine.rotation.y = -0.2;
      ch.rotation.y = 0.35;
      sc.add(ch);
      const cam = new T.PerspectiveCamera(30, 200 / 220, 1, 400);
      cam.position.set(6, 21, 27); cam.lookAt(0, 17.2, 0);
      previewR.render(sc, cam);
      const url = previewR.domElement.toDataURL('image/png');
      previewCache[d.id] = url;
      return url;
    } catch (e) { return null; }
  }
  function clearCache() { for (const k in previewCache) delete previewCache[k]; }

  return { build, rest, preview, clearCache, envFor };
})();
