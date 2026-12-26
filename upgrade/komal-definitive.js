/* KOMAL HORROR 5.6 — Definitive Edition 2.2.0 offline layer (2026)
 * Standalone, dependency-free, rollback-safe add-on for the existing game:
 *   - Standard gamepad support with on-screen status and sensitivity control
 *   - Field Journal overlay with live run summary, Campaign Journey & Mastery and full controls
 *   - Offline save-vault with integrity checksum, automatic snapshots and restore
 *   - Portable checksum-validated full-profile backup export/import (saves, progress,
 *     endings, Game IDs, achievements and settings); reads legacy v1 save backups
 *   - Optional live FPS readout
 * It only adds UI/input helpers around window.__G; it never rewrites original game code.
 */
(function () {
  'use strict';
  if (window.__KHD && window.__KHD.version) return;

  var VERSION = '2.2.0';
  var PREF_KEY = 'komal-definitive-prefs-v1';
  var VAULT_KEY = 'komal-definitive-vault-v1';
  var VAULT_LIMIT = 3;
  var SENS_OPTIONS = [0.6, 0.8, 1, 1.2, 1.5, 2];
  var SAVE_PREFIX = 'aakhri-saans-save-';
  var EXACT_PROFILE_KEYS = {
    'aakhri-saans-ids': true,
    'aakhri-saans-opts-1': true,
    'komal-definitive-prefs-v1': true,
    'komal-upgrade-prefs-v1': true,
    'komal-apex-prefs-v1': true,
    'komal-tactical-prefs-v1': true,
    'komal-cinematic-prefs-v1': true,
    'komal-directors-prefs-v1': true,
    'komal-ascendant-prefs-v1': true,
    'komal-ultimate-prefs-v1': true,
    'komal-crown-prefs-v1': true,
    'komal-crown-slot-1': true,
    'komal-crown-slot-2': true,
    'komal-crown-slot-3': true
  };
  var PROFILE_KEY_LIMIT = 96;
  var PROFILE_SIZE_LIMIT = 1200000;

  var S = {
    open: false,
    refs: {},
    vault: null,
    lastVaultPoll: 0,
    fps: 0,
    frames: 0,
    fpsAcc: 0,
    lastPadText: '',
    lastPadPoll: 0,
    exportText: '',
    pad: {
      connected: false,
      name: '',
      id: '',
      prev: [],
      heldE: false,
      owned: {},
      hold: false
    },
    lifecycle: { backgrounds: 0, foregrounds: 0, lastBackgroundAt: 0, lastForegroundAt: 0 }
  };

  function loadPrefs() {
    var p = { gamepad: true, padSens: 1, fps: false };
    try {
      var raw = JSON.parse(localStorage.getItem(PREF_KEY) || '{}') || {};
      if (typeof raw.gamepad === 'boolean') p.gamepad = raw.gamepad;
      if (SENS_OPTIONS.indexOf(Number(raw.padSens)) >= 0) p.padSens = Number(raw.padSens);
      if (typeof raw.fps === 'boolean') p.fps = raw.fps;
    } catch (_) {}
    return p;
  }

  var prefs = loadPrefs();

  function savePrefs() {
    try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch (_) {}
  }

  function fnv(str) {
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16).padStart(8, '0');
  }

  function isPlainObject(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v);
  }

  function isSaveKey(k) {
    return typeof k === 'string' && k.indexOf(SAVE_PREFIX) === 0;
  }

  function isProfileKey(k) {
    if (typeof k !== 'string') return false;
    if (isSaveKey(k) || EXACT_PROFILE_KEYS[k]) return true;
    return /^aakhri-saans-(?:prog|endings)(?:-.+)?$/.test(k);
  }

  function validProfileValue(k, v) {
    if (typeof v !== 'string' || !v.length || v.length > 400000) return false;
    var obj;
    try { obj = JSON.parse(v); } catch (_) { return false; }
    if (k === 'aakhri-saans-ids') {
      return Array.isArray(obj) && obj.length <= 64;
    }
    return isPlainObject(obj);
  }

  function validSaveEntries(entries) {
    if (!isPlainObject(entries)) return false;
    var keys = Object.keys(entries);
    if (!keys.length) return false;
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var v = entries[k];
      if (!isSaveKey(k) || !validProfileValue(k, v)) return false;
    }
    return true;
  }

  function validProfileEntries(entries) {
    if (!isPlainObject(entries)) return false;
    var keys = Object.keys(entries);
    if (!keys.length || keys.length > PROFILE_KEY_LIMIT) return false;
    var total = 0;
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var v = entries[k];
      if (!isProfileKey(k) || !validProfileValue(k, v)) return false;
      total += k.length + v.length;
      if (total > PROFILE_SIZE_LIMIT) return false;
    }
    return true;
  }

  function validEntry(e) {
    if (!e || typeof e.at !== 'number' || typeof e.sum !== 'string' || !validSaveEntries(e.entries)) return false;
    try {
      return fnv(JSON.stringify(e.entries)) === e.sum;
    } catch (_) {
      return false;
    }
  }

  function loadVault() {
    try {
      var raw = JSON.parse(localStorage.getItem(VAULT_KEY) || '[]');
      if (Array.isArray(raw)) return raw.filter(validEntry).slice(0, VAULT_LIMIT);
    } catch (_) {}
    return [];
  }

  function readSaveEntries() {
    var out = {};
    var any = false;
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf(SAVE_PREFIX) === 0) {
          out[k] = localStorage.getItem(k);
          any = true;
        }
      }
    } catch (_) {}
    return any && validSaveEntries(out) ? out : null;
  }

  function snapshotNow(force) {
    var entries = readSaveEntries();
    if (!entries) return false;
    var payload = JSON.stringify(entries);
    var sum = fnv(payload);
    if (!S.vault) S.vault = loadVault();
    var top = S.vault[0];
    if (top && top.sum === sum && !force) return true;
    S.vault.unshift({ at: Date.now(), sum: sum, entries: entries });
    S.vault = S.vault.slice(0, VAULT_LIMIT);
    try {
      localStorage.setItem(VAULT_KEY, JSON.stringify(S.vault));
    } catch (_) {
      return false;
    }
    renderVault();
    return true;
  }

  function restoreLatestVault() {
    if (!S.vault) S.vault = loadVault();
    while (S.vault.length && !validEntry(S.vault[0])) S.vault.shift();
    if (!S.vault.length) {
      try { localStorage.removeItem(VAULT_KEY); } catch (_) {}
      renderVault();
      return { ok: false, reason: 'empty' };
    }
    var top = S.vault[0];
    try {
      var remove = [];
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf(SAVE_PREFIX) === 0) remove.push(k);
      }
      for (var r = 0; r < remove.length; r++) localStorage.removeItem(remove[r]);
      var ks = Object.keys(top.entries);
      for (var n = 0; n < ks.length; n++) localStorage.setItem(ks[n], top.entries[ks[n]]);
    } catch (_) {
      return { ok: false, reason: 'storage' };
    }
    renderVault();
    return { ok: true, at: top.at, keys: Object.keys(top.entries).length };
  }

  function readProfileEntries() {
    var out = {};
    var any = false;
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!k || !isProfileKey(k)) continue;
        var v = localStorage.getItem(k);
        if (validProfileValue(k, v)) {
          out[k] = v;
          any = true;
        }
      }
    } catch (_) {}
    if (!any || !validProfileEntries(out)) return null;
    return out;
  }

  function countKeys(entries, saveOnly) {
    var n = 0;
    var ks = Object.keys(entries || {});
    for (var i = 0; i < ks.length; i++) {
      if (!saveOnly || isSaveKey(ks[i])) n++;
    }
    return n;
  }

  function exportableEntries() {
    var entries = readProfileEntries();
    if (entries) return entries;
    if (!S.vault) S.vault = loadVault();
    for (var i = 0; i < S.vault.length; i++) {
      if (validEntry(S.vault[i])) return S.vault[i].entries;
    }
    return null;
  }

  function buildBackup() {
    var entries = exportableEntries();
    if (!entries) return null;
    var saveKeys = countKeys(entries, true);
    var allKeys = Object.keys(entries).length;
    return {
      format: 'komal-save-vault',
      version: 2,
      exportedAt: Date.now(),
      keys: allKeys,
      saveKeys: saveKeys,
      profileKeys: allKeys - saveKeys,
      sum: fnv(JSON.stringify(entries)),
      entries: entries
    };
  }

  function exportBackup() {
    var backup = buildBackup();
    if (!backup) {
      S.exportText = '';
      return '';
    }
    S.exportText = JSON.stringify(backup);
    if (S.refs.backupText) S.refs.backupText.value = S.exportText;
    return S.exportText;
  }

  function parseBackup(raw) {
    if (typeof raw !== 'string') return { ok: false, reason: 'missing' };
    var text = raw.trim();
    if (!text) return { ok: false, reason: 'missing' };
    if (text.length > 1400000) return { ok: false, reason: 'size' };
    var obj;
    try { obj = JSON.parse(text); } catch (_) { return { ok: false, reason: 'json' }; }
    if (!isPlainObject(obj) || obj.format !== 'komal-save-vault' || (obj.version !== 1 && obj.version !== 2)) {
      return { ok: false, reason: 'format' };
    }
    if (obj.version === 1) {
      if (!validSaveEntries(obj.entries)) return { ok: false, reason: 'entries' };
    } else if (!validProfileEntries(obj.entries)) {
      return { ok: false, reason: 'entries' };
    }
    var payload = JSON.stringify(obj.entries);
    if (typeof obj.sum !== 'string' || fnv(payload) !== obj.sum) {
      return { ok: false, reason: 'checksum' };
    }
    var saveKeys = countKeys(obj.entries, true);
    return {
      ok: true,
      version: obj.version,
      entries: obj.entries,
      sum: obj.sum,
      keys: Object.keys(obj.entries).length,
      saveKeys: saveKeys,
      profileKeys: Object.keys(obj.entries).length - saveKeys
    };
  }

  function removeProfileKeys() {
    var remove = [];
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (k && isProfileKey(k)) remove.push(k);
    }
    for (var r = 0; r < remove.length; r++) localStorage.removeItem(remove[r]);
  }

  function writeEntries(entries) {
    var ks = Object.keys(entries);
    for (var n = 0; n < ks.length; n++) localStorage.setItem(ks[n], entries[ks[n]]);
  }

  function importBackup(raw) {
    var parsed = parseBackup(raw);
    if (!parsed.ok) return parsed;
    var previousSaves = readSaveEntries();
    var previousAll = readProfileEntries() || previousSaves;
    if (previousSaves) snapshotNow(true);
    try {
      removeProfileKeys();
      writeEntries(parsed.entries);
    } catch (_) {
      try {
        removeProfileKeys();
        if (previousAll) writeEntries(previousAll);
      } catch (_) {}
      return { ok: false, reason: 'storage' };
    }
    S.exportText = '';
    if (parsed.saveKeys > 0) snapshotNow(true);
    var cont = document.getElementById('bCont');
    if (cont && parsed.saveKeys > 0) cont.disabled = false;
    renderVault();
    renderJourney();
    return {
      ok: true,
      version: parsed.version,
      keys: parsed.keys,
      saveKeys: parsed.saveKeys,
      profileKeys: parsed.profileKeys,
      sum: parsed.sum
    };
  }

  function keyName(code) {
    if (code === 'Escape') return 'Escape';
    if (code === 'Tab') return 'Tab';
    if (code === 'Space') return ' ';
    if (code.length === 4 && code.indexOf('Key') === 0) return code.charAt(3).toLowerCase();
    return code;
  }

  function dispatchKey(type, code) {
    try {
      var ev = new KeyboardEvent(type, {
        code: code,
        key: keyName(code),
        bubbles: true,
        cancelable: true
      });
      window.dispatchEvent(ev);
    } catch (_) {}
  }

  function tapKey(code) {
    dispatchKey('keydown', code);
    setTimeout(function () { dispatchKey('keyup', code); }, 70);
  }

  function clearGameInput() {
    var g = window.__G;
    if (!g) return;
    if (g.keys) {
      for (var k in g.keys) {
        if (g.keys[k]) g.keys[k] = 0;
      }
    }
    if ('tRun' in g) g.tRun = 0;
    if ('tHold' in g) g.tHold = 0;
  }

  function releasePad() {
    if (S.pad.heldE) {
      S.pad.heldE = false;
      dispatchKey('keyup', 'KeyE');
    }
    var g = window.__G;
    if (g) {
      if (g.keys) {
        for (var k in S.pad.owned) {
          if (S.pad.owned[k]) g.keys[k] = 0;
        }
      }
      if (S.pad.hold) {
        g.tHold = 0;
        S.pad.hold = false;
      }
    }
    S.pad.owned = {};
    S.pad.hold = false;
  }

  function setPadKey(code, on) {
    var g = window.__G;
    if (!g || !g.keys) return;
    if (on) {
      g.keys[code] = 1;
      S.pad.owned[code] = true;
    } else if (S.pad.owned[code]) {
      g.keys[code] = 0;
      delete S.pad.owned[code];
    }
  }

  function pressed(buttons, i) {
    var b = buttons && buttons[i];
    return !!(b && (b.pressed || Number(b.value) > 0.5));
  }

  function analog(buttons, i) {
    var b = buttons && buttons[i];
    if (!b) return 0;
    var v = Number(b.value);
    if (!isFinite(v)) v = 0;
    if (b.pressed && v < 0.5) v = 1;
    return v;
  }

  function updatePrev(buttons) {
    var next = [];
    var len = Math.max(buttons ? buttons.length : 0, 16);
    for (var i = 0; i < len; i++) next[i] = pressed(buttons, i);
    S.pad.prev = next;
  }

  function edge(buttons, i) {
    return pressed(buttons, i) && !S.pad.prev[i];
  }

  function pollGamepad(dt, g) {
    if (!prefs.gamepad) {
      if (S.pad.connected || S.pad.hold || S.pad.heldE || Object.keys(S.pad.owned).length) releasePad();
      S.pad.connected = false;
      S.pad.name = '';
      S.pad.id = '';
      S.pad.prev = [];
      updatePadUI();
      return;
    }
    var pads = [];
    if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
      try {
        var raw = navigator.getGamepads() || [];
        for (var i = 0; i < raw.length; i++) {
          if (raw[i] && raw[i].connected) pads.push(raw[i]);
        }
      } catch (_) {}
    }
    var pad = pads[0] || null;
    if (!pad) {
      if (S.pad.connected || S.pad.hold || S.pad.heldE || Object.keys(S.pad.owned).length) releasePad();
      S.pad.connected = false;
      S.pad.name = '';
      S.pad.id = '';
      S.pad.prev = [];
      updatePadUI();
      return;
    }
    if (!S.pad.connected || S.pad.id !== pad.id) {
      S.pad.connected = true;
      S.pad.id = pad.id;
      S.pad.name = String(pad.id || 'Standard controller');
      S.pad.prev = [];
      updatePadUI();
    }

    var buttons = pad.buttons || [];
    var khx = window.__KHX;
    var khxOpen = false;
    try { khxOpen = !!(khx && khx.status && khx.status().panelOpen); } catch (_) {}

    if (S.open || khxOpen) {
      releasePad();
      if (edge(buttons, 1) || edge(buttons, 9) || edge(buttons, 0)) {
        if (S.open) closeOverlay();
        else if (khx && khx.closePanel) khx.closePanel();
      }
      updatePrev(buttons);
      return;
    }

    var mode = (g && g.mode) || '';
    if (mode !== 'play') {
      releasePad();
      if (edge(buttons, 1) || edge(buttons, 9)) {
        if (mode === 'pause') tapKey('Escape');
        else if (mode && ['menu', 'login', 'load', 'intro', 'cine', 'dead', 'end'].indexOf(mode) < 0) tapKey('Escape');
      } else if (edge(buttons, 0) && (mode === 'note' || mode === 'cctv' || mode === 'pad')) {
        tapKey('KeyE');
      }
      updatePrev(buttons);
      return;
    }

    if (!g) {
      updatePrev(buttons);
      return;
    }

    // Buttons
    if (edge(buttons, 1) || edge(buttons, 9)) tapKey('Escape'); // B / Start: pause
    if (edge(buttons, 2)) tapKey('KeyF'); // X: torch
    if (edge(buttons, 3)) tapKey('Tab'); // Y: inventory
    if (edge(buttons, 4)) tapKey('KeyH'); // LB: med
    if (edge(buttons, 5)) tapKey('KeyT'); // RB: stone
    if (edge(buttons, 8)) tapKey('KeyM'); // Back: map
    if (edge(buttons, 10)) tapKey('KeyC'); // L3: crouch

    var aDown = pressed(buttons, 0);
    if (aDown !== S.pad.heldE) {
      S.pad.heldE = aDown;
      dispatchKey(aDown ? 'keydown' : 'keyup', 'KeyE');
    }

    // Triggers: LT breath, RT sprint
    var lt = analog(buttons, 6) > 0.4;
    if (lt) {
      g.tHold = 1;
      S.pad.hold = true;
    } else if (S.pad.hold) {
      g.tHold = 0;
      S.pad.hold = false;
    }
    setPadKey('ShiftLeft', analog(buttons, 7) > 0.4);

    // Left stick movement
    var axes = pad.axes || [];
    var ax = Number(axes[0] || 0);
    var ay = Number(axes[1] || 0);
    var dz = 0.22;
    setPadKey('KeyD', ax > dz);
    setPadKey('KeyA', ax < -dz);
    setPadKey('KeyS', ay > dz);
    setPadKey('KeyW', ay < -dz);

    // Right stick look
    var lx = Number(axes[2] || 0);
    var ly = Number(axes[3] || 0);
    var ldz = 0.16;
    if (g.p && (Math.abs(lx) > ldz || Math.abs(ly) > ldz)) {
      var sx = Math.abs(lx) > ldz ? (lx - Math.sign(lx) * ldz) / (1 - ldz) : 0;
      var sy = Math.abs(ly) > ldz ? (ly - Math.sign(ly) * ldz) / (1 - ldz) : 0;
      var safeDt = Math.max(0, Math.min(dt, 0.05));
      g.p.yaw = Number(g.p.yaw || 0) - sx * safeDt * 2.6 * prefs.padSens;
      g.p.pitch = Math.max(-1.25, Math.min(1.25, Number(g.p.pitch || 0) - sy * safeDt * 1.9 * prefs.padSens));
    }
    updatePrev(buttons);
  }

  function updatePadUI() {
    var txt;
    if (!prefs.gamepad) txt = 'Controller support is off.';
    else if (S.pad.connected) txt = 'Connected: ' + S.pad.name;
    else txt = 'No controller detected — connect and press any button.';
    if (S.refs.padState && txt !== S.lastPadText) {
      S.refs.padState.textContent = txt;
      S.lastPadText = txt;
    }
  }

  function renderSummary() {
    var el = S.refs.summary;
    if (!el) return;
    var g = window.__G || null;
    var rows = [];
    if (!g) {
      rows = [['Status', 'Game is still loading']];
    } else {
      var p = g.p || {};
      var mission = Math.max(1, Math.min(6, Number(g.m) || 1));
      var day = Math.max(1, Math.min(5, Number(g.day) || 1));
      var docs = 0;
      if (g.notes && typeof g.notes.length === 'number') docs = g.notes.length;
      else if (g.notes && typeof g.notes === 'object') docs = Object.keys(g.notes).length;
      var bag = 0;
      try {
        var inv = g.inv || {};
        var ks = Object.keys(inv);
        for (var i = 0; i < ks.length; i++) {
          var v = inv[ks[i]];
          bag += typeof v === 'number' ? v : 1;
        }
      } catch (_) {}
      var batt = null;
      if (p.batt !== undefined && p.batt !== null) {
        var b = Number(p.batt);
        if (isFinite(b)) {
          if (b > 0 && b <= 1.01) b = b * 100;
          batt = Math.round(Math.max(0, Math.min(100, b)));
        }
      }
      var posture = (p.hide || p.hid || p.hidden) ? 'Hidden' : (p.crouch ? 'Crouched' : 'Standing');
      rows = [
        ['Mission', mission + ' / 6'],
        ['Day', day + ' / 5'],
        ['Mode', String(g.mode || '—')],
        ['Documents', String(docs)],
        ['Bag items', String(bag)],
        ['Posture', posture],
        ['Torch battery', batt === null ? '—' : batt + '%'],
        ['Controller', S.pad.connected ? S.pad.name : (prefs.gamepad ? 'Not connected' : 'Disabled')],
        ['Last save', g.saved ? 'Saved' : 'Not yet']
      ];
    }
    el.innerHTML = '';
    for (var r = 0; r < rows.length; r++) {
      var d = document.createElement('div');
      d.className = 'khd-stat';
      var bEl = document.createElement('b');
      bEl.textContent = rows[r][0];
      var sEl = document.createElement('span');
      sEl.textContent = rows[r][1];
      d.appendChild(bEl);
      d.appendChild(sEl);
      el.appendChild(d);
    }
  }

  function countOf(v) {
    if (!v) return 0;
    if (Array.isArray(v)) return v.length;
    if (typeof v === 'object') return Object.keys(v).length;
    return 0;
  }

  function readProgress() {
    var g = window.__G || null;
    if (!g) return null;
    try {
      if (typeof g.PG === 'function') {
        var pg = g.PG();
        if (pg && typeof pg === 'object') return pg;
      }
    } catch (_) {}
    return null;
  }

  function humanize(value) {
    return String(value || '').replace(/[_-]+/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); });
  }

  function formatPlayTime(seconds) {
    var n = Number(seconds);
    if (!isFinite(n) || n < 0) return '—';
    n = Math.floor(n);
    var h = Math.floor(n / 3600), m = Math.floor((n % 3600) / 60), s = n % 60;
    return (h ? h + 'h ' : '') + (h || m ? m + 'm ' : '') + s + 's';
  }

  function journeyData() {
    var g = window.__G || null;
    var current = g ? Math.max(1, Math.min(6, Number(g.m) || 1)) : 1;
    var day = g ? Math.max(1, Math.min(5, Number(g.day) || 1)) : 1;
    var pg = readProgress() || {};
    var mis = isPlainObject(pg.mis) ? pg.mis : {};
    var endings = isPlainObject(pg.ends) ? Object.keys(pg.ends).filter(function (k) { return !!pg.ends[k]; }) : [];
    if (!endings.length && Array.isArray(pg.ends)) endings = pg.ends.filter(Boolean);
    var ach = isPlainObject(pg.ach) ? pg.ach : {};
    var unlockedAch = Object.keys(ach).filter(function (k) { return !!ach[k]; });
    var best = null;
    if (typeof pg.best === 'number' && isFinite(pg.best)) best = pg.best;
    else if (isPlainObject(pg.best)) {
      var bks = Object.keys(pg.best);
      for (var i = 0; i < bks.length; i++) {
        var bn = Number(pg.best[bks[i]]);
        if (isFinite(bn) && bn > 0 && (best === null || bn < best)) best = bn;
      }
    }
    var missions = [];
    var recordedCount = 0;
    for (var n = 1; n <= 6; n++) {
      var recorded = !!mis[n] || !!mis[String(n)];
      if (recorded) recordedCount++;
      var state = recorded ? 'Recorded' : (n === current ? 'Current' : (n < current ? 'Earlier' : 'Locked'));
      if (n === current) state = recorded ? 'Current · Recorded' : 'Current';
      missions.push({ n: n, state: state, recorded: recorded, active: n === current });
    }
    if (!g) recordedCount = 0;
    var percent = Math.max(0, Math.min(100, Math.round((recordedCount / 6) * 100)));
    return {
      loaded: !!g,
      mission: current,
      day: day,
      mode: g ? String(g.mode || '—') : 'Loading',
      missions: missions,
      recordedMissions: recordedCount,
      percent: percent,
      endings: endings.map(humanize),
      endingCount: endings.length,
      achievements: unlockedAch.length,
      puzzles: countOf(pg.puz),
      rooms: countOf(pg.rooms),
      photos: Array.isArray(pg.photos) ? pg.photos.length : countOf(pg.photos),
      caught: Number(pg.caught) || 0,
      playTime: formatPlayTime(pg.time),
      bestTime: best === null ? '—' : formatPlayTime(best)
    };
  }

  function renderJourney() {
    var el = S.refs.journey;
    if (!el) return;
    var j = journeyData();
    var rows = [
      ['Current mission', j.mission + ' / 6'],
      ['Day', j.day + ' / 5'],
      ['Missions recorded', j.recordedMissions + ' / 6 (' + j.percent + '%)'],
      ['Endings discovered', j.endingCount + ' / 3' + (j.endings.length ? ' · ' + j.endings.join(', ') : '')],
      ['Achievements', String(j.achievements)],
      ['Puzzles solved', String(j.puzzles)],
      ['Rooms explored', String(j.rooms)],
      ['Photo clues', j.photos + ' / 6'],
      ['Times caught', String(j.caught)],
      ['Play time', j.playTime],
      ['Best escape', j.bestTime],
      ['Mode', j.mode]
    ];
    el.innerHTML = '';
    for (var r = 0; r < rows.length; r++) {
      var d = document.createElement('div');
      d.className = 'khd-stat';
      var bEl = document.createElement('b');
      bEl.textContent = rows[r][0];
      var sEl = document.createElement('span');
      sEl.textContent = rows[r][1];
      d.appendChild(bEl);
      d.appendChild(sEl);
      el.appendChild(d);
    }
    if (S.refs.journeyBar) S.refs.journeyBar.style.width = j.percent + '%';
    if (S.refs.journeyBarWrap) S.refs.journeyBarWrap.setAttribute('aria-valuenow', String(j.percent));
    var box = S.refs.missions;
    if (box) {
      box.innerHTML = '';
      for (var m = 0; m < j.missions.length; m++) {
        var item = j.missions[m];
        var chip = document.createElement('div');
        chip.className = 'khd-mission' + (item.active ? ' active' : '') + (item.recorded ? ' recorded' : '');
        chip.setAttribute('data-mission', String(item.n));
        chip.setAttribute('data-state', item.state);
        var num = document.createElement('b');
        num.textContent = 'Mission ' + item.n;
        var st = document.createElement('span');
        st.textContent = item.state;
        chip.appendChild(num);
        chip.appendChild(st);
        box.appendChild(chip);
      }
    }
  }

  function setMessage(text) {
    if (S.refs.msg) S.refs.msg.textContent = text || '';
  }

  function renderVault() {
    if (!S.refs.vaultState) return;
    if (!S.vault) S.vault = loadVault();
    var restoreBtn = S.refs.vaultRestore;
    var exportBtn = S.refs.vaultExport;
    var hasExportable = !!exportableEntries();
    if (exportBtn) exportBtn.disabled = !hasExportable;
    if (!S.vault.length) {
      S.refs.vaultState.textContent = 'No save snapshot yet — start or save a game once.';
      if (restoreBtn) restoreBtn.disabled = true;
      return;
    }
    var top = S.vault[0];
    var ok = validEntry(top);
    var when = '';
    try { when = new Date(top.at).toLocaleString(); } catch (_) { when = String(top.at); }
    S.refs.vaultState.textContent = 'Vault: ' + S.vault.length + ' snapshot(s) · latest ' + when +
      ' · integrity ' + (ok ? 'OK' : 'MISMATCH') + ' · keys ' + Object.keys(top.entries || {}).length;
    if (restoreBtn) restoreBtn.disabled = !ok;
  }

  function syncPrefsUI() {
    if (S.refs.prefPad) S.refs.prefPad.checked = !!prefs.gamepad;
    if (S.refs.prefSens) S.refs.prefSens.value = String(prefs.padSens);
    if (S.refs.prefFps) S.refs.prefFps.checked = !!prefs.fps;
    try {
      Object.keys(prefs).forEach(function (k) {
        if (S.refs['pref_' + k]) S.refs['pref_' + k].checked = !!prefs[k];
      });
    } catch (_) {}
  }

  function setPref(k, v) {
    if (k === 'gamepad' || k === 'fps') {
      prefs[k] = !!v;
    } else if (k === 'padSens') {
      var n = Number(v);
      if (SENS_OPTIONS.indexOf(n) < 0) return false;
      prefs.padSens = n;
    } else {
      return false;
    }
    if (!prefs.gamepad) {
      releasePad();
      S.pad.connected = false;
      S.pad.name = '';
      S.pad.prev = [];
    }
    savePrefs();
    syncPrefsUI();
    updatePadUI();
    return true;
  }

  function launcher(kind, text) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'khd-btn';
    b.textContent = text;
    return b;
  }

  function injectStyle() {
    if (document.getElementById('khd-style')) return;
    var st = document.createElement('style');
    st.id = 'khd-style';
    st.textContent = `
#khdLauncher{position:fixed;right:14px;bottom:calc(14px + env(safe-area-inset-bottom, 0px));z-index:10020;display:none;min-height:42px;padding:10px 16px;border:1px solid #9b6a45;border-radius:999px;background:linear-gradient(180deg,#3a1a16,#1b0c0c);color:#ffe6bd;font:700 13px/1.2 system-ui,sans-serif;letter-spacing:.4px;box-shadow:0 4px 18px rgba(0,0,0,.55);cursor:pointer}
#khdLauncher:active{transform:scale(.97)}
#khdOverlay{position:fixed;inset:0;z-index:10075;display:flex;align-items:center;justify-content:center;padding:18px;background:rgba(3,1,1,.84);opacity:0;visibility:hidden;pointer-events:none;transition:opacity .18s ease;box-sizing:border-box}
#khdOverlay.on{opacity:1;visibility:visible;pointer-events:auto}
#khdOverlay .khd-panel{width:min(780px,96vw);max-height:90vh;overflow:auto;box-sizing:border-box;padding:20px 22px;border:1px solid #8b6242;border-radius:16px;background:linear-gradient(180deg,#1c0d0c,#100807);color:#f4e5cc;font:14px/1.45 system-ui,sans-serif;box-shadow:0 18px 60px rgba(0,0,0,.75);-webkit-overflow-scrolling:touch}
#khdOverlay h2{margin:0 0 2px;font-size:22px;color:#ffd9a3;letter-spacing:.3px}
#khdOverlay .khd-sub{margin:0 0 14px;color:#bda58a;font-size:12px}
#khdOverlay .khd-sec{margin:12px 0;padding:12px 14px;border:1px solid rgba(170,120,80,.35);border-radius:12px;background:rgba(255,225,180,.035)}
#khdOverlay h3{margin:0 0 8px;font-size:14px;color:#ffbf78;text-transform:uppercase;letter-spacing:.8px}
#khdOverlay .khd-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:8px}
#khdOverlay .khd-stat{display:flex;flex-direction:column;padding:8px 10px;border-radius:8px;background:rgba(0,0,0,.28);border:1px solid rgba(255,220,170,.08)}
#khdOverlay .khd-stat b{font-size:10px;letter-spacing:.6px;text-transform:uppercase;color:#b69b7d;font-weight:700}
#khdOverlay .khd-stat span{margin-top:2px;color:#fff0d6;font-weight:700;overflow-wrap:anywhere}
#khdOverlay .khd-bar{height:8px;margin:0 0 10px;border-radius:999px;background:rgba(0,0,0,.4);overflow:hidden;border:1px solid rgba(255,210,150,.12)}
#khdOverlay .khd-bar i{display:block;height:100%;width:0;border-radius:999px;background:linear-gradient(90deg,#b5522d,#e39a52);transition:width .25s ease}
#khdOverlay .khd-missions{display:grid;grid-template-columns:repeat(auto-fit,minmax(112px,1fr));gap:7px;margin-top:10px}
#khdOverlay .khd-mission{display:flex;flex-direction:column;gap:2px;padding:7px 9px;border-radius:8px;border:1px solid rgba(255,220,170,.12);background:rgba(0,0,0,.25)}
#khdOverlay .khd-mission b{font-size:12px;color:#ffe6c7}
#khdOverlay .khd-mission span{font-size:10px;color:#ac9278;text-transform:uppercase;letter-spacing:.4px}
#khdOverlay .khd-mission.active{border-color:#c97b45;background:rgba(180,85,40,.18)}
#khdOverlay .khd-mission.active span{color:#ffbd7c}
#khdOverlay .khd-mission.recorded span{color:#93c59a}
#khdOverlay .khd-row{display:flex;align-items:center;justify-content:space-between;gap:14px;padding:6px 0;border-top:1px solid rgba(255,255,255,.05)}
#khdOverlay .khd-row:first-of-type{border-top:0}
#khdOverlay .khd-row span{display:flex;flex-direction:column;min-width:0}
#khdOverlay .khd-row b{font-size:13px;color:#ffe9c9}
#khdOverlay .khd-row small{font-size:11px;color:#ad9278}
#khdOverlay input[type=checkbox]{width:18px;height:18px;accent-color:#d68b45;flex:0 0 auto}
#khdOverlay select{min-height:34px;padding:3px 8px;border-radius:8px;border:1px solid #75543b;background:#1a0d0b;color:#ffe8c8;font:inherit}
#khdOverlay .khd-status{margin:8px 0 0;padding:7px 9px;border-radius:8px;background:rgba(0,0,0,.3);color:#d9c3a4;font-size:12px;overflow-wrap:anywhere}
#khdOverlay kbd{display:inline-block;min-width:18px;padding:1px 5px;margin:0 1px;border:1px solid #6f543f;border-bottom-width:2px;border-radius:4px;background:#2a1813;color:#ffe7c2;font:11px/1.4 ui-monospace,monospace;text-align:center}
#khdOverlay .khd-keys{display:grid;grid-template-columns:92px 1fr;gap:5px 10px;font-size:12px;color:#dcc8ab}
#khdOverlay .khd-keys b{color:#ffd9aa}
#khdOverlay .khd-tools{display:flex;flex-wrap:wrap;gap:8px;margin-top:9px}
#khdOverlay .khd-btn{min-height:36px;padding:7px 12px;border:1px solid #8f6847;border-radius:9px;background:#2a1512;color:#ffe5bf;font:700 12px/1.2 system-ui,sans-serif;cursor:pointer}
#khdOverlay .khd-btn:disabled{opacity:.45;cursor:not-allowed}
#khdOverlay .khd-btn:active{transform:scale(.98)}
#khdOverlay .khd-msg{min-height:18px;margin:8px 0 0;color:#ffc27c;font-size:12px}
#khdOverlay .khd-backup{display:block;width:100%;min-height:74px;margin-top:9px;padding:8px 10px;box-sizing:border-box;border:1px solid #75543b;border-radius:8px;background:#120907;color:#f2ddbf;font:11px/1.4 ui-monospace,monospace;resize:vertical;overflow-wrap:anywhere}
#khdOverlay .khd-backup:focus{outline:2px solid #d68b45;outline-offset:1px}
#khdOverlay .khd-foot{display:flex;justify-content:flex-end;margin-top:12px}
#khdFpsChip{position:fixed;left:10px;top:10px;z-index:10010;display:none;padding:4px 8px;border-radius:7px;background:rgba(0,0,0,.55);border:1px solid rgba(255,180,110,.35);color:#ffd9a8;font:700 11px/1.2 ui-monospace,monospace}
@media (max-width:520px){#khdOverlay{padding:8px}#khdOverlay .khd-panel{padding:14px 12px}#khdOverlay .khd-keys{grid-template-columns:76px 1fr}}
`;
    document.head.appendChild(st);
  }

  function buildOverlay() {
    var overlay = document.createElement('div');
    overlay.id = 'khdOverlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Komal Horror Field Journal and Controller');
    overlay.setAttribute('aria-hidden', 'true');
    overlay.innerHTML = `
<div class="khd-panel">
  <h2>KOMAL HORROR 5.6 — Field Journal</h2>
  <p class="khd-sub">Definitive Edition 2.2 · offline controls, controller support, full-profile backup, campaign journey &amp; live run summary</p>
  <div class="khd-sec">
    <h3>Live Run</h3>
    <div id="khdSummary" class="khd-grid"></div>
  </div>
  <div class="khd-sec">
    <h3>Campaign Journey &amp; Mastery</h3>
    <div id="khdJourneyBarWrap" class="khd-bar" role="progressbar" aria-label="Campaign missions recorded" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i id="khdJourneyBar"></i></div>
    <div id="khdJourney" class="khd-grid"></div>
    <div id="khdMissions" class="khd-missions"></div>
  </div>
  <div class="khd-sec">
    <h3>Controller &amp; Settings</h3>
    <label class="khd-row"><span><b>Standard gamepad / controller</b><small>USB or Bluetooth controller; uses standard gamepad mapping</small></span><input type="checkbox" id="khdPrefPad" aria-label="Enable gamepad support"></label>
    <label class="khd-row"><span><b>Controller look speed</b><small>Right-stick camera sensitivity</small></span>
      <select id="khdPrefSens" aria-label="Controller look speed">
        <option value="0.6">Precise (0.6×)</option><option value="0.8">Steady (0.8×)</option><option value="1">Normal (1×)</option><option value="1.2">Fast (1.2×)</option><option value="1.5">Quick (1.5×)</option><option value="2">Snappy (2×)</option>
      </select>
    </label>
    <label class="khd-row"><span><b>Performance readout</b><small>Show live FPS while playing</small></span><input type="checkbox" id="khdPrefFps" aria-label="Show FPS while playing"></label>
    <p id="khdPadState" class="khd-status">Checking controller…</p>
  </div>
  <div class="khd-sec">
    <h3>Field Journal — Controls</h3>
    <div class="khd-keys">
      <b>Keyboard</b><span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> move · <kbd>Shift</kbd> run · <kbd>C</kbd> crouch · <kbd>E</kbd> interact / hide · <kbd>F</kbd> torch · <kbd>H</kbd> med · <kbd>T</kbd> stone · <kbd>Tab</kbd> bag · <kbd>M</kbd> map · <kbd>Esc</kbd> pause</span>
      <b>Touch</b><span>Left stick moves · drag the view to look · on-screen buttons for interact, run, crouch, torch, breath, med, stone, bag and map.</span>
      <b>Controller</b><span>Left stick move · Right stick look · <kbd>A</kbd> interact/hide · <kbd>B</kbd>/<kbd>Start</kbd> pause · <kbd>X</kbd> torch · <kbd>Y</kbd> bag · <kbd>LB</kbd> med · <kbd>RB</kbd> stone · <kbd>LT</kbd> hold breath · <kbd>RT</kbd> run · <kbd>Back</kbd> map · <kbd>L3</kbd> crouch</span>
    </div>
  </div>
  <div class="khd-sec">
    <h3>Offline Save Vault</h3>
    <p id="khdVaultState" class="khd-status">Checking save vault…</p>
    <div class="khd-tools">
      <button type="button" class="khd-btn" id="khdVaultNow">Snapshot Save</button>
      <button type="button" class="khd-btn" id="khdVaultRestore" disabled>Restore Latest Vault</button>
      <button type="button" class="khd-btn" id="khdVaultExport">Export Backup</button>
      <button type="button" class="khd-btn" id="khdVaultImport">Import Backup</button>
    </div>
    <textarea id="khdBackupText" class="khd-backup" spellcheck="false" autocomplete="off" aria-label="Portable save backup code" placeholder="Export creates a checksum-protected backup code here with saves, progress, endings, Game IDs and settings. Paste a backup code here and press Import Backup to restore it offline."></textarea>
    <p id="khdMsg" class="khd-msg" role="status" aria-live="polite"></p>
  </div>
  <div class="khd-foot"><button type="button" class="khd-btn" id="khdClose">Close Journal</button></div>
</div>`;
    document.body.appendChild(overlay);
    return overlay;
  }

  function bindUI() {
    var refs = S.refs;
    refs.close.onclick = closeOverlay;
    refs.vaultNow.onclick = function () {
      var ok = snapshotNow(true);
      setMessage(ok ? 'Save snapshot stored in the offline vault.' : 'No valid save found yet — start or save a game first.');
      renderVault();
    };
    refs.vaultRestore.onclick = function () {
      var res = restoreLatestVault();
      setMessage(res.ok ? 'Backup restored. Use Continue to load that save.' : 'No valid vault snapshot is available.');
      renderVault();
    };
    refs.vaultExport.onclick = function () {
      var text = exportBackup();
      if (!text) {
        setMessage('No valid save or profile data to export yet — start or save a game first.');
        return;
      }
      try {
        refs.backupText.focus();
        refs.backupText.select();
      } catch (_) {}
      var info = parseBackup(text);
      setMessage('Backup code ready (' + text.length + ' chars · ' + (info.saveKeys || 0) + ' save + ' + (info.profileKeys || 0) + ' profile keys · checksum protected). Copy and store it safely.');
      renderVault();
    };
    refs.vaultImport.onclick = function () {
      var raw = refs.backupText ? refs.backupText.value : '';
      var res = importBackup(raw);
      if (res.ok) {
        refs.backupText.value = '';
        setMessage('Backup imported (' + res.saveKeys + ' save key(s), ' + res.profileKeys + ' profile key(s), checksum OK). Use Continue to load the restored save.');
      } else {
        setMessage('Import rejected (' + res.reason + '). Existing saves and profile data were not changed.');
      }
      renderVault();
      renderJourney();
    };
    refs.prefPad.onchange = function () { setPref('gamepad', !!refs.prefPad.checked); };
    refs.prefSens.onchange = function () { setPref('padSens', Number(refs.prefSens.value)); };
    refs.prefFps.onchange = function () { setPref('fps', !!refs.prefFps.checked); };
    refs.overlay.addEventListener('pointerdown', function (e) {
      if (e.target === refs.overlay) closeOverlay();
    });
  }

  function prepareBackground() {
    var g = window.__G;
    var modeBefore = g ? g.mode : '';
    var saved = false;
    var pausedNow = false;
    if (S.open) closeOverlay();
    if (g && !g.fin && (modeBefore === 'play' || modeBefore === 'pause')) {
      var saveBtn = document.getElementById('pSave');
      if (saveBtn && typeof saveBtn.click === 'function') {
        try {
          saveBtn.click();
          saved = true;
        } catch (_) {}
      }
    }
    var snapped = snapshotNow(true);
    releasePad();
    clearGameInput();
    if (g && g.mode === 'play' && !g.fin) {
      tapKey('Escape');
      pausedNow = true;
    }
    S.lifecycle.lastBackgroundAt = Date.now();
    S.lifecycle.backgrounds++;
    return { saved: saved, snapshot: snapped, paused: pausedNow, modeBefore: modeBefore, modeAfter: g ? g.mode : '' };
  }

  function onForeground() {
    S.lifecycle.lastForegroundAt = Date.now();
    S.lifecycle.foregrounds++;
    releasePad();
    clearGameInput();
    if (S.vault) snapshotNow(false);
    renderVault();
    updatePadUI();
    return { mode: window.__G ? window.__G.mode : '', backgrounds: S.lifecycle.backgrounds, foregrounds: S.lifecycle.foregrounds };
  }

  function openOverlay() {
    if (S.open) return;
    var g = window.__G;
    if (g && g.mode === 'play') tapKey('Escape');
    releasePad();
    clearGameInput();
    S.open = true;
    if (S.refs.overlay) {
      S.refs.overlay.classList.add('on');
      S.refs.overlay.setAttribute('aria-hidden', 'false');
    }
    syncPrefsUI();
    renderSummary();
    renderJourney();
    renderVault();
    updatePadUI();
    setMessage('');
    renderLauncher();
    setTimeout(function () {
      if (S.refs.close && S.refs.close.focus) {
        try { S.refs.close.focus({ preventScroll: true }); } catch (_) {}
      }
    }, 30);
  }

  function closeOverlay() {
    if (!S.open) return;
    S.open = false;
    releasePad();
    if (S.refs.overlay) {
      S.refs.overlay.classList.remove('on');
      S.refs.overlay.setAttribute('aria-hidden', 'true');
    }
    setMessage('');
    renderLauncher();
  }

  function onKeyCapture(e) {
    if (!S.open) return;
    var code = e && e.code;
    if (code === 'Escape' || code === 'Back' || code === 'GoBack' || e.keyCode === 27 || e.keyCode === 4) {
      e.preventDefault();
      e.stopImmediatePropagation();
      closeOverlay();
      return;
    }
    e.stopImmediatePropagation();
  }

  function onKeyUpCapture(e) {
    if (!S.open) return;
    e.stopImmediatePropagation();
  }

  function hookBack() {
    var original = window.__komalKey;
    if (!original || original.__khd) return;
    var wrapped = function (ev) {
      if (S.open) {
        var code = ev && ev.code;
        var keyCode = ev && ev.keyCode;
        if (code === 'Escape' || code === 'Back' || code === 'GoBack' || code === '4' || keyCode === 27 || keyCode === 4) {
          closeOverlay();
          return;
        }
      }
      return original.apply(this, arguments);
    };
    wrapped.__khd = true;
    window.__komalKey = wrapped;
  }

  function renderLauncher() {
    var g = window.__G;
    if (!S.refs.launcher) return;
    var khx = window.__KHX;
    var khxOpen = false;
    try { khxOpen = !!(khx && khx.status && khx.status().panelOpen); } catch (_) {}
    var show = !!(g && (g.mode === 'menu' || g.mode === 'pause') && !S.open && !khxOpen);
    S.refs.launcher.style.display = show ? 'block' : 'none';
  }

  function updateFpsChip() {
    var chip = S.refs.fpsChip;
    if (!chip) return;
    var g = window.__G;
    var khx = window.__KHX;
    var khxOpen = false;
    try { khxOpen = !!(khx && khx.status && khx.status().panelOpen); } catch (_) {}
    var show = !!(prefs.fps && g && g.mode === 'play' && !S.open && !khxOpen);
    chip.style.display = show ? 'block' : 'none';
    if (show) chip.textContent = (S.fps ? S.fps : '—') + ' FPS';
  }

  function tick() {
    var g = window.__G;
    hookBack();
    renderLauncher();
    updatePadUI();
    updateFpsChip();
    if (S.open) {
      renderSummary();
      renderJourney();
    }
    var now = Date.now();
    if (now - S.lastVaultPoll > 1000) {
      S.lastVaultPoll = now;
      if (!S.vault) S.vault = loadVault();
      snapshotNow(false);
      renderVault();
    }
  }

  // Poll controllers independently of the render loop so button release edges
  // and stick look remain reliable even if a software WebGL frame is slow.
  function pollGamepadTick() {
    var now = (typeof performance !== 'undefined' && performance.now)
      ? performance.now()
      : Date.now();
    var dt = S.lastPadPoll ? (now - S.lastPadPoll) / 1000 : 0.03;
    S.lastPadPoll = now;
    if (!isFinite(dt) || dt < 0) dt = 0;
    if (dt > 0.25) dt = 0.25;
    pollGamepad(dt, window.__G);
  }

  function frameLoop(now) {
    window.requestAnimationFrame(frameLoop);
    var dt = (now - (frameLoop.last || now)) / 1000;
    frameLoop.last = now;
    if (!isFinite(dt) || dt < 0) dt = 0;
    var g = window.__G;
    var khx = window.__KHX;
    var khxOpen = false;
    try { khxOpen = !!(khx && khx.status && khx.status().panelOpen); } catch (_) {}
    if (prefs.fps && g && g.mode === 'play' && !S.open && !khxOpen) {
      S.frames++;
      S.fpsAcc += dt;
      if (S.fpsAcc >= 0.25) {
        S.fps = Math.max(1, Math.round(S.frames / S.fpsAcc));
        S.frames = 0;
        S.fpsAcc = 0;
        updateFpsChip();
      }
    } else {
      S.frames = 0;
      S.fpsAcc = 0;
    }
  }

  function boot() {
    if (document.getElementById('khdOverlay')) return;
    injectStyle();

    var launcherBtn = document.createElement('button');
    launcherBtn.id = 'khdLauncher';
    launcherBtn.type = 'button';
    launcherBtn.textContent = 'Field Journal';
    launcherBtn.setAttribute('aria-label', 'Open Field Journal and controller settings');
    launcherBtn.onclick = openOverlay;
    document.body.appendChild(launcherBtn);

    var fpsChip = document.createElement('div');
    fpsChip.id = 'khdFpsChip';
    fpsChip.setAttribute('aria-live', 'off');
    document.body.appendChild(fpsChip);

    var overlay = buildOverlay();
    var q = function (id) { return document.getElementById(id); };
    S.refs = {
      launcher: launcherBtn,
      overlay: overlay,
      summary: q('khdSummary'),
      journey: q('khdJourney'),
      journeyBar: q('khdJourneyBar'),
      journeyBarWrap: q('khdJourneyBarWrap'),
      missions: q('khdMissions'),
      prefPad: q('khdPrefPad'),
      prefSens: q('khdPrefSens'),
      prefFps: q('khdPrefFps'),
      padState: q('khdPadState'),
      vaultState: q('khdVaultState'),
      vaultNow: q('khdVaultNow'),
      vaultRestore: q('khdVaultRestore'),
      vaultExport: q('khdVaultExport'),
      vaultImport: q('khdVaultImport'),
      backupText: q('khdBackupText'),
      msg: q('khdMsg'),
      close: q('khdClose'),
      fpsChip: fpsChip
    };
    bindUI();
    window.addEventListener('keydown', onKeyCapture, true);
    window.addEventListener('keyup', onKeyUpCapture, true);
    S.vault = loadVault();
    syncPrefsUI();
    renderVault();
    updatePadUI();
    hookBack();
    setInterval(tick, 250);
    setInterval(pollGamepadTick, 30);
    window.requestAnimationFrame(frameLoop);
  }

  window.__KHD = {
    version: VERSION,
    status: function () {
      var top = S.vault && S.vault[0];
      return {
        open: S.open,
        prefs: { gamepad: prefs.gamepad, padSens: prefs.padSens, fps: prefs.fps },
        gamepad: {
          connected: !!S.pad.connected,
          name: S.pad.name,
          activeKeys: Object.keys(S.pad.owned).filter(function (k) { return !!S.pad.owned[k]; })
        },
        vault: {
          count: S.vault ? S.vault.length : 0,
          valid: !!(top && validEntry(top)),
          sum: top ? top.sum : null,
          keys: top ? Object.keys(top.entries || {}).length : 0
        },
        fps: S.fps,
        backup: { ready: !!S.exportText, length: S.exportText ? S.exportText.length : 0, version: 2, profileScope: true },
        journey: journeyData(),
        lifecycle: {
          backgrounds: S.lifecycle.backgrounds,
          foregrounds: S.lifecycle.foregrounds,
          lastBackgroundAt: S.lifecycle.lastBackgroundAt,
          lastForegroundAt: S.lifecycle.lastForegroundAt
        }
      };
    },
    setPref: setPref,
    openOverlay: openOverlay,
    closeOverlay: closeOverlay,
    snapshotNow: snapshotNow,
    restoreLatestVault: restoreLatestVault,
    exportBackup: exportBackup,
    parseBackup: parseBackup,
    importBackup: importBackup,
    journey: journeyData,
    prepareBackground: prepareBackground,
    onForeground: onForeground
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
