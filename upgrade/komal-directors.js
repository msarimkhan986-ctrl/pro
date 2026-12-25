/*
 * KOMAL HORROR 5.6 — Definitive Edition 2.6.1 "Director's Cut" offline layer.
 *
 * Purely additive and rollback-safe. Layered above Atmosphere+ (__KHX),
 * Definitive 2.2 (__KHD), Apex 2.3 (__KHA), Tactical 2.4 (__KHT) and
 * Cinematic 2.5 (__KHC). It never rewrites the original game.
 *
 * Features (all optional, stored in komal-directors-prefs-v1):
 *  - Live Objective & Vitals HUD (mission, day, objective, HP, torch, items)
 *  - Six-mission Field Brief with context-aware guidance and safe hints
 *  - AI Coach: plain-language next action for the live enemy state
 *  - Session Run Grade with best-grade memory
 *  - Preferences included in the checksum-protected profile backup allowlist
 *  - Keyboard/accessibility-safe settings dialog, focus trap and focus restore
 *  - Background tab/WebView timer pause for battery and stability
 *  - Automatic recovery from malformed preference data
 *
 * Public API: window.__KHL
 */
(function () {
  'use strict';
  if (window.__KHL && window.__KHL.version) return;

  var VERSION = '2.6.1';
  var PREF_KEY = 'komal-directors-prefs-v1';
  var BEST_KEY = 'komal-directors-best-v1';
  var DEFAULTS = { tracker: true, vitals: true, coach: true, grade: true };
  var MISSION_NAMES = [
    'The Mahal Cellars',
    'Registry of the Lost',
    'Restoring the Generator',
    'Eyes in the Dark',
    'The Ritual Chamber',
    'The High-Voltage Finale'
  ];
  var MISSION_HINTS = [
    'Find a working torch first, then search the lobby to pick up the trail.',
    'Quietly recover the store or morgue registry; listen before crossing a doorway.',
    'Recover all three fuses from the OT, pharmacy and ward B, then fit them at the generator panel.',
    'Find the security-camera notes (including note n6 near the office), then reach the airlock.',
    'Reach the laboratory and follow the ritual evidence to the final chamber.',
    'Follow the on-screen finale prompt; stay close to cover and hold your breath when she comes close.'
  ];
  var COACH = {
    dormant: 'She is resting · move slowly, plan your route and listen.',
    patrol: 'Patrol · crouch-walk, keep your torch steady and avoid noisy ground.',
    search: 'Searching · stay hidden, breathe slowly and do not sprint.',
    suspicious: 'She heard something · freeze, crouch low and move away from the sound.',
    investigate: 'Investigating · break line of sight and stay near cover.',
    alert: 'Alerted · move away from her path and get ready to hide.',
    chase: 'Hunt · break line of sight now, then hide in a locker, cupboard or under a bed.',
    attack: 'Too close · hold your breath if hidden and break away immediately.',
    stun: 'Stunned · use the space to move quietly to a safer room.',
    x: 'She is hunting the final route · sprint only when you have a clear exit.',
    scripted: 'Finale · follow the prompt and keep your breathing controlled.'
  };

  var S = {
    open: false,
    ticks: 0,
    prefsRecovered: false,
    panelReturnFocus: null,
    timer: null,
    errors: 0,
    lastErr: '',
    g: null,
    startedAt: 0,
    lastState: '',
    chases: 0,
    deathsAtStart: null,
    best: null,
    refs: {},
    lastMission: 0
  };

  function $(id) { return document.getElementById(id); }
  function round(v, n) { var p = Math.pow(10, n || 0); return Math.round(v * p) / p; }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  function loadPrefs() {
    var p = Object.assign({}, DEFAULTS);
    try {
      var stored = localStorage.getItem(PREF_KEY);
      if (stored !== null && stored !== '') {
        var raw = JSON.parse(stored);
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('invalid prefs');
        Object.keys(DEFAULTS).forEach(function (k) {
          if (typeof raw[k] === 'boolean') p[k] = raw[k];
        });
      }
    } catch (_) {
      S.prefsRecovered = true;
    }
    return p;
  }
  var prefs = loadPrefs();
  if (S.prefsRecovered) {
    try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch (_) {}
  }
  function savePrefs() {
    try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch (_) {}
  }
  function loadBest() {
    try {
      var raw = JSON.parse(localStorage.getItem(BEST_KEY) || 'null');
      if (raw && typeof raw.score === 'number') return raw;
    } catch (_) {}
    return null;
  }
  S.best = loadBest();
  function saveBest(grade) {
    if (!grade || typeof grade.score !== 'number') return;
    if (!S.best || grade.score > S.best.score) {
      S.best = { score: grade.score, letter: grade.letter, mission: grade.mission, at: Date.now() };
      try { localStorage.setItem(BEST_KEY, JSON.stringify(S.best)); } catch (_) {}
    }
  }

  var CSS = [
    '#khlHud{position:fixed;top:14px;right:14px;z-index:7;width:min(262px,44vw);display:flex;flex-direction:column;gap:5px;',
    '  padding:9px 11px;border-radius:9px;background:linear-gradient(150deg,rgba(10,7,5,.76),rgba(22,14,10,.58));',
    '  border:1px solid rgba(232,196,140,.22);color:#ecdfc6;font-family:inherit;font-size:11px;line-height:1.35;',
    '  pointer-events:none;opacity:0;transition:opacity .25s;text-shadow:0 1px 3px #000}',
    '#khlHud.on{opacity:1}',
    'body.khl-hud-off #khlHud{display:none!important}',
    '#khlMission{display:flex;justify-content:space-between;gap:8px;font-size:10px;letter-spacing:.09em;text-transform:uppercase;color:#d9ad6e;font-weight:700}',
    '#khlMission span:last-child{color:#a9967d;font-weight:500}',
    '#khlObjText{font-size:12px;line-height:1.4;color:#fff3dc;font-weight:600}',
    '#khlVitals{display:flex;flex-wrap:wrap;gap:5px;margin-top:1px}',
    '#khlVitals span{padding:2px 6px;border-radius:999px;background:rgba(0,0,0,.34);border:1px solid rgba(232,196,140,.12);font-size:10px;white-space:nowrap}',
    '#khlVitals span.low{color:#ff9a7d;border-color:rgba(235,95,65,.48)}',
    '#khlCoach{margin-top:1px;padding-top:5px;border-top:1px solid rgba(232,196,140,.12);color:#cbbba2;font-size:10px;line-height:1.4}',
    '#khlCoach.hunt{color:#ffd0c0}',
    'body.khl-no-vitals #khlVitals{display:none}',
    'body.khl-no-coach #khlCoach{display:none}',
    'body.khl-panel-open #khlHud{opacity:0}',
    'body.tc #khlHud{top:8px;right:8px;width:min(210px,46vw);padding:6px 8px;gap:3px;font-size:10px}',
    'body.tc #khlObjText{font-size:10px}',
    'body.tc #khlCoach{display:none}',
    '#khlPanel{position:fixed;inset:0;z-index:47;display:none;align-items:center;justify-content:center;padding:14px;',
    '  background:rgba(5,3,2,.82);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}',
    '#khlPanel.on{display:flex}',
    '#khlPanel .kpanel{width:min(660px,calc(100vw - 26px));max-height:calc(100vh - 28px);overflow:auto;',
    '  background:linear-gradient(155deg,rgba(30,20,14,.98),rgba(9,6,5,.98));border:1px solid rgba(230,190,130,.28);border-radius:12px;',
    '  padding:clamp(18px,3vw,30px);color:#eee2cb;box-shadow:0 24px 80px #000,inset 0 1px 0 rgba(255,230,180,.08)}',
    '#khlPanel h2{margin:0;font-family:"Big Shoulders Display",Georgia,serif;font-size:clamp(28px,5vw,42px);font-weight:500;',
    '  letter-spacing:.06em;color:#f0d39c}',
    '#khlPanel .ksub{color:#ad9c83;font-size:12px;line-height:1.55;margin:8px 0 16px;letter-spacing:.03em}',
    '#khlPanel .krow{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:11px 0;border-top:1px solid rgba(230,190,130,.12)}',
    '#khlPanel .krow b{font-size:14px;letter-spacing:.04em;display:block;color:#f2e4cc}',
    '#khlPanel .krow small{display:block;color:#9d8d78;font-size:11px;line-height:1.4;margin-top:3px}',
    '#khlPanel input[type=checkbox]{appearance:none;-webkit-appearance:none;width:42px;height:23px;border-radius:999px;background:#30241f;',
    '  border:1px solid rgba(240,200,140,.25);position:relative;cursor:pointer;transition:background .2s;flex:0 0 auto}',
    '#khlPanel input[type=checkbox]:after{content:"";position:absolute;top:2px;left:2px;width:17px;height:17px;border-radius:50%;background:#8e7b67;transition:transform .2s,background .2s}',
    '#khlPanel input[type=checkbox]:checked{background:#8b4b2d;border-color:#e1ab6d}',
    '#khlPanel input[type=checkbox]:checked:after{transform:translateX(19px);background:#ffe3b7}',
    '#khlPanel button.kbtn{background:#18100d;color:#f1dfbf;border:1px solid rgba(235,190,125,.34);border-radius:6px;padding:8px 12px;font:inherit;font-size:13px;cursor:pointer}',
    '#khlPanel button.kbtn:focus-visible,#khlPanel input[type=checkbox]:focus-visible{outline:2px solid #ffd899;outline-offset:3px}',
    '@media(prefers-reduced-motion:reduce){#khlHud,#khlPanel input[type=checkbox],#khlPanel input[type=checkbox]:after{transition:none!important}}',
    '#khlPanel .kactions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:10px;margin-top:18px;padding-top:14px;border-top:1px solid rgba(230,190,130,.14)}',
    '#khlPanel button.kclose{background:linear-gradient(180deg,#7e3726,#512318);border-color:#c47852;color:#fff5e4;padding:10px 24px;letter-spacing:.08em;text-transform:uppercase}',
    '#khlPanel .kstatus{margin-top:10px;color:#9f8d78;font-size:11px;line-height:1.45}',
    '#khlBrief{margin:12px 0 8px;padding:12px 14px;border-radius:8px;background:rgba(4,3,2,.58);border:1px solid rgba(230,190,130,.16);',
    '  font-size:12px;line-height:1.65;color:#d9c9ae}',
    '#khlBrief b{color:#f1d59f}',
    '#khlJourney{margin-top:8px;color:#b9aa93;font-size:11px;line-height:1.6}',
    '#khlReadout{margin-top:10px;white-space:pre-line;color:#b9aa93;font-size:11px;line-height:1.55}',
    '#khlBtn:after,#khlPBtn:after{content:"◆";margin-left:8px;color:#d8b16e;font-size:11px}',
    '@media(max-height:380px){#khlPanel .ksub{display:none}#khlPanel .krow{padding:8px 0}#khlPanel .kpanel{padding:14px 20px}#khlPanel h2{font-size:26px}}'
  ].join('\n');

  function addStyle() {
    if ($('khlStyle')) return;
    var st = document.createElement('style');
    st.id = 'khlStyle';
    st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);
  }

  function missionNumber(g) {
    var n = Math.floor(Number(g && g.m) || 1);
    return clamp(n, 1, 6);
  }
  function missionDay(g) {
    var d = Math.floor(Number(g && g.day) || 1);
    return clamp(d, 1, 99);
  }
  function objectiveOf(g) {
    var obj = $('obj'), sub = $('sub');
    var text = obj && obj.textContent ? obj.textContent.trim() : '';
    var brief = sub && sub.textContent ? sub.textContent.trim() : '';
    var m = missionNumber(g);
    if (!text) text = brief || MISSION_HINTS[m - 1];
    return { objective: text, brief: brief, name: MISSION_NAMES[m - 1], hint: MISSION_HINTS[m - 1] };
  }
  function stateOf(g) {
    var st = g && g.mon && g.mon.state ? String(g.mon.state).toLowerCase() : 'patrol';
    if (st === 'idle' || st === 'return') st = 'patrol';
    return st;
  }
  function coachOf(g) {
    var st = stateOf(g), text = COACH[st] || 'Listen and move slowly · keep cover nearby.';
    var threat = /chase|alert|attack|hunt|phantom|scripted/.test(st);
    return { state: st, text: text, threat: threat, cls: threat ? 'hunt' : '' };
  }
  function vitalsOf(g) {
    var p = (g && g.p) || {};
    var inv = (g && g.inv) || {};
    var hp = typeof p.hp === 'number' ? clamp(p.hp, 0, 100) : null;
    var torch = typeof p.batt === 'number' ? clamp(Math.round(p.batt * 100), 0, 100) : null;
    return {
      hp: hp,
      torch: torch,
      med: Number(inv.med) || 0,
      bat: Number(inv.bat) || 0,
      fuse: Number(inv.fuse) || 0,
      key: Number(inv.key) || 0,
      hidden: !!p.hide
    };
  }
  function gradeOf(g) {
    var st = g && g.stats && typeof g.stats === 'object' ? g.stats : {};
    var deaths = Number(st.deaths) || 0;
    var mission = missionNumber(g);
    var score = 100 - Math.min(48, deaths * 8) - Math.min(24, Math.max(0, S.chases - 2) * 3);
    score += Math.min(15, (mission - 1) * 3);
    var p = (g && g.p) || {};
    if (typeof p.hp === 'number' && p.hp < 35) score -= 10;
    if ((g && g.mode) !== 'play') score = Math.max(score, 0);
    score = clamp(Math.round(score), 0, 100);
    var letter = score >= 92 ? 'S' : score >= 82 ? 'A' : score >= 70 ? 'B' : score >= 55 ? 'C' : 'D';
    return { score: score, letter: letter, deaths: deaths, chases: S.chases, mission: mission };
  }

  function panelMarkup() {
    return [
      '<div class="kpanel" role="dialog" aria-modal="true" aria-labelledby="khlTitle">',
      '<h2 id="khlTitle">Director&#39;s Cut — Field Monitor</h2>',
      '<p class="ksub">Offline gameplay, guidance and coaching for Komal Horror 5.6. Every option can be switched off; your Game ID, saves and original settings are untouched.</p>',
      '<div class="krow"><span><b>Objective &amp; Vitals HUD</b><small>Live mission objective, HP, torch battery and supplies in play</small></span><input id="khlOptTracker" type="checkbox" aria-label="Objective and Vitals HUD"></div>',
      '<div class="krow"><span><b>Vitals Chips</b><small>Show HP, torch and inventory chips inside the HUD</small></span><input id="khlOptVitals" type="checkbox" aria-label="Vitals Chips"></div>',
      '<div class="krow"><span><b>AI Coach</b><small>Plain-language next action for the live enemy state</small></span><input id="khlOptCoach" type="checkbox" aria-label="AI Coach"></div>',
      '<div class="krow"><span><b>Run Grade</b><small>Session score from deaths, chases, mission progress and health</small></span><input id="khlOptGrade" type="checkbox" aria-label="Run Grade"></div>',
      '<div id="khlBrief">Loading mission brief…</div>',
      '<div id="khlJourney"></div>',
      '<div id="khlReadout"></div>',
      '<div class="kactions"><button id="khlReset" class="kbtn" type="button">Reset defaults</button><button id="khlClose" class="kbtn kclose" type="button">Close</button></div>',
      '<p class="kstatus" id="khlStatus">Offline Director&#39;s Cut layer v' + VERSION + ' · no network required</p>',
      '</div>'
    ].join('');
  }

  function installUI() {
    if ($('khlHud')) return;
    addStyle();

    var hud = document.createElement('div');
    hud.id = 'khlHud';
    hud.setAttribute('aria-live', 'polite');
    hud.setAttribute('aria-label', 'Current mission objective and vitals');
    hud.innerHTML = [
      '<div id="khlMission"><span id="khlMissionName">Mission 1 / 6</span><span id="khlMissionDay">Day 1</span></div>',
      '<div id="khlObjText">Explore Raunaq Mahal</div>',
      '<div id="khlVitals"></div>',
      '<div id="khlCoach">Patrol · crouch-walk, keep your torch steady and avoid noisy ground.</div>'
    ].join('');
    document.body.appendChild(hud);

    var panel = document.createElement('div');
    panel.id = 'khlPanel';
    panel.setAttribute('aria-hidden', 'true');
    panel.innerHTML = panelMarkup();
    document.body.appendChild(panel);

    function addEntry(parent, beforeSel, id, label) {
      if (!parent) return;
      var b = document.createElement('button');
      b.id = id;
      b.type = 'button';
      b.className = 'kbtn';
      b.textContent = label;
      b.setAttribute('aria-label', 'Open Director\'s Cut field monitor');
      b.addEventListener('click', openPanel);
      parent.insertBefore(b, parent.querySelector(beforeSel) || null);
    }
    addEntry(document.querySelector('#menu .list'), '#bCred', 'khlBtn', 'Director\'s Cut');
    addEntry(document.querySelector('#pause .list'), '#pSave', 'khlPBtn', 'Director\'s Cut');

    S.refs = {
      hud: hud,
      missionName: $('khlMissionName'),
      missionDay: $('khlMissionDay'),
      obj: $('khlObjText'),
      vitals: $('khlVitals'),
      coach: $('khlCoach'),
      panel: panel,
      optTracker: $('khlOptTracker'),
      optVitals: $('khlOptVitals'),
      optCoach: $('khlOptCoach'),
      optGrade: $('khlOptGrade'),
      brief: $('khlBrief'),
      journey: $('khlJourney'),
      readout: $('khlReadout'),
      reset: $('khlReset'),
      close: $('khlClose')
    };
    var r = S.refs;
    function sync() {
      if (r.optTracker) r.optTracker.checked = !!prefs.tracker;
      if (r.optVitals) r.optVitals.checked = !!prefs.vitals;
      if (r.optCoach) r.optCoach.checked = !!prefs.coach;
      if (r.optGrade) r.optGrade.checked = !!prefs.grade;
      savePrefs();
      applyFlags();
      updateHud(S.g || window.__G);
      updateReadout();
    }
    S.sync = sync;
    if (r.optTracker) r.optTracker.onchange = function () { prefs.tracker = r.optTracker.checked; sync(); };
    if (r.optVitals) r.optVitals.onchange = function () { prefs.vitals = r.optVitals.checked; sync(); };
    if (r.optCoach) r.optCoach.onchange = function () { prefs.coach = r.optCoach.checked; sync(); };
    if (r.optGrade) r.optGrade.onchange = function () { prefs.grade = r.optGrade.checked; sync(); };
    if (r.reset) r.reset.onclick = resetPrefs;
    if (r.close) r.close.onclick = closePanel;
    panel.addEventListener('click', function (ev) { if (ev.target === panel) closePanel(); });
    document.addEventListener('keydown', function (ev) {
      if (!S.open) return;
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        closePanel();
        return;
      }
      if (ev.key === 'Tab') {
        var list = focusableInPanel(S.refs.panel);
        if (!list.length) { ev.preventDefault(); return; }
        var at = list.indexOf(document.activeElement);
        var next = at < 0 ? (ev.shiftKey ? list.length - 1 : 0) : (at + (ev.shiftKey ? -1 : 1) + list.length) % list.length;
        ev.preventDefault();
        ev.stopPropagation();
        try { list[next].focus(); } catch (_) {}
      }
    }, true);
    S.g = window.__G || null;
  }

  function applyFlags() {
    var b = document.body;
    if (!b) return;
    b.classList.toggle('khl-hud-off', !prefs.tracker);
    b.classList.toggle('khl-no-vitals', !prefs.vitals);
    b.classList.toggle('khl-no-coach', !prefs.coach);
    b.classList.toggle('khl-panel-open', !!S.open);
  }

  function quote(text) {
    return String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
  }

  function updateHud(g) {
    var r = S.refs;
    if (!r.hud) return;
    var modeOk = !!(g && g.mode === 'play' && !S.open);
    r.hud.classList.toggle('on', modeOk && !!prefs.tracker);
    if (!modeOk) return;
    var m = missionNumber(g), d = missionDay(g), obj = objectiveOf(g), vit = vitalsOf(g), co = coachOf(g);
    if (r.missionName) {
      var mn = 'Mission ' + m + ' / 6 · ' + obj.name;
      if (r.missionName.textContent !== mn) r.missionName.textContent = mn;
    }
    if (r.missionDay) {
      var dt = 'Day ' + d;
      if (r.missionDay.textContent !== dt) r.missionDay.textContent = dt;
    }
    if (r.obj) {
      var ot = quote(obj.objective).slice(0, 130);
      if (r.obj.textContent !== ot) r.obj.textContent = ot;
    }
    if (r.vitals) {
      var chips = [];
      if (vit.hp !== null) chips.push('<span class="' + (vit.hp < 35 ? 'low' : '') + '">HP ' + vit.hp + '</span>');
      if (vit.torch !== null) chips.push('<span class="' + (vit.torch < 20 ? 'low' : '') + '">Torch ' + vit.torch + '%</span>');
      chips.push('<span>Med ' + vit.med + '</span><span>Bat ' + vit.bat + '</span><span>Fuse ' + vit.fuse + '</span>');
      if (vit.hidden) chips.push('<span>Hidden</span>');
      var html = chips.join('');
      if (r.vitals.getAttribute('data-sig') !== html) {
        r.vitals.setAttribute('data-sig', html);
        r.vitals.innerHTML = html;
      }
    }
    if (r.coach) {
      if (r.coach.textContent !== co.text) r.coach.textContent = co.text;
      r.coach.className = co.cls;
    }
  }

  function updateReadout() {
    var r = S.refs, g = S.g || window.__G, m = missionNumber(g), day = missionDay(g);
    var obj = objectiveOf(g), vit = vitalsOf(g), co = coachOf(g), grade = gradeOf(g);
    if (r.brief) {
      var html = '<b>Mission ' + m + ' / 6 · ' + obj.name + '</b><br>' +
        '<b>Live objective:</b> ' + escapeHtml(quote(obj.objective)) + '<br>' +
        '<b>Field hint:</b> ' + escapeHtml(obj.hint);
      if (r.brief.getAttribute('data-sig') !== html) {
        r.brief.setAttribute('data-sig', html);
        r.brief.innerHTML = html;
      }
    }
    if (r.journey) {
      var journey = null;
      try { journey = window.__KHD && window.__KHD.journey ? window.__KHD.journey() : null; } catch (_) {}
      var lines = [];
      lines.push('<b>Day:</b> ' + day + ' · <b>AI state:</b> ' + escapeHtml(co.state));
      if (journey) lines.push('<b>Campaign:</b> ' + journey.mission + ' / 6 · <b>Missions recorded:</b> ' + journey.recordedMissions + ' / 6 · <b>Endings:</b> ' + journey.endingCount + ' / 3');
      lines.push('<b>AI Coach:</b> ' + escapeHtml(co.text));
      if (r.journey.getAttribute('data-sig') !== lines.join('|')) {
        r.journey.setAttribute('data-sig', lines.join('|'));
        r.journey.innerHTML = lines.join('<br>');
      }
    }
    if (r.readout) {
      var best = S.best ? S.best.letter + ' (' + S.best.score + ')' : '—';
      var out = [
        'Vitals: ' + (vit.hp === null ? 'n/a' : 'HP ' + vit.hp + ' · Torch ' + (vit.torch === null ? 'n/a' : vit.torch + '%') +
          ' · Med ' + vit.med + ' · Bat ' + vit.bat + ' · Fuse ' + vit.fuse + ' · Key ' + vit.key),
        'Run Grade: ' + grade.letter + ' (' + grade.score + '/100) · deaths ' + grade.deaths + ' · chases ' + grade.chases + ' · best ' + best,
        'Preferences: tracker ' + (prefs.tracker ? 'on' : 'off') + ' · vitals ' + (prefs.vitals ? 'on' : 'off') +
          ' · coach ' + (prefs.coach ? 'on' : 'off') + ' · grade ' + (prefs.grade ? 'on' : 'off'),
        (S.prefsRecovered ? 'Recovered invalid settings safely. ' : '') +
          'Offline layer v' + VERSION + ' · ticks ' + S.ticks + ' · errors ' + S.errors
      ];
      if (r.readout.textContent !== out.join('\n')) r.readout.textContent = out.join('\n');
    }
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  function focusableInPanel(panel) {
    if (!panel) return [];
    return Array.prototype.filter.call(
      panel.querySelectorAll('button:not([disabled]),input:not([disabled]),[href],[tabindex]:not([tabindex="-1"])'),
      function (el) { return el.offsetParent !== null; }
    );
  }
  function openPanel() {
    if (!S.refs.panel) return;
    if (!S.open) S.panelReturnFocus = document.activeElement;
    S.open = true;
    S.refs.panel.classList.add('on');
    S.refs.panel.setAttribute('aria-hidden', 'false');
    applyFlags();
    S.sync();
    var first = S.refs.optTracker || S.refs.close || focusableInPanel(S.refs.panel)[0];
    if (first && typeof first.focus === 'function') {
      try { first.focus({ preventScroll: true }); } catch (_) { try { first.focus(); } catch (_) {} }
    }
    updateReadout();
  }
  function closePanel() {
    if (!S.open) return;
    S.open = false;
    if (S.refs.panel) {
      S.refs.panel.classList.remove('on');
      S.refs.panel.setAttribute('aria-hidden', 'true');
    }
    applyFlags();
    var back = S.panelReturnFocus;
    S.panelReturnFocus = null;
    var panel = S.refs.panel;
    var restored = false;
    if (back && back !== document.body && typeof back.focus === 'function' &&
        document.contains(back) && !(panel && panel.contains(back))) {
      try { back.focus({ preventScroll: true }); restored = true; } catch (_) {}
    }
    if (!restored && panel && document.activeElement && panel.contains(document.activeElement)) {
      try { document.activeElement.blur(); } catch (_) {}
    }
  }
  function resetPrefs() {
    prefs = Object.assign({}, DEFAULTS);
    S.sync();
    return status();
  }
  function setPrefs(patch) {
    if (patch && typeof patch === 'object') {
      Object.keys(DEFAULTS).forEach(function (k) {
        if (typeof patch[k] === 'boolean') prefs[k] = patch[k];
      });
    }
    S.sync();
    return status();
  }

  function tick() {
    if (document.hidden) return;
    var g = window.__G;
    S.g = g || S.g;
    S.ticks++;
    try {
      if (g) {
        var st = stateOf(g);
        if (st !== S.lastState) {
          if (/chase|hunt/.test(st)) S.chases++;
          S.lastState = st;
        }
        S.mission = missionNumber(g);
        var grade = gradeOf(g);
        if (prefs.grade && g.mode === 'play') saveBest(grade);
        updateHud(g);
      }
      if (S.open) updateReadout();
    } catch (e) {
      S.errors++;
      S.lastErr = String(e && e.message || e).slice(0, 200);
    }
  }

  function status() {
    var g = S.g || window.__G;
    var obj = objectiveOf(g), vit = vitalsOf(g), co = coachOf(g), grade = gradeOf(g);
    var hud = $('khlHud'), panel = S.refs.panel;
    return {
      version: VERSION,
      attached: !!S.g,
      mode: g ? g.mode : null,
      panelOpen: !!S.open,
      prefKey: PREF_KEY,
      prefs: Object.assign({}, prefs),
      mission: missionNumber(g),
      day: missionDay(g),
      objective: obj,
      vitals: vit,
      coach: co,
      grade: grade,
      best: S.best,
      hud: {
        on: !!(hud && hud.classList.contains('on')),
        text: hud ? hud.innerText : '',
        hidden: !!(document.body && document.body.classList.contains('khl-hud-off')),
        vitalsOff: !!(document.body && document.body.classList.contains('khl-no-vitals')),
        coachOff: !!(document.body && document.body.classList.contains('khl-no-coach'))
      },
      panelVisible: !!(panel && panel.classList.contains('on')),
      panelText: panel ? panel.innerText : '',
      prefsRecovered: !!S.prefsRecovered,
      backgroundPaused: !!document.hidden,
      accessibility: {
        dialogRole: !!(panel && panel.querySelector && panel.querySelector('[role="dialog"]')),
        ariaHidden: panel ? panel.getAttribute('aria-hidden') : null,
        focusInside: !!(panel && document.activeElement && panel.contains(document.activeElement)),
        focusedId: document.activeElement ? (document.activeElement.id || document.activeElement.tagName) : ''
      },
      errors: S.errors,
      ticks: S.ticks,
      lastError: S.lastErr
    };
  }

  window.__KHL = {
    version: VERSION,
    open: openPanel,
    openPanel: openPanel,
    close: closePanel,
    closePanel: closePanel,
    status: status,
    setPrefs: setPrefs,
    resetPrefs: resetPrefs,
    missionGuide: function (n) {
      var i = clamp(Math.floor(Number(n) || 1), 1, 6);
      return { mission: i, name: MISSION_NAMES[i - 1], hint: MISSION_HINTS[i - 1] };
    },
    grade: function () { return gradeOf(S.g || window.__G); },
    refresh: function () { tick(); return status(); }
  };

  function init() {
    addStyle();
    installUI();
    S.g = window.__G || null;
    S.startedAt = Date.now();
    if (S.g && S.g.stats) S.deathsAtStart = Number(S.g.stats.deaths) || 0;
    applyFlags();
    tick();
    S.timer = window.setInterval(tick, 250);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        if (S.timer) { window.clearInterval(S.timer); S.timer = null; }
      } else if (!S.timer) {
        tick();
        S.timer = window.setInterval(tick, 250);
      }
    });
  }

  if (document.body) init();
  else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else window.setTimeout(init, 0);
})();
