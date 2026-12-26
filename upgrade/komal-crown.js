/*
 * KOMAL HORROR 5.6 — Definitive Edition 2.9.0 "Crown" offline layer.
 *
 * Purely additive and rollback-safe. Layered above Atmosphere+ (__KHX),
 * Definitive 2.2 (__KHD), Apex 2.3 (__KHA), Tactical 2.4 (__KHT),
 * Cinematic 2.5 (__KHC), Director's Cut 2.6.1 (__KHL), Ascendant 2.7.0
 * (__KHP) and Ultimate 2.8.0 (__KHU). The original game is never rewritten.
 *
 * Features (stored offline in komal-crown-prefs-v1 and komal-crown-slot-1..3):
 *  - Three-slot Save Library with byte-preserving copies and checksum validation
 *  - Difficulty presets mapped onto the game's own N1 difficulty profiles
 *  - Offline procedural horror stinger cues using the game's own AudioContext
 *  - Accessible Crown dialog from both main menu and pause menu
 *
 * Public API: window.__KHR
 */
(function () {
  'use strict';

  var VERSION = '2.9.0';
  if (window.__KHR && window.__KHR.version) return;

  var PREF_KEY = 'komal-crown-prefs-v1';
  var SAVE_KEY = 'aakhri-saans-save-1';
  var BACKUP_KEY = 'aakhri-saans-save-1b';
  var OPTS_KEY = 'aakhri-saans-opts-1';
  var SLOT_PREFIX = 'komal-crown-slot-';
  var SLOT_COUNT = 3;

  var DIFFS = {
    easy: { hear: 0.75, sp: 0.9, dmg: 0.75, mem: 4, air: 540, lead: 14 },
    normal: { hear: 1, sp: 1, dmg: 1, mem: 3, air: 420, lead: 18.5 },
    hard: { hear: 1.25, sp: 1.06, dmg: 1.3, mem: 3, air: 290, lead: 20.5 },
    night: { hear: 1.4, sp: 1.12, dmg: 1.6, mem: 3, air: 215, lead: 21.5, drain: 1.4 }
  };
  var PRESET_TO_GAME = { relaxed: 'easy', balanced: 'normal', hard: 'hard', nightmare: 'night' };
  var PRESET_LABEL = {
    original: 'Original game setting',
    relaxed: 'Relaxed — story pace',
    balanced: 'Balanced — intended tension',
    hard: 'Hard — scarce breath',
    nightmare: 'Nightmare — extreme'
  };
  var DEFAULTS = { difficulty: 'original', stingers: true };

  var prefs = loadPrefs();
  var S = {
    panelOpen: false,
    lastFocus: null,
    slots: {},
    difficulty: prefs.difficulty,
    cues: 0,
    lastCue: null,
    lastCueAt: 0,
    lastCueDanger: 0,
    cueError: null,
    lastAction: '',
    timer: null,
    errors: 0
  };

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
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
  function cloneDiff(d) {
    var out = {};
    Object.keys(d).forEach(function (k) { out[k] = d[k]; });
    return out;
  }
  function loadPrefs() {
    var saved = readJson(PREF_KEY, {});
    var out = Object.assign({}, DEFAULTS);
    if (saved && typeof saved === 'object') {
      if (typeof saved.stingers === 'boolean') out.stingers = saved.stingers;
      if (typeof saved.difficulty === 'string' && PRESET_LABEL[saved.difficulty]) out.difficulty = saved.difficulty;
    }
    return out;
  }
  function savePrefs() { writeJson(PREF_KEY, prefs); }
  function checksum(text) {
    var h1 = 0x811c9dc5, h2 = 0x9e3779b9;
    for (var i = 0; i < text.length; i++) {
      var c = text.charCodeAt(i);
      h1 ^= c;
      h1 = (h1 + ((h1 << 1) + (h1 << 4) + (h1 << 7) + (h1 << 8) + (h1 << 24))) >>> 0;
      h2 = (h2 + c + ((h2 << 6) >>> 0) + ((h2 << 16) >>> 0)) >>> 0;
    }
    return ('00000000' + (h1 >>> 0).toString(16)).slice(-8) + '-' + (h2 >>> 0).toString(16);
  }
  function metaOf(data) {
    if (!data || typeof data !== 'object') return null;
    var st = data.stats && typeof data.stats === 'object' ? data.stats : {};
    return {
      m: clamp(Math.floor(Number(data.m) || 1), 1, 6),
      day: Number(data.day) || 1,
      hp: typeof data.hp === 'number' ? Math.round(data.hp) : null,
      deaths: Number(st.deaths) || 0,
      time: Number(st.time) || 0
    };
  }
  function slotKey(n) { return SLOT_PREFIX + n; }
  function readSlot(n) {
    var env = readJson(slotKey(n), null);
    if (!env || typeof env !== 'object' || !env.data || typeof env.data !== 'object') return null;
    var raw = JSON.stringify(env.data);
    var valid = typeof env.sum === 'string' && env.sum === checksum(raw);
    return { slot: n, env: env, data: env.data, meta: env.meta || metaOf(env.data), valid: valid, sum: env.sum || null };
  }
  function slotSummary(n) {
    var s = readSlot(n);
    if (!s) return { slot: n, occupied: false, valid: false, meta: null };
    return { slot: n, occupied: true, valid: s.valid, meta: s.meta, savedAt: s.env.savedAt || null, sum: s.sum };
  }
  function allSlots() {
    var out = [];
    for (var i = 1; i <= SLOT_COUNT; i++) out.push(slotSummary(i));
    S.slots = out;
    return out;
  }
  function currentGameSave() {
    var g = window.__G;
    try { if (g && typeof g.save === 'function') g.save(); } catch (_) {}
    var raw = readJson(SAVE_KEY, null);
    if (raw && typeof raw === 'object') return raw;
    return null;
  }
  function saveSlot(n) {
    n = clamp(Math.floor(Number(n) || 0), 1, SLOT_COUNT);
    var data = currentGameSave();
    if (!data) {
      S.lastAction = 'save-failed: no active game save yet';
      return { ok: false, slot: n, reason: 'Start New Game first, then save a slot.' };
    }
    var raw = JSON.stringify(data);
    var env = {
      v: 1,
      slot: n,
      savedAt: new Date().toISOString(),
      meta: metaOf(data),
      sum: checksum(raw),
      data: data
    };
    var ok = writeJson(slotKey(n), env);
    S.lastAction = ok ? 'slot-' + n + ' saved' : 'slot-' + n + ' write failed';
    allSlots();
    updateReadout();
    return { ok: ok, slot: n, meta: env.meta, sum: env.sum };
  }
  function writeGameSaveJson(raw) {
    try {
      localStorage.setItem(SAVE_KEY, raw);
      try { localStorage.setItem(BACKUP_KEY, raw); } catch (_) {}
      return true;
    } catch (_) { return false; }
  }
  function restoreSlot(n) {
    n = clamp(Math.floor(Number(n) || 0), 1, SLOT_COUNT);
    var s = readSlot(n);
    if (!s) {
      S.lastAction = 'slot-' + n + ' empty';
      return { ok: false, slot: n, reason: 'Slot is empty.' };
    }
    if (!s.valid) {
      S.lastAction = 'slot-' + n + ' checksum mismatch';
      return { ok: false, slot: n, reason: 'Slot checksum mismatch — copy was not loaded.' };
    }
    var ok = writeGameSaveJson(JSON.stringify(s.data));
    var cont = $('bCont');
    if (cont) cont.disabled = false;
    S.lastAction = ok ? 'slot-' + n + ' restored to Continue' : 'slot-' + n + ' storage write failed';
    updateReadout();
    return { ok: ok, slot: n, meta: s.meta, sum: s.sum, continueEnabled: !!(cont && !cont.disabled) };
  }
  function deleteSlot(n) {
    n = clamp(Math.floor(Number(n) || 0), 1, SLOT_COUNT);
    try { localStorage.removeItem(slotKey(n)); } catch (_) {}
    S.lastAction = 'slot-' + n + ' cleared';
    allSlots();
    updateReadout();
    return { ok: true, slot: n };
  }
  function loadSlot(n) {
    var res = restoreSlot(n);
    if (!res.ok) return res;
    closePanel();
    var g = window.__G;
    try {
      if (g && (g.mode === 'pause' || g.mode === 'play')) {
        var pm = $('pMenu');
        if (pm) pm.click();
      }
    } catch (_) {}
    window.setTimeout(function () {
      var c = $('bCont');
      if (c && !c.disabled) { try { c.click(); } catch (_) {} }
    }, 520);
    return res;
  }

  function applyDifficultyToGame(preset) {
    if (preset === 'original') return { applied: false };
    var gameDiff = PRESET_TO_GAME[preset];
    if (!gameDiff || !DIFFS[gameDiff]) return { applied: false };
    var g = window.__G;
    if (g) g.diff = cloneDiff(DIFFS[gameDiff]);
    var opts = readJson(OPTS_KEY, {});
    if (!opts || typeof opts !== 'object') opts = {};
    opts.diff = gameDiff;
    writeJson(OPTS_KEY, opts);
    return { applied: true, gameDiff: gameDiff };
  }
  function setDifficulty(preset) {
    if (!PRESET_LABEL[preset]) return status();
    prefs.difficulty = preset;
    savePrefs();
    var r = applyDifficultyToGame(preset);
    S.difficulty = preset;
    S.lastAction = 'difficulty ' + preset + (r.applied ? ' applied' : ' left with game setting');
    updateReadout();
    return status();
  }

  function audioCtx(g) {
    var A = g && g.A;
    if (!A) return null;
    try {
      if (typeof A.context === 'function') return A.context();
      if (A.context && typeof A.context.createGain === 'function') return A.context;
      if (A.ctx && typeof A.ctx.createGain === 'function') return A.ctx;
    } catch (_) {}
    return null;
  }
  function outputNode(ctx, g) {
    try {
      var A = g && g.A;
      if (A) {
        var out = typeof A.output === 'function' ? A.output() : A.output;
        if (out && typeof out.connect === 'function') {
          // A gain node is directly connectable; an AudioDestinationNode is safe too.
          if (typeof out.gain === 'object' || out === ctx.destination) return out;
        }
      }
    } catch (_) {}
    return ctx.destination;
  }
  function cue(kind) {
    var g = window.__G;
    var ctx = audioCtx(g);
    if (!ctx || typeof ctx.createOscillator !== 'function') {
      S.cueError = 'AudioContext unavailable';
      return false;
    }
    try {
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') { try { ctx.resume(); } catch (_) {} }
      var now = ctx.currentTime;
      var out = outputNode(ctx, g);
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      var filter = ctx.createBiquadFilter();
      var chase = kind === 'chase' || kind === 'sting';
      osc.type = chase ? 'sawtooth' : 'triangle';
      var f0 = chase ? 58 : 98;
      var f1 = chase ? 36 : 62;
      osc.frequency.setValueAtTime(f0, now);
      try { osc.frequency.exponentialRampToValueAtTime(f1, now + 0.95); } catch (_) { osc.frequency.value = f0; }
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(chase ? 240 : 420, now);
      try { filter.frequency.linearRampToValueAtTime(90, now + 0.85); } catch (_) {}
      filter.Q.value = 1.4;
      gain.gain.setValueAtTime(0.0001, now);
      try {
        gain.gain.exponentialRampToValueAtTime(chase ? 0.085 : 0.055, now + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.15);
      } catch (_) { gain.gain.value = 0.04; }
      osc.connect(filter); filter.connect(gain); gain.connect(out);
      osc.start(now); osc.stop(now + 1.2);
      S.cues++;
      S.lastCue = chase ? 'chase' : 'whisper';
      S.lastCueAt = Date.now();
      S.cueError = null;
      return true;
    } catch (e) {
      S.cueError = String(e && e.message || e).slice(0, 160);
      S.errors++;
      return false;
    }
  }
  function testCue() {
    var ok = cue('chase');
    S.lastAction = ok ? 'test stinger played' : 'test stinger failed';
    updateReadout();
    return { ok: ok, cues: S.cues, error: S.cueError };
  }
  function currentDanger(g) {
    var khs = window.__KHX;
    if (khs && typeof khs.status === 'function') {
      try {
        var s = khs.status();
        if (s && typeof s.vis === 'number') return clamp(Math.round(s.vis * 100), 0, 100);
      } catch (_) {}
    }
    var mon = g && g.mon;
    var state = mon && mon.state ? String(mon.state).toLowerCase() : '';
    if (state === 'chase' || state === 'attack' || state === 'hunt' || state === 'alert') return 90;
    return 0;
  }
  function tick() {
    var g = window.__G;
    if (prefs.stingers && g && g.mode === 'play') {
      var danger = currentDanger(g);
      var now = Date.now();
      if (danger >= 78 && S.lastCueDanger < 62 && now - S.lastCueAt > 15000) {
        if (cue('chase')) S.lastAction = 'dynamic stinger played';
      }
      S.lastCueDanger = danger;
    } else {
      S.lastCueDanger = 0;
    }
    if (S.panelOpen) updateReadout();
  }

  function addStyle() {
    if ($('khrStyle')) return;
    var style = document.createElement('style');
    style.id = 'khrStyle';
    style.textContent = [
      '#khrCard{position:fixed;inset:0;z-index:99999;display:none;align-items:center;justify-content:center;padding:16px;',
      'background:rgba(5,7,12,.78);backdrop-filter:blur(4px);color:#f5edde;font:14px/1.45 system-ui,sans-serif}',
      '#khrCard.on{display:flex}',
      '#khrCard .khr-panel{width:min(680px,100%);max-height:92vh;overflow:auto;background:#121724;border:1px solid rgba(230,203,148,.35);',
      'border-radius:16px;padding:18px 20px;box-shadow:0 18px 60px rgba(0,0,0,.55)}',
      '#khrCard h2{margin:0 0 4px;font-size:24px;letter-spacing:.02em}',
      '#khrCard .khr-sub{margin:0 0 12px;color:#b9ac97;font-size:12px}',
      '#khrCard .khr-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:9px 0;',
      'border-top:1px solid rgba(230,203,148,.12);flex-wrap:wrap}',
      '#khrCard .khr-row:first-of-type{border-top:0}',
      '#khrCard .khr-row small{display:block;color:#a79a86;font-size:11px;margin-top:2px}',
      '#khrCard .khr-actions{display:flex;gap:8px;flex-wrap:wrap}',
      '#khrCard button{min-height:40px;padding:8px 12px;border-radius:9px;border:1px solid rgba(230,203,148,.35);',
      'background:#22283a;color:#f5edde;cursor:pointer;font:600 13px system-ui,sans-serif}',
      '#khrCard button:hover{background:#2d3650}',
      '#khrCard button:focus-visible{outline:2px solid #ffd28d;outline-offset:2px}',
      '#khrCard .khr-primary{background:#b67a35;color:#170d04;border-color:#e0b574}',
      '#khrCard select{min-height:38px;background:#22283a;color:#f5edde;border:1px solid rgba(230,203,148,.35);',
      'border-radius:8px;padding:5px 8px;font:600 13px system-ui,sans-serif}',
      '#khrCard .khr-readout{margin-top:12px;padding:9px 11px;border-radius:9px;background:rgba(0,0,0,.28);',
      'font-size:12px;white-space:pre-line;color:#d5c8b4}',
      '@media (max-width:600px){#khrCard{padding:10px}#khrCard .khr-panel{padding:14px}#khrCard h2{font-size:20px}}',
      '@media (prefers-reduced-motion:reduce){#khrCard *{transition:none!important;animation:none!important}}'
    ].join('');
    (document.head || document.documentElement).appendChild(style);
  }

  function slotMarkup(n) {
    return [
      '<div class="khr-row"><span><b>Save slot ' + n + '</b><small id="khrSlotMeta' + n + '">empty</small></span>',
      '<span class="khr-actions">',
      '<button type="button" id="khrSave' + n + '" class="khr-primary">Save here</button>',
      '<button type="button" id="khrLoad' + n + '">Load</button>',
      '<button type="button" id="khrDel' + n + '" aria-label="Clear save slot ' + n + '">Clear</button>',
      '</span></div>'
    ].join('');
  }
  function panelMarkup() {
    return [
      '<div class="khr-panel" role="dialog" aria-modal="true" aria-labelledby="khrTitle">',
      '<h2 id="khrTitle">Crown 2.9.0</h2>',
      '<p class="khr-sub">Offline final polish for KOMAL HORROR 5.6. Additive only: original game, Game ID and saves stay intact.</p>',
      '<div class="khr-row"><span><b>Save Library</b><small>Three offline slots. Each copy is checksum-validated before it can be restored to Continue.</small></span>',
      '<span class="khr-actions"><button type="button" id="khrSaveAllNote" disabled>Offline only</button></span></div>',
      slotMarkup(1), slotMarkup(2), slotMarkup(3),
      '<div class="khr-row"><span><b>Difficulty preset</b><small>Uses the game\'s own difficulty profiles (audio, speed, damage, memory, air and lead).</small></span>',
      '<select id="khrDiff" aria-label="Difficulty preset">',
      '<option value="original">Original game setting</option>',
      '<option value="relaxed">Relaxed — story pace</option>',
      '<option value="balanced">Balanced — intended tension</option>',
      '<option value="hard">Hard — scarce breath</option>',
      '<option value="nightmare">Nightmare — extreme</option>',
      '</select></div>',
      '<div class="khr-row"><span><b>Horror stinger cues</b><small>Short procedural low-frequency sting when Komal closes in. No audio files or network needed.</small></span>',
      '<input type="checkbox" id="khrStingers" aria-label="Horror stinger cues"></div>',
      '<div class="khr-row"><span><b>Stinger test</b><small>Play one offline stinger through the game audio bus.</small></span>',
      '<button type="button" id="khrCue">Test cue</button></div>',
      '<div class="khr-readout" id="khrReadout"></div>',
      '<div class="khr-actions" style="justify-content:flex-end;margin-top:14px">',
      '<button type="button" id="khrReset">Reset Crown defaults</button>',
      '<button type="button" id="khrClose" class="khr-primary">Close</button>',
      '</div></div>'
    ].join('');
  }
  function installUI() {
    if ($('khrCard')) return;
    addStyle();
    var wrap = document.createElement('div');
    wrap.id = 'khrCard';
    wrap.setAttribute('aria-hidden', 'true');
    wrap.innerHTML = panelMarkup();
    document.body.appendChild(wrap);

    function wire(id, fn) {
      var el = $(id);
      if (el) el.addEventListener('click', fn);
    }
    for (var i = 1; i <= SLOT_COUNT; i++) {
      (function (n) {
        wire('khrSave' + n, function () { var r = saveSlot(n); S.lastAction = r.ok ? 'slot-' + n + ' saved' : (r.reason || 'save failed'); updateReadout(); });
        wire('khrLoad' + n, function () { var r = loadSlot(n); if (!r.ok) updateReadout(); });
        wire('khrDel' + n, function () { deleteSlot(n); updateReadout(); });
      })(i);
    }
    var diff = $('khrDiff');
    if (diff) {
      diff.value = prefs.difficulty;
      diff.addEventListener('change', function () { setDifficulty(diff.value); });
    }
    var st = $('khrStingers');
    if (st) {
      st.checked = !!prefs.stingers;
      st.addEventListener('change', function () {
        prefs.stingers = !!st.checked;
        savePrefs();
        S.lastAction = prefs.stingers ? 'stinger cues on' : 'stinger cues off';
        updateReadout();
      });
    }
    wire('khrCue', function () { testCue(); });
    wire('khrReset', function () { resetPrefs(); updateReadout(); });
    wire('khrClose', function () { closePanel(); });

    function addButton(container, id, label, cls) {
      if (!container || $(id)) return;
      var list = container.querySelector('.list') || container;
      var b = document.createElement('button');
      b.id = id;
      b.type = 'button';
      b.className = cls || '';
      b.textContent = label;
      b.addEventListener('click', function (ev) {
        if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
        openPanel();
      });
      list.appendChild(b);
    }
    var menus = document.querySelectorAll('#menu, .menu, #mainMenu');
    for (var m = 0; m < menus.length; m++) addButton(menus[m], 'khrBtn', 'Crown 2.9.0', 'khr-menu-btn');
    if (!document.querySelector('#khrBtn')) addButton($('menu'), 'khrBtn', 'Crown 2.9.0', 'khr-menu-btn');
    addButton($('pause'), 'khrPBtn', 'Crown 2.9.0', 'khr-pause-btn');
    allSlots();
  }

  function syncDifficultyOnStart() {
    var g = window.__G;
    if (!g || g.mode !== 'play') return;
    if (prefs.difficulty !== 'original' && PRESET_TO_GAME[prefs.difficulty]) {
      var want = PRESET_TO_GAME[prefs.difficulty];
      if (!g.diff || Math.abs((g.diff.lead || 0) - DIFFS[want].lead) > 0.001) {
        // Only reapply once per started run, never repeatedly overwrite game changes.
        if (!S.appliedRun) {
          S.appliedRun = true;
          g.diff = cloneDiff(DIFFS[want]);
        }
      }
    }
  }

  function readoutText() {
    var slots = allSlots();
    var lines = ['<b>Crown v' + VERSION + '</b> · offline, additive, reversible'];
    lines.push('Difficulty: ' + escapeHtml(PRESET_LABEL[prefs.difficulty] || prefs.difficulty));
    lines.push('Stinger cues: ' + (prefs.stingers ? 'on' : 'off') + ' · played ' + S.cues + ' cue(s)' +
      (S.lastCue ? ' · last ' + escapeHtml(S.lastCue) : '') +
      (S.cueError ? ' · audio note: ' + escapeHtml(S.cueError) : ''));
    slots.forEach(function (s) {
      if (!s.occupied) lines.push('Slot ' + s.slot + ': empty');
      else {
        var m = s.meta || {};
        lines.push('Slot ' + s.slot + ': ' + (s.valid ? 'valid' : 'CHECKSUM MISMATCH') +
          ' · Mission ' + (m.m || 1) + ' · Day ' + (m.day || 1) +
          ' · HP ' + (m.hp == null ? '?' : m.hp) + ' · deaths ' + (m.deaths || 0));
      }
    });
    lines.push('Primary save: ' + (readJson(SAVE_KEY, null) ? 'present' : 'none'));
    if (S.lastAction) lines.push('Last action: ' + escapeHtml(S.lastAction));
    return lines.join('\n');
  }
  function updateReadout() {
    var out = $('khrReadout');
    if (out) out.innerHTML = readoutText();
    for (var i = 1; i <= SLOT_COUNT; i++) {
      var metaEl = $('khrSlotMeta' + i);
      if (!metaEl) continue;
      var s = slotSummary(i);
      if (!s.occupied) metaEl.textContent = 'empty';
      else {
        var m = s.meta || {};
        metaEl.textContent = (s.valid ? 'valid' : 'CHECKSUM MISMATCH') + ' · Mission ' + (m.m || 1) +
          ' · Day ' + (m.day || 1) + ' · HP ' + (m.hp == null ? '?' : m.hp);
      }
      var loadBtn = $('khrLoad' + i);
      if (loadBtn) loadBtn.disabled = !s.occupied;
    }
    var diff = $('khrDiff');
    if (diff) diff.value = prefs.difficulty;
    var st = $('khrStingers');
    if (st) st.checked = !!prefs.stingers;
  }

  function focusableInPanel(panel) {
    if (!panel) return [];
    var nodes = panel.querySelectorAll('button,input,select,[tabindex]');
    var out = [];
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (!n.disabled && n.offsetParent !== null) out.push(n);
    }
    return out;
  }
  function openPanel() {
    installUI();
    var panel = $('khrCard');
    if (!panel) return status();
    S.lastFocus = document.activeElement;
    S.panelOpen = true;
    panel.classList.add('on');
    panel.setAttribute('aria-hidden', 'false');
    updateReadout();
    var list = focusableInPanel(panel);
    if (list.length) { try { list[0].focus(); } catch (_) {} }
    return status();
  }
  function closePanel() {
    S.panelOpen = false;
    var panel = $('khrCard');
    if (panel) {
      panel.classList.remove('on');
      panel.setAttribute('aria-hidden', 'true');
    }
    var back = S.lastFocus;
    S.lastFocus = null;
    if (back && back !== document.body && document.contains(back) &&
        !(panel && panel.contains(back)) && typeof back.focus === 'function') {
      try { back.focus({ preventScroll: true }); } catch (_) { try { back.focus(); } catch (_) {} }
    }
    return status();
  }
  function resetPrefs() {
    prefs = Object.assign({}, DEFAULTS);
    savePrefs();
    S.lastAction = 'Crown defaults restored';
    updateReadout();
    return status();
  }
  function setPrefs(patch) {
    if (!patch || typeof patch !== 'object') return status();
    if (typeof patch.stingers === 'boolean') prefs.stingers = patch.stingers;
    if (typeof patch.difficulty === 'string' && PRESET_LABEL[patch.difficulty]) {
      prefs.difficulty = patch.difficulty;
      applyDifficultyToGame(prefs.difficulty);
    }
    savePrefs();
    updateReadout();
    return status();
  }

  function status() {
    var g = window.__G;
    var panel = $('khrCard');
    return {
      version: VERSION,
      prefKey: PREF_KEY,
      attached: true,
      panelOpen: S.panelOpen,
      prefs: { difficulty: prefs.difficulty, stingers: !!prefs.stingers },
      difficulty: {
        preset: prefs.difficulty,
        current: g && g.diff ? cloneDiff(g.diff) : null,
        storedOptsDiff: (readJson(OPTS_KEY, {}) || {}).diff || null
      },
      slots: allSlots(),
      stingers: {
        enabled: !!prefs.stingers, cues: S.cues, lastCue: S.lastCue,
        lastCueAt: S.lastCueAt, error: S.cueError,
        audioState: audioCtx(g) ? audioCtx(g).state : 'none'
      },
      saveKeyPresent: !!readJson(SAVE_KEY, null),
      lastAction: S.lastAction,
      errors: S.errors,
      ui: {
        menuButton: !!$('khrBtn'),
        pauseButton: !!$('khrPBtn'),
        panelText: panel ? panel.innerText : '',
        readoutText: $('khrReadout') ? $('khrReadout').innerText : '',
        role: panel ? ((panel.querySelector('[role="dialog"]') || {}).getAttribute ? panel.querySelector('[role="dialog"]').getAttribute('role') : null) : null,
        ariaHidden: panel ? panel.getAttribute('aria-hidden') : null
      }
    };
  }

  function init() {
    addStyle();
    installUI();
    if (prefs.difficulty !== 'original') applyDifficultyToGame(prefs.difficulty);
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && S.panelOpen) {
        ev.preventDefault(); ev.stopPropagation();
        closePanel();
      }
    }, true);
    S.timer = window.setInterval(function () {
      syncDifficultyOnStart();
      tick();
    }, 220);
  }

  window.__KHF = {
    version: VERSION,
    status: status,
    open: openPanel,
    close: closePanel,
    setPrefs: setPrefs,
    resetPrefs: resetPrefs,
    setDifficulty: setDifficulty,
    saveSlot: saveSlot,
    restoreSlot: restoreSlot,
    loadSlot: loadSlot,
    deleteSlot: deleteSlot,
    testCue: testCue,
    cue: cue,
    refresh: function () { updateReadout(); return status(); },
    prefs: function () { return { difficulty: prefs.difficulty, stingers: !!prefs.stingers }; }
  };
  window.__KHR = window.__KHF; // compatibility alias

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
