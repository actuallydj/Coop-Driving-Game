'use strict';
/* 3D world: roads with real height (bridges, ramps, flyovers), tunnels, water, holograms, scenery,
   cinematic chase camera, particles, light trails. Rendering goes through Post (bloom etc.) when available. */

const Render3D = (function () {
  const T = THREE;
  const BOX = new T.BoxGeometry(1, 1, 1);
  const CYL = new T.CylinderGeometry(1, 1, 1, 14);
  const CYL_LO = new T.CylinderGeometry(1, 1, 1, 8);
  const ctex = Cars3D.ctex;
  const WH = 34;           // barrier height
  const TILE = 100;        // road texture tile length
  const WATER_Y = -36;     // water surface (sunken below street level)
  const INTRO = 4.2;
  let renderer = null, W = 800, H = 600, PR = 1;
  let scene = null, world = null;
  let skidMesh = null, smoke = null, sparks = null, steam = null, rain = [], skyGrp = null;
  let envRT = null, clock = 0;
  const fx = { flash: 0, flashColor: '#ffffff', ca: 0 };
  const _e = new T.Euler(), _q = new T.Quaternion(), _p = new T.Vector3(), _s = new T.Vector3(), UP = new T.Vector3(0, 1, 0);

  function mat4(x, y, z, ex, ey, ez, sx, sy, sz) {
    _e.set(ex || 0, ey || 0, ez || 0, 'YXZ'); _q.setFromEuler(_e); _p.set(x, y, z);
    _s.set(sx == null ? 1 : sx, sy == null ? 1 : sy, sz == null ? 1 : sz);
    return new T.Matrix4().compose(_p, _q, _s);
  }
  function beamM(a, b, r) {
    const d = new T.Vector3().subVectors(b, a), len = d.length();
    const q = new T.Quaternion().setFromUnitVectors(UP, d.normalize());
    return new T.Matrix4().compose(new T.Vector3().addVectors(a, b).multiplyScalar(0.5), q, new T.Vector3(r, len, r));
  }

  /* ---------- merged static geometry (keeps draw calls low) ---------- */
  function MB() { this.m = {}; }
  MB.prototype.add = function (key, geo, m4, uvs) {
    const b = this.m[key] || (this.m[key] = { p: [], n: [], u: [], i: [], o: 0 });
    const pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv;
    const v = new T.Vector3(), nm = new T.Matrix3().getNormalMatrix(m4);
    for (let k = 0; k < pos.count; k++) {
      v.fromBufferAttribute(pos, k).applyMatrix4(m4); b.p.push(v.x, v.y, v.z);
      v.fromBufferAttribute(nor, k).applyMatrix3(nm).normalize(); b.n.push(v.x, v.y, v.z);
      b.u.push(uv.getX(k) * (uvs ? uvs[0] : 1), uv.getY(k) * (uvs ? uvs[1] : 1));
    }
    if (geo.index) for (let k = 0; k < geo.index.count; k++) b.i.push(geo.index.getX(k) + b.o);
    else for (let k = 0; k < pos.count; k++) b.i.push(k + b.o);
    b.o += pos.count;
  };
  MB.prototype.build = function (parent, getMat) {
    for (const key in this.m) {
      const b = this.m[key], g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(b.p, 3));
      g.setAttribute('normal', new T.Float32BufferAttribute(b.n, 3));
      g.setAttribute('uv', new T.Float32BufferAttribute(b.u, 2));
      g.setIndex(b.i);
      g.computeBoundingSphere();
      parent.add(new T.Mesh(g, getMat(key)));
    }
  };

  /* ---------- procedural textures ---------- */
  function rep(t, x, y) { t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(x || 1, y || 1); if (renderer && renderer.capabilities) t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); return t; }

  function roadTex(th, half, emissive) {
    const wTotal = 2 * (half + WALL), pu = 512 / wTotal;
    return rep(ctex(512, 512, (g, cw, ch) => {
      const x0 = WALL * pu, x1 = cw - WALL * pu, ppu = ch / TILE;
      if (!emissive) {
        g.fillStyle = '#0a0911'; g.fillRect(0, 0, cw, ch);
        g.fillStyle = th.asphalt; g.fillRect(x0, 0, x1 - x0, ch);
        for (let i = 0; i < 4200; i++) {
          const v = 18 + Math.random() * 42;
          g.fillStyle = `rgba(${v + 10},${v + 8},${v + 20},${0.25 + Math.random() * 0.3})`;
          g.fillRect(x0 + Math.random() * (x1 - x0), Math.random() * ch, 2, 2);
        }
        g.fillStyle = 'rgba(0,0,0,.25)';
        g.fillRect(x0 + (x1 - x0) * 0.16, 0, (x1 - x0) * 0.12, ch); g.fillRect(x0 + (x1 - x0) * 0.72, 0, (x1 - x0) * 0.12, ch);
        for (let i = 0; i < 4; i++) {
          g.fillStyle = 'rgba(255,255,255,.025)';
          g.fillRect(x0 + Math.random() * (x1 - x0 - 80), Math.random() * ch, 40 + Math.random() * 80, 30 + Math.random() * 60);
        }
        g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 1.2;
        for (let i = 0; i < 6; i++) {
          let x = x0 + Math.random() * (x1 - x0), y = Math.random() * ch; g.beginPath(); g.moveTo(x, y);
          for (let k = 0; k < 6; k++) { x += (Math.random() - 0.5) * 30; y += Math.random() * 20; g.lineTo(x, y); }
          g.stroke();
        }
        g.save(); g.beginPath(); g.rect(0, 0, x0 - 12 * pu, ch); g.rect(x1 + 12 * pu, 0, x0 - 12 * pu, ch); g.clip();
        g.strokeStyle = th.hazard; g.globalAlpha = 0.28; g.lineWidth = 9;
        for (let k = -ch; k < cw + ch; k += 26) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + ch, ch); g.stroke(); }
        g.restore();
      } else { g.fillStyle = '#000'; g.fillRect(0, 0, cw, ch); }
      const k = emissive ? 1 : 0.9;
      g.globalAlpha = k;
      for (let y = 0; y < ch; y += 25 * ppu * 2) {            // rumble curbs
        g.fillStyle = th.neon; g.fillRect(x0 - 10 * pu, y, 10 * pu, 25 * ppu); g.fillRect(x1, y, 10 * pu, 25 * ppu);
        g.fillStyle = '#ffffff'; g.fillRect(x0 - 10 * pu, y + 25 * ppu, 10 * pu, 25 * ppu); g.fillRect(x1, y + 25 * ppu, 10 * pu, 25 * ppu);
      }
      g.fillStyle = '#e8e8f4'; g.fillRect(x0 + 1.5 * pu, 0, 2.6 * pu, ch); g.fillRect(x1 - 4.1 * pu, 0, 2.6 * pu, ch);
      g.fillStyle = th.accent;
      for (let y = 0; y < ch; y += 100 * ppu) g.fillRect(cw / 2 - 1.8 * pu, y, 3.6 * pu, 50 * ppu);
      g.fillStyle = '#cfd0e0'; g.globalAlpha = k * 0.8;
      for (let y = 0; y < ch; y += 100 * ppu) { g.fillRect(cw * 0.25 - pu, y, 2 * pu, 40 * ppu); g.fillRect(cw * 0.75 - pu, y, 2 * pu, 40 * ppu); }
      g.globalAlpha = 1;
    }));
  }

  /* roughness map (green channel). Low values = glossy puddles that mirror the neon. */
  function puddleTex() {
    return rep(ctex(256, 256, (g, w, h) => {
      g.fillStyle = 'rgb(0,150,0)'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 9; i++) {
        const x = Math.random() * w, y = Math.random() * h, r = 14 + Math.random() * 40;
        const gr = g.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, 'rgba(0,25,0,1)'); gr.addColorStop(0.7, 'rgba(0,40,0,.9)'); gr.addColorStop(1, 'rgba(0,150,0,0)');
        g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, r * 0.6, r, 0, 0, 7); g.fill();
      }
      for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(0,${100 + Math.random() * 120},0,.3)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    }));
  }

  function wallTex(col, emissive) {
    return rep(ctex(64, 128, (g, w, h) => {
      g.fillStyle = emissive ? '#000' : '#14121c'; g.fillRect(0, 0, w, h);
      if (!emissive) {
        g.fillStyle = 'rgba(255,255,255,.05)'; g.fillRect(w * 0.25, 0, w * 0.5, h);
        g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 2;
        for (let y = 0; y < h; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
        g.strokeStyle = 'rgba(255,176,0,.5)'; g.lineWidth = 5;
        for (let k = -h; k < h; k += 14) { g.beginPath(); g.moveTo(0, k); g.lineTo(w * 0.22, k + 14); g.stroke(); }
      }
      g.fillStyle = col; g.fillRect(w * 0.8, 0, w * 0.2, h);
      if (emissive) { g.fillStyle = '#fff'; g.fillRect(w * 0.84, 0, w * 0.08, h); }
    }));
  }

  const winCache = {};
  function windowTex(accent) {
    if (winCache[accent]) return winCache[accent];
    const t = rep(ctex(128, 256, (g, w, h) => {
      g.fillStyle = '#04040a'; g.fillRect(0, 0, w, h);
      const warm = ['#ffd27a', '#fff2c0', '#9fe8ff', '#ffb060'];
      for (let r = 0; r < 16; r++) for (let c = 0; c < 8; c++) {
        const roll = Math.random();
        if (roll < 0.46) {
          g.fillStyle = roll < 0.22 ? warm[Math.floor(Math.random() * warm.length)] : accent;
          g.globalAlpha = 0.45 + Math.random() * 0.55;
          g.fillRect(c * 16 + 3, r * 16 + 3, 10, 9);
        }
      }
      g.globalAlpha = 1; g.fillStyle = 'rgba(255,255,255,.06)';
      for (let r = 0; r < 16; r++) g.fillRect(0, r * 16, w, 1);
      g.fillStyle = accent; g.globalAlpha = 0.5; g.fillRect(0, 0, 2, h); g.fillRect(w - 2, 0, 2, h);
    }));
    return (winCache[accent] = t);
  }

  function signTex(text, color, vertical) {
    const w = vertical ? 128 : 512, h = vertical ? 512 : 128;
    return ctex(w, h, (g) => {
      g.fillStyle = 'rgba(4,2,14,.88)'; g.fillRect(0, 0, w, h);
      g.strokeStyle = color; g.lineWidth = 7; g.strokeRect(5, 5, w - 10, h - 10);
      g.fillStyle = color; g.shadowColor = color; g.shadowBlur = 16;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = '900 ' + (vertical ? 60 : 62) + 'px Orbitron,"Hiragino Sans","Yu Gothic","Segoe UI",sans-serif';
      if (vertical) {
        const chars = Array.from(text.replace(/\s/g, '')).slice(0, 7);
        chars.forEach((ch, i) => g.fillText(ch, w / 2, 58 + i * (h - 80) / Math.max(1, chars.length)));
      } else g.fillText(text, w / 2, h / 2 + 3, w - 40);
    });
  }

  /* holographic ad: transparent, scanlines, glitch bars */
  function holoTex(text, sub, color) {
    return ctex(512, 256, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,.10)'); gr.addColorStop(1, 'rgba(255,255,255,.02)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.strokeStyle = color; g.lineWidth = 5; g.strokeRect(6, 6, w - 12, h - 12);
      g.fillStyle = color; g.fillRect(6, 6, 60, 10); g.fillRect(w - 66, h - 16, 60, 10);
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffffff'; g.shadowColor = color; g.shadowBlur = 24;
      g.font = '900 84px Orbitron,"Hiragino Sans","Segoe UI",sans-serif'; g.fillText(text, w / 2, h * 0.43, w - 40);
      g.shadowBlur = 8; g.fillStyle = color; g.font = '700 30px Orbitron,"Hiragino Sans","Segoe UI",sans-serif'; g.fillText(sub, w / 2, h * 0.78, w - 60);
      g.shadowBlur = 0; g.fillStyle = 'rgba(0,0,0,.35)';
      for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1.5);
      g.fillStyle = color; g.globalAlpha = 0.5;
      for (let i = 0; i < 5; i++) g.fillRect(Math.random() * w, Math.random() * h, 40 + Math.random() * 140, 3);
    });
  }

  function chevronTex() {
    return ctex(256, 128, (g, w, h) => {
      g.clearRect(0, 0, w, h); g.strokeStyle = '#fff'; g.lineWidth = 16; g.lineJoin = 'miter';
      for (let i = 0; i < 2; i++) { g.beginPath(); g.moveTo(i * 120 + 30, 14); g.lineTo(i * 120 + 90, h / 2); g.lineTo(i * 120 + 30, h - 14); g.stroke(); }
    });
  }
  function arrowTex(col) {
    return ctex(128, 64, (g, w, h) => {
      g.fillStyle = '#07040f'; g.fillRect(0, 0, w, h);
      g.strokeStyle = col; g.lineWidth = 12; g.shadowColor = col; g.shadowBlur = 10;
      g.beginPath(); g.moveTo(40, 10); g.lineTo(88, h / 2); g.lineTo(40, h - 10); g.stroke();
    });
  }
  function checkerTex() {
    return ctex(128, 32, (g) => {
      for (let y = 0; y < 4; y++) for (let x = 0; x < 16; x++) { g.fillStyle = (x + y) % 2 ? '#0b0b12' : '#f4f4ff'; g.fillRect(x * 8, y * 8, 8, 8); }
    });
  }
  function bannerTex(text, col) {
    return ctex(512, 96, (g, w, h) => {
      g.fillStyle = '#05030c'; g.fillRect(0, 0, w, h); g.strokeStyle = col; g.lineWidth = 6; g.strokeRect(4, 4, w - 8, h - 8);
      g.fillStyle = col; g.shadowColor = col; g.shadowBlur = 18; g.font = '900 52px Orbitron,"Segoe UI",sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, w / 2, h / 2 + 2);
    });
  }
  function groundTex(th) {
    return rep(ctex(256, 256, (g, w, h) => {
      g.fillStyle = th.ground; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 1800; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.03})`; g.fillRect(Math.random() * w, Math.random() * h, 3, 3); }
      g.strokeStyle = th.grid; g.globalAlpha = 0.45; g.lineWidth = 2; g.strokeRect(0, 0, w, h);
      g.globalAlpha = 0.12; g.lineWidth = 1; g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
    }), 1 / 260, 1 / 260);
  }
  /* tileable wave normal map for water */
  function waterNormalTex() {
    const N = 128, hgt = new Float32Array(N * N), waves = [];
    for (let i = 0; i < 9; i++) waves.push([1 + Math.floor(Math.random() * 6), Math.floor(Math.random() * 7) - 3, Math.random() * 6.28, 0.5 + Math.random()]);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let v = 0; for (const w of waves) v += Math.sin((w[0] * x + w[1] * y) / N * 6.2832 + w[2]) * w[3] / w[0];
      hgt[y * N + x] = v;
    }
    const t = ctex(N, N, (g) => {
      const img = g.createImageData(N, N);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const dx = hgt[y * N + (x + 1) % N] - hgt[y * N + (x - 1 + N) % N], dy = hgt[((y + 1) % N) * N + x] - hgt[((y - 1 + N) % N) * N + x];
        let nx = -dx * 2.2, ny = -dy * 2.2, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
        const k = (y * N + x) * 4; img.data[k] = (nx * 0.5 + 0.5) * 255; img.data[k + 1] = (ny * 0.5 + 0.5) * 255; img.data[k + 2] = (nz * 0.5 + 0.5) * 255; img.data[k + 3] = 255;
      }
      g.putImageData(img, 0, 0);
    });
    if (T.LinearEncoding) t.encoding = T.LinearEncoding;
    return rep(t, 1 / 180, 1 / 180);
  }

  /* ---------- particles ---------- */
  function PSys(max, size, drag, grav) {
    this.max = max; this.n = 0; this.drag = drag; this.grav = grav;
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 3); this.vel = new Float32Array(max * 3);
    this.base = new Float32Array(max * 3); this.life = new Float32Array(max); this.ml = new Float32Array(max);
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(this.pos, 3)); g.setAttribute('color', new T.BufferAttribute(this.col, 3));
    this.geo = g;
    this.points = new T.Points(g, new T.PointsMaterial({
      size, map: Cars3D.glowTexture(), vertexColors: true, transparent: true, depthWrite: false,
      blending: T.AdditiveBlending, sizeAttenuation: true
    }));
    this.points.frustumCulled = false;
  }
  PSys.prototype.emit = function (x, y, z, vx, vy, vz, life, r, g, b) {
    const i = this.n++ % this.max, k = i * 3;
    this.pos[k] = x; this.pos[k + 1] = y; this.pos[k + 2] = z;
    this.vel[k] = vx; this.vel[k + 1] = vy; this.vel[k + 2] = vz;
    this.base[k] = r; this.base[k + 1] = g; this.base[k + 2] = b;
    this.life[i] = this.ml[i] = life;
  };
  PSys.prototype.update = function (dt) {
    for (let i = 0; i < this.max; i++) {
      const k = i * 3;
      if (this.life[i] > 0) {
        this.life[i] -= dt;
        if (this.life[i] <= 0) { this.col[k] = this.col[k + 1] = this.col[k + 2] = 0; continue; }
        const d = Math.max(0, 1 - this.drag * dt);
        this.vel[k] *= d; this.vel[k + 1] = this.vel[k + 1] * d - this.grav * dt; this.vel[k + 2] *= d;
        this.pos[k] += this.vel[k] * dt; this.pos[k + 1] += this.vel[k + 1] * dt; this.pos[k + 2] += this.vel[k + 2] * dt;
        const f = this.life[i] / this.ml[i], fade = f * Math.min(1, (1 - f) * 6 + 0.2);
        this.col[k] = this.base[k] * fade; this.col[k + 1] = this.base[k + 1] * fade; this.col[k + 2] = this.base[k + 2] * fade;
      }
    }
    this.geo.attributes.position.needsUpdate = true; this.geo.attributes.color.needsUpdate = true;
  };

  /* ---------- reflections: a small neon "environment" baked into a PMREM ---------- */
  function buildEnv(th, sc) {
    try {
      const es = new T.Scene(), R = 40;
      const geo = new T.SphereGeometry(R, 32, 16), pos = geo.attributes.position, cols = [], tmp = new T.Color();
      const c1 = new T.Color(th.sky1), c2 = new T.Color(th.sky2), c3 = new T.Color(th.sky3), gr = new T.Color(th.ground);
      for (let i = 0; i < pos.count; i++) {
        const cy = pos.getY(i) / R;
        if (cy < 0) tmp.copy(gr).lerp(c2, Math.max(0, 1 + cy * 3) * 0.4);
        else if (cy < 0.25) tmp.copy(c3).lerp(c2, cy / 0.25);
        else tmp.copy(c2).lerp(c1, Math.min(1, (cy - 0.25) / 0.5));
        cols.push(tmp.r, tmp.g, tmp.b);
      }
      geo.setAttribute('color', new T.Float32BufferAttribute(cols, 3));
      es.add(new T.Mesh(geo, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide })));
      for (let i = 0; i < 26; i++) {
        const a = i / 26 * Math.PI * 2 + Math.random() * 0.2, c = th.palette[i % th.palette.length];
        const m = new T.Mesh(BOX, new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(1.6) }));
        m.position.set(Math.cos(a) * 30, 1 + Math.random() * 12, Math.sin(a) * 30);
        m.scale.set(2 + Math.random() * 5, 0.6 + Math.random() * 5, 2 + Math.random() * 5);
        m.lookAt(0, m.position.y, 0); es.add(m);
      }
      for (let i = 0; i < 4; i++) {
        const m = new T.Mesh(BOX, new T.MeshBasicMaterial({ color: 0xffffff }));
        m.position.set((i - 1.5) * 12, 30, 0); m.scale.set(1.2, 0.3, 40); es.add(m);
      }
      const pm = new T.PMREMGenerator(renderer);
      envRT = pm.fromScene(es, 0.03, 0.1, 100);
      pm.dispose();
      sc.environment = envRT.texture;
    } catch (e) { envRT = null; }
  }

  /* ---------- the world ---------- */
  function buildWorld(def, track) {
    const th = def.theme, half = def.width / 2, S = track.samples, N = track.N, L = track.length, stepL = L / N;
    const sc = new T.Scene();
    const fogCol = new T.Color(th.fog).lerp(new T.Color(th.sky3), 0.18).lerp(new T.Color(0x04030a), 0.3);
    sc.fog = new T.FogExp2(fogCol, 0.00026);   // denser, darker haze: neon reads as glowing pockets in the murk
    const dyn = [];
    const mats = {};
    const col = c => new T.Color(c);
    const getMat = key => mats[key] || (mats[key] = makeMat(key));
    function makeMat(key) {
      const std = (c, r, m, o) => new T.MeshStandardMaterial(Object.assign({ color: c, roughness: r, metalness: m }, o || {}));
      if (key.startsWith('bld')) {
        const t = windowTex(th.palette[+key.slice(3) % th.palette.length]);
        return std(0x1c1b2a, 0.45, 0.5, { map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: 0.7, envMapIntensity: 0.45 });
      }
      if (key.startsWith('cont')) { const cc = ['#ff6a00', '#2b7bff', '#00b8d4', '#f2c200', '#e0207a', '#3ddc4a', '#c9d0e4']; const c = cc[+key.slice(4) % 7]; return std(c, 0.55, 0.35, { emissive: c, emissiveIntensity: 0.07 }); }
      switch (key) {
        case 'dark': return std(0x16141f, 0.55, 0.5);
        case 'conc': return std(0x2b2836, 0.85, 0.1);
        case 'steel': return std(0x3a3f52, 0.35, 0.85);
        case 'neonA': return new T.MeshBasicMaterial({ color: th.neon, side: T.DoubleSide });
        case 'neonB': return new T.MeshBasicMaterial({ color: th.neon2, side: T.DoubleSide });
        case 'accent': return new T.MeshBasicMaterial({ color: th.accent, side: T.DoubleSide });
        case 'hazard': return new T.MeshBasicMaterial({ color: th.hazard });
        case 'red': return new T.MeshBasicMaterial({ color: 0xff2040 });
        case 'white': return new T.MeshBasicMaterial({ color: 0xfff2d0 });
        case 'deck': return std(0x14121c, 0.7, 0.4, { side: T.DoubleSide });
        case 'tunnel': return std(0x15131e, 0.6, 0.5, { side: T.DoubleSide });
        case 'tank': return std(0x2a3140, 0.4, 0.7);
        case 'hull': return std(0x101a2a, 0.45, 0.6);
        case 'barrel': return std(0xd9b800, 0.5, 0.3, { emissive: 0x3a2f00 });
        case 'reactor': return std(0x1a1020, 0.45, 0.7);
        case 'tower': return std(0x2a2430, 0.8, 0.2, { side: T.DoubleSide });
        case 'glassband': return new T.MeshBasicMaterial({ color: th.palette[1] });
      }
      return std(0x444444, 0.6, 0.2);
    }

    buildEnv(th, sc);

    // ----- sky -----
    skyGrp = new T.Group();
    {
      const geo = new T.SphereGeometry(9000, 32, 18), pos = geo.attributes.position, cols = [];
      const c1 = col(th.sky1), c2 = col(th.sky2), c3 = col(th.sky3), tmp = new T.Color();
      for (let i = 0; i < pos.count; i++) {
        const cy = pos.getY(i) / 9000;
        if (cy < 0) tmp.copy(fogCol);
        else if (cy < 0.18) tmp.copy(c3).lerp(c2, Math.pow(cy / 0.18, 0.7));
        else tmp.copy(c2).lerp(c1, Math.min(1, (cy - 0.18) / 0.5));
        cols.push(tmp.r, tmp.g, tmp.b);
      }
      geo.setAttribute('color', new T.Float32BufferAttribute(cols, 3));
      const m = new T.Mesh(geo, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide, fog: false, depthWrite: false }));
      m.renderOrder = -10; skyGrp.add(m);
      const glow = new T.Sprite(new T.SpriteMaterial({ map: Cars3D.glowTexture(), color: th.sky3, blending: T.AdditiveBlending, fog: false, depthWrite: false, transparent: true, opacity: 0.3 }));
      glow.scale.set(6000, 6000, 1); glow.position.set(3200, 1200, -7400); skyGrp.add(glow);
      const moon = new T.Sprite(new T.SpriteMaterial({ map: Cars3D.glowTexture(), color: 0xffffff, fog: false, depthWrite: false, transparent: true, opacity: 0.3 }));
      moon.scale.set(700, 700, 1); moon.position.set(3200, 1300, -7400); skyGrp.add(moon);
      const sp = [];
      for (let i = 0; i < 500; i++) {
        const a = Math.random() * 6.283, e = 0.25 + Math.random() * 1.2;
        sp.push(Math.cos(a) * Math.cos(e) * 8500, Math.sin(e) * 8500, Math.sin(a) * Math.cos(e) * 8500);
      }
      const sg = new T.BufferGeometry(); sg.setAttribute('position', new T.Float32BufferAttribute(sp, 3));
      skyGrp.add(new T.Points(sg, new T.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.55, depthWrite: false })));
    }
    sc.add(skyGrp);

    // ----- lights -----
    sc.add(new T.HemisphereLight(col(th.sky2).lerp(new T.Color(0x0a1830), 0.5), col(th.ground), 0.5));
    const dl1 = new T.DirectionalLight(col(th.neon), 0.38); dl1.position.set(1, 0.7, 0.4); sc.add(dl1);
    const dl2 = new T.DirectionalLight(col(th.neon2), 0.34); dl2.position.set(-1, 0.6, -0.5); sc.add(dl2);
    const dl3 = new T.DirectionalLight(col(th.sky3), 0.22); dl3.position.set(0.6, 0.25, -1); sc.add(dl3);

    const cx = (track.bounds.minX + track.bounds.maxX) / 2, cz = (track.bounds.minY + track.bounds.maxY) / 2;

    // ----- ground (with holes where the water is) -----
    {
      const E = 26000, sh = new T.Shape();
      sh.moveTo(cx - E, -(cz - E)); sh.lineTo(cx + E, -(cz - E)); sh.lineTo(cx + E, -(cz + E)); sh.lineTo(cx - E, -(cz + E)); sh.closePath();
      track.water.forEach(w => { const hp = new T.Path(); w.forEach((p, i) => i ? hp.lineTo(p[0], -p[1]) : hp.moveTo(p[0], -p[1])); hp.closePath(); sh.holes.push(hp); });
      const gg = new T.ShapeGeometry(sh); gg.rotateX(-Math.PI / 2);
      const gm = new T.Mesh(gg, new T.MeshStandardMaterial({ map: groundTex(th), roughness: 0.55, metalness: 0.25 }));
      gm.position.y = -2; sc.add(gm);
    }

    // ----- water: sunken basins with embankments, reflective animated surface -----
    if (track.water.length) {
      const nt = waterNormalTex();
      const wm = new T.MeshStandardMaterial({
        color: th.water, roughness: 0.08, metalness: 0.9, normalMap: nt, normalScale: new T.Vector2(0.45, 0.45),
        emissive: th.waterGlow, emissiveIntensity: 0.06, envMapIntensity: 1.3
      });
      dyn.push(t => { nt.offset.set(t * 0.004, t * 0.0027); });
      track.water.forEach(w => {
        const sh = new T.Shape(); w.forEach((p, i) => i ? sh.lineTo(p[0], -p[1]) : sh.moveTo(p[0], -p[1])); sh.closePath();
        const g = new T.ShapeGeometry(sh); g.rotateX(-Math.PI / 2);
        const m = new T.Mesh(g, wm); m.position.y = WATER_Y; sc.add(m);
        const pos = [], idx = []; let v = 0;
        for (let i = 0; i < w.length; i++) {
          const a = w[i], b = w[(i + 1) % w.length];
          pos.push(a[0], -2, a[1], b[0], -2, b[1], a[0], WATER_Y - 10, a[1], b[0], WATER_Y - 10, b[1]);
          idx.push(v, v + 2, v + 1, v + 1, v + 2, v + 3); v += 4;
        }
        const eg = new T.BufferGeometry(); eg.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); eg.setIndex(idx); eg.computeVertexNormals();
        sc.add(new T.Mesh(eg, new T.MeshStandardMaterial({ color: 0x1d1b26, roughness: 0.8, metalness: 0.2, side: T.DoubleSide })));
        const lp = []; w.forEach(p => lp.push(p[0], -1, p[1])); lp.push(w[0][0], -1, w[0][1]);
        const lg = new T.BufferGeometry(); lg.setAttribute('position', new T.Float32BufferAttribute(lp, 3));
        sc.add(new T.Line(lg, new T.LineBasicMaterial({ color: th.waterGlow })));
      });
    }

    // ----- road geometry helpers -----
    const idxAll = []; for (let i = 0; i < N; i++) idxAll.push(i); idxAll.push(0);
    function loft(idxs, prof, vs, material) {
      const pos = [], uv = [], ind = []; let vert = 0;
      for (let sgm = 0; sgm < prof.length - 1; sgm++) {
        const p0 = prof[sgm], p1 = prof[sgm + 1], base = vert;
        for (let j = 0; j < idxs.length; j++) {
          const s = S[idxs[j]], d = j * stepL / vs;
          pos.push(s.x + s.nx * p0.l, s.h + p0.y, s.y + s.ny * p0.l, s.x + s.nx * p1.l, s.h + p1.y, s.y + s.ny * p1.l);
          uv.push(p0.u || 0, d, p1.u || 0, d); vert += 2;
        }
        for (let j = 0; j < idxs.length - 1; j++) { const a = base + 2 * j; ind.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
      g.setIndex(ind); g.computeVertexNormals(); g.computeBoundingSphere();
      const m = new T.Mesh(g, material); sc.add(m); return m;
    }
    const tm = (s, lat, fwd, y, sx, sy, sz, ex, ey, ez) =>
      mat4(s.x + s.nx * lat + s.tx * fwd, s.h + y, s.y + s.ny * lat + s.ty * fwd, ex, -s.ang + (ey || 0), ez, sx, sy, sz);
    const wp = (s, lat, y) => new T.Vector3(s.x + s.nx * lat, s.h + y, s.y + s.ny * lat);
    const off = half + WALL;
    const mbS = new MB();

    // ----- road surface (wet, reflective) -----
    {
      const rm = new T.MeshStandardMaterial({
        map: roadTex(th, half, false), emissiveMap: roadTex(th, half, true), emissive: 0xffffff, emissiveIntensity: 0.32,
        roughness: 1, roughnessMap: puddleTex(), metalness: 0.45, envMapIntensity: 1.1
      });
      const road = loft(idxAll, [{ l: -off, y: 0, u: 0 }, { l: off, y: 0, u: 1 }], TILE, rm);
      road.material.polygonOffset = true; road.material.polygonOffsetFactor = 1; road.material.polygonOffsetUnits = 1;
      loft(idxAll, [{ l: -off, y: 0 }, { l: -off, y: -14 }, { l: off, y: -14 }, { l: off, y: 0 }], 80, getMat('deck'));
      loft(idxAll, [{ l: -off + 6, y: -14.4 }, { l: -off + 14, y: -14.4 }], 80, getMat('neonB'));
      loft(idxAll, [{ l: off - 14, y: -14.4 }, { l: off - 6, y: -14.4 }], 80, getMat('neonA'));
      const wl = new T.MeshStandardMaterial({ map: wallTex(th.neon2, false), emissiveMap: wallTex(th.neon2, true), emissive: 0xffffff, emissiveIntensity: 0.6, roughness: 0.5, metalness: 0.5, side: T.DoubleSide });
      const wr = new T.MeshStandardMaterial({ map: wallTex(th.neon, false), emissiveMap: wallTex(th.neon, true), emissive: 0xffffff, emissiveIntensity: 0.6, roughness: 0.5, metalness: 0.5, side: T.DoubleSide });
      loft(idxAll, [{ l: -off, y: 0, u: 0 }, { l: -off, y: WH, u: 1 }, { l: -off - 7, y: WH, u: 1 }], TILE, wl);
      loft(idxAll, [{ l: off, y: 0, u: 0 }, { l: off, y: WH, u: 1 }, { l: off + 7, y: WH, u: 1 }], TILE, wr);
    }

    // ----- pillars under raised sections and bridges over water -----
    const underRoad = (x, y, h, idx) => {
      for (let j = 0; j < N; j++) {
        const dj = Math.min(Math.abs(j - idx), N - Math.abs(j - idx));
        if (dj < 25) continue;
        if (Math.hypot(S[j].x - x, S[j].y - y) < half + WALL + 45 && S[j].h < h - 30) return true;
      }
      return false;
    };
    for (let k = 0; k < N; k += 5) {
      const s = S[k];
      if ((s.h < 22 && !s.water) || s.tunnel) continue;
      const bottom = s.water ? WATER_Y - 4 : -2;
      for (const side of [-1, 1]) {
        const lat = side * (off - 12), x = s.x + s.nx * lat, y = s.y + s.ny * lat;
        if (underRoad(x, y, s.h, k)) continue;
        const top = s.h - 12, hgt = top - bottom;
        if (hgt < 4) continue;
        mbS.add('conc', BOX, mat4(x, bottom + hgt / 2, y, 0, -s.ang, 0, 16, hgt, 16));
        const nk = side < 0 ? 'neonB' : 'neonA';
        if (hgt > 50) mbS.add(nk, BOX, mat4(x, bottom + 26, y, 0, -s.ang, 0, 17.2, 2.4, 17.2));
        mbS.add(nk, BOX, mat4(x, top - 10, y, 0, -s.ang, 0, 17.2, 2.4, 17.2));
      }
      if (s.water) mbS.add('steel', BOX, tm(s, 0, 0, -18, 10, 6, 2 * off));
    }

    // steel arches over low water crossings (canal / lake bridges)
    {
      const runs = []; let st = -1;
      for (let k = 0; k <= N; k++) {
        const ok = k < N && S[k].water && S[k].h < 60 && !S[k].tunnel;
        if (ok && st < 0) st = k;
        if (!ok && st >= 0) { if (k - st >= 5) runs.push([st, k - 1]); st = -1; }
      }
      runs.forEach(([a, b]) => {
        const len = b - a, peak = Math.min(130, 50 + len * 3.5);
        for (const side of [-1, 1]) {
          const lat = side * (off + 4), nk = side < 0 ? 'neonB' : 'neonA';
          let prev = null;
          for (let k = a; k <= b; k++) {
            const f = (k - a) / Math.max(1, len), y = WH + 4 + peak * 4 * f * (1 - f);
            const p = wp(S[k], lat, y);
            if (prev) { mbS.add('steel', CYL_LO, beamM(prev, p, 3.2)); mbS.add(nk, CYL_LO, beamM(prev.clone().setY(prev.y + 3.5), p.clone().setY(p.y + 3.5), 0.9)); }
            if ((k - a) % 2 === 0) mbS.add('steel', CYL_LO, beamM(wp(S[k], lat, WH), p, 1.4));
            prev = p;
          }
        }
        for (let k = a + 2; k < b - 1; k += 3) {
          const f = (k - a) / Math.max(1, len), y = WH + 4 + peak * 4 * f * (1 - f);
          if (y > WH + 60) mbS.add('steel', CYL_LO, beamM(wp(S[k], -(off + 4), y), wp(S[k], off + 4, y), 1.8));
        }
      });
    }

    // ----- cable-stayed towers on the longest high water span -----
    {
      let bs = 0, bl = 0, cs = -1;
      for (let k = 0; k <= N; k++) {
        const hi = k < N && S[k].h > 90 && S[k].water;
        if (hi && cs < 0) cs = k;
        if (!hi && cs >= 0) { if (k - cs > bl) { bl = k - cs; bs = cs; } cs = -1; }
      }
      if (bl >= 12) {
        for (const f of [0.25, 0.75]) {
          const ti = Math.round(bs + bl * f) % N, s = S[ti], tx = s.h + 430;
          for (const side of [-1, 1]) {
            const lat = side * (off + 32), px = s.x + s.nx * lat, pz = s.y + s.ny * lat, nk = side < 0 ? 'neonB' : 'neonA';
            mbS.add('steel', BOX, mat4(px, (tx + WATER_Y) / 2, pz, 0, -s.ang, 0, 26, tx - WATER_Y, 26));
            for (const e of [-1, 1]) mbS.add(nk, BOX, mat4(px + s.nx * e * 13.6, (tx + WATER_Y) / 2, pz + s.ny * e * 13.6, 0, -s.ang, 0, 1.8, tx - WATER_Y, 1.8));
            mbS.add('red', BOX, mat4(px, tx + 6, pz, 0, -s.ang, 0, 7, 7, 7));
            const top = new T.Vector3(px, tx, pz);
            for (let d = -72; d <= 72; d += 6) {
              if (Math.abs(d) < 6) continue;
              const s2 = S[(ti + d + N) % N];
              mbS.add(nk, CYL_LO, beamM(top, wp(s2, side * (off - 8), WH), 0.7));
            }
          }
          mbS.add('steel', BOX, tm(s, 0, 0, 230, 22, 16, 2 * (off + 32) + 26));
          mbS.add('steel', BOX, tm(s, 0, 0, 422, 22, 16, 2 * (off + 32) + 26));
          mbS.add('neonA', BOX, tm(s, 0, 11.5, 230, 1.5, 3, 2 * (off + 32)));
        }
      }
    }

    // ----- street lamps (merged poles + additive glow points) -----
    const glowPos = [], glowCol = [];
    const glow = (x, y, z, c) => { const cc = new T.Color(c); glowPos.push(x, y, z); glowCol.push(cc.r, cc.g, cc.b); };
    for (let k = 0; k < N; k += 6) {
      const s = S[k];
      if (s.tunnel) continue;
      for (const side of [-1, 1]) {
        const lat = side * (off + 12), c = th.palette[((k / 6 | 0) + (side > 0 ? 1 : 0)) % th.palette.length];
        mbS.add('dark', BOX, tm(s, lat, 0, 48, 4, 96, 4));
        mbS.add('dark', BOX, tm(s, lat - side * 9, 0, 95, 4, 3, 22));
        const kc = ['neonA', 'neonB', 'accent', 'white'][((k / 6 | 0) + (side > 0 ? 2 : 0)) % 4];
        mbS.add(kc, BOX, tm(s, lat - side * 14, 0, 93, 12, 2.5, 6));
        const p = wp(s, lat - side * 14, 93); glow(p.x, p.y, p.z, c);
      }
    }

    // ----- lantern strings across the road (Kabuki market) -----
    if (def.decor === 'city') {
      for (let k = 3; k < N; k += 9) {
        const s = S[k];
        if (s.tunnel || s.h > 10 || s.covered) continue;
        const a = wp(s, -(off + 12), 90), b = wp(s, off + 12, 90);
        for (let q = 0; q <= 14; q++) {
          const f = q / 14, sag = 26 * 4 * f * (1 - f);
          glow(a.x + (b.x - a.x) * f, 90 + s.h - sag, a.z + (b.z - a.z) * f, th.palette[(q + k) % th.palette.length]);
        }
      }
    }

    // ----- tunnels -----
    track.tunnels.forEach(tn => {
      const idxs = []; for (let i = tn.a; i !== (tn.b + 1) % N; i = (i + 1) % N) idxs.push(i);
      const ow = off + 16, TH = 100;
      const prof = [{ l: -ow, y: 0 }, { l: -ow, y: TH - 24 }, { l: -ow + 24, y: TH }, { l: ow - 24, y: TH }, { l: ow, y: TH - 24 }, { l: ow, y: 0 }];
      loft(idxs, prof, 80, getMat('tunnel'));
      for (const lat of [-half * 0.55, 0, half * 0.55]) loft(idxs, [{ l: lat - 4, y: TH - 1.5 }, { l: lat + 4, y: TH - 1.5 }], 80, getMat(lat < 0 ? 'neonB' : lat > 0 ? 'neonA' : 'accent'));
      for (const side of [-1, 1]) loft(idxs, [{ l: side * (ow - 1), y: 20 }, { l: side * (ow - 1), y: 27 }], 80, getMat(side < 0 ? 'neonB' : 'neonA'));
      // ribs: the strobing frames that sell the speed
      idxs.forEach((i, j) => {
        if (j % 3) return;
        const s = S[i], nk = (j / 3) % 4 === 0 ? 'neonA' : 'steel';
        mbS.add('steel', BOX, tm(s, -ow + 3, 0, TH / 2 - 10, 6, TH - 24, 6));
        mbS.add('steel', BOX, tm(s, ow - 3, 0, TH / 2 - 10, 6, TH - 24, 6));
        mbS.add(nk, BOX, tm(s, 0, 0, TH - 3, 5, 3, 2 * ow - 44));
      });
      for (const e of [tn.a, tn.b]) {
        const s = S[e % N];
        mbS.add('steel', BOX, tm(s, -ow - 6, 0, (TH + 40) / 2, 22, TH + 40, 14));
        mbS.add('steel', BOX, tm(s, ow + 6, 0, (TH + 40) / 2, 22, TH + 40, 14));
        mbS.add('dark', BOX, tm(s, 0, 0, TH + 26, 26, 52, 2 * ow + 30));
        mbS.add('neonA', BOX, tm(s, 0, -13.5, TH + 4, 1.4, 4, 2 * ow + 30));
        mbS.add('neonB', BOX, tm(s, 0, -13.5, TH + 48, 1.4, 4, 2 * ow + 30));
        mbS.add('neonB', BOX, tm(s, -ow, -11.5, TH / 2, 1.4, TH, 3)); mbS.add('neonB', BOX, tm(s, ow, -11.5, TH / 2, 1.4, TH, 3));
        const sm = new T.MeshBasicMaterial({ map: signTex(th.signs[(e * 7) % th.signs.length], th.palette[e % th.palette.length], false), side: T.DoubleSide });
        const p = new T.Mesh(new T.PlaneGeometry(2 * ow - 30, 44), sm);
        const fwd = e === tn.a ? -1 : 1;
        p.position.copy(wp(s, 0, TH + 26)).add(new T.Vector3(s.tx * 13.6 * fwd, 0, s.ty * 13.6 * fwd));
        p.rotation.y = Math.atan2(s.tx * fwd, s.ty * fwd);
        sc.add(p);
      }
    });

    // ----- overpasses / gantries across the road -----
    (track.gantryIdx || []).forEach((k, gi) => {
      const s = S[k];
      for (let j = 0; j < N; j++) {
        const dj = Math.min(Math.abs(j - k), N - Math.abs(j - k));
        if (dj > 12 && Math.hypot(S[j].x - s.x, S[j].y - s.y) < 320) return;
      }
      for (let j = -6; j <= 6; j++) if (S[(k + j + N) % N].tunnel) return;
      const span = 2 * (off + 26) + 16, Hg = def.decor === 'harbor' ? 200 : 150;
      for (const side of [-1, 1]) mbS.add(def.decor === 'toxic' ? 'steel' : 'dark', BOX, tm(s, side * (off + 20), 0, Hg / 2, 16, Hg, 16));
      if (def.decor === 'city') {
        mbS.add('dark', BOX, tm(s, 0, 0, Hg + 6, 34, 30, span));
        mbS.add('glassband', BOX, tm(s, 0, 17.2, Hg + 8, 0.6, 12, span - 20));
        mbS.add('glassband', BOX, tm(s, 0, -17.2, Hg + 8, 0.6, 12, span - 20));
        mbS.add('neonA', BOX, tm(s, 0, 0, Hg - 10, 36, 1.8, span));
        mbS.add('neonB', BOX, tm(s, 0, 0, Hg + 22, 36, 1.8, span));
      } else if (def.decor === 'harbor') {
        mbS.add('hazard', BOX, tm(s, 0, 0, Hg + 6, 22, 20, span));
        mbS.add('dark', BOX, tm(s, 0, 0, Hg - 8, 30, 3, span));
        for (let q = -2; q <= 2; q++) mbS.add('dark', BOX, tm(s, q * (span / 5), 0, Hg - 30, 3, 40, 3));
        mbS.add('red', BOX, tm(s, -(off + 20), 0, Hg + 20, 8, 8, 8)); mbS.add('red', BOX, tm(s, (off + 20), 0, Hg + 20, 8, 8, 8));
        for (const side of [-1, 1]) mbS.add('dark', CYL_LO, beamM(wp(s, side * (off + 20), 30), wp(s, side * (off - 20), Hg - 8), 2));
      } else {
        for (let q = 0; q < 3; q++) {
          mbS.add('steel', CYL, beamM(wp(s, -span / 2, Hg + q * 14 - 6), wp(s, span / 2, Hg + q * 14 - 6), q === 1 ? 10 : 7));
          for (let r = -4; r <= 4; r += 2) {
            const c = wp(s, r * span / 10, Hg + q * 14 - 6);
            mbS.add(q === 1 ? 'neonB' : 'neonA', CYL, beamM(new T.Vector3(c.x - s.tx * 1.2, c.y, c.z - s.ty * 1.2), new T.Vector3(c.x + s.tx * 1.2, c.y, c.z + s.ty * 1.2), q === 1 ? 11 : 8));
          }
        }
        mbS.add('red', BOX, tm(s, 0, 0, Hg + 32, 6, 6, 6));
      }
      for (let q = -2; q <= 2; q++) mbS.add(q % 2 ? 'neonB' : 'neonA', BOX, tm(s, q * span / 6, 18, Hg - 14, 3, 3, 3));
      // holo screen hanging from the gantry, facing oncoming traffic
      const hm = new T.MeshBasicMaterial({ map: holoTex(th.signs[(gi * 3) % th.signs.length], 'NIGHT CITY  //  ' + def.name.toUpperCase(), th.palette[gi % th.palette.length]), transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
      const hp = new T.Mesh(new T.PlaneGeometry(150, 75), hm);
      hp.position.copy(wp(s, (gi % 2 ? 1 : -1) * half * 0.45, Hg - 52)).add(new T.Vector3(-s.tx * 20, 0, -s.ty * 20));
      hp.rotation.y = Math.atan2(-s.tx, -s.ty);
      sc.add(hp);
      dyn.push(t => { hm.opacity = Math.sin(t * 0.7 + gi * 2) > 0.92 ? 0.25 + Math.random() * 0.5 : 0.85 + 0.1 * Math.sin(t * 13 + gi); });
    });

    // ----- start / finish arch -----
    {
      const s = S[0], Hs = 150;
      for (const side of [-1, 1]) mbS.add('steel', BOX, tm(s, side * (off + 16), 0, Hs / 2, 18, Hs, 18));
      mbS.add('steel', BOX, tm(s, 0, 0, Hs + 8, 22, 18, 2 * (off + 16) + 18));
      mbS.add('neonA', BOX, tm(s, 0, 11.5, Hs - 2, 1.4, 2.2, 2 * (off + 16)));
      for (let i = -3; i <= 3; i++) mbS.add(['neonA', 'neonB', 'accent', 'white'][Math.abs(i) % 4], BOX, tm(s, i * 38, 11.5, Hs + 18, 1.6, 6, 12));
      const bm = new T.MeshBasicMaterial({ map: bannerTex('START / FINISH', th.neon) });
      const ban = new T.Mesh(new T.PlaneGeometry(300, 56), bm);
      ban.position.set(s.x + s.tx * 12, s.h + Hs + 40, s.y + s.ty * 12); ban.rotation.y = Math.atan2(s.tx, s.ty); sc.add(ban);
      const ban2 = ban.clone(); ban2.position.set(s.x - s.tx * 12, s.h + Hs + 40, s.y - s.ty * 12); ban2.rotation.y = Math.atan2(-s.tx, -s.ty); sc.add(ban2);
      const ck = new T.Mesh(new T.PlaneGeometry(24, 2 * half).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: rep(checkerTex(), 1, 1), polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
      ck.position.set(s.x, s.h + 0.5, s.y); ck.rotation.y = -s.ang; sc.add(ck);
    }

    // ----- boost pads -----
    {
      const ct = rep(chevronTex(), 2, 1);
      const pm = new T.MeshBasicMaterial({ map: ct, color: th.accent, transparent: true, blending: T.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
      track.boosts.forEach(b => {
        const s = S[b.idx], grp = new T.Group();
        grp.position.set(s.x + s.nx * b.off, s.h + 0.7, s.y + s.ny * b.off); grp.rotation.y = -s.ang;
        grp.add(new T.Mesh(new T.PlaneGeometry(80, 92).rotateX(-Math.PI / 2), pm));
        const base = new T.Mesh(new T.PlaneGeometry(80, 92).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: th.neon, transparent: true, opacity: 0.18, blending: T.AdditiveBlending, depthWrite: false }));
        base.position.y = -0.1; grp.add(base);
        sc.add(grp);
        glow(s.x + s.nx * b.off, s.h + 6, s.y + s.ny * b.off, th.accent);
      });
      dyn.push(t => { ct.offset.x = -(t * 0.9 % 1); pm.opacity = 0.75 + 0.25 * Math.sin(t * 8); });
    }

    // ----- corner chevron boards + braking boards -----
    {
      const am = new T.MeshBasicMaterial({ map: arrowTex(th.hazard), side: T.DoubleSide });
      for (let k = 0; k < N; k += 3) {
        const s = S[k];
        if (Math.abs(s.curv) < 0.55 || s.tunnel) continue;
        const outer = s.curv > 0 ? -1 : 1;
        const p = new T.Mesh(new T.PlaneGeometry(50, 26), am);
        p.position.set(s.x + s.nx * outer * (off - 1.5), s.h + 20, s.y + s.ny * outer * (off - 1.5));
        p.rotation.y = -s.ang + (outer > 0 ? Math.PI : 0);
        if (outer > 0) p.scale.x = -1;
        sc.add(p);
      }
      const bm = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
      for (let k = 0; k < N; k++) {
        if (Math.abs(S[k].curv) > 0.95 && Math.abs(S[(k - 1 + N) % N].curv) <= 0.95 && !S[k].tunnel) {
          [[12, 1], [9, 0.66], [6, 0.33]].forEach(([d, f]) => {
            const s = S[(k - d - 6 + N) % N], bar = new T.Mesh(new T.PlaneGeometry(7, 2 * half * 0.9 * f).rotateX(-Math.PI / 2), bm);
            bar.position.set(s.x, s.h + 0.6, s.y); bar.rotation.y = -s.ang; sc.add(bar);
          });
        }
      }
    }

    // ----- holographic billboards beside the road -----
    {
      const rng = mulberry32(7 + N);
      const subs = ['ARASAKA', 'KANG TAO', 'MILITECH', 'TRAUMA TEAM', 'NIGHT CITY', 'BRAINDANCE', 'NUSA'];
      let made = 0;
      for (let k = 20; k < N && made < 10; k += Math.floor(N / 11)) {
        const s = S[k];
        if (s.tunnel) continue;
        const side = made % 2 ? 1 : -1, lat = side * (off + 70);
        const x = s.x + s.nx * lat, y = s.y + s.ny * lat;
        let blocked = false;
        for (let j = 0; j < N; j += 2) if (Math.hypot(S[j].x - x, S[j].y - y) < off + 30) { blocked = true; break; }
        if (blocked || track.water.some(w => inPoly(x, y, w))) continue;
        const c = th.palette[made % th.palette.length], hgt = 120 + rng() * 80;
        mbS.add('dark', BOX, mat4(x, (s.h + hgt) / 2 - 20, y, 0, 0, 0, 7, s.h + hgt - 40, 7));
        mbS.add(made % 2 ? 'neonA' : 'neonB', BOX, mat4(x, s.h + hgt - 48, y, 0, 0, 0, 9, 3, 9));
        const m = new T.MeshBasicMaterial({ map: holoTex(th.signs[(made * 5 + 1) % th.signs.length], subs[made % subs.length], c), transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
        const p = new T.Mesh(new T.PlaneGeometry(180, 90), m);
        p.position.set(x, s.h + hgt, y);
        p.rotation.y = Math.atan2(-s.tx, -s.ty) - side * 0.45;
        sc.add(p);
        const ph = rng() * 10, base = p.rotation.y;
        dyn.push(t => {
          const gl = Math.sin(t * 0.9 + ph) > 0.96;
          m.opacity = gl ? 0.3 + Math.random() * 0.6 : 0.8 + 0.08 * Math.sin(t * 9 + ph);
          p.position.x = x + (gl ? (Math.random() - 0.5) * 8 : 0);
          p.rotation.y = base + Math.sin(t * 0.4 + ph) * 0.05;
        });
        made++;
      }
    }

    // ----- themed scenery -----
    buildScenery(def, track, sc, mbS, getMat, dyn, glow);

    {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(glowPos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(glowCol, 3));
      const pts = new T.Points(g, new T.PointsMaterial({ size: 70, map: Cars3D.glowTexture(), vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false, blending: T.AdditiveBlending, sizeAttenuation: true }));
      pts.frustumCulled = false; sc.add(pts);
    }

    mbS.build(sc, getMat);
    return { scene: sc, dyn, fogCol, vents: buildVents(def, track) };
  }

  function buildVents(def, track) {
    const S = track.samples, N = track.N, off = def.width / 2 + WALL, out = [];
    for (let k = 7; k < N; k += 23) {
      const s = S[k];
      if (s.h > 10 || s.water || s.tunnel) continue;
      const side = (k % 2) ? 1 : -1, lat = side * (off + 30);
      out.push({ x: s.x + s.nx * lat, y: s.h, z: s.y + s.ny * lat, t: Math.random() });
    }
    return out;
  }

  /* ---------- themed scenery ---------- */
  function buildScenery(def, track, sc, mbS, getMat, dyn, glow) {
    const th = def.theme, items = track.decor;
    const rng = mulberry32(99);
    const R = (a, b) => a + rng() * (b - a);
    const boxAt = (key, x, y, z, sx, sy, sz, ry) => mbS.add(key, BOX, mat4(x, y, z, 0, ry || 0, 0, sx, sy, sz));
    const cylAt = (key, x, y, z, rx, h, rz, geo) => mbS.add(key, geo || CYL, mat4(x, y, z, 0, 0, 0, rx, h, rz || rx));
    const pk = i => ['neonA', 'neonB', 'accent', 'white'][i % 4];
    const signMats = {};
    const sign = (text, ci, vertical) => {
      const key = text + ci + vertical;
      return signMats[key] || (signMats[key] = new T.MeshBasicMaterial({ map: signTex(text, th.palette[ci % th.palette.length], vertical), side: T.DoubleSide }));
    };
    const cx = (track.bounds.minX + track.bounds.maxX) / 2, cy = (track.bounds.minY + track.bounds.maxY) / 2;

    // distant skyline ring, with a few megatowers
    for (let i = 0; i < 170; i++) {
      const a = rng() * Math.PI * 2, d = R(4300, 8200), w = R(200, 520), h = rng() < 0.08 ? R(3000, 4200) : R(500, 2600);
      const x = cx + Math.cos(a) * d, z = cy + Math.sin(a) * d;
      mbS.add('bld' + (i % 4), BOX, mat4(x, h / 2, z, 0, a, 0, w, h, w), [w / 320, h / 640]);
      if (h > 2900) { glow(x, h + 60, z, '#ff2040'); mbS.add(pk(i), BOX, mat4(x, h - 40, z, 0, a, 0, w + 6, 30, w + 6)); }
    }

    items.forEach(it => {
      if (def.decor === 'city' && it.t === 'bld') {
        const key = 'bld' + it.pal;
        mbS.add(key, BOX, mat4(it.x, it.hgt / 2 - 2, it.y, 0, 0, 0, it.w, it.hgt, it.d), [(it.w + it.d) / 2 / 320, it.hgt / 640]);
        const nc = th.palette[it.pal % th.palette.length];
        boxAt(pk(it.pal), it.x, it.hgt + 1, it.y, it.w + 3, 3, it.d + 3);
        boxAt(pk(it.pal + 1), it.x, it.hgt * 0.35, it.y, it.w + 2, 2, it.d + 2);
        boxAt('dark', it.x, it.hgt + 12, it.y, it.w * 0.5, 22, it.d * 0.5);
        if (it.hgt > 700) { boxAt('dark', it.x, it.hgt + 70, it.y, it.w * 0.3, 120, it.d * 0.3); boxAt(pk(it.pal), it.x, it.hgt + 132, it.y, it.w * 0.3 + 2, 3, it.d * 0.3 + 2); }
        if (rng() < 0.6) { boxAt('dark', it.x + it.w * 0.2, it.hgt + 55, it.y, 3, 100, 3); glow(it.x + it.w * 0.2, it.hgt + 105, it.y, '#ff2040'); }
        if (it.sign) {
          const sg = it.sign, vw = sg.vertical, w = vw ? sg.h * 0.9 : sg.w, h = vw ? sg.w * 1.5 : sg.h;
          const p = new T.Mesh(new T.PlaneGeometry(w, h), sign(sg.text, sg.ci, vw));
          let px = it.x, pz = it.y, ry = 0; const e = 1.5;
          if (sg.face === 'px') { px += it.w / 2 + e; ry = Math.PI / 2; } else if (sg.face === 'nx') { px -= it.w / 2 + e; ry = -Math.PI / 2; }
          else if (sg.face === 'pz') { pz += it.d / 2 + e; } else { pz -= it.d / 2 + e; ry = Math.PI; }
          p.position.set(px, Math.min(sg.y, it.hgt - h / 2 - 4), pz); p.rotation.y = ry; sc.add(p);
          glow(px, p.position.y, pz, nc);
        }
      } else if (def.decor === 'harbor') {
        if (it.t === 'stack') {
          const c = Math.cos(it.rot), s = Math.sin(it.rot);
          let n = 0;
          for (let i = 0; i < it.cols; i++) for (let j = 0; j < it.rows; j++) for (let k = 0; k < it.tiers; k++) {
            const lx = (i - (it.cols - 1) / 2) * 70, lz = (j - (it.rows - 1) / 2) * 30;
            mbS.add('cont' + it.cc[n++ % it.cc.length], BOX, mat4(it.x + lx * c - lz * s, 14 + k * 28, it.y + lx * s + lz * c, 0, -it.rot, 0, 66, 27, 27));
          }
        } else if (it.t === 'crane') {
          const c = Math.cos(it.rot), s = Math.sin(it.rot), P = (lx, lz) => [it.x + lx * c - lz * s, it.y + lx * s + lz * c];
          for (const lx of [-100, 100]) for (const lz of [-70, 70]) { const p = P(lx, lz); boxAt('dark', p[0], 150, p[1], 14, 300, 14); }
          const p0 = P(0, 0);
          mbS.add('hazard', BOX, mat4(p0[0], 305, p0[1], 0, -it.rot, 0, 240, 18, 170));
          mbS.add('dark', BOX, mat4(p0[0] + c * 150, 322, p0[1] + s * 150, 0, -it.rot, 0, 520, 12, 18));
          mbS.add('neonB', BOX, mat4(p0[0], 296, p0[1], 0, -it.rot, 0, 242, 3, 172));
          glow(p0[0] + c * 400, 330, p0[1] + s * 400, '#ff2040'); glow(p0[0], 345, p0[1], '#ff2040');
        } else if (it.t === 'tank') {
          cylAt('tank', it.x, it.hgt / 2, it.y, it.rad, it.hgt, it.rad);
          cylAt('neonA', it.x, it.hgt - 8, it.y, it.rad + 1, 5, it.rad + 1);
          cylAt('neonB', it.x, 24, it.y, it.rad + 1, 4, it.rad + 1);
        } else if (it.t === 'ware') {
          boxAt('dark', it.x, it.hgt / 2, it.y, it.w, it.hgt, it.d);
          boxAt(pk(it.ci), it.x, it.hgt - 10, it.y, it.w + 2, 4, it.d + 2);
          boxAt(pk(it.ci + 1), it.x, 20, it.y, it.w + 2, 3, it.d + 2);
        } else if (it.t === 'ship') {
          const c = Math.cos(it.rot), s = Math.sin(it.rot), P = (lx, lz) => [it.x + lx * c - lz * s, it.y + lx * s + lz * c];
          const base = WATER_Y - 6;
          mbS.add('hull', BOX, mat4(it.x, base + it.hgt / 2, it.y, 0, -it.rot, 0, it.w, it.hgt, it.d));
          mbS.add(pk(it.ci), BOX, mat4(it.x, base + it.hgt - 2, it.y, 0, -it.rot, 0, it.w + 2, 3, it.d + 2));
          for (let i = -4; i <= 2; i++) for (let j = -1; j <= 1; j++) { const p = P(i * 72, j * 30); mbS.add('cont' + ((i + j + 9) % 7), BOX, mat4(p[0], base + it.hgt + 14, p[1], 0, -it.rot, 0, 66, 27, 27)); }
          const br = P(it.w / 2 - 70, 0);
          mbS.add('dark', BOX, mat4(br[0], base + it.hgt + 50, br[1], 0, -it.rot, 0, 70, 100, it.d * 0.8));
          mbS.add('neonA', BOX, mat4(br[0], base + it.hgt + 86, br[1], 0, -it.rot, 0, 72, 6, it.d * 0.82));
          glow(br[0], base + it.hgt + 110, br[1], '#ff2040');
        }
      } else if (def.decor === 'toxic') {
        if (it.t === 'reactor') {
          cylAt('reactor', it.x, it.hgt / 2, it.y, it.rad, it.hgt, it.rad);
          const k = it.ci ? 'neonB' : 'neonA';
          for (let i = 1; i <= 4; i++) cylAt(k, it.x, it.hgt * i / 5, it.y, it.rad + 1.5, 6, it.rad + 1.5);
          cylAt(k, it.x, it.hgt + 4, it.y, it.rad * 0.6, 10, it.rad * 0.6);
          glow(it.x, it.hgt + 20, it.y, it.ci ? th.neon2 : th.neon); glow(it.x, it.hgt * 0.5, it.y, it.ci ? th.neon2 : th.neon);
        } else if (it.t === 'tower') {
          mbS.add('tower', new T.CylinderGeometry(0.62, 1, 1, 22, 1, true), mat4(it.x, it.hgt / 2, it.y, 0, 0, 0, it.rad, it.hgt, it.rad));
          mbS.add('neonB', new T.CylinderGeometry(0.64, 0.62, 0.02, 22, 1, true), mat4(it.x, it.hgt, it.y, 0, 0, 0, it.rad, it.hgt, it.rad));
          glow(it.x, it.hgt + 30, it.y, th.neon);
        } else if (it.t === 'pool') {
          const m = new T.Mesh(new T.CircleGeometry(it.rad, 28).rotateX(-Math.PI / 2), poolMat(dyn, th));
          m.position.set(it.x, -0.6, it.y); sc.add(m);
        } else if (it.t === 'crystal') {
          const cc = th.palette[it.ci % th.palette.length];
          const cm = new T.Mesh(new T.OctahedronGeometry(1, 0), new T.MeshStandardMaterial({ color: cc, emissive: cc, emissiveIntensity: 0.9, roughness: 0.2, metalness: 0.3, flatShading: true }));
          cm.scale.set(it.rad, it.hgt / 2, it.rad); cm.position.set(it.x, it.hgt / 2, it.y); cm.rotation.y = it.ang; sc.add(cm);
          glow(it.x, it.hgt * 0.5, it.y, cc);
        } else if (it.t === 'barrels') {
          for (let i = 0; i < 6; i++) { const a = i * 1.05 + it.ang, d = i ? 22 : 0; cylAt('barrel', it.x + Math.cos(a) * d, 14, it.y + Math.sin(a) * d, 9, 28, 9, CYL_LO); }
          glow(it.x, 34, it.y, th.hazard);
        } else if (it.t === 'stack') {
          mbS.add('tank', CYL, mat4(it.x, it.hgt / 2, it.y, 0, 0, 0, it.rad, it.hgt, it.rad));
          for (let i = 0; i < 4; i++) cylAt(i % 2 ? 'neonB' : 'red', it.x, it.hgt - 30 - i * 40, it.y, it.rad + 1, 18, it.rad + 1);
          glow(it.x, it.hgt + 14, it.y, '#ff2040');
        } else if (it.t === 'pipe') {
          const c = Math.cos(it.rot), s = Math.sin(it.rot);
          const a = new T.Vector3(it.x - c * it.len / 2, it.z, it.y - s * it.len / 2), b = new T.Vector3(it.x + c * it.len / 2, it.z, it.y + s * it.len / 2);
          mbS.add('steel', CYL, beamM(a, b, 13));
          for (let q = 0.15; q < 1; q += 0.2) {
            const p = a.clone().lerp(b, q);
            mbS.add('neonA', CYL, beamM(new T.Vector3(p.x - c * 2, p.y, p.z - s * 2), new T.Vector3(p.x + c * 2, p.y, p.z + s * 2), 14.5));
            if (q < 0.9) boxAt('dark', p.x, p.y / 2, p.z, 10, p.y, 10);
          }
        }
      }
    });

    buildHolograms(def, track, sc, dyn);

    // flying traffic between the towers
    {
      const body = new T.MeshStandardMaterial({ color: 0x15141f, metalness: 0.7, roughness: 0.35 });
      const craft = [];
      for (let i = 0; i < 22; i++) {
        const g = new T.Group();
        const len = R(34, 60);
        const b = new T.Mesh(BOX, body); b.scale.set(len, 9, 16); g.add(b);
        const hl = new T.Mesh(BOX, getMat('white')); hl.scale.set(2, 3, 12); hl.position.x = len / 2; g.add(hl);
        const tl = new T.Mesh(BOX, getMat(i % 2 ? 'neonA' : 'neonB')); tl.scale.set(2, 3, 14); tl.position.x = -len / 2; g.add(tl);
        const ug = new T.Mesh(BOX, getMat(i % 3 ? 'neonB' : 'accent')); ug.scale.set(len * 0.8, 1, 10); ug.position.y = -5; g.add(ug);
        sc.add(g);
        craft.push({ g, rx: R(900, 3600), rz: R(700, 2800), alt: R(220, 900), sp: R(0.03, 0.09) * (rng() < 0.5 ? 1 : -1), ph: rng() * 6.28 });
      }
      dyn.push(t => craft.forEach(c => {
        const a = c.ph + t * c.sp;
        c.g.position.set(cx + Math.cos(a) * c.rx, c.alt + Math.sin(t * 0.7 + c.ph) * 15, cy + Math.sin(a) * c.rz);
        c.g.rotation.y = -(a + (c.sp > 0 ? Math.PI / 2 : -Math.PI / 2));
      }));
    }
  }

  function buildHolograms(def, track, sc, dyn) {
    const th = def.theme;
    const cx = (track.bounds.minX + track.bounds.maxX) / 2, cy = (track.bounds.minY + track.bounds.maxY) / 2;
    const centroid = w => [w.reduce((a, p) => a + p[0], 0) / w.length, w.reduce((a, p) => a + p[1], 0) / w.length];
    if (th.holo === 'koi') {
      [[th.palette[1], 0], [th.palette[0], 3.1]].forEach(([c, ph], n) => {
        const segs = [], fins = [], grp = new T.Group();
        const mBody = new T.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.55, blending: T.AdditiveBlending, depthWrite: false, wireframe: true });
        const mSolid = new T.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.16, blending: T.AdditiveBlending, depthWrite: false });
        const geo = new T.SphereGeometry(1, 10, 6);
        for (let i = 0; i < 14; i++) {
          const r = 34 * Math.sin(Math.PI * (i + 1.5) / 16) + 6;
          const m = new T.Mesh(geo, mBody); m.scale.set(r * 1.3, r * 0.8, r); grp.add(m);
          m.add(new T.Mesh(geo, mSolid));
          segs.push(m);
        }
        for (let i = 0; i < 3; i++) {
          const f = new T.Mesh(new T.PlaneGeometry(70, 40), new T.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.35, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
          grp.add(f); fins.push(f);
        }
        sc.add(grp);
        const R0 = 700 + n * 300, alt = 420 + n * 90, sp = n ? -0.09 : 0.11;
        dyn.push(t => {
          for (let i = 0; i < segs.length; i++) {
            const a = ph + t * sp - i * 0.045 * Math.sign(sp), wig = Math.sin(t * 2.4 - i * 0.55) * (6 + i * 1.6);
            segs[i].position.set(cx + Math.cos(a) * (R0 + wig), alt + Math.sin(t * 0.8 + i * 0.3) * 30, cy + Math.sin(a) * (R0 + wig));
            segs[i].rotation.y = -a;
          }
          const head = -(ph + t * sp);
          fins[0].position.copy(segs[13].position); fins[0].rotation.set(0, head + Math.sin(t * 5) * 0.6, 0);
          fins[1].position.copy(segs[2].position); fins[1].position.y -= 20; fins[1].rotation.set(Math.PI / 2 + Math.sin(t * 3) * 0.4, head, 0);
          fins[2].position.copy(segs[5].position); fins[2].position.y += 30; fins[2].rotation.set(0, head + Math.PI / 2, 0);
          mBody.opacity = Math.random() < 0.02 ? 0.15 : 0.55;
        });
      });
    } else if (th.holo === 'ring') {
      const c0 = track.water[0] ? centroid(track.water[0]) : [cx, cy];
      const grp = new T.Group(); grp.position.set(c0[0] - 500, 520, c0[1]); sc.add(grp);
      const rings = [];
      for (let i = 0; i < 4; i++) {
        const r = new T.Mesh(new T.TorusGeometry(160 + i * 55, 3 + i, 6, 64), new T.MeshBasicMaterial({ color: th.palette[i % 2], transparent: true, opacity: 0.6, blending: T.AdditiveBlending, depthWrite: false }));
        grp.add(r); rings.push(r);
      }
      const tmat = new T.MeshBasicMaterial({ map: holoTex('TIDE CORP', 'DEEP SEA MINING  //  PACIFICA', th.palette[0]), transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
      const txt = new T.Mesh(new T.PlaneGeometry(300, 150), tmat); grp.add(txt);
      dyn.push(t => { rings.forEach((r, i) => { r.rotation.x = t * (0.3 + i * 0.12); r.rotation.y = t * (0.2 - i * 0.07); }); txt.rotation.y = t * 0.25; tmat.opacity = 0.8 + 0.2 * Math.sin(t * 11); });
    } else if (th.holo === 'warning') {
      const c0 = track.water[0] ? centroid(track.water[0]) : [cx, cy];
      const grp = new T.Group(); grp.position.set(c0[0], 380, c0[1]); sc.add(grp);
      const tri = ctex(256, 256, (g, w, h) => {
        g.clearRect(0, 0, w, h); g.strokeStyle = th.neon2; g.lineWidth = 16; g.lineJoin = 'round';
        g.beginPath(); g.moveTo(w / 2, 20); g.lineTo(w - 20, h - 30); g.lineTo(20, h - 30); g.closePath(); g.stroke();
        g.fillStyle = th.neon2; g.font = '900 140px Orbitron,sans-serif'; g.textAlign = 'center'; g.fillText('!', w / 2, h - 60);
      });
      const parts = [];
      for (let i = 0; i < 3; i++) {
        const p = new T.Mesh(new T.PlaneGeometry(220, 220), new T.MeshBasicMaterial({ map: tri, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
        p.position.set(Math.cos(i * 2.094) * 260, 0, Math.sin(i * 2.094) * 260); grp.add(p); parts.push(p);
      }
      const beam = new T.Mesh(new T.CylinderGeometry(30, 160, 420, 24, 1, true), new T.MeshBasicMaterial({ color: th.neon, transparent: true, opacity: 0.05, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
      beam.position.y = -200; grp.add(beam);
      dyn.push(t => { grp.rotation.y = t * 0.2; parts.forEach((p, i) => { p.position.y = Math.sin(t * 1.5 + i) * 20; p.rotation.y = -i * 2.094 + Math.PI / 2; }); });
    }
  }

  function poolMat(dyn, th) {
    if (!poolMat.m) { poolMat.m = new T.MeshBasicMaterial({ color: th.neon, transparent: true, opacity: 0.55, blending: T.AdditiveBlending, depthWrite: false }); }
    if (!poolMat.hooked) { poolMat.hooked = true; dyn.push(tt => { poolMat.m.opacity = 0.4 + 0.2 * Math.sin(tt * 1.6); }); }
    return poolMat.m;
  }

  /* ---------- light trails (taillight streaks) ---------- */
  const TRAIL_N = 26;
  function makeTrail(car) {
    const pos = new Float32Array(TRAIL_N * 2 * 3), colA = new Float32Array(TRAIL_N * 2 * 3), idx = [];
    for (let i = 0; i < TRAIL_N - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('color', new T.BufferAttribute(colA, 3)); g.setIndex(idx);
    const m = new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
    m.frustumCulled = false; scene.add(m);
    return { mesh: m, pts: [], col: new T.Color('#ff1840'), boostCol: new T.Color(car.color) };
  }
  function updateTrail(c) {
    const tr = c.trail3; if (!tr) return;
    const fx_ = Math.cos(c.a), fy = Math.sin(c.a), back = c.type.len / 2 + 1, y = c.h + (c.type.id === 'bike' ? 15 : 9);
    const px = c.x - fx_ * back, pz = c.y - fy * back;
    const last = tr.pts[0];
    if (!last || Math.hypot(last[0] - px, last[2] - pz) > 7) { tr.pts.unshift([px, y, pz, -fy, fx_]); if (tr.pts.length > TRAIL_N) tr.pts.pop(); }
    else { last[0] = px; last[1] = y; last[2] = pz; }
    const sp = Math.hypot(c.vx, c.vy), k = Math.max(0, Math.min(1, (sp - 180) / 260));
    const pos = tr.mesh.geometry.attributes.position.array, col = tr.mesh.geometry.attributes.color.array;
    const cc = c.boostT > 0 ? tr.boostCol : tr.col, w = c.type.wid * (c.type.id === 'bike' ? 0.25 : 0.42);
    for (let i = 0; i < TRAIL_N; i++) {
      const p = tr.pts[Math.min(i, tr.pts.length - 1)] || [px, y, pz, 0, 1];
      const f = (1 - i / (TRAIL_N - 1)) * k * (tr.pts.length > i ? 1 : 0), ww = w * (0.6 + 0.4 * (1 - i / TRAIL_N));
      const o = i * 6;
      pos[o] = p[0] + p[3] * ww; pos[o + 1] = p[1]; pos[o + 2] = p[2] + p[4] * ww;
      pos[o + 3] = p[0] - p[3] * ww; pos[o + 4] = p[1]; pos[o + 5] = p[2] - p[4] * ww;
      for (let q = 0; q < 2; q++) { col[o + q * 3] = cc.r * f; col[o + q * 3 + 1] = cc.g * f; col[o + q * 3 + 2] = cc.b * f; }
    }
    tr.mesh.geometry.attributes.position.needsUpdate = true; tr.mesh.geometry.attributes.color.needsUpdate = true;
  }

  /* ---------- public API ---------- */
  function init(canvas) {
    renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    if (T.sRGBEncoding) renderer.outputEncoding = T.sRGBEncoding;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.88;
    renderer.setClearColor(0x05030d, 1);
    if (typeof Post !== 'undefined') Post.init(renderer);
  }

  function resize(w, h, dpr) {
    W = w; H = h;
    if (!renderer) return;
    PR = Math.min(dpr, 1.75);
    renderer.setPixelRatio(PR);
    renderer.setSize(w, h, false);
    if (typeof Post !== 'undefined') Post.resize(w, h, PR);
  }

  function disposeScene(s) {
    if (!s) return;
    s.traverse(o => {
      if (o.geometry && o.geometry !== BOX && o.geometry !== CYL && o.geometry !== CYL_LO) o.geometry.dispose();
    });
    if (envRT) { envRT.dispose(); envRT = null; }
  }

  function load(def, track) {
    disposeScene(scene);
    poolMat.m = null; poolMat.hooked = false;
    world = buildWorld(def, track);
    scene = world.scene;
    smoke = new PSys(500, 9, 1.4, -8); sparks = new PSys(400, 1.8, 0.8, 260); steam = new PSys(260, 60, 0.4, -30);
    scene.add(smoke.points); scene.add(sparks.points); scene.add(steam.points);
    const MAXQ = 1400, pos = new Float32Array(MAXQ * 12), ind = [];
    for (let q = 0; q < MAXQ; q++) { const i = q * 4; ind.push(i, i + 1, i + 2, i + 1, i + 3, i + 2); }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setIndex(ind);
    skidMesh = new T.Mesh(g, new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }));
    skidMesh.frustumCulled = false; skidMesh.userData = { n: 0, MAXQ, pos, dirty: false };
    scene.add(skidMesh);
    rain = [];
    const rp = [];
    for (let i = 0; i < 1600; i++) {
      const x = (Math.random() - 0.5) * 900, y = Math.random() * 400, z = (Math.random() - 0.5) * 900;
      rp.push(x, y, z, x - 2, y - 18, z + 1);
    }
    const rg = new T.BufferGeometry(); rg.setAttribute('position', new T.Float32BufferAttribute(rp, 3));
    const rm = new T.LineBasicMaterial({ color: def.theme.rain, transparent: true, opacity: 0.3, fog: false });
    for (let k = 0; k < 2; k++) { const l = new T.LineSegments(rg, rm); l.frustumCulled = false; scene.add(l); rain.push(l); }
    clock = 0;
  }

  function setCars(cars) {
    cars.forEach(c => {
      c.model = Cars3D.build(c.type, c.skin, c.human >= 0);
      scene.add(c.model);
      c.cam3 = new T.PerspectiveCamera(68, 1, 2, 16000);
      c.trail3 = makeTrail(c);
    });
  }

  function skid(x1, z1, x2, z2, y) {
    const u = skidMesh.userData, dx = x2 - x1, dz = z2 - z1, l = Math.hypot(dx, dz);
    if (l < 0.01 || l > 60) return;
    const nx = -dz / l * 1.7, nz = dx / l * 1.7, k = (u.n++ % u.MAXQ) * 12, p = u.pos;
    p[k] = x1 + nx; p[k + 1] = y; p[k + 2] = z1 + nz; p[k + 3] = x1 - nx; p[k + 4] = y; p[k + 5] = z1 - nz;
    p[k + 6] = x2 + nx; p[k + 7] = y; p[k + 8] = z2 + nz; p[k + 9] = x2 - nx; p[k + 10] = y; p[k + 11] = z2 - nz;
    u.dirty = true;
  }
  const puff = (x, y, z, vx, vz) => smoke && smoke.emit(x, y, z, vx, 14 + Math.random() * 14, vz, 0.9 + Math.random() * 0.5, 0.32, 0.34, 0.42);
  const spark = (x, y, z, vx, vy, vz, c) => sparks && sparks.emit(x, y, z, vx, vy, vz, 0.35 + Math.random() * 0.35, c ? c[0] : 1, c ? c[1] : 0.75, c ? c[2] : 0.25);
  function flash(color, amount) { fx.flashColor = color; fx.flash = Math.max(fx.flash, amount); }
  function aberration(a) { fx.ca = Math.max(fx.ca, a); }

  /* ---------- camera ---------- */
  const _v1 = new T.Vector3(), _v2 = new T.Vector3(), _v3 = new T.Vector3(), _look = new T.Vector3();
  function camUpdate(c, dt, S, rdt) {
    const cam = c.cam3, cm = c.cam, T0 = S.track;
    const sp = Math.hypot(c.vx, c.vy), sf = Math.min(1, sp / (c.type.maxSpeed * 1.1));
    const dist = 92 + c.type.len * 0.55 + sf * 22, hgt = 36 + c.type.len * 0.26 - sf * 4;
    const shake = S.shake || 0;

    if (S.phase === 'intro') {
      // flyover: high in front of the grid -> sweep round the side -> settle behind the car
      const t = Math.min(1, 1 - S.introT / INTRO), e = t * t * (3 - 2 * t);
      const fx_ = Math.cos(c.a), fy = Math.sin(c.a), nx = -fy, ny = fx_;
      const P0 = _v1.set(c.x + fx_ * 700 - nx * 300, c.h + 340, c.y + fy * 700 - ny * 300);
      const P1 = _v2.set(c.x + nx * 380 + fx_ * 120, c.h + 110, c.y + ny * 380 + fy * 120);
      const P2 = _v3.set(c.x - fx_ * dist, c.h + hgt, c.y - fy * dist);
      const a = (1 - e) * (1 - e), b = 2 * (1 - e) * e, d = e * e;
      cam.position.set(P0.x * a + P1.x * b + P2.x * d, P0.y * a + P1.y * b + P2.y * d, P0.z * a + P1.z * b + P2.z * d);
      _look.set(c.x + fx_ * 70 * e, c.h + 10 + 10 * e, c.y + fy * 70 * e);
      cam.up.set(0, 1, 0); cam.lookAt(_look);
      cam.fov = 50 + 16 * e;
      cm.a = c.a; cm.x = c.x; cm.y = c.y; cm.h = c.h; cm.fov = cam.fov; cm.roll = 0;
      return;
    }

    if (S.phase === 'over' && c.finished) {
      const t = S.overT;
      const a = c.a + Math.PI * 0.75 + t * 0.32, r = 110 + c.type.len * 0.8 + Math.min(80, t * 18);
      _v1.set(c.x + Math.cos(a) * r, c.h + 26 + Math.min(60, t * 10), c.y + Math.sin(a) * r);
      cam.position.lerp(_v1, Math.min(1, rdt * 3));
      cam.up.set(0, 1, 0); cam.lookAt(c.x, c.h + 12, c.y);
      cam.fov += (52 - cam.fov) * Math.min(1, rdt * 2);
      return;
    }

    // chase camera: tight follow, slides out in drifts, looks into the corner, leans with steering
    const slip = Math.atan2(c.vy, c.vx), slipAng = sp > 60 ? angDiff(slip, c.a) : 0;
    cm.a += angDiff(c.a + slipAng * 0.45, cm.a) * Math.min(1, dt * 5.5);
    cm.x += (c.x - cm.x) * Math.min(1, dt * 18); cm.y += (c.y - cm.y) * Math.min(1, dt * 18);
    cm.h = (cm.h == null ? c.h : cm.h + (c.h - cm.h) * Math.min(1, dt * 7));
    const ca = Math.cos(cm.a), sa = Math.sin(cm.a);
    const look = T0.samples[(c.idx + 5 + Math.round(sf * 4)) % T0.N];
    const lx = c.x + ca * 80, lz = c.y + sa * 80;
    const lookX = lx + (look.x - lx) * 0.18, lookZ = lz + (look.y - lz) * 0.18;
    const kick = (c.boostT > 0 ? 10 : 0) + (S.camKick || 0);
    cam.position.set(cm.x - ca * (dist + kick) + (Math.random() - 0.5) * shake, cm.h + hgt + (Math.random() - 0.5) * shake, cm.y - sa * (dist + kick) + (Math.random() - 0.5) * shake);
    cm.roll = (cm.roll || 0) + ((-c.steer * sf * 0.045 - slipAng * 0.05) - (cm.roll || 0)) * Math.min(1, dt * 5);
    cam.up.set(Math.sin(cm.roll) * -sa, Math.cos(cm.roll), Math.sin(cm.roll) * ca);
    cam.lookAt(lookX, cm.h + 16 + c.type.len * 0.08, lookZ);
    const fov = 64 + sf * 22 + (c.boostT > 0 ? 12 : 0);
    cm.fov = (cm.fov || fov) + (fov - (cm.fov || fov)) * Math.min(1, dt * 4);
    cam.fov = cm.fov;
  }

  function render(S, views, dt, rdt) {
    rdt = rdt == null ? dt : rdt;
    clock += dt;
    world.dyn.forEach(f => f(clock));
    S.cars.forEach(c => { Cars3D.update(c.model, c, dt); updateTrail(c); });
    smoke.update(dt); sparks.update(dt); steam.update(dt);
    for (const v of world.vents) {
      v.t -= dt;
      if (v.t <= 0) { v.t = 0.12 + Math.random() * 0.2; steam.emit(v.x + (Math.random() - 0.5) * 10, v.y + 4, v.z + (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 12, 30 + Math.random() * 25, (Math.random() - 0.5) * 12, 2 + Math.random(), 0.09, 0.08, 0.11); }
    }
    const u = skidMesh.userData;
    if (u.dirty) { skidMesh.geometry.attributes.position.needsUpdate = true; u.dirty = false; }
    fx.flash *= Math.pow(0.004, rdt); fx.ca *= Math.pow(0.05, rdt);

    const tgt = (typeof Post !== 'undefined') ? Post.target() : null;
    if (!tgt) { renderer.setRenderTarget(null); renderer.setScissorTest(true); }
    for (const v of views) {
      const c = v.car, cam = c.cam3;
      camUpdate(c, dt, S, rdt);
      cam.aspect = v.w / v.h; cam.updateProjectionMatrix();
      skyGrp.position.copy(cam.position);
      const off = (clock * 650) % 400;
      rain.forEach((r, i) => r.position.set(cam.position.x, cam.position.y - 200 + 400 * i - off, cam.position.z));
      const y = H - (v.y + v.h);
      if (tgt) {
        tgt.viewport.set(v.x * PR, y * PR, v.w * PR, v.h * PR); tgt.scissor.copy(tgt.viewport); tgt.scissorTest = true;
        renderer.setRenderTarget(tgt);
      } else {
        renderer.setViewport(v.x, y, v.w, v.h); renderer.setScissor(v.x, y, v.w, v.h);
      }
      renderer.render(scene, cam);
    }
    if (tgt) {
      const hc = views[0].car, sp = Math.hypot(hc.vx, hc.vy) / hc.type.maxSpeed;
      Post.finish({
        bloom: 0.55, ca: 0.0009 + 0.0025 * Math.max(0, sp - 0.7) + fx.ca, grain: 0.04, vig: 1.15, time: clock,
        split: views.length > 1, flash: Math.min(0.6, fx.flash), flashColor: fx.flashColor
      });
    } else renderer.setScissorTest(false);
  }

  /* winners' podium cinematic (own scene, same renderer + post chain) */
  function startPodium(entries, def) {
    if (typeof Podium === 'undefined' || typeof Drivers === 'undefined') return false;
    try { Podium.start(renderer, entries, def); return true; } catch (e) { Podium.stop(); return false; }
  }
  function renderPodium(dt) { Podium.update(dt); Podium.render(renderer, W, H, PR); }

  return { init, resize, load, setCars, render, startPodium, renderPodium, skid, puff, spark, flash, aberration, INTRO, postOn: () => (typeof Post !== 'undefined' && Post.enabled()) };
})();
