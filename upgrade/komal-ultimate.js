/*
 * KOMAL HORROR 5.6 — Definitive Edition 2.8.0 "Ultimate" offline layer.
 *
 * Purely additive and rollback-safe. Layered above Atmosphere+ (__KHX),
 * Definitive 2.2 (__KHD), Apex 2.3 (__KHA), Tactical 2.4 (__KHT),
 * Cinematic 2.5 (__KHC), Director's Cut 2.6.1 (__KHL) and Ascendant 2.7.0
 * (__KHP). The original game is never rewritten.
 *
 * Features (all optional, stored in komal-ultimate-prefs-v1):
 *  - Live enemy-state coach and danger/tension meter with accessible HUD
 *  - Context-aware panic coaching for patrol, suspicion, search and chase
 *  - Mission guidance and navigation retrace with distance telemetry
 *  - Non-invasive save-integrity guard and offline checkpoint snapshots
 *  - Session scars: near-death, chase and search counters
 *  - Reduced-effects mode, haptic cues and accessible Ultimate dialog
 *  - Integrates Ascendant frame telemetry when __KHP is present
 *
 * Public API: window.__KHU
 */
(function () {
  'use strict';

  var VERSION = '2.8.0';
  if (window.__KHU && window.__KHU.version) return;

  var PREF_KEY = 'komal-ultimate-prefs-v1';
  var CHECKPOINT_KEY = 'komal-ultimate-checkpoint-v1';
  var DEFAULTS = {
    coach: true,
    threatHud: true,
    navAssist: true,
    saveGuard: true,
    scars: true,
    reducedFx: false
  };
  var MISSION_NAMES = [
    'Raunaq Mahal', 'The Cellars', 'The Well', 'The Terrace',
    'The Courtyard', 'The Last Door'
  ];
  var MISSION_HINTS = [
    'Explore the rooms, collect keys and read every diary page.',
    'Stay low in the cellar corridors and listen for Komal footsteps.',
    'Find the well keys, keep your torch charged and avoid open ground.',
    'Use cover between rooms; crouch-walk whenever she is listening.',
    'Move between doorways, collect what you need and keep an exit nearby.',
    'Reach the final door carefully; hold breath when she passes close.'
  ];
  var STATE_LABEL = {
    patrol: 'patrol', idle: 'patrol', suspicious: 'suspicious',
    investigate: 'investigate', search: 'search', chase: 'chase',
    attack: 'attack', hunt: 'hunt', alert: 'alert', phantom: 'phantom',
    scripted: 'scripted'
  };

  var S = {
    g: null, ticks: 0, errors: 0, lastErr: '',
    panelOpen: false, lastFocus: null, startedAt: 0,
    enemyState: 'patrol', lastState: 'patrol', danger: 0, tension: 0,
    history: [], hp: 100, prevHp: 100, torch: 100,
    mode: '', mission: 1, day: 1, objective: '', hint: '',
    lastVibrate: 0, chases: 0, searches: 0, nearDeath: 0,
    path: [], distance: 0, lastPos: null,
    snapshot: '', lastSnapshotAt: 0, saveWrites: 0, saveChanges: 0,
    saveOk: true, saveReason: '', checkpoint: null,
    refs: {}, sync: null, timer: null
  };

  var prefs = loadPrefs();

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function round(v, n) { var p = Math.pow(10, n || 0); return Math.round(v * p) / p; }
  function $(id) { return document.getElementById(id); }
  function escapeHtml(text) {
    return String(text == null ? '' : text)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function readJson(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (!raw) return fallback;
      var value = JSON.parse(raw);
      return value == null ? fallback : value;
    } catch (_) { return fallback; }
  }
  function writeJson(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch (_) { return false; }
  }
  function loadPrefs() {
    var saved = readJson(PREF_KEY, {});
    var out = Object.assign({}, DEFAULTS);
    if (saved && typeof saved === 'object') {
      Object.keys(DEFAULTS).forEach(function (k) {
        if (typeof saved[k] === 'boolean') out[k] = saved[k];
      });
    }
    return out;
  }
  function savePrefs() { writeJson(PREF_KEY, prefs); }
  function noteError(e) {
    S.errors++;
    S.lastErr = String(e && e.message || e).slice(0, 240);
  }

  function stateOf(g) {
    var raw = g && g.mon && g.mon.state ? String(g.mon.state).toLowerCase() : 'patrol';
    return STATE_LABEL[raw] || 'patrol';
  }
  function missionOf(g) { return clamp(Math.floor(Number(g && g.m) || 1), 1, 6); }
  function dayOf(g) { return Number(g && g.day) || 1; }
  function hpOf(g) {
    var p = g && g.p;
    return typeof p.hp === 'number' ? clamp(p.hp, 0, 100) : 100;
  }
  function torchOf(g) {
    var p = g && g.p;
    return typeof p.batt === 'number' ? clamp(p.batt * 100, 0, 100) : 100;
  }
  function hiddenOf(g) { return !!(g && g.p && g.p.hide); }
  function objectText(g) {
    var obj = $('obj'), sub = $('sub');
    var text = obj && obj.textContent ? obj.textContent.trim() : '';
    var brief = sub && sub.textContent ? sub.textContent.trim() : '';
    return text || brief || '';
  }
  function monsterDistance(g) {
    var mp = g && g.mon && g.mon.pos, pp = g && g.p && g.p.pos;
    if (!mp || !pp) return null;
    var dx = Number(mp.x) - Number(pp.x);
    var dz = Number(mp.z) - Number(pp.z);
    if (!isFinite(dx) || !isFinite(dz)) return null;
    return Math.sqrt(dx * dx + dz * dz);
  }
  function dangerOf(g, state) {
    var base = 10;
    if (state === 'chase' || state === 'attack') base = 100;
    else if (state === 'hunt' || state === 'alert' || state === 'phantom') base = 86;
    else if (state === 'scripted') base = 78;
    else if (state === 'investigate') base = 62;
    else if (state === 'search') base = 56;
    else if (state === 'suspicious') base = 46;
    var dist = monsterDistance(g);
    if (dist !== null) base += clamp((12 - dist) * 3, -8, 24);
    if (hiddenOf(g)) base -= 18;
    var hp = hpOf(g);
    if (hp <= 30) base += 12;
    else if (hp <= 55) base += 5;
    return clamp(Math.round(base), 0, 100);
  }
  function coachFor(g, state, danger) {
    if (!g) return 'Waiting for the haveli to wake…';
    if (g.mode !== 'play') return g.mode === 'pause' ? 'Paused — breathe, check your inventory, resume when ready.' : 'Stay close to the light. The night is listening.';
    if (hiddenOf(g)) return 'Hidden — stay still, slow your breathing and wait until her footsteps fade.';
    if (state === 'chase' || state === 'attack' || state === 'hunt' || state === 'alert') {
      return 'RUN — break line of hearing, turn a corner and hide in a locker, cupboard or under a bed.';
    }
    if (state === 'scripted' || state === 'phantom') return 'She is close — keep distance, do not answer her voice and move toward cover.';
    if (state === 'investigate' || state === 'search' || state === 'suspicious') {
      return 'She is listening — crouch-walk, switch off the torch and hold breath if she approaches.';
    }
    if (hpOf(g) <= 30) return 'Low health — use a medkit and retreat from open rooms before she finds you.';
    if (torchOf(g) <= 18) return 'Torch is weak — replace the battery or rely on sound and cover.';
    if (danger >= 60) return 'Danger rising — soften your steps, crouch and keep a hiding place in sight.';
    return 'Patrol — crouch-walk, check every lit doorway and collect keys and notes quietly.';
  }
  function guidanceFor(g) {
    var m = missionOf(g);
    var state = stateOf(g);
    var danger = dangerOf(g, state);
    var hint = MISSION_HINTS[m - 1];
    var khl = window.__KHL;
    if (khl && typeof khl.missionGuide === 'function') {
      try {
        var guide = khl.missionGuide(m);
        if (guide && guide.hint) hint = String(guide.hint);
        if (guide && guide.name) MISSION_NAMES[m - 1] = String(guide.name);
      } catch (_) {}
    }
    var dist = monsterDistance(g);
    var panic = state === 'chase' || state === 'attack' || state === 'hunt' || state === 'alert';
    var waypoint = 'objective';
    if (panic) waypoint = 'nearest hiding place';
    else if (dist !== null && dist < 10) waypoint = 'move away from her footsteps';
    else if (hiddenOf(g)) waypoint = 'stay hidden until quiet';
    return {
      mission: m, name: MISSION_NAMES[m - 1], state: state, danger: danger,
      hint: hint, waypoint: waypoint, monsterDistance: dist === null ? null : round(dist, 1),
      objective: objectText(g)
    };
  }

  function addStyle() {
    if ($('khuStyle')) return;
    var style = document.createElement('style');
    style.id = 'khuStyle';
    style.textContent = [
      '#khuHud{position:fixed;left:14px;right:14px;bottom:142px;z-index:45;pointer-events:none;',
      'display:none;max-width:620px;margin:0 auto;padding:8px 12px;border-radius:12px;',
      'background:rgba(8,9,14,.72);border:1px solid rgba(225,198,138,.22);',
      'color:#f2ead9;font:500 12px/1.35 system-ui,sans-serif;backdrop-filter:blur(6px);',
      'box-shadow:0 8px 24px rgba(0,0,0,.35)}',
      '#khuHud.on{display:block}.khu-no-hud #khuHud{display:none}',
      '#khuHudTop{display:flex;gap:10px;align-items:center;justify-content:space-between;',
      'text-transform:uppercase;letter-spacing:.08em;font-size:10px;color:#e8bf7d}',
      '#khuDangerTrack{height:4px;margin:6px 0;border-radius:99px;background:rgba(255,255,255,.12);overflow:hidden}',
      '#khuDangerBar{height:100%;width:0%;background:linear-gradient(90deg,#6abf8f,#e5b25c,#e35d5d);transition:width .25s ease}',
      '#khuCoach{margin-top:3px;color:#f4eee4}',
      '.khu-state{padding:2px 6px;border-radius:99px;background:rgba(255,255,255,.1);text-transform:none;letter-spacing:0}',
      '#khuVignette{position:fixed;inset:0;z-index:30;pointer-events:none;display:none;',
      'background:radial-gradient(ellipse at center,transparent 42%,rgba(118,8,8,.34) 100%)}',
      '.khu-threat #khuVignette{display:block}',
      '.khu-panic #khuVignette{display:block;animation:khuPulse 1.35s ease-in-out infinite}',
      '.khu-reduced #khuVignette{animation:none!important;opacity:.55}',
      '.khu-reduced *{scroll-behavior:auto!important}',
      '@keyframes khuPulse{0%,100%{opacity:.45}50%{opacity:1}}',
      '#khuPanel{position:fixed;inset:0;z-index:13000;display:none;place-items:center;',
      'background:rgba(3,4,7,.78);backdrop-filter:blur(8px);padding:16px}',
      '#khuPanel.on{display:grid}',
      '#khuCard{width:min(660px,100%);max-height:88vh;overflow:auto;border-radius:18px;',
      'background:#10121b;border:1px solid rgba(226,199,142,.3);color:#f1e9da;',
      'padding:20px;font:14px/1.5 system-ui,sans-serif;box-shadow:0 24px 80px rgba(0,0,0,.65)}',
      '#khuCard h2{margin:0 0 4px;color:#eac98a;font-size:20px;letter-spacing:.02em}',
      '#khuSub{color:#a9b0bd;font-size:12px;margin-bottom:14px}',
      '#khuReadout{padding:10px 12px;border-radius:10px;background:rgba(255,255,255,.04);',
      'border:1px solid rgba(255,255,255,.08);font-size:12px;margin-bottom:12px;white-space:pre-wrap}',
      '.khu-row{display:flex;align-items:center;justify-content:space-between;gap:14px;',
      'padding:9px 0;border-bottom:1px solid rgba(255,255,255,.07)}',
      '.khu-row span{flex:1}.khu-row small{display:block;color:#9da5b3;font-size:11px}',
      '.khu-row input{width:18px;height:18px;accent-color:#d9a85f}',
      '.khu-actions{display:flex;gap:10px;flex-wrap:wrap;justify-content:flex-end;margin-top:16px}',
      '#khuPanel button{min-height:40px;padding:8px 14px;border-radius:9px;border:1px solid rgba(230,203,148,.35);',
      'background:#22283a;color:#f5edde;cursor:pointer;font:600 13px system-ui,sans-serif}',
      '#khuPanel button:focus-visible{outline:2px solid #ffd28d;outline-offset:2px}',
      '#khuPanel button:hover{background:#2d3650}',
      '#khuPanel .khu-primary{background:#b67a35;color:#170d04;border-color:#e0b574}',
      '@media (max-width:600px){#khuHud{left:8px;right:8px;bottom:164px;padding:7px 9px;font-size:11px}',
      '#khuCard{padding:16px;border-radius:14px}}',
      '@media (prefers-reduced-motion:reduce){#khuVignette{animation:none!important}}'
    ].join('');
    document.head.appendChild(style);
  }

  function panelMarkup() {
    function row(id, label, note) {
      return '<label class="khu-row"><span>' + escapeHtml(label) +
        '<small>' + escapeHtml(note) + '</small></span>' +
        '<input type="checkbox" id="' + id + '" aria-label="' + escapeHtml(label) + '"></label>';
    }
    return [
      '<div id="khuCard" role="dialog" aria-modal="true" aria-label="Ultimate 2.8.0 horror companion" aria-hidden="true">',
      '<h2>Ultimate 2.8.0</h2>',
      '<div id="khuSub">Offline · additive · original saves untouched</div>',
      '<div id="khuReadout" aria-live="polite">Loading companion telemetry…</div>',
      row('khuOptCoach', 'Enemy-state Coach', 'Live safe instructions for patrol, suspicion, search and chase.'),
      row('khuOptThreat', 'Threat HUD & vignette', 'Danger meter, tension vignette and heartbeat pulse.'),
      row('khuOptNav', 'Navigation retrace', 'Mission hint, waypoint cue and distance travelled.'),
      row('khuOptSave', 'Save-integrity guard', 'Validates progress and stores offline checkpoint snapshots.'),
      row('khuOptScars', 'Session scars', 'Counts near-death moments, chases and search phases.'),
      row('khuOptReduced', 'Reduced effects', 'Stops pulse animation and softens vignette effects.'),
      '<div class="khu-actions"><button id="khuReset">Reset prefs</button><button id="khuClose" class="khu-primary">Close</button></div>',
      '</div>'
    ].join('');
  }

  function focusableInPanel(panel) {
    if (!panel) return [];
    try {
      var nodes = panel.querySelectorAll('button,input,[tabindex]:not([tabindex="-1"])');
      return Array.prototype.filter.call(nodes, function (n) {
        return !n.disabled && n.offsetParent !== null;
      });
    } catch (_) { return []; }
  }

  function addEntry(parent, beforeSel, id, label) {
    if (!parent || $(id)) return;
    var b = document.createElement('button');
    b.type = 'button'; b.id = id; b.className = 'btn'; b.textContent = label;
    b.addEventListener('click', openPanel);
    var ref = parent.querySelector(beforeSel);
    parent.insertBefore(b, ref || null);
  }

  function installUI() {
    if ($('khuHud')) return;
    addStyle();
    if (!document.body) {
      var later = function () { installUI(); };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', later, { once: true });
      else window.setTimeout(later, 0);
      return;
    }
    var vig = document.createElement('div');
    vig.id = 'khuVignette'; vig.setAttribute('aria-hidden', 'true');
    document.body.appendChild(vig);

    var hud = document.createElement('div');
    hud.id = 'khuHud';
    hud.setAttribute('aria-live', 'polite');
    hud.setAttribute('aria-label', 'Enemy state and safe coaching');
    hud.innerHTML = [
      '<div id="khuHudTop"><span id="khuHudMission">Mission 1 · Day 1</span>',
      '<span class="khu-state" id="khuHudState">patrol</span>',
      '<span id="khuHudDanger">Danger 10%</span></div>',
      '<div id="khuDangerTrack"><div id="khuDangerBar"></div></div>',
      '<div id="khuCoach">Listening to the haveli…</div>'
    ].join('');
    document.body.appendChild(hud);

    var panel = document.createElement('div');
    panel.id = 'khuPanel';
    panel.setAttribute('aria-hidden', 'true');
    panel.innerHTML = panelMarkup();
    panel.addEventListener('click', function (ev) {
      if (ev.target === panel) closePanel();
    });
    document.body.appendChild(panel);

    addEntry(document.querySelector('#menu .list'), '#khpBtn', 'khuBtn', 'Ultimate');
    addEntry(document.querySelector('#pause .list'), '#khpPBtn', 'khuPBtn', 'Ultimate');

    S.refs = {
      panel: panel, readout: $('khuReadout'), hud: hud, vig: vig,
      coach: $('khuCoach'), dangerBar: $('khuDangerBar'), hudState: $('khuHudState'),
      hudMission: $('khuHudMission'), hudDanger: $('khuHudDanger'),
      optCoach: $('khuOptCoach'), optThreat: $('khuOptThreat'),
      optNav: $('khuOptNav'), optSave: $('khuOptSave'),
      optScars: $('khuOptScars'), optReduced: $('khuOptReduced'),
      close: $('khuClose'), reset: $('khuReset')
    };
    var r = S.refs;
    function sync() {
      if (r.optCoach) r.optCoach.checked = !!prefs.coach;
      if (r.optThreat) r.optThreat.checked = !!prefs.threatHud;
      if (r.optNav) r.optNav.checked = !!prefs.navAssist;
      if (r.optSave) r.optSave.checked = !!prefs.saveGuard;
      if (r.optScars) r.optScars.checked = !!prefs.scars;
      if (r.optReduced) r.optReduced.checked = !!prefs.reducedFx;
    }
    S.sync = sync;
    if (r.optCoach) r.optCoach.addEventListener('change', function () { setPrefs({ coach: r.optCoach.checked }); });
    if (r.optThreat) r.optThreat.addEventListener('change', function () { setPrefs({ threatHud: r.optThreat.checked }); });
    if (r.optNav) r.optNav.addEventListener('change', function () { setPrefs({ navAssist: r.optNav.checked }); });
    if (r.optSave) r.optSave.addEventListener('change', function () { setPrefs({ saveGuard: r.optSave.checked }); });
    if (r.optScars) r.optScars.addEventListener('change', function () { setPrefs({ scars: r.optScars.checked }); });
    if (r.optReduced) r.optReduced.addEventListener('change', function () { setPrefs({ reducedFx: r.optReduced.checked }); });
    if (r.close) r.close.addEventListener('click', closePanel);
    if (r.reset) r.reset.addEventListener('click', resetPrefs);
    sync();
    applyFlags();
  }

  function applyFlags() {
    var b = document.body;
    if (!b) return;
    b.classList.toggle('khu-reduced', !!prefs.reducedFx);
    b.classList.toggle('khu-panic', prefs.threatHud && S.danger >= 80);
    b.classList.toggle('khu-threat', prefs.threatHud && S.danger >= 55);
    b.classList.toggle('khu-no-hud', !prefs.coach && !prefs.threatHud);
  }

  function updateHud(g, state, danger, text) {
    var r = S.refs;
    if (!r.hud) return;
    var show = (prefs.coach || prefs.threatHud) && g && g.mode === 'play';
    r.hud.classList.toggle('on', !!show);
    if (r.hudState) r.hudState.textContent = state;
    if (r.hudMission) r.hudMission.textContent = 'Mission ' + S.mission + ' · Day ' + S.day;
    if (r.hudDanger) r.hudDanger.textContent = 'Danger ' + danger + '%';
    if (r.dangerBar) r.dangerBar.style.width = danger + '%';
    if (r.coach) r.coach.textContent = prefs.coach ? text : 'Coach hidden — trust your ears and keep moving quietly.';
  }

  function readoutText() {
    var g = S.g || window.__G;
    var guide = guidanceFor(g);
    var lines = [];
    lines.push('<b>Ultimate v' + VERSION + '</b> · offline, additive, reversible');
    lines.push('Enemy: ' + escapeHtml(S.enemyState) + ' · Danger ' + S.danger + '% · Tension ' + S.tension + '%');
    lines.push('Mission ' + S.mission + ' / 6 · ' + escapeHtml(MISSION_NAMES[S.mission - 1] || 'Raunaq Mahal') + ' · Day ' + S.day);
    lines.push('Coach: ' + escapeHtml(coachFor(g, S.enemyState, S.danger)));
    lines.push('Waypoint: ' + escapeHtml(guide.waypoint) + ' · Distance walked ' + round(S.distance, 1) + 'm');
    if (guide.monsterDistance !== null) lines.push('Komal distance: ' + guide.monsterDistance + 'm');
    lines.push('Session: ' + S.chases + ' chase(s) · ' + S.searches + ' search phase(s) · ' + S.nearDeath + ' near-death moment(s)');
    lines.push('Save guard: ' + (S.saveOk ? 'OK' : 'attention: ' + escapeHtml(S.saveReason)) +
      ' · snapshots ' + S.saveChanges + ' · checkpoint ' + (S.checkpoint ? 'stored' : 'pending'));
    var khp = window.__KHP;
    if (khp && typeof khp.status === 'function') {
      try {
        var p = khp.status();
        if (p && p.governor) {
          lines.push('Ascendant 2.7.0: FPS ' + p.governor.fps + ' · P95 ' + p.governor.p95Ms + 'ms · scale ' + (p.level === 2 ? '0.68x' : (p.level === 1 ? '0.84x' : '1.00x')));
        }
      } catch (_) {}
    }
    return lines.join('\n');
  }

  function updateReadout() {
    var out = S.refs.readout || $('khuReadout');
    if (out) out.innerHTML = readoutText();
  }

  function openPanel() {
    if (!S.refs.panel) installUI();
    if (!S.refs.panel) return status();
    S.lastFocus = document.activeElement;
    S.panelOpen = true;
    S.refs.panel.classList.add('on');
    S.refs.panel.setAttribute('aria-hidden', 'false');
    if (S.refs.panel.firstElementChild) S.refs.panel.firstElementChild.setAttribute('aria-hidden', 'false');
    updateReadout();
    var list = focusableInPanel(S.refs.panel);
    if (list.length) { try { list[0].focus(); } catch (_) {} }
    return status();
  }

  function closePanel() {
    S.panelOpen = false;
    var panel = S.refs.panel;
    if (panel) {
      panel.classList.remove('on');
      panel.setAttribute('aria-hidden', 'true');
      if (panel.firstElementChild) panel.firstElementChild.setAttribute('aria-hidden', 'true');
    }
    var back = S.lastFocus;
    S.lastFocus = null;
    var restored = false;
    if (back && back !== document.body && back !== document.documentElement &&
        document.contains(back) && !(panel && panel.contains(back)) &&
        typeof back.focus === 'function' && back.offsetParent !== null) {
      try { back.focus({ preventScroll: true }); } catch (_) { try { back.focus(); } catch (_) {} }
      restored = (document.activeElement === back);
    }
    if (!restored && panel && document.activeElement && panel.contains(document.activeElement)) {
      try { document.activeElement.blur(); } catch (_) {}
    }
    return status();
  }

  function sampleSave(g) {
    if (!prefs.saveGuard || !g || g.mode !== 'play') return;
    var now = Date.now();
    if (now - S.lastSnapshotAt < 1200) return;
    S.lastSnapshotAt = now;
    try {
      var p = g.p || {}, pos = p.pos || {};
      var snap = JSON.stringify({
        m: g.m, day: g.day, hp: Math.round(hpOf(g)),
        inv: g.inv && typeof g.inv === 'object' ? g.inv : {},
        x: typeof pos.x === 'number' ? Math.round(pos.x * 10) / 10 : null,
        z: typeof pos.z === 'number' ? Math.round(pos.z * 10) / 10 : null,
        f: g.flags && g.flags.sw ? Object.keys(g.flags.sw).length : 0
      });
      if (snap && snap !== S.snapshot) {
        S.snapshot = snap;
        S.saveChanges++;
        var parsed = JSON.parse(snap);
        S.checkpoint = { ts: now, mission: parsed.m, day: parsed.day, hp: parsed.hp, x: parsed.x, z: parsed.z };
        if (writeJson(CHECKPOINT_KEY, S.checkpoint)) S.saveWrites++;
        S.saveOk = true; S.saveReason = '';
      }
    } catch (e) {
      S.saveOk = false; S.saveReason = String(e && e.message || e).slice(0, 80);
    }
  }

  function trackPosition(g) {
    if (!g || g.mode !== 'play') return;
    var p = g.p && g.p.pos;
    if (!p) return;
    var x = Number(p.x), z = Number(p.z);
    if (!isFinite(x) || !isFinite(z)) return;
    if (S.lastPos) {
      var dx = x - S.lastPos.x, dz = z - S.lastPos.z;
      var d = Math.sqrt(dx * dx + dz * dz);
      if (d > 0.01 && d < 80) S.distance += d;
    }
    S.lastPos = { x: x, z: z };
    if (S.ticks % 8 === 0) {
      S.path.push({ x: round(x, 1), z: round(z, 1) });
      if (S.path.length > 48) S.path.shift();
    }
  }

  function pushHistory(item) {
    S.history.push(item);
    if (S.history.length > 32) S.history.shift();
  }

  function tick() {
    if (document.hidden) return;
    S.g = window.__G || S.g;
    S.ticks++;
    try {
      if (!document.body) return;
      if (!S.refs.panel) installUI();
      var g = S.g;
      if (g) {
        var state = stateOf(g);
        var danger = dangerOf(g, state);
        var hp = hpOf(g);
        S.mode = g.mode || '';
        S.enemyState = state;
        S.danger = danger;
        S.tension = clamp(Math.round(danger * 0.72 + (100 - hp) * 0.18 + (hiddenOf(g) ? -10 : 0)), 0, 100);
        S.mission = missionOf(g);
        S.day = dayOf(g);
        S.hp = hp;
        S.torch = torchOf(g);
        S.objective = objectText(g);
        S.hint = guidanceFor(g).hint;
        if (state !== S.lastState) {
          S.lastState = state;
          pushHistory({ t: Date.now(), state: state, danger: danger, mission: S.mission });
          if (state === 'chase' || state === 'attack' || state === 'hunt') S.chases++;
          if (state === 'investigate' || state === 'search') S.searches++;
        }
        if (prefs.scars && hp <= 30 && S.prevHp > 30) S.nearDeath++;
        S.prevHp = hp;
        if (g.mode === 'play') {
          trackPosition(g);
          sampleSave(g);
          if (danger >= 80 && Date.now() - S.lastVibrate > 4500 &&
              navigator && typeof navigator.vibrate === 'function') {
            S.lastVibrate = Date.now();
            try { navigator.vibrate(25); } catch (_) {}
          }
        }
        applyFlags();
        updateHud(g, state, danger, coachFor(g, state, danger));
      }
      if (S.panelOpen) updateReadout();
    } catch (e) { noteError(e); }
  }

  function status() {
    var g = S.g || window.__G;
    var guide = guidanceFor(g);
    var hud = S.refs.hud, panel = S.refs.panel;
    var perf = null;
    try {
      if (window.__KHP && typeof window.__KHP.status === 'function') {
        var p = window.__KHP.status();
        perf = p && p.governor ? {
          fps: p.governor.fps, p95Ms: p.governor.p95Ms, level: p.level,
          perfMode: p.governor.perfMode !== undefined ? p.governor.perfMode : p.prefs && p.prefs.perfMode
        } : null;
      }
    } catch (_) {}
    return {
      version: VERSION, prefKey: PREF_KEY, attached: !!S.g,
      mode: g ? g.mode : null, ticks: S.ticks, errors: S.errors, lastErr: S.lastErr,
      panelOpen: !!S.panelOpen,
      prefs: Object.assign({}, prefs),
      enemy: {
        state: S.enemyState, danger: S.danger, tension: S.tension,
        history: S.history.slice(-8), monsterDistance: guide.monsterDistance
      },
      coach: { text: coachFor(g, S.enemyState, S.danger), threat: S.danger >= 55 },
      mission: S.mission, day: S.day, objective: S.objective, hint: S.hint,
      navigation: {
        hint: guide.hint, waypoint: guide.waypoint,
        distance: round(S.distance, 1), pathPoints: S.path.length,
        path: S.path.slice(-12)
      },
      saveGuard: {
        enabled: !!prefs.saveGuard, ok: S.saveOk, reason: S.saveReason,
        snapshots: S.saveChanges, writes: S.saveWrites,
        checkpoint: S.checkpoint, stored: !!$('khuHud') && !!readJson(CHECKPOINT_KEY, null)
      },
      scars: {
        chases: S.chases, searches: S.searches, nearDeath: S.nearDeath,
        hp: S.hp, torch: S.torch, tension: S.tension, history: S.history.length
      },
      accessibility: {
        reducedFx: !!prefs.reducedFx,
        panelRole: panel ? (panel.querySelector('[role="dialog"]') || {}).getAttribute && panel.querySelector('[role="dialog"]').getAttribute('role') || null : null,
        ariaHidden: panel ? panel.getAttribute('aria-hidden') : null,
        coachLive: hud ? hud.getAttribute('aria-live') : null
      },
      hud: {
        on: !!(hud && hud.classList.contains('on')),
        text: hud ? hud.innerText : '',
        threatClass: !!(document.body && document.body.classList.contains('khu-threat')),
        panicClass: !!(document.body && document.body.classList.contains('khu-panic')),
        reducedClass: !!(document.body && document.body.classList.contains('khu-reduced'))
      },
      performance: perf,
      ui: {
        menuButton: !!$('khuBtn'), pauseButton: !!$('khuPBtn'),
        panelText: panel ? panel.innerText : ''
      }
    };
  }

  function setPrefs(patch) {
    if (!patch || typeof patch !== 'object') return status();
    Object.keys(DEFAULTS).forEach(function (k) {
      if (typeof patch[k] === 'boolean') prefs[k] = patch[k];
    });
    savePrefs();
    if (S.sync) S.sync();
    if (S.refs && S.refs.optReduced) S.refs.optReduced.checked = !!prefs.reducedFx;
    var g = S.g || window.__G;
    if (g) updateHud(g, S.enemyState, S.danger, coachFor(g, S.enemyState, S.danger));
    applyFlags();
    updateReadout();
    return status();
  }

  function resetPrefs() {
    prefs = Object.assign({}, DEFAULTS);
    savePrefs();
    if (S.sync) S.sync();
    var g = S.g || window.__G;
    if (g) updateHud(g, S.enemyState, S.danger, coachFor(g, S.enemyState, S.danger));
    applyFlags();
    updateReadout();
    return status();
  }

  function init() {
    addStyle();
    installUI();
    S.g = window.__G || null;
    S.startedAt = Date.now();
    var stored = readJson(CHECKPOINT_KEY, null);
    if (stored && typeof stored === 'object') S.checkpoint = stored;
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && S.panelOpen) {
        ev.preventDefault(); ev.stopPropagation();
        closePanel();
      }
    }, true);
    applyFlags();
    tick();
    S.timer = window.setInterval(tick, 180);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        if (S.timer) { window.clearInterval(S.timer); S.timer = null; }
      } else if (!S.timer) {
        tick();
        S.timer = window.setInterval(tick, 180);
      }
    });
  }

  window.__KHU = {
    version: VERSION,
    prefKey: PREF_KEY,
    open: openPanel,
    openPanel: openPanel,
    close: closePanel,
    closePanel: closePanel,
    status: status,
    setPrefs: setPrefs,
    resetPrefs: resetPrefs,
    guidance: function () { return guidanceFor(S.g || window.__G); },
    refresh: function () { tick(); updateReadout(); return status(); }
  };

  if (document.body) init();
  else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else window.setTimeout(init, 0);
})();
