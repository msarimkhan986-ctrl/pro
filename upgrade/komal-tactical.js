/*
 * KOMAL HORROR 5.6 — Definitive Edition 2.4.0 Tactical Audio & Telemetry
 *
 * Offline add-on layered above Atmosphere+ (__KHX), Definitive 2.2 (__KHD)
 * and Apex 2.3 (__KHA). The original game is never rewritten.
 *
 * Features (all optional, stored in komal-tactical-prefs-v1):
 *  - Threat radar with relative bearing arrow and state/distance text
 *  - Stealth noise meter (quiet / crouch / footsteps / sprint / hidden)
 *  - Directional low-profile spatial threat cue (offline Web Audio oscillator)
 *  - Live AI state + transition telemetry and a pause Run Report
 *  - Persistent preferences that participate in the profile backup allowlist
 *
 * Public API: window.__KHT
 */
(function () {
  'use strict';
  var VERSION = '2.4.0';
  if (window.__KHT && window.__KHT.version) return;

  var PREF_KEY = 'komal-tactical-prefs-v1';
  var DEFAULTS = { radar: true, noise: true, spatialAudio: true, telemetry: true };
  var S = {
    g: null, open: false, errors: 0, lastErr: '', lastTick: 0, ticks: 0,
    aiState: '', transitions: [], chases: 0, closest: null, startedAt: 0,
    bearing: 0, arrowDeg: 0, dist: null, label: 'Quiet', level: 'calm', stateText: 'Patrol',
    noise: 'Quiet', noisePct: 0, cue: null, cueGain: 0, cueActive: false, audioErr: '',
    refs: {}, patchedMon: null
  };

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function round(v, n) { var p = Math.pow(10, n || 0); return Math.round(v * p) / p; }

  function loadPrefs() {
    var p = Object.assign({}, DEFAULTS);
    try {
      var raw = JSON.parse(localStorage.getItem(PREF_KEY) || '{}') || {};
      Object.keys(DEFAULTS).forEach(function (k) { if (typeof raw[k] === 'boolean') p[k] = raw[k]; });
    } catch (_) {}
    return p;
  }
  var prefs = loadPrefs();
  function savePrefs() {
    try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch (_) {}
  }

  var CSS = [
    '#khtHud{position:fixed;inset:0;z-index:8;pointer-events:none;font-family:inherit;opacity:0;transition:opacity .25s}',
    '#khtHud.on{opacity:1}',
    '#khtThreat{position:absolute;left:14px;top:56px;display:flex;align-items:center;gap:8px;padding:7px 11px;border-radius:8px;',
    '  background:linear-gradient(135deg,rgba(8,5,4,.72),rgba(20,13,10,.56));border:1px solid rgba(232,196,140,.22);color:#ecdfc6;',
    '  font-size:11px;letter-spacing:.04em;text-shadow:0 1px 3px #000;max-width:min(240px,48vw)}',
    '#khtThreat.hunt{border-color:rgba(235,95,65,.62);color:#ffd3c4;box-shadow:0 0 16px rgba(185,35,18,.28)}',
    '#khtThreat.watch{border-color:rgba(233,178,95,.48);color:#f7e3b8}',
    '#khtArrow{display:inline-block;width:17px;height:17px;line-height:17px;text-align:center;font-size:13px;color:#e9b56f;',
    '  transform-origin:50% 50%;transition:transform .12s linear;flex:0 0 auto}',
    '#khtThreat.hunt #khtArrow{color:#ff8d73}',
    '#khtNoise{position:absolute;left:14px;top:104px;display:flex;align-items:center;gap:7px;padding:5px 10px;border-radius:7px;',
    '  background:rgba(8,5,4,.58);border:1px solid rgba(232,196,140,.15);color:#d9cbb3;font-size:10px;letter-spacing:.06em;text-shadow:0 1px 3px #000}',
    '#khtNoiseBarWrap{width:54px;height:5px;border-radius:3px;background:rgba(255,235,205,.14);overflow:hidden}',
    '#khtNoiseBar{display:block;height:100%;width:8%;background:#8fa38a;transition:width .18s ease,background .18s}',
    '#khtNoiseTxt{min-width:48px;font-weight:600}',
    'body.kht-hud-off #khtHud{display:none!important}',
    'body.tc #khtThreat{top:44px;left:8px;font-size:10px;padding:5px 8px}',
    'body.tc #khtNoise{top:82px;left:8px}',
    '#khtPanel{position:fixed;inset:0;z-index:46;display:none;align-items:center;justify-content:center;padding:14px;',
    '  background:rgba(5,3,2,.80);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}',
    '#khtPanel.on{display:flex}',
    '#khtPanel .kpanel{width:min(620px,calc(100vw - 26px));max-height:calc(100vh - 28px);overflow:auto;',
    '  background:linear-gradient(155deg,rgba(30,20,14,.98),rgba(9,6,5,.98));border:1px solid rgba(230,190,130,.28);border-radius:12px;',
    '  padding:clamp(18px,3vw,30px);color:#eee2cb;box-shadow:0 24px 80px #000,inset 0 1px 0 rgba(255,230,180,.08)}',
    '#khtPanel h2{margin:0;font-family:"Big Shoulders Display",Georgia,serif;font-size:clamp(28px,5vw,42px);font-weight:500;',
    '  letter-spacing:.06em;color:#f0d39c}',
    '#khtPanel .ksub{color:#ad9c83;font-size:12px;line-height:1.55;margin:8px 0 18px;letter-spacing:.03em}',
    '#khtPanel .krow{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:13px 0;border-top:1px solid rgba(230,190,130,.12)}',
    '#khtPanel .krow b{font-size:14px;letter-spacing:.04em;display:block;color:#f2e4cc}',
    '#khtPanel .krow small{display:block;color:#9d8d78;font-size:11px;line-height:1.4;margin-top:3px}',
    '#khtPanel input[type=checkbox]{appearance:none;-webkit-appearance:none;width:42px;height:23px;border-radius:999px;background:#30241f;',
    '  border:1px solid rgba(240,200,140,.25);position:relative;cursor:pointer;transition:background .2s;flex:0 0 auto}',
    '#khtPanel input[type=checkbox]:after{content:"";position:absolute;top:2px;left:2px;width:17px;height:17px;border-radius:50%;background:#8e7b67;transition:transform .2s,background .2s}',
    '#khtPanel input[type=checkbox]:checked{background:#8b4b2d;border-color:#e1ab6d}',
    '#khtPanel input[type=checkbox]:checked:after{transform:translateX(19px);background:#ffe3b7}',
    '#khtPanel button.kbtn{background:#18100d;color:#f1dfbf;border:1px solid rgba(235,190,125,.34);border-radius:6px;padding:8px 12px;font:inherit;font-size:13px;cursor:pointer}',
    '#khtPanel .kactions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:10px;margin-top:20px;padding-top:16px;border-top:1px solid rgba(230,190,130,.14)}',
    '#khtPanel button.kclose{background:linear-gradient(180deg,#7e3726,#512318);border-color:#c47852;color:#fff5e4;padding:10px 24px;letter-spacing:.08em;text-transform:uppercase}',
    '#khtPanel .kstatus{margin-top:12px;color:#9f8d78;font-size:11px;line-height:1.45}',
    '#khtReadout{margin:14px 0 4px;padding:12px 14px;border-radius:8px;background:rgba(4,3,2,.58);border:1px solid rgba(230,190,130,.16);',
    '  font-size:12px;line-height:1.7;color:#d9c9ae}',
    '#khtReadout b{color:#f1d59f}',
    '#khtReport{white-space:pre-line;margin-top:8px;color:#b9aa93;font-size:11px;line-height:1.55}',
    '#khtBtn{position:relative}',
    '#khtBtn:after{content:"◈";margin-left:8px;color:#d8b16e;font-size:12px}',
    '@media(max-height:380px){#khtPanel .ksub{display:none}#khtPanel .krow{padding:8px 0}#khtPanel .kpanel{padding:14px 20px}#khtPanel h2{font-size:26px}}'
  ].join('\n');

  function addStyle() {
    if (document.getElementById('khtStyle')) return;
    var st = document.createElement('style');
    st.id = 'khtStyle';
    st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);
  }

  function panelMarkup() {
    return [
      '<div class="kpanel" role="dialog" aria-modal="true" aria-labelledby="khtTitle">',
      '<h2 id="khtTitle">Tactical Audio &amp; Telemetry</h2>',
      '<p class="ksub">Offline survival feedback for Komal Horror 5.6. Every aid can be switched off; your Game ID, saves and original settings are untouched.</p>',
      '<div class="krow"><span><b>Threat Radar</b><small>Relative direction arrow with AI state and distance</small></span><input id="khtOptRadar" type="checkbox" aria-label="Threat Radar"></div>',
      '<div class="krow"><span><b>Stealth Noise Meter</b><small>Quiet, crouch, footsteps, sprint and hiding feedback</small></span><input id="khtOptNoise" type="checkbox" aria-label="Stealth Noise Meter"></div>',
      '<div class="krow"><span><b>Spatial Threat Cue</b><small>Offline stereo pulse that pans toward nearby danger</small></span><input id="khtOptAudio" type="checkbox" aria-label="Spatial Threat Cue"></div>',
      '<div class="krow"><span><b>AI Telemetry &amp; Run Report</b><small>Live state readout plus pause-time session summary</small></span><input id="khtOptTele" type="checkbox" aria-label="AI Telemetry and Run Report"></div>',
      '<div id="khtReadout">Loading live telemetry…</div>',
      '<div id="khtReport"></div>',
      '<div class="kactions"><button id="khtReset" class="kbtn" type="button">Reset defaults</button><button id="khtClose" class="kbtn kclose" type="button">Close</button></div>',
      '<p class="kstatus" id="khtStatus">Offline tactical layer v' + VERSION + ' · no network required</p>',
      '</div>'
    ].join('');
  }

  function installUI() {
    if (document.getElementById('khtHud')) return;
    var hud = document.createElement('div');
    hud.id = 'khtHud';
    hud.setAttribute('aria-hidden', 'true');
    hud.innerHTML = '<div id="khtThreat"><i id="khtArrow">▲</i><span id="khtThreatTxt">Quiet</span></div>' +
      '<div id="khtNoise"><span>Noise</span><span id="khtNoiseBarWrap"><i id="khtNoiseBar"></i></span><b id="khtNoiseTxt">Quiet</b></div>';
    document.body.appendChild(hud);

    var panel = document.createElement('div');
    panel.id = 'khtPanel';
    panel.innerHTML = panelMarkup();
    document.body.appendChild(panel);

    function addEntry(parent, beforeSel, id, label) {
      if (!parent) return;
      var b = document.createElement('button');
      b.id = id;
      b.type = 'button';
      b.className = 'kbtn';
      b.textContent = label;
      b.setAttribute('aria-label', 'Open Tactical Audio and Telemetry settings');
      b.addEventListener('click', function () { openPanel(); });
      parent.insertBefore(b, parent.querySelector(beforeSel) || null);
    }
    var menuList = document.querySelector('#menu .list');
    addEntry(menuList, '#bCred', 'khtBtn', 'Tactical Audio');
    var pauseList = document.querySelector('#pause .list');
    addEntry(pauseList, '#pSave', 'khtPBtn', 'Tactical Audio');

    S.refs = {
      hud: hud,
      threat: panel.querySelector ? document.getElementById('khtThreat') : null,
      arrow: document.getElementById('khtArrow'),
      threatTxt: document.getElementById('khtThreatTxt'),
      noise: document.getElementById('khtNoise'),
      noiseBar: document.getElementById('khtNoiseBar'),
      noiseTxt: document.getElementById('khtNoiseTxt'),
      panel: panel,
      optRadar: panel.querySelector('#khtOptRadar'),
      optNoise: panel.querySelector('#khtOptNoise'),
      optAudio: panel.querySelector('#khtOptAudio'),
      optTele: panel.querySelector('#khtOptTele'),
      readout: panel.querySelector('#khtReadout'),
      report: panel.querySelector('#khtReport'),
      reset: panel.querySelector('#khtReset'),
      close: panel.querySelector('#khtClose')
    };
    var r = S.refs;
    function sync() {
      if (r.optRadar) r.optRadar.checked = !!prefs.radar;
      if (r.optNoise) r.optNoise.checked = !!prefs.noise;
      if (r.optAudio) r.optAudio.checked = !!prefs.spatialAudio;
      if (r.optTele) r.optTele.checked = !!prefs.telemetry;
      document.body.classList.toggle('kht-hud-off', !(prefs.radar || prefs.noise));
      savePrefs();
      updateReadout();
    }
    S.sync = sync;
    if (r.optRadar) r.optRadar.onchange = function () { prefs.radar = r.optRadar.checked; sync(); };
    if (r.optNoise) r.optNoise.onchange = function () { prefs.noise = r.optNoise.checked; sync(); };
    if (r.optAudio) r.optAudio.onchange = function () { prefs.spatialAudio = r.optAudio.checked; sync(); };
    if (r.optTele) r.optTele.onchange = function () { prefs.telemetry = r.optTele.checked; sync(); };
    if (r.reset) r.reset.onclick = function () {
      prefs = Object.assign({}, DEFAULTS);
      sync();
      applyCue();
    };
    if (r.close) r.close.onclick = function () { closePanel(); };
    panel.addEventListener('pointerdown', function (e) { if (e.target === panel) closePanel(); });
    window.addEventListener('keydown', function (e) {
      if (!S.open) return;
      if (e.key === 'Escape' || e.key === 'Backspace') {
        e.preventDefault(); e.stopImmediatePropagation(); closePanel(); return;
      }
      if (!/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(e.target && e.target.tagName ? e.target.tagName : '')) {
        e.stopImmediatePropagation();
      }
    }, true);
    sync();
  }

  function openPanel() {
    installUI();
    S.open = true;
    var r = S.refs;
    if (r.panel) r.panel.classList.add('on');
    if (r.hud) r.hud.classList.remove('on');
    if (S.sync) S.sync();
    updateReadout();
    return status();
  }

  function closePanel() {
    S.open = false;
    var r = S.refs;
    if (r.panel) r.panel.classList.remove('on');
    if (r.g) {
      if (r.g.keys) { for (var k in r.g.keys) { if (r.g.keys[k]) r.g.keys[k] = 0; } }
      if ('tRun' in r.g) r.g.tRun = 0;
      if ('tHold' in r.g) r.g.tHold = 0;
    }
    return status();
  }

  function audioContext(g) {
    var A = g && g.A;
    if (!A) return null;
    try {
      if (typeof A.context === 'function') return A.context();
      if (A.context && typeof A.context.createGain === 'function') return A.context;
      if (A.ctx && typeof A.ctx.createGain === 'function') return A.ctx;
    } catch (_) {}
    return null;
  }

  function audioOut(g, ctx) {
    var A = g && g.A;
    try {
      if (A) {
        if (typeof A.output === 'function') {
          var o = A.output();
          if (o && typeof o.connect === 'function') return o;
        } else if (A.output && typeof A.output.connect === 'function') return A.output;
      }
    } catch (_) {}
    return ctx.destination;
  }

  function ensureCue(g) {
    if (S.cue) return S.cue;
    var ctx = audioContext(g);
    if (!ctx || typeof ctx.createOscillator !== 'function') return null;
    try {
      var bus = ctx.createGain();
      bus.gain.value = 0;
      var pan = null;
      if (typeof ctx.createStereoPanner === 'function') {
        pan = ctx.createStereoPanner();
        pan.pan.value = 0;
        bus.connect(pan);
        pan.connect(audioOut(g, ctx));
      } else {
        bus.connect(audioOut(g, ctx));
      }
      var osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 190;
      var filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 420;
      filter.Q.value = 7;
      var toneGain = ctx.createGain();
      toneGain.gain.value = 0.8;
      osc.connect(filter); filter.connect(toneGain); toneGain.connect(bus);
      osc.start();
      S.cue = { ctx: ctx, bus: bus, pan: pan, osc: osc, filter: filter, toneGain: toneGain };
      S.errors = S.errors;
    } catch (e) {
      S.audioErr = String(e && e.message ? e.message : e).slice(0, 120);
      S.cue = null;
    }
    return S.cue;
  }

  function computeThreat(g) {
    var m = g.mon || {};
    var p = g.p || {};
    var pp = p.pos || p;
    var px = typeof pp.x === 'number' ? pp.x : null;
    var pz = typeof pp.z === 'number' ? pp.z : null;
    var mp = null;
    if (m.pos && typeof m.pos.x === 'number' && typeof m.pos.z === 'number') mp = m.pos;
    else if (m.mesh && m.mesh.position && typeof m.mesh.position.x === 'number') mp = m.mesh.position;
    else if (m.target && typeof m.target.x === 'number' && typeof m.target.z === 'number') mp = m.target;
    var dist = null, bearing = 0, arrow = 0;
    if (px !== null && mp) {
      var dx = mp.x - px;
      var dz = mp.z - pz;
      dist = Math.hypot(dx, dz);
      var world = Math.atan2(dx, -dz) * 180 / Math.PI;
      var heading = (-(Number(p.yaw) || 0) * 180 / Math.PI);
      bearing = ((world - heading + 540) % 360) - 180;
      arrow = bearing;
    }
    var st = String(m.state || S.aiState || 'patrol');
    var label = 'Quiet', level = 'calm';
    if (st === 'chase' || st === 'attack' || st === 'alert') {
      label = 'HUNTED · ' + st.toUpperCase(); level = 'hunt';
    } else if (st === 'investigate' || st === 'search' || st === 'listen' || st === 'listenSound' || st === 'lookAround') {
      label = 'Aware · ' + st; level = 'watch';
    } else if (st === 'stun') {
      label = 'Stunned'; level = 'calm';
    } else {
      label = 'Quiet · ' + st; level = 'calm';
    }
    S.dist = dist;
    S.bearing = bearing;
    S.arrowDeg = arrow;
    S.stateText = st;
    S.level = level;
    S.label = label;
    S.closest = dist === null ? S.closest : (S.closest === null ? round(dist, 1) : Math.min(S.closest, round(dist, 1)));
    return { dist: dist, bearing: bearing, arrow: arrow, state: st, label: label, level: level };
  }

  function readNoise(g) {
    var p = g.p || {};
    var keys = g.keys || {};
    if (p.hide) return { text: 'Hidden', pct: 6, color: '#7f9bb5' };
    var run = !!(keys.ShiftLeft || keys.ShiftRight || g.tRun || (g.touch && g.touch.run));
    var crouch = !!(keys.KeyC || keys.ControlLeft || keys.ControlRight || p.crouch || (p.crouching));
    var moving = !!(keys.KeyW || keys.KeyA || keys.KeyS || keys.KeyD || keys.ArrowUp || keys.ArrowDown || keys.ArrowLeft || keys.ArrowRight ||
      Math.abs(Number(p.fwd) || 0) > 0.1 || Math.abs(Number(p.side) || 0) > 0.1 || (g.touch && Number(g.touch.move) > 0.1));
    if (run && moving) return { text: 'Sprint', pct: 100, color: '#e0664f' };
    if (crouch) return { text: 'Crouch', pct: moving ? 26 : 14, color: '#8fae8d' };
    if (moving) return { text: 'Footsteps', pct: 58, color: '#d6a85f' };
    return { text: 'Quiet', pct: 8, color: '#8fa38a' };
  }

  function applyHud(g) {
    var r = S.refs;
    if (!r.hud) return;
    var play = g && g.mode === 'play';
    var visible = !!(play && !S.open && !document.hidden && (prefs.radar || prefs.noise));
    r.hud.classList.toggle('on', visible);
    var th = r.threat;
    if (th) {
      if (prefs.radar) {
        th.style.display = '';
        th.classList.toggle('hunt', S.level === 'hunt');
        th.classList.toggle('watch', S.level === 'watch');
        if (r.arrow) {
          r.arrow.style.transform = 'rotate(' + round(S.arrowDeg, 1) + 'deg)';
          r.arrow.style.opacity = S.dist === null ? '0.35' : '1';
        }
        var txt = S.label + (S.dist === null ? '' : ' · ' + Math.round(S.dist) + 'm');
        if (r.threatTxt && r.threatTxt.textContent !== txt) r.threatTxt.textContent = txt;
      } else {
        th.style.display = 'none';
      }
    }
    var nz = r.noise;
    if (nz) {
      if (prefs.noise) {
        nz.style.display = '';
        var n = readNoise(g || {});
        S.noise = n.text;
        S.noisePct = n.pct;
        if (r.noiseTxt && r.noiseTxt.textContent !== n.text) r.noiseTxt.textContent = n.text;
        if (r.noiseBar) {
          r.noiseBar.style.width = n.pct + '%';
          r.noiseBar.style.background = n.color;
        }
      } else {
        nz.style.display = 'none';
      }
    }
  }

  function applyCue() {
    var g = S.g;
    if (!g || !S.cue) {
      S.cueGain = 0;
      S.cueActive = false;
      return;
    }
    var c = S.cue;
    var live = !!(prefs.spatialAudio && g.mode === 'play' && !S.open && !document.hidden && c.ctx && c.ctx.state === 'running');
    var amp = 0;
    if (live) {
      var lvl = S.level;
      var dist = S.dist;
      if (lvl === 'hunt') amp = 0.17 * clamp(1 - (dist === null ? 0 : dist) / 30, 0.18, 1);
      else if (lvl === 'watch') amp = 0.075 * clamp(1 - (dist === null ? 0 : dist) / 26, 0.12, 1);
      else if (dist !== null && dist < 12) amp = 0.018 * clamp(1 - dist / 12, 0, 1);
      var master = 1;
      try {
        var vol = g.A && g.A.vol ? Number(g.A.vol.master) : 1;
        if (isFinite(vol)) master = clamp(vol, 0, 1);
      } catch (_) {}
      amp *= master;
    }
    try {
      c.bus.gain.setTargetAtTime(Math.max(0, Math.min(0.4, amp)), c.ctx.currentTime, 0.06);
      if (c.pan) {
        var panVal = clamp(Math.sin((S.bearing || 0) * Math.PI / 180), -1, 1);
        c.pan.pan.setTargetAtTime(panVal * 0.85, c.ctx.currentTime, 0.08);
      }
      var freq = S.level === 'hunt' ? 132 : (S.level === 'watch' ? 168 : 205);
      c.osc.frequency.setTargetAtTime(freq, c.ctx.currentTime, 0.12);
      c.filter.frequency.setTargetAtTime(S.level === 'hunt' ? 290 : 430, c.ctx.currentTime, 0.18);
    } catch (e) {
      S.audioErr = String(e && e.message ? e.message : e).slice(0, 120);
    }
    S.cueGain = round(amp, 4);
    S.cueActive = amp > 0.002;
  }

  function updateReadout() {
    var r = S.refs;
    if (!r.readout || !r.panel || !r.panel.classList.contains('on')) return;
    var g = S.g || window.__G || {};
    var m = g.mon || {};
    var day = g.day != null ? g.day : (g.mis || '—');
    var elapsed = S.startedAt ? Math.max(0, (g.time && g.time > S.startedAt ? g.time - S.startedAt : (performance.now() - S.startedAt) / 1000)) : 0;
    var trans = S.transitions.slice(-4).map(function (t) { return (t.from || '?') + '→' + t.to; }).join(', ') || 'none yet';
    r.readout.innerHTML =
      '<div><b>Live threat:</b> ' + S.label + (S.dist === null ? '' : ' · ' + Math.round(S.dist) + 'm · bearing ' + Math.round(S.bearing) + '°') + '</div>' +
      '<div><b>Noise:</b> ' + S.noise + ' <b>· AI:</b> ' + (S.stateText || m.state || 'patrol') + '</div>' +
      '<div><b>Mission / day:</b> ' + String(day) + ' <b>· Session:</b> ' + Math.round(elapsed) + 's</div>';
    if (r.report) {
      r.report.textContent =
        'RUN REPORT\n' +
        'AI transitions: ' + S.transitions.length + ' · chases: ' + S.chases + '\n' +
        'Closest approach: ' + (S.closest === null ? '—' : S.closest + ' m') + '\n' +
        'Recent states: ' + trans + '\n' +
        'Spatial cue: ' + (S.cueActive ? 'active' : 'idle') + ' (gain ' + S.cueGain + ')\n' +
        'Offline: yes · no network requests';
    }
  }

  function patchMon(g) {
    var m = g.mon;
    if (!m || typeof m.update !== 'function' || S.patchedMon === m) return;
    S.patchedMon = m;
    var orig = m.update;
    m.update = function (dt) {
      var before = this.state;
      var out = orig.apply(this, arguments);
      var after = this.state || '';
      if (after && after !== before && after !== S.aiState) {
        S.transitions.push({ t: round(g.time || 0, 2), from: before || '', to: after });
        if (S.transitions.length > 28) S.transitions.shift();
      }
      if ((after === 'chase' || after === 'attack') && before !== after) S.chases++;
      S.aiState = after;
      return out;
    };
  }

  function observeState(g) {
    var m = g && g.mon;
    var now = m && m.state ? String(m.state) : '';
    if (!now) return;
    var before = S.aiState;
    if (now !== before) {
      S.transitions.push({ t: round(g.time || 0, 2), from: before || '', to: now });
      if (S.transitions.length > 28) S.transitions.shift();
      if ((now === 'chase' || now === 'attack' || now === 'alert') && before !== now) S.chases++;
      S.aiState = now;
    }
  }

  function refresh() {
    var g = S.g || window.__G;
    if (!g) return status();
    if (!S.startedAt) S.startedAt = Number(g.time) || 0;
    patchMon(g);
    observeState(g);
    computeThreat(g);
    var nz = readNoise(g);
    S.noise = nz.text; S.noisePct = nz.pct;
    if (g.mode === 'play' && !S.cue) ensureCue(g);
    applyHud(g);
    applyCue();
    updateReadout();
    return status();
  }

  function tick() {
    var g = window.__G;
    S.g = g || S.g;
    if (!g) return;
    S.ticks++;
    refresh();
  }

  function status() {
    var g = S.g || window.__G;
    return {
      version: VERSION,
      attached: !!S.g,
      mode: g ? g.mode : null,
      panelOpen: S.open,
      prefKey: PREF_KEY,
      prefs: Object.assign({}, prefs),
      threat: {
        state: S.stateText || 'patrol',
        level: S.level || 'calm',
        label: S.label || 'Quiet',
        bearing: round(S.bearing, 1),
        arrowDeg: round(S.arrowDeg, 1),
        dist: S.dist === null || S.dist === undefined ? null : round(S.dist, 2)
      },
      noise: S.noise || 'Quiet',
      noisePct: S.noisePct || 0,
      telemetry: {
        aiState: S.aiState || (g && g.mon && g.mon.state) || '',
        transitions: S.transitions.length,
        chases: S.chases,
        closest: S.closest,
        sessionSec: round(((S.g && S.g.time) || 0) - (S.startedAt || 0), 1)
      },
      audioState: audioContext(g) ? audioContext(g).state : 'none',
      cueGain: S.cueGain,
      cueActive: S.cueActive,
      audioError: S.audioErr,
      errors: S.errors,
      ticks: S.ticks,
      hudOn: !!(S.refs.hud && S.refs.hud.classList.contains('on')),
      radarShown: !!(S.refs.threat && S.refs.threat.style.display !== 'none'),
      noiseShown: !!(S.refs.noise && S.refs.noise.style.display !== 'none'),
      lastError: S.lastErr
    };
  }

  function setPrefs(patch) {
    if (!patch || typeof patch !== 'object') return status();
    Object.keys(DEFAULTS).forEach(function (k) {
      if (typeof patch[k] === 'boolean') prefs[k] = patch[k];
    });
    if (S.sync) S.sync(); else savePrefs();
    refresh();
    return status();
  }

  function resetPrefs() {
    prefs = Object.assign({}, DEFAULTS);
    if (S.sync) S.sync(); else savePrefs();
    refresh();
    return status();
  }

  var gestureBound = false;
  function bindGesture() {
    if (gestureBound) return;
    gestureBound = true;
    function unlock() {
      var g = S.g || window.__G;
      if (!g) return;
      var ctx = audioContext(g);
      if (ctx && ctx.state === 'suspended') { try { ctx.resume(); } catch (_) {} }
      if (ctx && ctx.state === 'running' && prefs.spatialAudio) ensureCue(g);
    }
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }

  function init() {
    addStyle();
    installUI();
    bindGesture();
    S.g = window.__G || null;
    if (S.g) { S.startedAt = Number(S.g.time) || 0; patchMon(S.g); }
    refresh();
    window.setInterval(tick, 120);
  }

  window.__KHT = {
    version: VERSION,
    open: openPanel,
    openPanel: openPanel,
    close: closePanel,
    closePanel: closePanel,
    status: status,
    setPrefs: setPrefs,
    resetPrefs: resetPrefs,
    refresh: refresh
  };

  if (document.body) init();
  else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else window.setTimeout(init, 0);
})();
