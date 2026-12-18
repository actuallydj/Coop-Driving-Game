'use strict';
/* Menus, best-time storage (localStorage) and glue to the race engine. */

const Store = {
  key: 'neonCircuit.v1',
  data: { best: {}, prefs: { p1: 0, p2: 1, s1: 0, s2: 0, d1: 0, d2: 1 } },
  load() {
    try {
      const s = localStorage.getItem(this.key);
      if (s) { const d = JSON.parse(s); this.data.best = d.best || {}; this.data.prefs = Object.assign(this.data.prefs, d.prefs || {}); }
    } catch (e) { /* storage unavailable: play without saving */ }
  },
  save() { try { localStorage.setItem(this.key, JSON.stringify(this.data)); } catch (e) { /* ignore */ } },
  getBest(id) { return Object.assign({ race: null, lap: null }, this.data.best[id]); },
  setBest(id, rec) { this.data.best[id] = rec; this.save(); },
  reset() { this.data.best = {}; this.save(); }
};

(function () {
  Store.load();
  Game.store = Store;
  const $ = id => document.getElementById(id);
  let mode = 'solo';
  const sel = [Store.data.prefs.p1 | 0, Store.data.prefs.p2 | 0];
  const skinSel = [Store.data.prefs.s1 | 0, Store.data.prefs.s2 | 0];
  const drvSel = [Store.data.prefs.d1 | 0, Store.data.prefs.d2 | 0].map(i => Math.min(DRIVERS.length - 1, i));
  const savePrefs = () => { Object.assign(Store.data.prefs, { p1: sel[0], p2: sel[1], s1: skinSel[0], s2: skinSel[1], d1: drvSel[0], d2: drvSel[1] }); Store.save(); };
  let lastCfg = null;

  function show(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id));
  }
  function racing(on) { document.body.classList.toggle('racing', on); }

  /* ---------- car selection ---------- */
  function carCard(type, skin, color, selected, onPick) {
    const b = document.createElement('button');
    b.className = 'card' + (selected ? ' sel' : '');
    b.style.setProperty('--sel', color);
    const url = (typeof Cars3D !== 'undefined') ? Cars3D.preview(type, skin) : null;
    if (url) {
      const im = document.createElement('img'); im.src = url; im.alt = type.name; b.appendChild(im);
    } else {
      const cv = document.createElement('canvas');
      cv.width = 416; cv.height = 176;
      const c = cv.getContext('2d');
      c.translate(208, 88); c.scale(2.3, 2.3);
      drawCar(c, type, skin.hud, { beam: true });
      b.appendChild(cv);
    }
    b.insertAdjacentHTML('beforeend',
      `<h3>${type.name}</h3><p>${type.tag}</p>` +
      Object.keys(type.ui).map(k =>
        `<div class="stat"><span>${k}</span><span class="pips">` +
        [1, 2, 3, 4, 5].map(i => `<i class="${i <= type.ui[k] ? 'on' : ''}"></i>`).join('') + '</span></div>').join(''));
    b.addEventListener('click', onPick);
    return b;
  }

  function buildCars() {
    const box = $('cars-rows');
    box.innerHTML = '';
    const players = mode === 'duo' ? 2 : 1;
    const colors = ['#00e5ff', '#ff2bd6'];
    $('cars-title').textContent = mode === 'duo' ? 'Choose your drivers & cars' : 'Choose your driver & car';
    for (let p = 0; p < players; p++) {
      if (players > 1) {
        const l = document.createElement('div');
        l.className = 'prow-label'; l.style.color = colors[p];
        l.textContent = p ? 'Player 2  -  arrow keys' : 'Player 1  -  W A S D';
        box.appendChild(l);
      }
      const cards = document.createElement('div'); cards.className = 'cards';
      CAR_TYPES.forEach((t, i) => cards.appendChild(carCard(t, SKINS[t.id][skinSel[p]], colors[p], sel[p] === i, () => {
        sel[p] = i; savePrefs(); buildCars();
      })));
      box.appendChild(cards);
      // skin chooser for the selected car
      const type = CAR_TYPES[sel[p]], skins = SKINS[type.id];
      const sl = document.createElement('div'); sl.className = 'prow-label small'; sl.textContent = type.name + ' skins';
      box.appendChild(sl);
      const row = document.createElement('div'); row.className = 'skins';
      skins.forEach((sk, si) => {
        const b = document.createElement('button');
        b.className = 'skin' + (skinSel[p] === si ? ' sel' : '') + (sk.special ? ' special' : '');
        b.style.setProperty('--sel', colors[p]);
        const url = (typeof Cars3D !== 'undefined') ? Cars3D.preview(type, sk) : null;
        if (url) { const im = document.createElement('img'); im.src = url; im.alt = sk.name; b.appendChild(im); }
        else { const sw = document.createElement('i'); sw.className = 'swatch'; sw.style.background = sk.body; b.appendChild(sw); }
        b.insertAdjacentHTML('beforeend', `<span>${sk.name}</span>`);
        b.addEventListener('click', () => { skinSel[p] = si; savePrefs(); buildCars(); });
        row.appendChild(b);
      });
      box.appendChild(row);
      // driver (player skin) chooser
      const dl = document.createElement('div'); dl.className = 'prow-label small'; dl.textContent = (players > 1 ? 'Player ' + (p + 1) + ' driver' : 'Driver') + '  -  ' + DRIVERS[drvSel[p]].name;
      box.appendChild(dl);
      const drow = document.createElement('div'); drow.className = 'skins drivers';
      DRIVERS.forEach((d, di) => {
        const b = document.createElement('button');
        b.className = 'skin driver' + (drvSel[p] === di ? ' sel' : '') + (d.special ? ' special' : '');
        b.style.setProperty('--sel', colors[p]); b.style.setProperty('--acc', d.accent);
        const url = (typeof Drivers !== 'undefined') ? Drivers.preview(d) : null;
        if (url) { const im = document.createElement('img'); im.src = url; im.alt = d.name; b.appendChild(im); }
        else { const sw = document.createElement('i'); sw.className = 'swatch'; sw.style.background = `linear-gradient(135deg, ${d.jacket || d.suit}, ${d.accent})`; b.appendChild(sw); }
        b.insertAdjacentHTML('beforeend', `<span>${d.name}</span>`);
        b.addEventListener('click', () => { drvSel[p] = di; savePrefs(); buildCars(); });
        drow.appendChild(b);
      });
      box.appendChild(drow);
    }
  }

  /* ---------- track selection ---------- */
  function trackCard(def, i) {
    const b = document.createElement('button');
    b.className = 'card tcard';
    b.style.setProperty('--sel', def.theme.neon);
    const T = getTrack(def);
    const cv = document.createElement('canvas');
    cv.width = 660; cv.height = 380;
    const c = cv.getContext('2d');
    const bg = c.createLinearGradient(0, 0, 0, 380); bg.addColorStop(0, def.theme.sky1); bg.addColorStop(1, def.theme.sky2);
    c.fillStyle = bg; c.fillRect(0, 0, 660, 380);
    const bb = T.bounds, w = bb.maxX - bb.minX, h = bb.maxY - bb.minY, s = Math.min(580 / w, 310 / h);
    c.translate(330 - (w * s) / 2, 190 - (h * s) / 2); c.scale(s, s); c.translate(-bb.minX, -bb.minY);
    c.lineJoin = 'round'; c.lineCap = 'round';
    c.strokeStyle = def.theme.neon; c.globalAlpha = 0.3; c.lineWidth = def.width * 2.4; c.stroke(T.path);
    c.globalAlpha = 1; c.strokeStyle = def.theme.neon2; c.lineWidth = def.width * 1.5; c.stroke(T.path);
    c.strokeStyle = def.theme.asphalt; c.lineWidth = def.width * 1.2; c.stroke(T.path);
    c.strokeStyle = def.theme.accent; c.globalAlpha = 0.6; c.lineWidth = 10; c.setLineDash([60, 60]); c.stroke(T.path);
    b.appendChild(cv);
    const best = Store.getBest(def.id);
    b.insertAdjacentHTML('beforeend',
      `<h3>${def.name}</h3><div class="stars">${'★'.repeat(def.stars)}${'☆'.repeat(3 - def.stars)}  DIFFICULTY</div>` +
      `<p>${def.desc}</p><div class="best">BEST RACE  ${fmtTime(best.race)}<br>BEST LAP&nbsp;&nbsp;&nbsp;${fmtTime(best.lap)}</div>`);
    b.addEventListener('click', () => startRace(i));
    return b;
  }

  function buildTracks() {
    const box = $('track-cards');
    box.innerHTML = '';
    TRACKS.forEach((d, i) => box.appendChild(trackCard(d, i)));
  }

  /* ---------- flow ---------- */
  function startRace(trackIdx) {
    Sfx.init(); Sfx.select();
    lastCfg = {
      mode, track: trackIdx,
      cars: [CAR_TYPES[sel[0]].id, CAR_TYPES[sel[1]].id],
      skins: [skinSel[0], skinSel[1]],
      drivers: [drvSel[0], drvSel[1]]
    };
    show(null); racing(true);
    Game.start(lastCfg);
  }
  if (!Game.webgl()) {
    document.querySelector('#screen-title .sub').textContent = 'This game needs WebGL, but your browser has it turned off or unsupported.';
  }

  Game.onPause = p => show(p ? 'screen-pause' : null);

  Game.onEnd = r => {
    const t = $('res-title');
    t.textContent = r.title;
    t.className = r.win ? 'win' : 'lose';
    $('res-sub').textContent = r.mode === 'solo'
      ? (r.win ? 'You crossed the line first.' : `You finished ${r.place}${['st', 'nd', 'rd', 'th'][Math.min(3, r.place - 1)]}. Only first place wins.`)
      : r.track.name;
    const rows = r.rows.map(x => `<tr class="${x.human ? 'me' : ''}"><td>${x.rank}</td>` +
      `<td><span class="dot" style="background:${x.color}"></span>${x.name}</td><td>${x.car}</td>` +
      `<td>${x.time != null ? fmtTime(x.time) : 'DNF'}${x.newRace ? '<span class="rec">NEW BEST RACE</span>' : ''}</td>` +
      `<td>${fmtTime(x.lap)}${x.newLap ? '<span class="rec">NEW BEST LAP</span>' : ''}</td></tr>`).join('');
    $('res-table').innerHTML = '<tr><th>#</th><th>Driver</th><th>Car</th><th>Race time</th><th>Best lap</th></tr>' + rows;
    show('screen-results');
  };

  function toMenu() { Game.stop(); racing(false); show('screen-title'); }

  $('btn-solo').onclick = () => { Sfx.init(); Sfx.startMusic('menu'); mode = 'solo'; buildCars(); show('screen-cars'); };
  $('btn-duo').onclick = () => { Sfx.init(); Sfx.startMusic('menu'); mode = 'duo'; buildCars(); show('screen-cars'); };
  $('btn-reset').onclick = () => { if (confirm('Delete all best times?')) Store.reset(); };
  $('cars-back').onclick = () => show('screen-title');
  $('cars-next').onclick = () => { buildTracks(); show('screen-tracks'); };
  $('tracks-back').onclick = () => show('screen-cars');
  $('pause-resume').onclick = () => Game.setPaused(false);
  $('pause-restart').onclick = () => { show(null); Game.restart(); };
  $('pause-quit').onclick = toMenu;
  $('res-again').onclick = () => { show(null); Game.restart(); };
  $('res-tracks').onclick = () => { Game.stop(); racing(false); buildTracks(); show('screen-tracks'); };
  $('res-menu').onclick = toMenu;

  // UI sounds: soft tick on hover, click on press (only once audio is unlocked)
  let lastHover = null;
  document.addEventListener('mouseover', e => {
    const b = e.target.closest && e.target.closest('button, .card, .skin');
    if (b && b !== lastHover && !Game.active()) { lastHover = b; Sfx.hover(); }
  });
  document.addEventListener('click', e => { if (e.target.closest && e.target.closest('button, .skin')) Sfx.select(); });

  const mute = $('mute');
  function toggleMute() { mute.textContent = 'SOUND: ' + (Sfx.toggleMute() ? 'OFF' : 'ON'); }
  mute.onclick = toggleMute;
  window.addEventListener('keydown', e => { if (e.code === 'KeyM' && !e.repeat) toggleMute(); });

  if (document.fonts && document.fonts.load) {
    document.fonts.load('900 100px Orbitron').then(() => { if (typeof Cars3D !== 'undefined') Cars3D.clearCache(); if (typeof Drivers !== 'undefined') Drivers.clearCache(); }).catch(() => {});
  }

  // quick start for testing: index.html?mode=duo&track=1&car=2
  const q = new URLSearchParams(location.search);
  if (q.has('track')) {
    mode = q.get('mode') === 'duo' ? 'duo' : 'solo';
    sel[0] = +q.get('car') || 0; sel[1] = +q.get('car2') || 1;
    startRace(+q.get('track') || 0);
  }
})();
