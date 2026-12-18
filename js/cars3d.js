'use strict';
/* 3D car models (built from primitives, Edgerunners-style: angular bodies, neon outlines, glowing lights). */

const Cars3D = (function () {
  const T = THREE;
  const BOX = new T.BoxGeometry(1, 1, 1);
  let glowTex = null, shadowTex = null, previewR = null;
  const previewCache = {};

  function ctex(w, h, fn) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    fn(c.getContext('2d'), w, h);
    const t = new T.CanvasTexture(c);
    if (T.sRGBEncoding) t.encoding = T.sRGBEncoding;
    return t;
  }
  function glowTexture() {
    return glowTex || (glowTex = ctex(128, 128, (g, w, h) => {
      const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,.35)'); r.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = r; g.fillRect(0, 0, w, h);
    }));
  }
  function shadowTexture() {
    return shadowTex || (shadowTex = ctex(128, 128, (g, w, h) => {
      const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      r.addColorStop(0, 'rgba(0,0,0,.75)'); r.addColorStop(0.6, 'rgba(0,0,0,.35)'); r.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = r; g.fillRect(0, 0, w, h);
    }));
  }

  function part(g, geo, mat, x, y, z, sx, sy, sz, rx, ry, rz) {
    const m = new T.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (sx != null) m.scale.set(sx, sy, sz);
    if (rx || ry || rz) m.rotation.set(rx || 0, ry || 0, rz || 0);
    g.add(m);
    return m;
  }
  const box = (g, mat, x, y, z, sx, sy, sz, rx, ry, rz) => part(g, BOX, mat, x, y, z, sx, sy, sz, rx, ry, rz);

  function profile(pts, depth, bevel) {
    const sh = new T.Shape();
    sh.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) sh.lineTo(pts[i][0], pts[i][1]);
    sh.closePath();
    const d = Math.max(0.1, depth - 2 * bevel);
    const g = new T.ExtrudeGeometry(sh, { depth: d, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, steps: 1 });
    g.translate(0, 0, -d / 2);
    return g;
  }

  function outline(grp, geo, color, x, y, z) {
    const l = new T.LineSegments(new T.EdgesGeometry(geo, 28), new T.LineBasicMaterial({ color, transparent: true, opacity: 0.85 }));
    l.position.set(x || 0, y || 0, z || 0);
    grp.add(l);
  }

  function materials(color, accentColor, glowColor) {
    const c = new T.Color(color), a = new T.Color(accentColor), gl = new T.Color(glowColor);
    return {
      color: c, accent: a,
      body: T.MeshPhysicalMaterial ? new T.MeshPhysicalMaterial({ color: c, metalness: 0.55, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.06, emissive: c, emissiveIntensity: 0.12, envMapIntensity: 1.25 })
        : new T.MeshStandardMaterial({ color: c, metalness: 0.6, roughness: 0.3, emissive: c, emissiveIntensity: 0.16 }),
      dark: new T.MeshStandardMaterial({ color: 0x0b0b14, metalness: 0.7, roughness: 0.45 }),
      trim: new T.MeshStandardMaterial({ color: 0x1b1d2b, metalness: 0.8, roughness: 0.35 }),
      glass: new T.MeshStandardMaterial({ color: 0x07182a, metalness: 0.9, roughness: 0.08, emissive: 0x08323f, emissiveIntensity: 0.7 }),
      neon: new T.MeshBasicMaterial({ color: gl }),
      neonA: new T.MeshBasicMaterial({ color: a }),
      white: new T.MeshBasicMaterial({ color: 0xfff6d0 }),
      tail: new T.MeshBasicMaterial({ color: 0x9a0018 }),
      tire: new T.MeshStandardMaterial({ color: 0x07070a, roughness: 0.9 }),
      rim: new T.MeshBasicMaterial({ color: gl.clone().lerp(new T.Color(0xffffff), 0.35) }),
      chrome: new T.MeshStandardMaterial({ color: 0xd8dce8, metalness: 1, roughness: 0.12 }),
      cal: new T.MeshBasicMaterial({ color: 0x3a0a08 })
    };
  }

  const TIRE_GEO = {};
  function wheel(g, ud, m, x, z, r, w, front) {
    const key = r + '_' + w;
    if (!TIRE_GEO[key]) {
      TIRE_GEO[key] = {
        tire: new T.CylinderGeometry(r, r, w, 20).rotateX(Math.PI / 2),
        rim: new T.CylinderGeometry(r * 0.62, r * 0.62, w + 0.5, 12).rotateX(Math.PI / 2)
      };
    }
    const steer = new T.Group(), spin = new T.Group();
    steer.position.set(x, r, z);
    steer.add(spin);
    spin.add(new T.Mesh(TIRE_GEO[key].tire, m.tire));
    spin.add(new T.Mesh(TIRE_GEO[key].rim, m.rim));
    const sp = new T.Mesh(BOX, m.dark); sp.scale.set(r * 1.25, r * 0.22, w + 0.8); spin.add(sp);
    const sp2 = new T.Mesh(BOX, m.dark); sp2.scale.set(r * 0.22, r * 1.25, w + 0.8); spin.add(sp2);
    const cal = new T.Mesh(BOX, m.cal); cal.scale.set(r * 0.42, r * 0.62, 1.2); cal.position.set(-r * 0.36, r * 0.1, (z >= 0 ? 1 : -1) * (w / 2 + 0.7)); steer.add(cal);
    ud.calMat = m.cal;
    g.add(steer);
    ud.wheels.push({ steer, spin, front, r });
  }

  /* ---------- the five models (x = forward, y = up, z = right) ---------- */
  const BUILD = {
    hyper(g, ud, m) {
      const body = profile([[26, 4], [27, 6.5], [21, 8.5], [11, 9.5], [3, 13.5], [-8, 13.5], [-17, 10.5], [-27, 11], [-27, 4]], 20, 1.2);
      part(g, body, m.body, 0, 0, 0); outline(g, body, m.accent);
      const can = profile([[11, 9.8], [3, 14], [-8, 14], [-16, 11], [-16, 10.2]], 11, 0.6);
      part(g, can, m.glass, 0, 0.2, 0);
      box(g, m.dark, -4, 8, 10.4, 10, 4, 1.6); box(g, m.dark, -4, 8, -10.4, 10, 4, 1.6);
      box(g, m.dark, 26, 3.2, 0, 8, 1, 22);                                      // splitter
      box(g, m.dark, -28, 18, 0, 7, 1.2, 28);                                    // wing
      box(g, m.dark, -26, 14, 7, 2, 8, 1.6); box(g, m.dark, -26, 14, -7, 2, 8, 1.6);
      box(g, m.neonA, -28, 15, 14, 8, 6, 0.8); box(g, m.neonA, -28, 15, -14, 8, 6, 0.8);
      box(g, m.neonA, 0, 7, 10.3, 44, 0.9, 0.5); box(g, m.neonA, 0, 7, -10.3, 44, 0.9, 0.5);
      box(g, m.neon, 0, 14.1, 0, 22, 0.5, 1.4);                                  // roof stripe
      box(g, m.white, 27.2, 6.4, 6.5, 1.2, 1.4, 6); box(g, m.white, 27.2, 6.4, -6.5, 1.2, 1.4, 6);
      ud.tailMat = m.tail; box(g, m.tail, -27.3, 9.5, 0, 1.2, 1.6, 17);
      wheel(g, ud, m, 16, 11.4, 5.6, 5, true); wheel(g, ud, m, 16, -11.4, 5.6, 5, true);
      wheel(g, ud, m, -15, 11.4, 6, 6, false); wheel(g, ud, m, -15, -11.4, 6, 6, false);
    },
    sports(g, ud, m) {
      const body = profile([[23, 4], [24, 6], [18, 8], [9, 9], [1, 13.5], [-10, 13.5], [-18, 9.5], [-24, 9], [-24, 4]], 19, 1.1);
      part(g, body, m.body, 0, 0, 0); outline(g, body, m.accent);
      const can = profile([[9, 9.2], [1, 13.8], [-10, 13.8], [-17, 9.8], [-17, 9.3]], 10.5, 0.6);
      part(g, can, m.glass, 0, 0.2, 0);
      box(g, m.dark, -25, 14, 0, 5, 1, 21); box(g, m.dark, -23, 11, 7, 1.6, 6, 1.4); box(g, m.dark, -23, 11, -7, 1.6, 6, 1.4);
      box(g, m.dark, 23, 3.2, 0, 6, 1, 20);
      box(g, m.neonA, 0, 6.2, 9.6, 40, 0.9, 0.5); box(g, m.neonA, 0, 6.2, -9.6, 40, 0.9, 0.5);
      box(g, m.neon, 6, 9.5, 0, 26, 0.5, 2);                                     // hood stripe
      box(g, m.white, 24.2, 6, 6.5, 1.2, 1.5, 5); box(g, m.white, 24.2, 6, -6.5, 1.2, 1.5, 5);
      ud.tailMat = m.tail; box(g, m.tail, -24.3, 9.5, 0, 1.2, 1.5, 16);
      wheel(g, ud, m, 14, 10.8, 5.2, 4.6, true); wheel(g, ud, m, 14, -10.8, 5.2, 4.6, true);
      wheel(g, ud, m, -14, 10.8, 5.4, 5.2, false); wheel(g, ud, m, -14, -10.8, 5.4, 5.2, false);
    },
    suv(g, ud, m) {
      const body = profile([[25, 5], [25, 13], [17, 15], [11, 15.5], [8, 23], [-23, 23], [-26, 20], [-26, 5]], 24, 1.2);
      part(g, body, m.body, 0, 0, 0); outline(g, body, m.accent);
      const can = profile([[10, 16], [7.6, 22.6], [-22, 22.6], [-24.4, 20], [-24.4, 16]], 24.8, 0.4);
      part(g, can, m.glass, 0, 0, 0);
      box(g, m.dark, 0, 24, 8, 26, 1, 1.4); box(g, m.dark, 0, 24, -8, 26, 1, 1.4);   // roof rails
      box(g, m.dark, 3, 24.2, 0, 1.2, 1, 17); box(g, m.dark, -10, 24.2, 0, 1.2, 1, 17);
      box(g, m.white, 8.5, 24.6, 0, 1.6, 1.6, 21);                                  // roof light bar
      box(g, m.dark, 27, 8, 0, 3, 5, 22);                                           // bull bar
      box(g, m.dark, 15, 10, 13.2, 14, 1.6, 2); box(g, m.dark, 15, 10, -13.2, 14, 1.6, 2);
      box(g, m.dark, -15, 10, 13.2, 14, 1.6, 2); box(g, m.dark, -15, 10, -13.2, 14, 1.6, 2);
      box(g, m.neonA, 0, 8.5, 12.2, 46, 0.9, 0.5); box(g, m.neonA, 0, 8.5, -12.2, 46, 0.9, 0.5);
      box(g, m.white, 25.4, 10, 8, 1.2, 2, 6); box(g, m.white, 25.4, 10, -8, 1.2, 2, 6);
      ud.tailMat = m.tail; box(g, m.tail, -26.3, 12, 0, 1.2, 2, 20);
      wheel(g, ud, m, 16, 13, 7, 6, true); wheel(g, ud, m, 16, -13, 7, 6, true);
      wheel(g, ud, m, -16, 13, 7, 6, false); wheel(g, ud, m, -16, -13, 7, 6, false);
    },
    truck(g, ud, m) {
      const cab = profile([[34, 6], [34, 18], [27, 21], [22, 30], [8, 30], [8, 6]], 26, 1.2);
      part(g, cab, m.body, 0, 0, 0); outline(g, cab, m.accent);
      const gl = profile([[26.5, 21.5], [22.2, 29.4], [16, 29.4], [16, 21.5]], 26.8, 0.3);
      part(g, gl, m.glass, 0, 0, 0);
      box(g, m.trim, -16, 20, 0, 46, 28, 28);                                      // cargo container
      box(g, m.neonA, -16, 10, 14.2, 46, 2.2, 0.5); box(g, m.neonA, -16, 10, -14.2, 46, 2.2, 0.5);
      box(g, m.neonA, -16, 30, 14.2, 46, 1, 0.5); box(g, m.neonA, -16, 30, -14.2, 46, 1, 0.5);
      for (let x = -34; x < 5; x += 8) { box(g, m.dark, x, 20, 14.1, 1.2, 28, 0.6); box(g, m.dark, x, 20, -14.1, 1.2, 28, 0.6); }
      box(g, m.neon, -16, 34.2, 0, 40, 0.6, 3);
      part(g, new T.CylinderGeometry(1.8, 1.8, 18, 8), m.dark, 9, 36, 12.5);       // chrome stacks
      part(g, new T.CylinderGeometry(1.8, 1.8, 18, 8), m.dark, 9, 36, -12.5);
      box(g, m.dark, 35, 8, 0, 3, 6, 28);                                           // bumper
      box(g, m.white, 34.6, 13, 9, 1.2, 2.2, 7); box(g, m.white, 34.6, 13, -9, 1.2, 2.2, 7);
      ud.tailMat = m.tail; box(g, m.tail, -39.2, 9, 0, 1.2, 2, 24);
      wheel(g, ud, m, 22, 13.6, 7.6, 6, true); wheel(g, ud, m, 22, -13.6, 7.6, 6, true);
      wheel(g, ud, m, -8, 13.6, 7.6, 6, false); wheel(g, ud, m, -8, -13.6, 7.6, 6, false);
      wheel(g, ud, m, -26, 13.6, 7.6, 6, false); wheel(g, ud, m, -26, -13.6, 7.6, 6, false);
    },
    bike(g, ud, m) {
      wheel(g, ud, m, 14, 0, 8.5, 3.4, true); wheel(g, ud, m, -14, 0, 8.8, 4.2, false);
      box(g, m.dark, 0, 10, 0, 26, 3, 3);                                           // frame
      box(g, m.dark, 12, 16, 0, 2, 17, 2, 0, 0, -0.28);                             // fork
      box(g, m.dark, -12, 13, 0, 2.5, 9, 3, 0, 0, 0.5);
      const tank = new T.Mesh(new T.SphereGeometry(1, 14, 10), m.body); tank.scale.set(9, 4.6, 4.6); tank.position.set(3, 16, 0); g.add(tank);
      box(g, m.body, -13, 14, 0, 13, 5.5, 6.4, 0, 0, 0.18);                         // tail fairing
      box(g, m.dark, -6, 14.5, 0, 9, 2, 4.8);                                       // seat
      box(g, m.neonA, 0, 12, 2.2, 28, 0.9, 0.5); box(g, m.neonA, 0, 12, -2.2, 28, 0.9, 0.5);
      box(g, m.dark, 9, 20, 0, 2, 1.4, 15);                                         // bars
      box(g, m.glass, 14, 22, 0, 1, 6, 8, 0, 0, -0.5);                              // screen
      box(g, m.white, 19, 18, 0, 1.4, 3, 4);
      ud.tailMat = m.tail; box(g, m.tail, -20, 15, 0, 1.2, 1.8, 5);
      // rider
      const suit = new T.MeshStandardMaterial({ color: 0x10121c, metalness: 0.3, roughness: 0.6 });
      part(g, new T.CylinderGeometry(3, 3.4, 11, 10), suit, -2, 22, 0, 1, 1, 1, 0, 0, -0.85);
      box(g, suit, 4, 20, 4.8, 10, 2.2, 2.2, 0, 0.2, -0.35); box(g, suit, 4, 20, -4.8, 10, 2.2, 2.2, 0, -0.2, -0.35);
      box(g, suit, -6, 15, 3, 10, 2.6, 2.6, 0, 0, 0.6); box(g, suit, -6, 15, -3, 10, 2.6, 2.6, 0, 0, 0.6);
      box(g, m.neonA, -2, 22.5, 3.5, 8, 0.7, 0.4, 0, 0, -0.85); box(g, m.neonA, -2, 22.5, -3.5, 8, 0.7, 0.4, 0, 0, -0.85);
      const hel = new T.Mesh(new T.SphereGeometry(3.9, 14, 10), new T.MeshStandardMaterial({ color: 0xe8f0ff, metalness: 0.5, roughness: 0.2 }));
      hel.position.set(3, 29, 0); g.add(hel);
      box(g, m.neon, 5.8, 29.4, 0, 2.2, 1.8, 5.4);                                  // visor
    }
  };

  /* ---------- skin decals (HdM lettering, stripes, bars) ---------- */
  const decalCache = {};
  const DECAL_ASPECT = { hdm: 0.375, stripes: 0.25, bars: 0.25 };
  function decalTex(kind, color) {
    const key = kind + color;
    if (decalCache[key]) return decalCache[key];
    const t = ctex(512, kind === 'hdm' ? 192 : 128, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      if (kind === 'hdm') {
        g.font = '900 150px Orbitron, "Arial Black", "Segoe UI", sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.lineJoin = 'round'; g.lineWidth = 16; g.strokeStyle = '#15110f'; g.strokeText('HdM', w / 2, h / 2 + 6);
        g.fillStyle = color; g.fillText('HdM', w / 2, h / 2 + 6);
      } else if (kind === 'stripes') {
        g.fillStyle = color;
        for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(i * 90 + 30, h); g.lineTo(i * 90 + 70, 0); g.lineTo(i * 90 + 104, 0); g.lineTo(i * 90 + 64, h); g.closePath(); g.fill(); }
      } else {
        g.fillStyle = color;
        g.fillRect(0, 8, w, 28); g.fillRect(40, 50, w - 40, 28); g.fillRect(100, 92, w - 100, 28);
      }
    });
    return (decalCache[key] = t);
  }
  const DECAL = {
    hyper: { side: { x: -3, y: 7.5, h: 6, z: 10.6 }, top: { x: -21.5, y: 11.3, h: 4.5 } },
    sports: { side: { x: -2, y: 6.9, h: 6, z: 9.8 }, top: { x: -21, y: 10, h: 4 } },
    suv: { side: { x: -2, y: 11.6, h: 7, z: 12.5 }, top: { x: -7, y: 23.7, h: 7 } },
    bike: { side: { x: 3, y: 16, h: 3.2, z: 4.9 }, top: { x: 3, y: 21, h: 2.6 } },
    truck: { side: { x: -16, y: 24, h: 15, z: 14.5 }, top: { x: -16, y: 34.6, h: 12 } }
  };
  function addDecals(g, type, skin) {
    if (!skin.pat || skin.pat === 'none') return;
    const D = DECAL[type.id], asp = DECAL_ASPECT[skin.pat];
    if (!D) return;
    const mat = new T.MeshBasicMaterial({ map: decalTex(skin.pat, skin.accent), transparent: true, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const sd = D.side, sw = sd.h / asp;
    for (const sgn of [1, -1]) {
      const p = new T.Mesh(new T.PlaneGeometry(sw, sd.h), mat);
      p.position.set(sd.x, sd.y, sgn * sd.z);
      if (sgn < 0) p.rotation.y = Math.PI;
      g.add(p);
    }
    const tp = D.top, tw = tp.h / asp;
    const geo = new T.PlaneGeometry(tw, tp.h);
    geo.applyMatrix4(new T.Matrix4().makeBasis(new T.Vector3(0, 0, 1), new T.Vector3(1, 0, 0), new T.Vector3(0, 1, 0)));
    const top = new T.Mesh(geo, mat); top.position.set(tp.x, tp.y, 0); g.add(top);
  }

  /* ---------- extra detail per model: LED strips, vents, diffusers, exhausts, lights ---------- */
  const CYLX = new T.CylinderGeometry(1, 1, 1, 10).rotateZ(Math.PI / 2);
  const DETAIL = {
    hyper(g, ud, m) {
      box(g, m.neonA, 24.2, 8.3, 0, 1.2, 0.8, 14);                          // LED eyebrow
      box(g, m.dark, -8, 7.2, 10.6, 9, 3.2, 0.8); box(g, m.dark, -8, 7.2, -10.6, 9, 3.2, 0.8);   // side intakes
      for (let i = -1.5; i <= 1.5; i++) box(g, m.dark, -25, 3, i * 5, 6, 2.2, 0.8);          // diffuser fins
      box(g, m.dark, -4, 14.6, 0, 9, 1.6, 4);                                // roof scoop
      box(g, m.tail, -27.6, 11.2, 0, 0.6, 0.6, 19);                          // full-width light bar
      for (const z of [-4, 4]) { const e = part(g, CYLX, m.chrome, -28, 5, z, 2, 1.6, 1.6); ud.tips.push(e); }
    },
    sports(g, ud, m) {
      box(g, m.neonA, 21.5, 7.9, 0, 1.2, 0.7, 15);
      for (let i = 0; i < 4; i++) box(g, m.dark, 13 - i * 2.2, 9.6, 0, 1, 0.4, 9, 0, 0, 0.2);     // hood vents
      box(g, m.dark, 6, 11, 10.5, 3, 1.6, 2.4); box(g, m.dark, 6, 11, -10.5, 3, 1.6, 2.4);         // mirrors
      for (let i = -1.5; i <= 1.5; i++) box(g, m.dark, -22.5, 3.2, i * 4.6, 5, 2, 0.7);
      for (const z of [-6, -3.6, 3.6, 6]) { const e = part(g, CYLX, m.chrome, -24.8, 5, z, 1.6, 1.1, 1.1); ud.tips.push(e); }
    },
    suv(g, ud, m) {
      box(g, m.trim, -8, 26.6, 0, 22, 4, 14);                                 // roof cargo pod
      box(g, m.neonA, -8, 28.7, 0, 22.4, 0.5, 14.4);
      box(g, m.dark, -20, 30, 9, 0.6, 12, 0.6);                               // antenna
      box(g, m.dark, 0, 5.5, 13.4, 26, 1.2, 3);  box(g, m.dark, 0, 5.5, -13.4, 26, 1.2, 3);          // side steps
      part(g, new T.CylinderGeometry(6.5, 6.5, 4, 16).rotateZ(Math.PI / 2), m.tire, -28.2, 14, 0);    // spare wheel
      for (let i = -3; i <= 3; i++) box(g, m.chrome, 25.6, 11.5, i * 2.4, 0.6, 3.6, 0.8);             // grille
      box(g, m.white, 26.2, 6.5, 9, 1, 1.4, 3); box(g, m.white, 26.2, 6.5, -9, 1, 1.4, 3);            // fog lamps
      for (const z of [-5, 5]) { const e = part(g, CYLX, m.chrome, -27, 5, z, 1.6, 1.3, 1.3); ud.tips.push(e); }
    },
    bike(g, ud, m) {
      const e = part(g, CYLX, m.chrome, -16, 9, 2.8, 9, 1.4, 1.4); ud.tips.push(e);               // exhaust
      box(g, m.neonA, 11, 23, 0, 0.6, 1.4, 4);                                                     // dash glow
      box(g, m.tail, -22.6, 12.5, 0, 1, 1, 4);                                                     // fender light
      part(g, new T.CylinderGeometry(4.8, 4.8, 0.6, 16).rotateX(Math.PI / 2), m.chrome, 14, 8.5, 2.2);   // brake disc
    },
    truck(g, ud, m) {
      for (let i = -3; i <= 3; i++) box(g, m.chrome, 34.6, 16, i * 3, 0.6, 7, 1.2);                // grille bars
      for (let i = -2; i <= 2; i++) box(g, m.white, 23.5, 31.2, i * 4.6, 1.6, 1.6, 2.6);           // roof light bar
      part(g, new T.CylinderGeometry(1.2, 1.8, 7, 8).rotateZ(Math.PI / 2), m.chrome, 20, 31.5, 9.5);   // air horns
      part(g, new T.CylinderGeometry(1.2, 1.8, 7, 8).rotateZ(Math.PI / 2), m.chrome, 20, 31.5, -9.5);
      part(g, CYLX, m.chrome, 0, 7, 13.2, 14, 4, 4); part(g, CYLX, m.chrome, 0, 7, -13.2, 14, 4, 4);  // fuel tanks
      box(g, m.dark, -38.5, 5, 12, 0.6, 7, 5); box(g, m.dark, -38.5, 5, -12, 0.6, 7, 5);           // mud flaps
      box(g, m.tail, -39.3, 32.5, 0, 0.6, 1.2, 26);                                                // top marker lights
      ud.tips.push(part(g, new T.CylinderGeometry(1.9, 1.9, 0.6, 8), m.neonA, 9, 45.2, 12.5));
      ud.tips.push(part(g, new T.CylinderGeometry(1.9, 1.9, 0.6, 8), m.neonA, 9, 45.2, -12.5));
    }
  };

  /* soft volumetric headlight beams: two crossed additive fans */
  let beamTexC = null;
  function beamTexture() {
    return beamTexC || (beamTexC = ctex(128, 64, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'destination-in';
      const v = g.createLinearGradient(0, 0, 0, h); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(0.5, 'rgba(0,0,0,1)'); v.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = v; g.fillRect(0, 0, w, h);
    }));
  }
  function beams(g, type) {
    const L = 230, x0 = type.len / 2 - 1, w0 = type.wid * 0.55, w1 = type.wid * 3.4, y = type.id === 'truck' ? 13 : type.id === 'bike' ? 18 : 7;
    const mk = (vertical) => {
      const geo = new T.BufferGeometry();
      const p = vertical ? [x0, y - w0 * 0.3, 0, x0, y + w0 * 0.3, 0, x0 + L, y - w1 * 0.35, 0, x0 + L, y + w1 * 0.25, 0]
        : [x0, y, -w0 / 2, x0, y, w0 / 2, x0 + L, y - 4, -w1 / 2, x0 + L, y - 4, w1 / 2];
      geo.setAttribute('position', new T.Float32BufferAttribute(p, 3));
      geo.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 0, 1, 1, 0, 1, 1], 2));
      geo.setIndex([0, 1, 2, 1, 3, 2]);
      const mesh = new T.Mesh(geo, new T.MeshBasicMaterial({ map: beamTexture(), color: 0xfff1d0, transparent: true, opacity: 0.07, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
      mesh.frustumCulled = false; g.add(mesh);
    };
    mk(false); mk(true);
  }

  function build(type, skin, human) {
    const g = new T.Group(), ud = { wheels: [], tailMat: null, flame: null, spot: null, roll: 0, pitch: 0, spin: 0, tips: [], calMat: null };
    const color = skin.hud;
    const m = materials(skin.body, skin.accent, skin.hud);
    BUILD[type.id](g, ud, m);
    if (DETAIL[type.id]) DETAIL[type.id](g, ud, m);
    addDecals(g, type, skin);
    beams(g, type);
    ud.tipMat = m.neon; ud.chrome = m.chrome;
    // underglow + blob shadow + boost flame
    const ug = new T.Mesh(new T.PlaneGeometry(type.len * 1.6, type.wid * 2.1).rotateX(-Math.PI / 2),
      new T.MeshBasicMaterial({ map: glowTexture(), color, transparent: true, blending: T.AdditiveBlending, depthWrite: false, opacity: 0.85 }));
    ug.position.y = 0.7; g.add(ug);
    const sh = new T.Mesh(new T.PlaneGeometry(type.len * 1.25, type.wid * 1.5).rotateX(-Math.PI / 2),
      new T.MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }));
    sh.position.y = 0.35; g.add(sh);
    const fl = new T.Mesh(new T.ConeGeometry(type.wid * 0.22, 26, 10).rotateZ(Math.PI / 2),
      new T.MeshBasicMaterial({ color: 0xbfe9ff, transparent: true, opacity: 0.9, blending: T.AdditiveBlending, depthWrite: false }));
    fl.position.set(-type.len / 2 - 14, type.id === 'bike' ? 13 : 8, 0); fl.visible = false; g.add(fl);
    ud.flame = fl;
    if (human) {
      const sp = new T.SpotLight(0xfff2cc, 1.6, 900, 0.55, 0.7, 1.2);
      sp.position.set(type.len / 2, 8, 0);
      const tg = new T.Object3D(); tg.position.set(160, 2, 0);
      g.add(sp); g.add(tg); sp.target = tg; ud.spot = sp;
    }
    g.userData = ud;
    return g;
  }

  function update(model, c, dt) {
    const ud = model.userData, sf = Math.min(1, Math.hypot(c.vx, c.vy) / (c.type.maxSpeed * 1.1));
    model.position.set(c.x, c.h + 0.4, c.y);
    const wantRoll = -c.steer * sf * 0.09, wantPitch = (c.pitch || 0) + c.thr * 0.025 * (c.fwd > 0 ? 1 : 0);
    ud.roll += (wantRoll - ud.roll) * Math.min(1, dt * 8);
    ud.pitch += (wantPitch - ud.pitch) * Math.min(1, dt * 8);
    model.rotation.set(ud.roll, -c.a, ud.pitch, 'YZX');
    for (const w of ud.wheels) {
      w.spin.rotation.z -= (c.fwd || 0) * dt / w.r;
      if (w.front) w.steer.rotation.y = -c.steer * 0.5;
    }
    if (ud.tailMat) ud.tailMat.color.set(c.braking ? 0xff3050 : 0x9a0018);
    if (ud.calMat) { const heat = c.braking ? Math.min(1, Math.hypot(c.vx, c.vy) / 400) : 0; ud.heat = (ud.heat || 0) + (heat - (ud.heat || 0)) * Math.min(1, dt * (heat > (ud.heat || 0) ? 3 : 0.8)); ud.calMat.color.setRGB(0.23 + ud.heat * 0.77, 0.04 + ud.heat * 0.4, 0.03 + ud.heat * 0.05); }
    for (const tp of ud.tips) tp.material = c.boostT > 0 ? ud.tipMat : ud.chrome;
    if (ud.flame) {
      ud.flame.visible = c.boostT > 0;
      if (ud.flame.visible) ud.flame.scale.set(0.8 + Math.random() * 0.7, 1, 1);
    }
  }

  /* menu preview image (separate small renderer) - returns a data URL or null */
  function preview(type, skin) {
    const key = type.id + skin.id;
    if (previewCache[key]) return previewCache[key];
    try {
      if (!previewR) {
        previewR = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
        previewR.setSize(416, 176, false);
        previewR.setClearColor(0x000000, 0);
        if (T.sRGBEncoding) previewR.outputEncoding = T.sRGBEncoding;
        previewR.toneMapping = T.ACESFilmicToneMapping;
      }
      const sc = new T.Scene();
      sc.add(new T.HemisphereLight(0xbfa8ff, 0x201030, 1.1));
      const l1 = new T.DirectionalLight(0xff2bd6, 1.2); l1.position.set(-60, 40, 50); sc.add(l1);
      const l2 = new T.DirectionalLight(0x00e5ff, 1.1); l2.position.set(60, 30, -40); sc.add(l2);
      const l3 = new T.DirectionalLight(0xffffff, 0.8); l3.position.set(30, 80, 60); sc.add(l3);
      const car = build(type, skin, false);
      car.position.y = 0;
      sc.add(car);
      const cam = new T.PerspectiveCamera(32, 416 / 176, 1, 1000);
      const d = Math.max(type.len, 50) * 1.9;
      cam.position.set(d * 0.8, d * 0.5, d * 0.75);
      cam.lookAt(0, 9, 0);
      previewR.render(sc, cam);
      const url = previewR.domElement.toDataURL('image/png');
      previewCache[key] = url;
      return url;
    } catch (e) { return null; }
  }

  function clearCache() { for (const k in previewCache) delete previewCache[k]; for (const k in decalCache) delete decalCache[k]; }

  return { build, update, preview, glowTexture, ctex, clearCache };
})();
