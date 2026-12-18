'use strict';
/* Winners' podium: a ~14.5 s cinematic after every race.
   Stage at night with LED wall, light cones, rain, crowd with phone lights and camera flashes, the top-3 cars on display.
   Character acting (Drivers rig):
     3rd - slumped, shakes head, face-palms, gets sprayed, shakes head again
     2nd - arms crossed, foot tapping, side-eye at the winner, hands on hips, shields from the spray, unenthusiastic clap
     1st - waves to the crowd, shakes the champagne, pops the cork, sprays the other two, jumps with both arms up, takes a swig
   Camera: wide establishing dolly -> 3rd close-up -> 2nd close-up -> low hero orbit on the winner -> crane-out with confetti. */

const Podium = (function () {
  const T = THREE, DURATION = 14.5;
  const SPOTS = [{ x: 0, h: 14 }, { x: -30, h: 9 }, { x: 30, h: 6 }];      // by place-1; stage top is y = 2
  const PLACE_COL = ['#ffd23a', '#cfe3ff', '#ff8a4a'];
  let P = null;

  const sm = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
  const win = (t, a, b, f) => sm((t - a) / f) * sm((b - t) / f);           // smooth on/off window
  const lerp = (a, b, k) => a + (b - a) * k;

  function std(c, r, m, ex) { return new T.MeshStandardMaterial(Object.assign({ color: new T.Color(c), roughness: r, metalness: m }, ex || {})); }
  function canvasTex(w, h, fn) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h);
    const t = new T.CanvasTexture(c); if (T.sRGBEncoding) t.encoding = T.sRGBEncoding; t.anisotropy = 4; return t;
  }

  /* simple particle pool */
  function Parts(max, size, additive, grav, drag) {
    this.max = max; this.n = 0; this.grav = grav; this.drag = drag;
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 3); this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max); this.base = new Float32Array(max * 3);
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(this.pos, 3)); g.setAttribute('color', new T.BufferAttribute(this.col, 3));
    this.points = new T.Points(g, new T.PointsMaterial({
      size, vertexColors: true, transparent: true, depthWrite: false, sizeAttenuation: true,
      map: additive ? Cars3D.glowTexture() : null, blending: additive ? T.AdditiveBlending : T.NormalBlending
    }));
    this.points.frustumCulled = false; this.additive = additive;
    for (let i = 0; i < max; i++) this.pos[i * 3 + 1] = -9999;
  }
  Parts.prototype.emit = function (x, y, z, vx, vy, vz, life, r, g, b) {
    const i = this.n++ % this.max, k = i * 3;
    this.pos[k] = x; this.pos[k + 1] = y; this.pos[k + 2] = z; this.vel[k] = vx; this.vel[k + 1] = vy; this.vel[k + 2] = vz;
    this.life[i] = life; this.base[k] = r; this.base[k + 1] = g; this.base[k + 2] = b;
  };
  Parts.prototype.update = function (dt, flutter) {
    for (let i = 0; i < this.max; i++) {
      const k = i * 3;
      if (this.life[i] <= 0) { this.pos[k + 1] = -9999; continue; }
      this.life[i] -= dt;
      const d = Math.exp(-this.drag * dt);
      this.vel[k] *= d; this.vel[k + 2] *= d; this.vel[k + 1] = this.vel[k + 1] * d - this.grav * dt;
      if (flutter) { this.vel[k] += Math.sin(i * 1.7 + this.life[i] * 6) * 30 * dt; this.vel[k + 2] += Math.cos(i * 2.3 + this.life[i] * 5) * 30 * dt; }
      this.pos[k] += this.vel[k] * dt; this.pos[k + 1] += this.vel[k + 1] * dt; this.pos[k + 2] += this.vel[k + 2] * dt;
      if (this.pos[k + 1] < 2.2 && !this.additive) { this.pos[k + 1] = 2.2; this.vel[k] = this.vel[k + 1] = this.vel[k + 2] = 0; }
      const f = this.additive ? Math.min(1, this.life[i] * 2) : (flutter ? 0.75 + 0.25 * Math.sin(i + this.life[i] * 12) : 1);
      this.col[k] = this.base[k] * f; this.col[k + 1] = this.base[k + 1] * f; this.col[k + 2] = this.base[k + 2] * f;
    }
    this.points.geometry.attributes.position.needsUpdate = true; this.points.geometry.attributes.color.needsUpdate = true;
  };

  function numberTex(n, col) {
    return canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#0d0b16'; g.fillRect(0, 0, w, h);
      g.font = 'italic 900 190px Orbitron, Arial Black, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.shadowColor = col; g.shadowBlur = 30; g.fillStyle = col; g.fillText(String(n), w / 2, h / 2 + 10);
      g.shadowBlur = 0; g.globalAlpha = 0.7; g.fillStyle = '#fff'; g.fillText(String(n), w / 2, h / 2 + 10);
    });
  }

  function screenTex(def) {
    const th = def.theme;
    return canvasTex(1024, 360, (g, w, h) => {
      const bg = g.createLinearGradient(0, 0, w, h); bg.addColorStop(0, th.sky2); bg.addColorStop(1, '#05030c');
      g.fillStyle = bg; g.fillRect(0, 0, w, h);
      g.globalAlpha = 0.18; g.strokeStyle = th.neon2;
      for (let x = 0; x < w; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x - 120, h); g.stroke(); }
      g.globalAlpha = 1;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = '700 30px Orbitron, sans-serif'; g.fillStyle = th.neon2; g.fillText('NIGHT CITY GRAND PRIX', w / 2, 62);
      g.font = 'italic 900 120px Orbitron, Arial Black, sans-serif'; g.shadowColor = th.neon; g.shadowBlur = 40; g.fillStyle = th.neon;
      g.fillText('WINNERS', w / 2, 170); g.shadowBlur = 0; g.globalAlpha = 0.8; g.fillStyle = '#fff'; g.fillText('WINNERS', w / 2, 170); g.globalAlpha = 1;
      g.font = '700 34px Orbitron, sans-serif'; g.fillStyle = th.accent; g.fillText(def.name.toUpperCase(), w / 2, 278);
      g.fillStyle = 'rgba(0,0,0,.25)'; for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 2);
    });
  }

  /* champagne bottle; returns group whose local +y is the neck direction; tip at y = 7.2 */
  function bottle() {
    const b = new T.Group();
    const glass = std('#0c3a1c', 0.08, 0.3, { transparent: true, opacity: 0.92 });
    const m = (geo, mat, y) => { const o = new T.Mesh(geo, mat); o.position.y = y; b.add(o); return o; };
    m(new T.CylinderGeometry(0.85, 0.85, 4, 14), glass, 0);
    m(new T.CylinderGeometry(0.32, 0.85, 1.5, 14), glass, 2.75);
    m(new T.CylinderGeometry(0.32, 0.32, 1.8, 12), glass, 4.4);
    m(new T.CylinderGeometry(0.36, 0.5, 2.4, 12), std('#d8b04a', 0.3, 1), 4.2);           // gold foil
    m(new T.CylinderGeometry(0.87, 0.87, 1.6, 14), std('#f2efe6', 0.6, 0), 0.1);           // label
    m(new T.CylinderGeometry(0.88, 0.88, 0.25, 14), new T.MeshBasicMaterial({ color: '#ff2bd6' }), 0.6);
    return b;
  }

  function build(renderer, entries, def) {
    const th = def.theme, sc = new T.Scene();
    const fogCol = new T.Color(th.fog).lerp(new T.Color(0x04030a), 0.45);
    sc.background = fogCol.clone(); sc.fog = new T.FogExp2(fogCol, 0.0019);
    const env = Drivers.envFor(renderer); if (env) sc.environment = env;
    const dyn = [];

    // lights
    sc.add(new T.HemisphereLight(new T.Color(th.sky2).lerp(new T.Color(0x203050), 0.5), 0x0a0610, 0.45));
    const r1 = new T.DirectionalLight(new T.Color(th.neon), 0.9); r1.position.set(-1, 0.7, -1); sc.add(r1);
    const r2 = new T.DirectionalLight(new T.Color(th.neon2), 0.9); r2.position.set(1, 0.6, -1); sc.add(r2);
    const fill = new T.DirectionalLight(0xbfc8ff, 0.35); fill.position.set(0.2, 0.5, 1); sc.add(fill);
    SPOTS.forEach((s, i) => {
      const col = i === 0 ? 0xfff0d0 : 0xd8e4ff;
      const sp = new T.SpotLight(col, i === 0 ? 2.6 : 1.8, 320, 0.3, 0.6, 1);
      sp.position.set(s.x, 125, 30); const tg = new T.Object3D(); tg.position.set(s.x, 2 + s.h + 12, 0); sc.add(tg); sp.target = tg; sc.add(sp);
      const cone = new T.Mesh(new T.CylinderGeometry(3, 20, 118, 24, 1, true),
        new T.MeshBasicMaterial({ color: col, transparent: true, opacity: i === 0 ? 0.06 : 0.04, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
      cone.position.set(s.x, 2 + s.h + 59, 12); cone.rotation.x = -0.15; sc.add(cone);
    });

    // ground + stage
    const ground = new T.Mesh(new T.PlaneGeometry(1600, 1600).rotateX(-Math.PI / 2), std('#0a0912', 0.2, 0.75));
    sc.add(ground);
    const grid = new T.GridHelper(1600, 80, new T.Color(th.neon2), new T.Color(th.neon2));
    grid.material.transparent = true; grid.material.opacity = 0.08; grid.position.y = 0.05; sc.add(grid);
    const stage = new T.Mesh(new T.CylinderGeometry(78, 82, 2, 64), std('#110f1a', 0.25, 0.6)); stage.position.y = 1; sc.add(stage);
    const ring = new T.Mesh(new T.TorusGeometry(80, 0.5, 6, 96), new T.MeshBasicMaterial({ color: th.neon })); ring.rotation.x = Math.PI / 2; ring.position.y = 2; sc.add(ring);
    const ring2 = new T.Mesh(new T.TorusGeometry(60, 0.25, 6, 96), new T.MeshBasicMaterial({ color: th.neon2 })); ring2.rotation.x = Math.PI / 2; ring2.position.y = 2.05; sc.add(ring2);
    dyn.push(t => { ring.material.color.set(th.neon).multiplyScalar(0.7 + 0.3 * Math.sin(t * 3)); });

    // podium blocks
    SPOTS.forEach((s, i) => {
      const blk = new T.Mesh(new T.BoxGeometry(26, s.h, 22), std('#15121f', 0.28, 0.55)); blk.position.set(s.x, 2 + s.h / 2, 0); sc.add(blk);
      const e = new T.LineSegments(new T.EdgesGeometry(blk.geometry), new T.LineBasicMaterial({ color: PLACE_COL[i] })); e.position.copy(blk.position); sc.add(e);
      const f = new T.Mesh(new T.PlaneGeometry(Math.min(12, s.h * 1.2), Math.min(12, s.h * 1.2) * 0.9), new T.MeshBasicMaterial({ map: numberTex(i + 1, PLACE_COL[i]), color: 0xdddddd }));
      f.position.set(s.x, 2 + s.h / 2, 11.05); sc.add(f);
      const top = new T.Mesh(new T.PlaneGeometry(26, 22).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: PLACE_COL[i], transparent: true, opacity: 0.12, blending: T.AdditiveBlending, depthWrite: false }));
      top.position.set(s.x, 2 + s.h + 0.05, 0); sc.add(top);
    });

    // LED wall + frame + pillars
    const scr = new T.Mesh(new T.PlaneGeometry(250, 88), new T.MeshBasicMaterial({ map: screenTex(def), color: 0xb8b8b8 }));
    scr.position.set(0, 74, -90); sc.add(scr);
    const frameM = std('#1a1826', 0.4, 0.7);
    [[0, 119, 260, 6], [0, 29, 260, 6]].forEach(([x, y, w, h]) => { const b = new T.Mesh(new T.BoxGeometry(w, h, 6), frameM); b.position.set(x, y, -91); sc.add(b); });
    for (const s of [-1, 1]) {
      const p = new T.Mesh(new T.BoxGeometry(8, 130, 8), frameM); p.position.set(s * 130, 65, -90); sc.add(p);
      const strip = new T.Mesh(new T.BoxGeometry(1.2, 124, 1.2), new T.MeshBasicMaterial({ color: s < 0 ? th.neon : th.neon2 })); strip.position.set(s * 130, 65, -85.5); sc.add(strip);
      for (let k = 0; k < 3; k++) {
        const tw = new T.Mesh(new T.BoxGeometry(10, 160 + k * 40, 10), frameM); tw.position.set(s * (175 + k * 40), (160 + k * 40) / 2, -70 - k * 30); sc.add(tw);
        const ls = new T.Mesh(new T.BoxGeometry(0.8, 150 + k * 40, 0.8), new T.MeshBasicMaterial({ color: th.palette[(k + (s > 0 ? 1 : 0)) % th.palette.length] }));
        ls.position.set(s * (175 + k * 40) - s * 5.2, (160 + k * 40) / 2, -70 - k * 30 + 5.2); sc.add(ls);
      }
    }
    // distant skyline silhouettes
    const skyM = std('#07060d', 0.9, 0.1);
    for (let i = 0; i < 46; i++) {
      const w = 30 + Math.random() * 50, h = 80 + Math.random() * 260, x = (Math.random() - 0.5) * 1400, z = -260 - Math.random() * 300;
      const b = new T.Mesh(new T.BoxGeometry(w, h, w), skyM); b.position.set(x, h / 2, z); sc.add(b);
      if (Math.random() < 0.6) { const l = new T.Mesh(new T.BoxGeometry(w * 0.9, 1.2, 1), new T.MeshBasicMaterial({ color: th.palette[i % th.palette.length] })); l.position.set(x, h * (0.5 + Math.random() * 0.45), z + w / 2 + 0.6); sc.add(l); }
    }

    // cars on display: winner on a turntable front-left, 2nd and 3rd flanking the stage
    const carSpots = [{ x: -78, z: 62, ry: 0.5, turn: true }, { x: -104, z: -18, ry: -0.7 }, { x: 104, z: -18, ry: Math.PI + 0.7 }];
    entries.forEach((e, i) => {
      const cs = carSpots[i], car = Cars3D.build(e.type, e.skin, false);
      const holder = new T.Group(); holder.position.set(cs.x, cs.turn ? 2.5 : 0, cs.z); holder.add(car); car.rotation.y = cs.ry; sc.add(holder);
      if (cs.turn) {
        const tt = new T.Mesh(new T.CylinderGeometry(34, 36, 2.5, 48), std('#121020', 0.25, 0.6)); tt.position.set(cs.x, 1.25, cs.z); sc.add(tt);
        const tr = new T.Mesh(new T.TorusGeometry(35, 0.4, 6, 64), new T.MeshBasicMaterial({ color: PLACE_COL[0] })); tr.rotation.x = Math.PI / 2; tr.position.set(cs.x, 2.6, cs.z); sc.add(tr);
        dyn.push((t, dt) => { holder.rotation.y += dt * 0.35; });
      }
    });

    // crowd with phone lights
    const crowd = [], bodyM = std('#0b0a12', 0.85, 0.1), headGeo = new T.SphereGeometry(2.1, 10, 8), bodyGeo = new T.CylinderGeometry(2.4, 3, 12, 10);
    for (let i = 0; i < 90; i++) {
      const s = i % 2 ? 1 : -1, x = s * (95 + Math.random() * 110), z = -30 + Math.random() * 150;
      if (Math.hypot(x - carSpots[0].x, z - carSpots[0].z) < 45 || Math.hypot(x - s * 104, z + 18) < 40) continue;
      const g = new T.Group(); g.position.set(x, 0, z); g.rotation.y = Math.atan2(-x, -z + 20);
      const sc_ = 0.9 + Math.random() * 0.25; g.scale.setScalar(sc_);
      const b = new T.Mesh(bodyGeo, bodyM); b.position.y = 6; g.add(b);
      const h = new T.Mesh(headGeo, bodyM); h.position.y = 14; g.add(h);
      if (Math.random() < 0.45) {
        const ph = new T.Mesh(new T.PlaneGeometry(1.4, 2.4), new T.MeshBasicMaterial({ color: Math.random() < 0.5 ? 0xbfe8ff : 0xffffff, side: T.DoubleSide }));
        ph.position.set(1.5, 19 + Math.random() * 3, 1.5); g.add(ph);
      }
      sc.add(g); crowd.push({ g, ph: Math.random() * 6, amp: 0.4 + Math.random() * 1.2, sp: 4 + Math.random() * 4 });
    }
    // camera flashes
    const flashes = [];
    for (let i = 0; i < 14; i++) {
      const f = new T.Sprite(new T.SpriteMaterial({ map: Cars3D.glowTexture(), color: 0xffffff, blending: T.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0 }));
      f.scale.set(14, 14, 1); sc.add(f); flashes.push({ s: f, a: 0 });
    }

    // rain
    const rp = [];
    for (let i = 0; i < 1400; i++) { const x = (Math.random() - 0.5) * 500, y = Math.random() * 220, z = (Math.random() - 0.5) * 400 + 30; rp.push(x, y, z, x - 1, y - 9, z + 0.5); }
    const rg = new T.BufferGeometry(); rg.setAttribute('position', new T.Float32BufferAttribute(rp, 3));
    const rain = new T.LineSegments(rg, new T.LineBasicMaterial({ color: th.rain, transparent: true, opacity: 0.22 })); rain.frustumCulled = false; sc.add(rain);
    dyn.push(t => { rain.position.y = -((t * 160) % 220); });

    // drivers on the podium
    const chars = entries.map((e, i) => {
      const s = SPOTS[i], ch = Drivers.build(e.driver);
      ch.position.set(s.x, 2 + s.h, 1); ch.rotation.y = i === 1 ? 0.18 : i === 2 ? -0.18 : 0;
      sc.add(ch);
      const r = ch.userData.rig;
      [r.lSh, r.rSh].forEach(o => { o.rotation.order = 'XZY'; });
      return { ch, r, e };
    });
    let btl = null, cork = null;
    if (chars[0]) {
      btl = bottle(); btl.rotation.x = Math.PI; btl.position.set(0, -0.6, 0.2); chars[0].r.rHand.add(btl);
      cork = new T.Mesh(new T.CylinderGeometry(0.34, 0.3, 0.8, 10), std('#c9a36a', 0.7, 0));
      cork.position.y = 5.6; btl.add(cork);
    }

    const spray = new Parts(1600, 0.9, true, 70, 1.2), foam = new Parts(300, 2.2, true, 20, 3), confetti = new Parts(1500, 1.5, false, 26, 1.6);
    sc.add(spray.points); sc.add(foam.points); sc.add(confetti.points);

    const cam = new T.PerspectiveCamera(38, 16 / 9, 1, 3000);
    return { sc, cam, dyn, chars, btl, cork, corkV: null, spray, foam, confetti, crowd, flashes, flashT: 0, th, t: 0, fired: {}, fovKick: 0, shake: 0 };
  }

  /* ---------- acting ---------- */
  function actThird(r, t) {
    Drivers.rest(r);
    const breath = Math.sin(t * 1.3) * 0.03;
    r.spine.rotation.x = 0.2 + breath; r.neck.rotation.x = 0.2; r.head.rotation.x = 0.22;
    r.lSh.rotation.set(0.08, 0, 0.03); r.rSh.rotation.set(0.08, 0, -0.03);
    const shake = Math.max(win(t, 0.8, 2.6, 0.3), win(t, 3.3, 4.5, 0.25), win(t, 11.1, 12.4, 0.3) * 0.9, win(t, 12.9, 14.2, 0.3) * 0.7);
    r.head.rotation.y = Math.sin(t * 8.5) * 0.42 * shake;
    // face-palm in his close-up
    const fp = win(t, 4.5, 5.9, 0.3);
    r.rSh.rotation.x = lerp(0.08, -2.05, fp); r.rSh.rotation.y = lerp(0, 0.75, fp); r.rSh.rotation.z = lerp(-0.03, -0.15, fp);
    r.rEl.rotation.x = lerp(-0.15, -2.2, fp); r.head.rotation.x += fp * 0.15;
    // gets sprayed (winner sweeps right ~10.1-11.0): flinch away, arm up
    const hit = win(t, 10.1, 11.1, 0.2);
    r.spine.rotation.y = -(-hit * 0.5); r.spine.rotation.z = -hit * 0.12;
    r.lSh.rotation.x = lerp(r.lSh.rotation.x, -2.1, hit); r.lEl.rotation.x = lerp(-0.15, -1.8, hit);
    // kicks the floor
    const kick = win(t, 2.7, 3.3, 0.15);
    r.rHip.rotation.x = -0.5 * kick * Math.max(0, Math.sin((t - 2.7) * 10)); r.rKnee.rotation.x = 0.4 * kick;
  }

  function actSecond(r, t, chH) {
    Drivers.rest(r);
    const breath = Math.sin(t * 1.6) * 0.02;
    r.spine.rotation.x = -0.04 + breath;
    // crossed arms (base)
    const cross = 1 - Math.max(win(t, 6.3, 7.7, 0.25), win(t, 9.5, 10.9, 0.15), sm((t - 11.6) / 0.3));
    const hips_ = win(t, 6.3, 7.7, 0.25), shield = win(t, 9.5, 10.9, 0.15), clap = sm((t - 11.6) / 0.3);
    const L = { x: -0.7 * cross, y: -1.35 * cross, z: 0, e: -1.2 * cross - 0.15 * (1 - cross) };
    const R = { x: -0.62 * cross, y: 1.35 * cross, z: 0, e: -1.25 * cross - 0.15 * (1 - cross) };
    // hands on hips
    L.y += -1.57 * hips_; L.z += 0.8 * hips_; L.e += -1.45 * hips_;
    R.y += 1.57 * hips_; R.z += -0.8 * hips_; R.e += -1.45 * hips_;
    // shielding from champagne
    L.x += -1.35 * shield; L.y += -0.35 * shield; L.e += -1.55 * shield;
    R.x += -1.25 * shield; R.y += 0.35 * shield; R.e += -1.5 * shield;
    // slow, unimpressed clap
    const cl = Math.max(0, Math.sin(t * 6.5));
    L.x += -1.05 * clap; L.y += -(0.75 + 0.3 * cl) * clap; L.e += -0.95 * clap;
    R.x += -1.05 * clap; R.y += (0.75 + 0.3 * cl) * clap; R.e += -0.95 * clap;
    r.lSh.rotation.set(L.x, L.y, L.z + 0.04); r.rSh.rotation.set(R.x, R.y, R.z - 0.04);
    r.lEl.rotation.x = L.e; r.rEl.rotation.x = R.e;
    r.spine.rotation.y = -0.45 * shield; r.spine.rotation.x += -0.12 * shield;
    // head: side-eye at the winner, eye-roll, tilt
    const look = Math.max(win(t, 0.6, 2.4, 0.3), win(t, 5.9, 6.5, 0.15), win(t, 8.2, 9.4, 0.25));
    r.head.rotation.y = 0.65 * look * (1 - shield) - 0.5 * shield;
    r.head.rotation.z = 0.12 + 0.06 * Math.sin(t * 0.9);
    r.head.rotation.x = -0.28 * win(t, 6.7, 7.4, 0.2);                        // eye-roll
    r.head.rotation.y += Math.sin(t * 7) * 0.12 * win(t, 7.3, 7.9, 0.15);     // "tsk"
    // impatient foot tap (stops while shielding)
    const tap = Math.max(0, Math.sin(t * 8.5)) * (1 - shield);
    r.rHip.rotation.x = -0.12 * tap; r.rKnee.rotation.x = 0.22 * tap;
    r.hips.rotation.z = 0.04; r.lHip.rotation.z = 0.06;                     // weight on one leg
  }

  function actWinner(r, t, b) {
    Drivers.rest(r);
    const bounce = Math.abs(Math.sin(t * 4.2));
    let hipY = 10.9 + bounce * 0.35;
    r.spine.rotation.x = -0.05; r.head.rotation.x = -0.1;
    // phase weights
    const wave = 1 - sm((t - 7.7) / 0.3), shake = win(t, 7.8, 9.05, 0.12), sprayW = win(t, 9.0, 11.5, 0.12), cheer = win(t, 11.5, 13.1, 0.25), swig = sm((t - 13.0) / 0.35);
    // left arm: wave / fist pump, then up for the cheer
    const pump = win(t, 1.6, 2.6, 0.12);
    r.lSh.rotation.set(-0.3 * pump, 0, (2.55 + Math.sin(t * 6.5) * 0.22) * wave * (1 - pump) + 2.9 * pump * wave);
    r.lEl.rotation.x = (-0.35 + Math.sin(t * 6.5 + 1) * 0.35) * wave - 1.6 * pump * wave;
    // right arm holds the bottle: low at rest
    let rx = -0.35, ry = 0, rz = -0.2, re = -0.9;
    rx = lerp(rx, -1.25, shake); re = lerp(re, -1.0 + Math.sin(t * 36) * 0.5, shake); ry = lerp(ry, 0.3, shake);
    const sweep = lerp(lerp(-0.95, 0.95, sm((t - 9.8) / 0.55)), 0, sm((t - 10.95) / 0.4));   // 2nd -> 3rd -> centre (the others stand beside him)
    r.spine.rotation.y = lerp(0, sweep, sprayW); r.hips.rotation.y = lerp(0, sweep * 0.45, sprayW);
    rx = lerp(rx, -1.75, sprayW); re = lerp(re, -0.15, sprayW); ry = lerp(ry, 0, sprayW);
    r.lSh.rotation.x += lerp(0, -0.9, shake + sprayW); r.lSh.rotation.z *= 1 - 0.6 * (shake + sprayW);
    // cheer: both arms up, jumping
    if (cheer > 0) {
      hipY += Math.abs(Math.sin((t - 11.5) * 5.2)) * 2.4 * cheer;
      r.lSh.rotation.set(-0.2 * cheer, 0, lerp(r.lSh.rotation.z, 2.8, cheer)); r.lEl.rotation.x = lerp(r.lEl.rotation.x, -0.2, cheer);
      rx = lerp(rx, -0.2, cheer); rz = lerp(rz, -2.7, cheer); re = lerp(re, -0.25, cheer);
      const k = Math.abs(Math.sin((t - 11.5) * 5.2)); r.lKnee.rotation.x = r.rKnee.rotation.x = (1 - k) * 0.5 * cheer; r.lHip.rotation.x = r.rHip.rotation.x = -(1 - k) * 0.3 * cheer;
    }
    // swig from the bottle
    if (swig > 0) {
      rx = lerp(rx, -2.35, swig); rz = lerp(rz, -0.25, swig); ry = lerp(ry, 0.5, swig); re = lerp(re, -2.25, swig);
      r.head.rotation.x = lerp(r.head.rotation.x, -0.45, swig); r.spine.rotation.x = lerp(r.spine.rotation.x, -0.12, swig);
      r.lSh.rotation.set(0, 0, lerp(r.lSh.rotation.z, 2.7, swig)); r.lEl.rotation.x = -0.6 + Math.sin(t * 5) * 0.15;
    }
    r.rSh.rotation.set(rx, ry, rz); r.rEl.rotation.x = re;
    r.hips.position.y = hipY;
    r.head.rotation.y = Math.sin(t * 1.3) * 0.35 * wave;
  }

  /* ---------- camera ---------- */
  const V = (x, y, z) => new T.Vector3(x, y, z);
  function shot(t) {
    const H = SPOTS.map((s, i) => 2 + s.h + 20.5 - (i ? 0 : 0));
    if (t < 3.2) { const k = sm(t / 3.2); return { p: V(lerp(46, 0, k), lerp(9, 30, k), lerp(195, 112, k)), l: V(0, lerp(24, 27, k), 0), fov: 38, name: 'A', place: 0 }; }
    if (t < 5.9) { const k = sm((t - 3.2) / 2.7), x = SPOTS[2].x; return { p: V(x + lerp(34, 16, k), lerp(H[2] - 2, H[2] + 1, k), lerp(46, 33, k)), l: V(x, H[2] - 1, 0), fov: 30, name: 'B', place: 3 }; }
    if (t < 8.0) { const k = sm((t - 5.9) / 2.1), x = SPOTS[1].x; return { p: V(x - lerp(32, 15, k), lerp(H[1] + 2, H[1] + 1, k), lerp(45, 33, k)), l: V(x, H[1] - 1, 0), fov: 30, name: 'C', place: 2 }; }
    if (t < 11.5) { const k = (t - 8.0) / 3.5, a = lerp(0.55, -0.5, sm(k)), rr = lerp(50, 42, k); return { p: V(Math.sin(a) * rr, lerp(20, 24, k), Math.cos(a) * rr), l: V(0, H[0] - 2, 0), fov: 36, name: 'D', place: 1 }; }
    const k = sm((t - 11.5) / 3.0); return { p: V(lerp(-10, 0, k), lerp(36, 74, k), lerp(64, 178, k)), l: V(0, lerp(30, 24, k), 0), fov: lerp(40, 44, k), name: 'E', place: 0 };
  }

  /* ---------- per-frame ---------- */
  function once(key, fn) { if (!P.fired[key]) { P.fired[key] = true; fn(); } }

  function update(dt) {
    if (!P) return;
    const t = (P.t += dt);
    P.dyn.forEach(f => f(t, dt));
    for (const c of P.crowd) c.g.position.y = Math.max(0, Math.sin(t * c.sp + c.ph)) * c.amp * (t > 11.5 ? 2.2 : 1);
    // camera flashes
    P.flashT -= dt;
    if (P.flashT <= 0) {
      P.flashT = 0.05 + Math.random() * (t > 11.5 ? 0.1 : 0.3);
      const f = P.flashes[Math.floor(Math.random() * P.flashes.length)], c = P.crowd[Math.floor(Math.random() * P.crowd.length)];
      if (c) { f.s.position.set(c.g.position.x, 20 + Math.random() * 4, c.g.position.z); f.a = 1; if (Math.random() < 0.3) Sfx.play('shutter'); }
    }
    for (const f of P.flashes) { f.a = Math.max(0, f.a - dt * 7); f.s.material.opacity = f.a; }

    const [w, s2, s3] = P.chars;
    if (s3) actThird(s3.r, t);
    if (s2) actSecond(s2.r, t);
    if (w) actWinner(w.r, t, P.btl);

    // sound cues
    once('cheer0', () => Sfx.play('cheer', 0.6));
    if (t > 3.35) once('womp', () => Sfx.play('womp'));
    if (t > 6.7) once('hmph', () => Sfx.play('hmph'));
    if (t > 7.8) once('rattle', () => Sfx.play('rattle'));
    if (t > 11.5) once('cheer1', () => Sfx.play('cheer', 1));

    // champagne
    if (w && P.btl) {
      P.btl.updateMatrixWorld(true);
      const base = P.btl.localToWorld(new T.Vector3(0, 2, 0)), tip = P.btl.localToWorld(new T.Vector3(0, 7.2, 0));
      const dir = tip.clone().sub(base).normalize();
      if (t > 9.0 && !P.corkV) {
        P.corkV = dir.clone().multiplyScalar(170).add(new T.Vector3(0, 50, 0));
        const cp = P.cork.getWorldPosition(new T.Vector3()); P.btl.remove(P.cork); P.cork.position.copy(cp); P.sc.add(P.cork);
        Sfx.play('pop'); Sfx.play('fizz', 2.4); P.fovKick = 5; P.shake = 0.8;
        for (let i = 0; i < 80; i++) P.foam.emit(tip.x, tip.y, tip.z, dir.x * 60 + (Math.random() - 0.5) * 40, dir.y * 60 + Math.random() * 30, dir.z * 60 + (Math.random() - 0.5) * 40, 0.4 + Math.random() * 0.4, 1, 0.95, 0.8);
      }
      if (P.corkV) {
        P.corkV.y -= 140 * dt; P.cork.position.addScaledVector(P.corkV, dt); P.cork.rotation.x += dt * 25; P.cork.rotation.z += dt * 17;
        if (P.cork.position.y < 2.4) { P.cork.position.y = 2.4; P.corkV.multiplyScalar(0.4); P.corkV.y = Math.abs(P.corkV.y) * 0.5; }
      }
      if (t > 9.02 && t < 11.45) {
        const n = Math.ceil(520 * dt), pw = t < 9.6 ? 1.25 : 1;
        for (let i = 0; i < n; i++) {
          const sp = (80 + Math.random() * 60) * pw;
          P.spray.emit(tip.x, tip.y, tip.z, dir.x * sp + (Math.random() - 0.5) * 22, dir.y * sp + (Math.random() - 0.5) * 22, dir.z * sp + (Math.random() - 0.5) * 22, 0.7 + Math.random() * 0.6, 0.95, 0.92, 0.75);
        }
      }
    }
    // confetti cannons
    if (t > 11.5 && t < 12.3) {
      const n = Math.ceil(900 * dt), pal = [P.th.neon, P.th.neon2, P.th.accent, '#ffd23a', '#ffffff'].map(c => new T.Color(c));
      for (let i = 0; i < n; i++) {
        const s = Math.random() < 0.5 ? -1 : 1, c = pal[Math.floor(Math.random() * pal.length)];
        P.confetti.emit(s * 70, 4, 30, -s * (30 + Math.random() * 50), 140 + Math.random() * 80, -10 + (Math.random() - 0.5) * 60, 6, c.r, c.g, c.b);
      }
    }
    P.spray.update(dt); P.foam.update(dt); P.confetti.update(dt, true);

    // camera
    const s = shot(t), cam = P.cam;
    P.shake *= Math.pow(0.05, dt); P.fovKick *= Math.pow(0.08, dt);
    const hand = 0.25;
    cam.position.copy(s.p).add(new T.Vector3(Math.sin(t * 1.7) * hand + (Math.random() - 0.5) * P.shake, Math.sin(t * 2.3) * hand + (Math.random() - 0.5) * P.shake, 0));
    cam.lookAt(s.l);
    cam.fov = s.fov - P.fovKick;
    P.info = { t, shot: s.name, place: s.place };
  }

  function render(renderer, W, H, PR) {
    if (!P) return;
    const cam = P.cam;
    cam.aspect = W / H; cam.updateProjectionMatrix();
    const tgt = (typeof Post !== 'undefined') ? Post.target() : null;
    if (tgt) {
      tgt.viewport.set(0, 0, W * PR, H * PR); tgt.scissor.copy(tgt.viewport); tgt.scissorTest = false;
      renderer.setRenderTarget(tgt);
    } else {
      renderer.setRenderTarget(null); renderer.setScissorTest(false); renderer.setViewport(0, 0, W, H);
    }
    renderer.render(P.sc, cam);
    if (tgt) Post.finish({ bloom: 0.6, ca: 0.0012, grain: 0.05, vig: 1.25, time: P.t, split: false, flash: 0, flashColor: '#ffffff' });
  }

  function start(renderer, entries, def) {
    stop();
    P = build(renderer, entries, def);
    update(0);
  }
  function stop() {
    if (!P) return;
    P.sc.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    P = null;
  }

  return { DURATION, start, update, render, stop, info: () => (P ? P.info : null), active: () => !!P };
})();
