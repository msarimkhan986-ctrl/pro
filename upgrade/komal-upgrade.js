/* KOMAL HORROR 5.6 — Atmosphere+ upgrade layer (2026)
 * Offline, dependency-free, rollback-safe enhancement layer.
 * It does not replace the original game: it injects UI/CSS, observability,
 * adaptive ambience, atmospheric rendering and fairness safeguards into the
 * existing window.__G runtime. Disable every feature from Atmosphere+ UI.
 */
(() => {
  'use strict';
  if (window.__KHX && window.__KHX.version) return;
  const VERSION = '1.1.0';
  const PREF_KEY = 'komal-upgrade-prefs-v1';
  const DEFAULTS = { visuals: true, audio: true, hud: true, intensity: 'balanced' };
  const S = {
    g: null, t: 0, fear: 0, vis: 0, audio: null, audioError: '', errors: 0,
    aiState: '', aiCorrections: 0, lastStun: -99, transitions: [], lastPatrol: null,
    fogBase: null, fogColorBase: null, fogColorLast: null, fogApplied: null, expBase: 1,
    grainLast: 0, grainPhase: 0, panelOpen: false, backHooked: false, patched: false,
    hiddenAt: 0, quietLast: false, frames: 0, headings: 0
  };
  let prefs = Object.assign({}, DEFAULTS);
  try {
    const raw = JSON.parse(localStorage.getItem(PREF_KEY) || '{}');
    if (raw && typeof raw === 'object') {
      prefs.visuals = raw.visuals !== false;
      prefs.audio = raw.audio !== false;
      prefs.hud = raw.hud !== false;
      prefs.intensity = ['calm', 'balanced', 'intense'].includes(raw.intensity) ? raw.intensity : 'balanced';
    }
  } catch (_) {}
  const rateFor = () => ({ calm: 0.56, balanced: 0.82, intense: 1.12 }[prefs.intensity] || 0.82);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const savePrefs = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch (_) {} };
  const quietMode = () => {
    try { return !!JSON.parse(localStorage.getItem('aakhri-saans-opts-1') || '{}').quiet; }
    catch (_) { return false; }
  };

  const CSS = `
  #khxVig,#khxGrain,#khxDanger,#khxHud,#khxPanel{font-family:inherit}
  #khxVig{position:fixed;inset:0;z-index:3;pointer-events:none;opacity:0;transition:opacity .8s ease;
    background:radial-gradient(ellipse at 50% 48%,transparent 48%,rgba(4,2,1,.14) 76%,rgba(0,0,0,.42) 100%)}
  #khxDanger{position:fixed;inset:0;z-index:4;pointer-events:none;opacity:0;transition:opacity .3s ease;
    background:radial-gradient(ellipse at 50% 50%,transparent 36%,rgba(70,10,8,.12) 74%,rgba(54,6,4,.28) 100%);mix-blend-mode:multiply}
  #khxGrain{position:fixed;inset:0;width:100vw;height:100vh;z-index:5;pointer-events:none;opacity:0;image-rendering:pixelated;transition:opacity .5s}
  body.tc #khxVig{background:radial-gradient(ellipse at 50% 48%,transparent 52%,rgba(4,2,1,.12) 80%,rgba(0,0,0,.36) 100%)}
  body.tc #khxGrain{opacity:.035!important}
  body.khx-no-visuals #khxVig,body.khx-no-visuals #khxDanger,body.khx-no-visuals #khxGrain{display:none!important}
  #khxHud{position:fixed;inset:0;z-index:7;pointer-events:none;opacity:0;transition:opacity .35s}
  #khxHud.on{opacity:1}
  #khxCompass{position:absolute;top:10px;left:50%;transform:translateX(-50%);width:min(350px,42vw);height:34px;overflow:hidden;
    color:#e8dcc3;background:linear-gradient(90deg,transparent,rgba(5,3,2,.50) 12%,rgba(5,3,2,.62) 50%,rgba(5,3,2,.50) 88%,transparent 100%);
    border-top:1px solid rgba(235,205,150,.18);border-bottom:1px solid rgba(235,205,150,.12);text-shadow:0 2px 4px #000;
    -webkit-mask-image:linear-gradient(90deg,transparent,#000 12%,#000 88%,transparent);mask-image:linear-gradient(90deg,transparent,#000 12%,#000 88%,transparent)}
  #khxCompass:before{content:"";position:absolute;left:50%;top:0;bottom:0;width:1px;background:rgba(238,207,140,.72);z-index:2;box-shadow:0 0 5px rgba(238,150,75,.45)}
  #khxCompass:after{content:"";position:absolute;left:50%;top:5px;width:5px;height:5px;margin-left:-2px;border-left:4px solid transparent;border-right:4px solid transparent;border-top:5px solid #e9bd78;z-index:3}
  #khxTape{position:absolute;top:0;left:0;height:100%;white-space:nowrap;will-change:transform}
  #khxTape span{position:absolute;top:6px;width:40px;margin-left:-20px;text-align:center;font-size:11px;line-height:12px;letter-spacing:.06em;font-weight:600;opacity:.76}
  #khxTape span.n{font-family:'Big Shoulders Display',Georgia,serif;font-size:15px;opacity:.98;color:#f1d6a0;top:4px}
  #khxTape i{position:absolute;bottom:5px;width:1px;height:5px;background:rgba(235,214,180,.26)}
  #khxTape i.tick-major{height:9px;background:rgba(235,214,180,.45)}
  #khxSense{position:absolute;top:52px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:7px;
    color:#f0dfc2;background:rgba(8,4,3,.45);border:1px solid rgba(240,200,140,.15);border-radius:999px;padding:4px 12px 4px 8px;
    font-size:11px;letter-spacing:.08em;text-transform:uppercase;text-shadow:0 1px 2px #000;backdrop-filter:blur(4px);opacity:.82;transition:opacity .3s,border-color .3s}
  #khxSense .orb{width:7px;height:7px;border-radius:50%;background:#6ba881;box-shadow:0 0 7px #4d9566;transition:background .3s,box-shadow .3s}
  #khxSense.watch{border-color:rgba(240,170,75,.42);opacity:1}
  #khxSense.watch .orb{background:#e6aa55;box-shadow:0 0 9px #df8a32}
  #khxSense.hunt{border-color:rgba(240,72,52,.55);color:#ffe5d6}
  #khxSense.hunt .orb{background:#ef5842;box-shadow:0 0 11px #ef3020}
  body.tc #khxCompass{top:6px;width:min(290px,40vw);height:30px}
  body.tc #khxTape span{top:4px;font-size:10px}
  body.tc #khxTape span.n{font-size:13px}
  body.tc #khxSense{top:43px;font-size:10px;padding:3px 9px 3px 6px}
  body.khx-no-hud #khxHud{display:none!important}
  #khxBtn{position:relative}
  #khxBtn:after{content:"✦";margin-left:8px;color:#d8b16e;font-size:12px}
  #khxPanel{position:fixed;inset:0;z-index:45;display:none;align-items:center;justify-content:center;padding:14px;
    background:rgba(5,3,2,.78);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}
  #khxPanel.on{display:flex}
  #khxPanel .kpanel{width:min(620px,calc(100vw - 26px));max-height:calc(100vh - 28px);overflow:auto;background:linear-gradient(155deg,rgba(30,20,14,.98),rgba(9,6,5,.98));
    border:1px solid rgba(230,190,130,.28);border-radius:12px;padding:clamp(18px,3vw,30px);color:#eee2cb;box-shadow:0 24px 80px #000,inset 0 1px 0 rgba(255,230,180,.08)}
  #khxPanel .kpanel h2{margin:0;font-family:'Big Shoulders Display',Georgia,serif;font-size:clamp(28px,5vw,42px);font-weight:500;letter-spacing:.06em;color:#f0d39c}
  #khxPanel .ksub{color:#ad9c83;font-size:12px;line-height:1.55;margin:8px 0 18px;letter-spacing:.03em}
  #khxPanel .krow{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:13px 0;border-top:1px solid rgba(230,190,130,.12)}
  #khxPanel .krow b{font-size:14px;letter-spacing:.04em;display:block;color:#f2e4cc}
  #khxPanel .krow small{display:block;color:#9d8d78;font-size:11px;line-height:1.4;margin-top:3px}
  #khxPanel select,#khxPanel button.kbtn{background:#18100d;color:#f1dfbf;border:1px solid rgba(235,190,125,.34);border-radius:6px;padding:8px 12px;font:inherit;font-size:13px;cursor:pointer}
  #khxPanel select{padding:8px 26px 8px 10px}
  #khxPanel input[type=checkbox]{appearance:none;-webkit-appearance:none;width:42px;height:23px;border-radius:999px;background:#30241f;border:1px solid rgba(240,200,140,.25);position:relative;cursor:pointer;transition:background .2s}
  #khxPanel input[type=checkbox]:after{content:"";position:absolute;top:2px;left:2px;width:17px;height:17px;border-radius:50%;background:#8e7b67;transition:transform .2s,background .2s}
  #khxPanel input[type=checkbox]:checked{background:#8b4b2d;border-color:#e1ab6d}
  #khxPanel input[type=checkbox]:checked:after{transform:translateX(19px);background:#ffe3b7}
  #khxPanel .kactions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:10px;margin-top:20px;padding-top:16px;border-top:1px solid rgba(230,190,130,.14)}
  #khxPanel button.kclose{background:linear-gradient(180deg,#7e3726,#512318);border-color:#c47852;color:#fff5e4;padding:10px 24px;letter-spacing:.08em;text-transform:uppercase}
  #khxPanel .kstatus{margin-top:12px;color:#9f8d78;font-size:11px;line-height:1.45}
  @media(max-height:380px){#khxPanel .ksub{display:none}#khxPanel .krow{padding:8px 0}#khxPanel .kpanel{padding:14px 20px}#khxPanel .kpanel h2{font-size:26px}}
  `;

  function addStyle() {
    if (document.getElementById('khxStyle')) return;
    const st = document.createElement('style');
    st.id = 'khxStyle';
    st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);
  }

  function addNode(tag, id, cls, html) {
    const n = document.createElement(tag);
    n.id = id;
    if (cls) n.className = cls;
    if (html) n.innerHTML = html;
    document.body.appendChild(n);
    return n;
  }

  function panelMarkup() {
    return `
      <div class="kpanel" role="dialog" aria-modal="true" aria-labelledby="khxTitle">
        <h2 id="khxTitle">Atmosphere+</h2>
        <p class="ksub">Optional offline polish for Komal Horror 5.6. Everything here can be switched off at any time; your Game ID, saves and original settings stay untouched.</p>
        <div class="krow"><span><b>Cinematic atmosphere</b><small>Dynamic fog, restrained grain, vignette and danger haze</small></span><input id="khxOptVis" type="checkbox" aria-label="Cinematic atmosphere"></div>
        <div class="krow"><span><b>Adaptive horror score</b><small>Procedural low drone, wind bed and fear-scaled heartbeat</small></span><input id="khxOptAud" type="checkbox" aria-label="Adaptive horror score"></div>
        <div class="krow"><span><b>Compass and danger sense</b><small>Clear headings plus a fair proximity/sound awareness cue</small></span><input id="khxOptHud" type="checkbox" aria-label="Compass and danger sense"></div>
        <div class="krow"><span><b>Horror intensity</b><small>Controls the adaptive atmosphere and audio response</small></span>
          <select id="khxOptInt" aria-label="Horror intensity"><option value="calm">Calm</option><option value="balanced">Balanced</option><option value="intense">Intense</option></select>
        </div>
        <div class="krow"><span><b>Performance guard</b><small>Lower-cost grain on touch devices, reduced motion respected</small></span><button id="khxReset" class="kbtn" type="button">Reset defaults</button></div>
        <div class="kactions"><button id="khxClose" class="kbtn kclose" type="button">Close</button></div>
        <p class="kstatus" id="khxStatus">Offline upgrade layer v${VERSION} · no network required</p>
      </div>`;
  }

  function installUI() {
    if (document.getElementById('khxVig')) return;
    addNode('div', 'khxVig');
    addNode('div', 'khxDanger');
    const grain = addNode('canvas', 'khxGrain');
    grain.width = 160; grain.height = 90; grain.setAttribute('aria-hidden', 'true');
    const hud = addNode('div', 'khxHud');
    hud.setAttribute('aria-hidden', 'true');
    hud.innerHTML = `<div id="khxCompass"></div><div id="khxSense"><i class="orb"></i><span id="khxSenseTxt">Quiet</span></div>`;
    const compass = hud.querySelector('#khxCompass');
    const tape = document.createElement('div');
    tape.id = 'khxTape';
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    for (let rep = -1; rep <= 2; rep++) {
      for (let a = 0; a < 360; a += 15) {
        const deg = a + rep * 360;
        const isDir = a % 45 === 0;
        if (!isDir) {
          const tick = document.createElement('i');
          tick.style.left = (deg * 2 + 800) + 'px';
          if (a % 45 === 0) tick.className = 'tick-major';
          tape.appendChild(tick);
          continue;
        }
        const sp = document.createElement('span');
        sp.textContent = dirs[a / 45];
        sp.style.left = (deg * 2 + 800) + 'px';
        if (a % 90 === 0) sp.className = 'n';
        tape.appendChild(sp);
        const tick = document.createElement('i');
        tick.className = 'tick-major';
        tick.style.left = (deg * 2 + 800) + 'px';
        tape.appendChild(tick);
      }
    }
    compass.appendChild(tape);
    const panel = addNode('div', 'khxPanel', '', panelMarkup());
    // Menu + pause entry points
    const menuList = document.querySelector('#menu .list');
    if (menuList) {
      const btn = document.createElement('button');
      btn.id = 'khxBtn';
      btn.type = 'button';
      btn.textContent = 'Atmosphere+';
      btn.setAttribute('aria-label', 'Open Atmosphere Plus enhancement settings');
      btn.addEventListener('click', () => openPanel());
      menuList.insertBefore(btn, menuList.querySelector('#bCred') || null);
    }
    const pauseList = document.querySelector('#pause .list');
    if (pauseList) {
      const pbtn = document.createElement('button');
      pbtn.id = 'khxPBtn';
      pbtn.type = 'button';
      pbtn.textContent = 'Atmosphere+';
      pbtn.addEventListener('click', () => openPanel());
      pauseList.insertBefore(pbtn, pauseList.querySelector('#pSave') || null);
    }
    const optVis = panel.querySelector('#khxOptVis');
    const optAud = panel.querySelector('#khxOptAud');
    const optHud = panel.querySelector('#khxOptHud');
    const optInt = panel.querySelector('#khxOptInt');
    function sync() {
      optVis.checked = !!prefs.visuals; optAud.checked = !!prefs.audio; optHud.checked = !!prefs.hud; optInt.value = prefs.intensity;
      document.body.classList.toggle('khx-no-visuals', !prefs.visuals);
      document.body.classList.toggle('khx-no-hud', !prefs.hud);
      hud.classList.toggle('on', !!prefs.hud);
      if (!prefs.audio) {
        const c = audioCtx(S.g);
        if (S.audio && c) { try { S.audio.bus.gain.setTargetAtTime(0, c.currentTime, 0.12); } catch (_) {} }
      }
      savePrefs();
    }
    optVis.onchange = () => { prefs.visuals = optVis.checked; sync(); };
    optAud.onchange = () => { prefs.audio = optAud.checked; sync(); };
    optHud.onchange = () => { prefs.hud = optHud.checked; sync(); };
    optInt.onchange = () => { prefs.intensity = optInt.value; sync(); };
    panel.querySelector('#khxReset').onclick = () => { prefs = Object.assign({}, DEFAULTS); sync(); };
    panel.querySelector('#khxClose').onclick = () => closePanel();
    panel.addEventListener('pointerdown', (e) => { if (e.target === panel) closePanel(); });
    window.addEventListener('keydown', (e) => {
      if (!S.panelOpen) return;
      if (e.key === 'Escape' || e.key === 'Backspace') {
        e.preventDefault(); e.stopImmediatePropagation(); closePanel(); return;
      }
      // Keep gameplay hotkeys from reaching the game while the overlay dialog is open.
      if (!/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(e.target && e.target.tagName ? e.target.tagName : '')) {
        e.stopImmediatePropagation();
      }
    }, true);
    sync();
    hookBack();
  }

  function syncPrefUI() {
    const vis = document.getElementById('khxOptVis');
    const aud = document.getElementById('khxOptAud');
    const hudOpt = document.getElementById('khxOptHud');
    const intOpt = document.getElementById('khxOptInt');
    if (vis) vis.checked = !!prefs.visuals;
    if (aud) aud.checked = !!prefs.audio;
    if (hudOpt) hudOpt.checked = !!prefs.hud;
    if (intOpt) intOpt.value = prefs.intensity;
    document.body.classList.toggle('khx-no-visuals', !prefs.visuals);
    document.body.classList.toggle('khx-no-hud', !prefs.hud);
    savePrefs();
  }

  function openPanel() {
    const p = document.getElementById('khxPanel');
    if (!p) return;
    if (S.panelOpen) return;
    clearInputSafety();
    S.panelOpen = true;
    p.classList.add('on');
    const b = document.getElementById('khxOptVis'); if (b) { try { b.focus({ preventScroll: true }); } catch (_) {} }
  }
  function closePanel() {
    const p = document.getElementById('khxPanel');
    if (!p) return;
    if (!S.panelOpen) return;
    S.panelOpen = false;
    p.classList.remove('on');
    clearInputSafety();
    try { if (document.activeElement) document.activeElement.blur(); } catch (_) {}
  }
  function hookBack() {
    if (S.backHooked) return;
    if (typeof window.__komalKey === 'function' && !window.__komalKey.__khx) {
      const original = window.__komalKey;
      const wrapped = function (code) {
        if (S.panelOpen && (code === 'Escape' || code === 'Back' || code === 'GoBack' || code === '4')) { closePanel(); return; }
        return original.apply(this, arguments);
      };
      wrapped.__khx = true;
      window.__komalKey = wrapped;
      S.backHooked = true;
    }
  }

  function clearInputSafety() {
    const g = S.g;
    if (!g) return;
    try {
      if (g.keys && typeof g.keys.clear === 'function') g.keys.clear();
      else if (Array.isArray(g.keys)) g.keys.length = 0;
      else if (g.keys && typeof g.keys === 'object') {
        for (const k in g.keys) g.keys[k] = 0;
      }
      if (g.p && typeof g.p === 'object') {
        if ('run' in g.p) g.p.run = false;
        if ('sprint' in g.p) g.p.sprint = false;
        if ('crouch' in g.p) g.p.crouch = false;
        if ('fwd' in g.p) g.p.fwd = 0;
        if ('side' in g.p) g.p.side = 0;
      }
      const st = document.querySelector('#stick');
      const dot = st && st.querySelector('i');
      if (dot) dot.style.transform = '';
      if (g.touch) { if ('x' in g.touch) g.touch.x = 0; if ('y' in g.touch) g.touch.y = 0; if ('move' in g.touch) g.touch.move = 0; if ('run' in g.touch) g.touch.run = false; }
    } catch (_) {}
  }

  function patchAI(g) {
    const m = g.mon;
    if (!m || S.patched) return;
    S.patched = true;
    try {
      const origPick = typeof m.pickPatrol === 'function' ? m.pickPatrol : null;
      if (origPick) {
        m.pickPatrol = function () {
          let before = S.lastPatrol;
          let first = null;
          if (before && this.target && typeof this.target.x === 'number') {
            first = { x: this.target.x, z: this.target.z };
          }
          const r = origPick.apply(this, arguments);
          if (before && this.target && typeof this.target.x === 'number') {
            const d = Math.hypot(this.target.x - before.x, this.target.z - before.z);
            if (d < 1.6 && first) {
              origPick.apply(this, arguments);
              if (this.target && Math.hypot(this.target.x - before.x, this.target.z - before.z) < 1.6) {
                this.target.x = first.x; this.target.z = first.z;
              }
            }
            S.lastPatrol = { x: this.target.x, z: this.target.z };
          } else if (this.target && typeof this.target.x === 'number') {
            S.lastPatrol = { x: this.target.x, z: this.target.z };
          }
          return r;
        };
      }
      const origUpdate = typeof m.update === 'function' ? m.update : null;
      if (origUpdate) {
        m.update = function (dt) {
          const before = this.state;
          const r = origUpdate.apply(this, arguments);
          let after = this.state;
          const now = typeof g.time === 'number' ? g.time : performance.now() / 1000;
          if (after === 'stun' && before !== 'stun') S.lastStun = now;
          // Fairness: after a stun/stone, grant a short grace window instead of instant re-lock.
          if (S.lastStun > 0 && after !== 'stun' && after !== 'search' && (after === 'chase' || after === 'alert' || after === 'attack')) {
            if (now - S.lastStun < 1.8) {
              if (typeof this.set === 'function') this.set('search');
              after = this.state;
              S.aiCorrections++;
              S.lastStun = now - 1.2;
            }
          }
          if (after && after !== before) {
            S.transitions.push({ t: Math.round(now * 100) / 100, from: before, to: after });
            if (S.transitions.length > 36) S.transitions.shift();
          }
          S.aiState = after || '';
          return r;
        };
      }
    } catch (e) { S.errors++; S.audioError = 'ai:' + (e && e.message); }
  }

  function attachRuntime() {
    const g = window.__G;
    if (!g || g.__khxAttached) return !!(g && g.__khxAttached);
    g.__khxAttached = true;
    S.g = g;
    patchAI(g);
    hookBack();
    const fog = g.scene && g.scene.fog;
    if (fog && typeof fog.density === 'number') {
      S.fogBase = fog.density;
      if (fog.color) S.fogColorBase = fog.color.clone();
    }
    if (g.renderer && typeof g.renderer.toneMappingExposure === 'number') S.expBase = g.renderer.toneMappingExposure;
    // Initialize graphics quality from existing option if present.
    if (typeof g.setQuality === 'function' && (prefs.visuals || prefs.intensity !== 'balanced')) { /* never force quality */ }
    return true;
  }

  function computeState(h) {
    const g = S.g;
    if (!g) return;
    let vis = 0, invest = 0;
    const m = g.mon, st = S.aiState || (m && m.state) || '';
    if (st === 'chase' || st === 'attack' || st === 'alert') vis = 1;
    else if (st === 'investigate' || st === 'search' || st === 'listen' || st === 'listenSound' || st === 'lookAround' || st === 'stun') vis = 0.45;
    const target = m && m.target && typeof m.target.x === 'number' ? m.target : null;
    const p = g.p || {};
    let prox = 0;
    if (target && typeof p.x === 'number') prox = 1 - clamp(Math.hypot(target.x - p.x, target.z - p.z) / 24, 0, 1);
    if (typeof p.hb === 'number' && p.hb > 0.05) prox = Math.max(prox, clamp(p.hb, 0, 1) * 0.9);
    const est = Math.max(vis, prox * (0.36 + 0.42 * rateFor()));
    S.vis += (est - S.vis) * h;
    S.fear += (est - S.fear) * h;
  }

  function applyVisuals(g) {
    const vis = prefs.visuals;
    const vig = document.getElementById('khxVig');
    const danger = document.getElementById('khxDanger');
    const grain = document.getElementById('khxGrain');
    if (!vig || !danger || !grain) return;
    vig.style.opacity = vis ? (S.fear * 0.32 + 0.08) : 0;
    danger.style.opacity = vis ? (S.fear * S.fear * 0.24 * rateFor()) : 0;
    grain.style.opacity = vis ? (prefs.intensity === 'intense' ? 0.045 : 0.035) : 0;
    // fog + exposure atmosphere, tracking base when original game changes it
    const fog = g.scene && g.scene.fog;
    if (fog && typeof fog.density === 'number') {
      if (S.fogBase != null && S.fogApplied != null && Math.abs(fog.density - S.fogApplied) > 0.00002) S.fogBase = fog.density;
      if (S.fogBase != null) {
        let mult = prefs.visuals ? 1 + S.fear * (0.08 * rateFor()) : 1;
        if (g.room === 'tunnel') mult *= 1.04;
        fog.density = S.fogBase * mult;
        S.fogApplied = fog.density;
      }
      if (fog.color && S.fogColorBase) {
        if (S.fogColorLast && fog.color.getHex() !== S.fogColorLast) S.fogColorBase = fog.color.clone();
        fog.color.copy(S.fogColorBase);
        if (prefs.visuals && S.fear > 0.05) {
          const dangerCol = (fog.color.r + fog.color.g + fog.color.b) || 1;
          const k = Math.min(0.12, S.fear * 0.10 * rateFor());
          fog.color.r = fog.color.r * (1 - k) + 0.08 * k;
          fog.color.g = fog.color.g * (1 - k) + 0.045 * k;
          fog.color.b = fog.color.b * (1 - k) + 0.032 * k;
        }
        S.fogColorLast = fog.color.getHex();
      }
    }
    if (g.renderer && typeof g.renderer.toneMappingExposure === 'number') {
      g.renderer.toneMappingExposure = S.expBase * (prefs.visuals ? (1 - S.fear * 0.03) : 1);
    }
    // grain animation every 150ms, fewer particles on touch/reduced motion
    if (prefs.visuals && g.mode === 'play' && !reduceMotion && S.t - S.grainLast > 0.15) {
      S.grainLast = S.t;
      S.grainPhase = (S.grainPhase + 1) & 3;
      const c = grain.getContext('2d');
      if (c) {
        const w = grain.width, h = grain.height;
        const img = c.createImageData(w, h);
        const d = img.data;
        let seed = 0x9e3779b9 ^ (S.grainPhase * 0x45d9f3b);
        for (let i = 0; i < d.length; i += 4) {
          seed = (seed * 1664525 + 1013904223) >>> 0;
          const v = (seed >>> 24) & 255;
          d[i] = v; d[i + 1] = v; d[i + 2] = v;
          d[i + 3] = (seed >>> 8) & 1 ? 18 : 7;
        }
        c.putImageData(img, 0, 0);
      }
    }
  }

  function applyHUD(g) {
    const hud = document.getElementById('khxHud');
    const compass = document.getElementById('khxCompass');
    const sense = document.getElementById('khxSense');
    const senseTxt = document.getElementById('khxSenseTxt');
    if (!hud || !compass || !sense || !senseTxt) return;
    const yaw = g.p && typeof g.p.yaw === 'number' ? g.p.yaw : 0;
    const heading = ((-yaw * 180 / Math.PI) % 360 + 360) % 360;
    S.headings = heading;
    const tape = document.getElementById('khxTape');
    const w = compass.clientWidth || 320;
    if (tape) tape.style.transform = `translate3d(${Math.round(w / 2 - (heading * 2 + 800))}px,0,0)`;
    const mode = g.mode || 'menu';
    const show = prefs.hud && mode === 'play' && !(g.p && g.p.hide);
    hud.classList.toggle('on', show);
    if (!show) return;
    let cls = '', txt = 'Quiet';
    if (S.vis > 0.72) { cls = 'hunt'; txt = 'She is close'; }
    else if (S.vis > 0.24) { cls = 'watch'; txt = 'Something is near'; }
    else if (S.fear > 0.12) { cls = 'watch'; txt = 'Uneasy'; }
    sense.className = cls;
    if (senseTxt.textContent !== txt) senseTxt.textContent = txt;
  }

  function audioCtx(g) {
    const A = g && g.A;
    if (!A) return null;
    try {
      if (typeof A.context === 'function') return A.context();
      if (A.context && typeof A.context.createGain === 'function') return A.context;
      if (A.ctx && typeof A.ctx.createGain === 'function') return A.ctx;
    } catch (_) {}
    return null;
  }

  function ensureAudio(g) {
    if (S.audio || !prefs.audio) return;
    const A = g.A;
    const ctx = audioCtx(g);
    if (!ctx || typeof ctx.createGain !== 'function') return;
    try {
      let out = null;
      if (typeof A.output === 'function') out = A.output();
      else if (A.output && typeof A.output.connect === 'function') out = A.output;
      if (!out || typeof out.connect !== 'function') out = ctx.destination;
      const bus = ctx.createGain();
      bus.gain.value = 0;
      bus.connect(out);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass'; filter.frequency.value = 125; filter.Q.value = 0.8;
      filter.connect(bus);
      const base = [43.65, 55.0, 87.31];
      const oscs = [];
      base.forEach((f, i) => {
        const o = ctx.createOscillator();
        o.type = i === 2 ? 'sine' : 'triangle';
        o.frequency.value = f;
        o.detune.value = (i - 1) * 4;
        const og = ctx.createGain();
        og.gain.value = i === 0 ? 0.022 : i === 1 ? 0.014 : 0.004;
        o.connect(og); og.connect(filter); o.start();
        oscs.push({ o, f });
      });
      // Wind / air bed from filtered looped noise
      const nLen = Math.floor(ctx.sampleRate * 2);
      const nb = ctx.createBuffer(1, nLen, ctx.sampleRate);
      const nd = nb.getChannelData(0);
      let seed = 0x1234abcd;
      for (let i = 0; i < nLen; i++) { seed = (seed * 1664525 + 1013904223) >>> 0; nd[i] = ((seed >>> 8) & 0xffff) / 32768 - 1; }
      const ns = ctx.createBufferSource(); ns.buffer = nb; ns.loop = true;
      const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 340; nf.Q.value = 0.5;
      const ng = ctx.createGain(); ng.gain.value = 0.042;
      ns.connect(nf); nf.connect(ng); ng.connect(bus); ns.start();
      // Heartbeat oscillator and gain (self-scheduling, silent above threshold)
      const hs = ctx.createOscillator(); hs.type = 'sine'; hs.frequency.value = 52;
      const hg = ctx.createGain(); hg.gain.value = 0; hs.connect(hg); hg.connect(bus); hs.start();
      S.audio = { bus, filter, oscs, ns, ng, hs, hg, nextBeat: ctx.currentTime + 0.5 };
      S.audioError = '';
    } catch (e) {
      S.audioError = 'audio:' + (e && e.message);
      S.audio = null;
    }
  }

  function applyAudio(g) {
    if (!prefs.audio || S.quietLast) { const c = audioCtx(g); if (S.audio && c) { try { S.audio.bus.gain.setTargetAtTime(0, c.currentTime, 0.2); } catch (_) {} } }
    S.quietLast = quietMode();
    const ctx = audioCtx(g);
    if (!ctx) return;
    if (!S.audio) ensureAudio(g);
    if (!S.audio) return;
    let vol = 1;
    const av = g.A.vol || {};
    if (typeof av.master === 'number') vol = av.master;
    const live = prefs.audio && !S.quietLast && g.mode === 'play' && !document.hidden && ctx.state === 'running';
    const r = rateFor();
    const busVol = live ? vol * (0.20 + 0.55 * S.fear) * r : 0;
    try {
      S.audio.bus.gain.setTargetAtTime(Math.max(0, Math.min(1, busVol)), ctx.currentTime, 0.35);
      if (S.audio.filter) S.audio.filter.frequency.setTargetAtTime(110 + S.fear * 160, ctx.currentTime, 0.5);
      const now = ctx.currentTime;
      if (live && S.fear > 0.34 && now >= S.audio.nextBeat) {
        const amp = Math.min(0.42, 0.10 + S.fear * 0.32);
        const t0 = now + 0.02;
        const hg = S.audio.hg.gain;
        hg.cancelScheduledValues(t0);
        hg.setValueAtTime(0.0001, t0);
        hg.exponentialRampToValueAtTime(amp, t0 + 0.035);
        hg.exponentialRampToValueAtTime(0.0001, t0 + 0.16);
        hg.exponentialRampToValueAtTime(amp * 0.66, t0 + 0.25);
        hg.exponentialRampToValueAtTime(0.0001, t0 + 0.42);
        const interval = 0.92 - S.fear * 0.42;
        S.audio.nextBeat = t0 + Math.max(0.45, interval);
      }
    } catch (_) {}
  }

  function tick() {
    try {
      if (!S.g || !attachRuntime()) return;
      const g = S.g;
      if (!g.mode) return;
      const now = performance.now() / 1000;
      const dt = S.t ? Math.min(0.05, Math.max(0.001, now - S.t)) : 0.016;
      S.t = now;
      // Detach stale runtime on restart of main HTML
      if (window.__G !== g) { S.g = null; S.audio = null; S.patched = false; return; }
      computeState(Math.min(0.16, dt));
      applyVisuals(g);
      applyHUD(g);
      applyAudio(g);
      S.frames++;
    } catch (e) {
      S.errors++;
      if (S.errors <= 3) console.warn('Atmosphere+ skipped frame:', e && e.message);
    }
  }

  function boot() {
    addStyle();
    installUI();
    attachRuntime();
    const st = document.getElementById('khxStatus');
    if (st) st.textContent = `Offline upgrade layer v${VERSION} · no network required`;
    // Safety: key release and background clearing
    const safety = () => clearInputSafety();
    window.addEventListener('blur', safety);
    window.addEventListener('pagehide', safety);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { S.hiddenAt = performance.now(); safety(); }
      else {
        S.hiddenAt = 0;
        const c = audioCtx(window.__G);
        if (c && c.state === 'suspended') { try { c.resume(); } catch (_) {} }
      }
    });
    const gesture = () => { setTimeout(() => { try { const c = audioCtx(S.g); if (c && c.state === 'suspended') c.resume(); ensureAudio(S.g); } catch (_) {} }, 90); };
    window.addEventListener('pointerdown', gesture, { passive: true });
    window.addEventListener('keydown', gesture, { passive: true });
    let tries = 0;
    const wait = setInterval(() => {
      if (window.__G) { attachRuntime(); clearInterval(wait); }
      else if (++tries > 600) clearInterval(wait);
    }, 100);
    window.__KHX = {
      version: VERSION,
      prefs: () => Object.assign({}, prefs),
      setPref: (k, v) => {
        if (!(k in prefs)) return false;
        if (k === 'intensity' && !['calm', 'balanced', 'intense'].includes(v)) return false;
        prefs[k] = k === 'intensity' ? v : !!v;
        syncPrefUI();
        return true;
      },
      openPanel, closePanel,
      status: () => ({
        version: VERSION, attached: !!(S.g && S.g.__khxAttached), mode: S.g && S.g.mode,
        fear: +S.fear.toFixed(3), awareness: +S.vis.toFixed(3), aiState: S.aiState,
        aiCorrections: S.aiCorrections, transitions: S.transitions.length,
        heading: +S.headings.toFixed(1), audio: !!S.audio,
        audioState: audioCtx(S.g) ? audioCtx(S.g).state : 'none',
        audioError: S.audioError, errors: S.errors, frames: S.frames, panelOpen: S.panelOpen,
        audioLevel: S.audio && S.audio.bus ? +S.audio.bus.gain.value.toFixed(4) : 0,
        hudVisible: !!(document.getElementById('khxHud') && document.getElementById('khxHud').classList.contains('on')),
        visClass: document.body.classList.contains('khx-no-visuals'),
        hudClass: document.body.classList.contains('khx-no-hud'),
        prefs: Object.assign({}, prefs),
        fog: S.g && S.g.scene && S.g.scene.fog ? +S.g.scene.fog.density.toFixed(5) : null
      }),
      refreshUI: () => syncPrefUI(),
      hideDemo: () => { clearInputSafety(); },
      resetPrefs: () => { prefs = Object.assign({}, DEFAULTS); savePrefs(); }
    };
    setInterval(tick, 50);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})();
