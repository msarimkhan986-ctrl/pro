/*
 * KOMAL HORROR 5.6 — Definitive Edition 2.3.0 "Apex" add-on layer.
 *
 * Offline-only accessibility and live coaching UI layered on top of the
 * untouched original game, Atmosphere+ (__KHX) and Definitive 2.2 (__KHD).
 *
 *   - Readability: text size Normal / Large / XL (live px scaling of HUD
 *     subtitles, tutorial and big titles), high-contrast text, reduced UI motion.
 *   - Field Coach: optional, non-blocking in-game coaching card with rotating
 *     contextual tips; touches no gameplay logic or original files.
 *   - Settings persist locally and are included in Definitive full-profile
 *     backups (key: komal-apex-prefs-v1).
 *
 * Public API (window.__KHA):
 *   version, open(), close(), status(), setPrefs(patch), nextTip(), resetPrefs()
 */
(function () {
  'use strict';
  if (window.__KHA && window.__KHA.version) return;

  var VERSION = '2.3.0';
  var PREF_KEY = 'komal-apex-prefs-v1';
  var DEFAULTS = {
    textScale: 'normal',      // normal | large | xl
    highContrast: false,
    reduceMotion: false,
    coach: true,
    coachDismissed: false,
    tipIndex: 0
  };
  var TEXT_SCALES = { normal: 1, large: 1.2, xl: 1.4 };
  var COACH_TIPS = [
    'Move slowly and listen: sound reveals doors, clues and Komal before you see them.',
    'Sprinting makes noise. Walk or crouch when Komal is searching nearby.',
    'Read every objective prompt and inspect rooms for keys, switches and clues before moving on.',
    'Your progress auto-saves. Open the Field Journal for campaign progress, options and backups.'
  ];

  var P = readPrefs();
  var S = { open: false, baseFonts: {}, domReady: false, lastTip: '' };

  function $(id) { return document.getElementById(id); }
  function hasOwn(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

  function copyPrefs(src) {
    var out = {};
    for (var k in DEFAULTS) {
      if (hasOwn(DEFAULTS, k)) out[k] = src && hasOwn(src, k) ? src[k] : DEFAULTS[k];
    }
    return out;
  }

  function sanitizePrefs(src) {
    var out = copyPrefs(src);
    if (!hasOwn(TEXT_SCALES, out.textScale)) out.textScale = 'normal';
    var bools = ['highContrast', 'reduceMotion', 'coach', 'coachDismissed'];
    for (var i = 0; i < bools.length; i++) out[bools[i]] = !!out[bools[i]];
    out.tipIndex = Math.abs(Number(out.tipIndex) || 0) % COACH_TIPS.length;
    return out;
  }

  function readPrefs() {
    var raw = null;
    try { raw = window.localStorage.getItem(PREF_KEY); } catch (e) {}
    if (!raw) return sanitizePrefs(DEFAULTS);
    try {
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return sanitizePrefs(DEFAULTS);
      return sanitizePrefs(parsed);
    } catch (e) {
      return sanitizePrefs(DEFAULTS);
    }
  }

  function savePrefs() {
    try { window.localStorage.setItem(PREF_KEY, JSON.stringify(P)); } catch (e) {}
  }

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function injectStyle() {
    if ($('khaStyle')) return;
    var css = [
      '#khaBtn{position:fixed;right:14px;bottom:calc(66px + env(safe-area-inset-bottom,0px));z-index:10019;display:none;min-height:42px;padding:10px 16px;border:1px solid #6fa89b;border-radius:999px;background:linear-gradient(180deg,#12312f,#0a1a19);color:#d9fff4;font:700 13px/1.2 system-ui,sans-serif;letter-spacing:.3px;box-shadow:0 4px 18px rgba(0,0,0,.55);cursor:pointer}',
      '#khaBtn:hover,#khaBtn:focus-visible{outline:2px solid #9ff3dd;outline-offset:2px}',
      '#khaCoach{position:fixed;right:12px;top:50%;transform:translateY(-50%);width:min(300px,42vw);z-index:10015;display:none;padding:10px 12px;border:1px solid rgba(111,168,155,.55);border-radius:12px;background:rgba(7,18,17,.9);color:#e6fff8;font:500 13px/1.45 system-ui,sans-serif;box-shadow:0 6px 22px rgba(0,0,0,.5);pointer-events:none}',
      '#khaCoach .kha-coach-head{display:flex;align-items:center;gap:6px;margin-bottom:5px;color:#9ff3dd;font-weight:800;font-size:11px;letter-spacing:.6px;text-transform:uppercase}',
      '#khaCoach .kha-coach-actions{display:flex;gap:6px;margin-top:8px;pointer-events:auto}',
      '#khaCoach button,#khaPanel button{min-height:34px;padding:7px 11px;border:1px solid #4f8f82;border-radius:8px;background:#12312f;color:#e6fff8;font:700 12px/1.2 system-ui,sans-serif;cursor:pointer}',
      '#khaCoach button:focus-visible,#khaPanel button:focus-visible,#khaPanel select:focus-visible,#khaPanel input:focus-visible{outline:2px solid #9ff3dd;outline-offset:2px}',
      '#khaPanel{position:fixed;inset:0;z-index:100050;display:none;align-items:center;justify-content:center;padding:12px;background:rgba(2,5,6,.78);font:500 15px/1.5 system-ui,sans-serif}',
      '#khaPanel.on{display:flex}',
      '#khaPanel .kha-card{width:min(720px,94vw);max-height:90vh;overflow:auto;padding:18px 20px;border:1px solid #4f8f82;border-radius:16px;background:linear-gradient(180deg,#0d2324,#081313);color:#e6fff8;box-shadow:0 18px 60px rgba(0,0,0,.65)}',
      '#khaPanel h2{margin:0 0 4px;font-size:22px;line-height:1.15;color:#d9fff4}',
      '#khaPanel h3{margin:0 0 8px;font-size:14px;letter-spacing:.5px;text-transform:uppercase;color:#9ff3dd}',
      '#khaPanel p{margin:0 0 12px;color:#b9d9d2;font-size:13px}',
      '#khaPanel .kha-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:8px}',
      '#khaPanel section{margin:12px 0;padding:12px;border:1px solid rgba(111,168,155,.3);border-radius:12px;background:rgba(18,49,47,.35)}',
      '#khaPanel label{display:flex;align-items:center;justify-content:space-between;gap:12px;margin:8px 0;font-size:14px}',
      '#khaPanel select{min-height:38px;padding:6px 10px;border:1px solid #4f8f82;border-radius:8px;background:#0a1a19;color:#e6fff8;font:600 14px system-ui,sans-serif}',
      '#khaPanel input[type=checkbox]{width:22px;height:22px;accent-color:#6fa89b;cursor:pointer}',
      '#khaPanel .kha-preview{margin-top:8px;padding:10px;border-left:3px solid #6fa89b;border-radius:6px;background:rgba(0,0,0,.3);color:#d9fff4;font-size:13px;line-height:1.45}',
      '#khaPanel .kha-meta{font-size:12px;color:#a9cbc4;display:flex;flex-wrap:wrap;gap:6px 16px}',
      '#khaPanel .kha-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}',
      '@media (max-width:700px){#khaCoach{right:8px;top:72px;transform:none;width:min(220px,58vw);font-size:12px;padding:8px 9px}#khaCoach .kha-coach-actions{gap:4px}#khaCoach button{padding:6px 8px;font-size:11px}#khaBtn{bottom:calc(64px + env(safe-area-inset-bottom,0px));min-height:40px;padding:9px 13px;font-size:12px}}',
      'body.kha-hc #sub,body.kha-hc #tut,body.kha-hc #big,body.kha-hc #hud,body.kha-hc #hud *{color:#fff !important;text-shadow:0 2px 0 #000,0 0 3px #000 !important}',
      'body.kha-hc #sub,body.kha-hc #tut,body.kha-hc #big{background:rgba(0,0,0,.86) !important;border-color:#fff !important}',
      'body.kha-hc #khaCoach,body.kha-hc #khaPanel .kha-card{background:#000 !important;color:#fff !important;border-color:#fff !important}',
      'body.kha-hc #khaPanel{padding:0}',
      'body.kha-reduce-motion *,body.kha-reduce-motion *::before,body.kha-reduce-motion *::after{animation-duration:.0001s !important;animation-iteration-count:1 !important;transition-duration:.0001s !important;scroll-behavior:auto !important}'
    ].join('\n');
    var style = el('style');
    style.id = 'khaStyle';
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);
  }

  function ensureDom() {
    if (S.domReady && $('khaPanel')) return;
    injectStyle();

    if (!$('khaBtn')) {
      var btn = el('button', '', 'Comfort & Coach');
      btn.id = 'khaBtn';
      btn.type = 'button';
      btn.setAttribute('aria-label', 'Open Comfort and Coach accessibility settings');
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        openPanel();
      });
      document.body.appendChild(btn);
    }

    if (!$('khaCoach')) {
      var coach = el('div');
      coach.id = 'khaCoach';
      coach.setAttribute('role', 'note');
      coach.setAttribute('aria-live', 'polite');
      var head = el('div', 'kha-coach-head');
      head.appendChild(el('span', '', 'Field Coach'));
      var actions = el('div', 'kha-coach-actions');
      var next = el('button', '', 'Next tip');
      next.id = 'khaCoachNext';
      next.type = 'button';
      next.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); nextTip(); });
      var off = el('button', '', 'Hide');
      off.id = 'khaCoachOff';
      off.type = 'button';
      off.addEventListener('click', function (e) {
        e.preventDefault(); e.stopPropagation();
        setPrefs({ coach: false, coachDismissed: true });
      });
      actions.appendChild(next);
      actions.appendChild(off);
      coach.appendChild(head);
      var coachText = el('div', '');
      coachText.id = 'khaCoachText';
      coachText.textContent = COACH_TIPS[P.tipIndex % COACH_TIPS.length];
      coach.appendChild(coachText);
      coach.appendChild(actions);
      document.body.appendChild(coach);
    }

    if (!$('khaPanel')) {
      var panel = el('div');
      panel.id = 'khaPanel';
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
      panel.setAttribute('aria-label', 'Comfort and Coach settings');
      var card = el('div', 'kha-card');
      var header = el('div', 'kha-head');
      header.appendChild(el('h2', '', 'Comfort & Coach'));
      var closeBtn = el('button', '', 'Close');
      closeBtn.id = 'khaClose';
      closeBtn.type = 'button';
      closeBtn.addEventListener('click', function (e) { e.preventDefault(); closePanel(); });
      header.appendChild(closeBtn);
      card.appendChild(header);
      card.appendChild(el('p', '', 'Optional offline readability and live coaching. Settings save on this device and never change the original game files.'));

      var secRead = el('section');
      secRead.appendChild(el('h3', '', 'Readability'));
      var lScale = el('label');
      lScale.appendChild(el('span', '', 'Text size'));
      var sel = el('select');
      sel.id = 'khaTextScale';
      sel.setAttribute('aria-label', 'Text size');
      var opts = [['normal', 'Normal'], ['large', 'Large'], ['xl', 'Extra large']];
      for (var i = 0; i < opts.length; i++) {
        var o = el('option', '', opts[i][1]);
        o.value = opts[i][0];
        sel.appendChild(o);
      }
      sel.addEventListener('change', function () { setPrefs({ textScale: sel.value }); });
      lScale.appendChild(sel);
      secRead.appendChild(lScale);

      var lHC = el('label');
      lHC.appendChild(el('span', '', 'High-contrast text'));
      var hc = el('input');
      hc.id = 'khaHC';
      hc.type = 'checkbox';
      hc.addEventListener('change', function () { setPrefs({ highContrast: hc.checked }); });
      lHC.appendChild(hc);
      secRead.appendChild(lHC);

      var lRM = el('label');
      lRM.appendChild(el('span', '', 'Reduce UI motion'));
      var rm = el('input');
      rm.id = 'khaRM';
      rm.type = 'checkbox';
      rm.addEventListener('change', function () { setPrefs({ reduceMotion: rm.checked }); });
      lRM.appendChild(rm);
      secRead.appendChild(lRM);
      card.appendChild(secRead);

      var secCoach = el('section');
      secCoach.appendChild(el('h3', '', 'Field Coach'));
      var lCoach = el('label');
      lCoach.appendChild(el('span', '', 'Show live in-game coach'));
      var ct = el('input');
      ct.id = 'khaCoachToggle';
      ct.type = 'checkbox';
      ct.addEventListener('change', function () { setPrefs({ coach: ct.checked, coachDismissed: false }); });
      lCoach.appendChild(ct);
      secCoach.appendChild(lCoach);
      var preview = el('div', 'kha-preview');
      preview.id = 'khaPreview';
      secCoach.appendChild(preview);
      var pActions = el('div', 'kha-actions');
      var tipBtn = el('button', '', 'Next tip');
      tipBtn.id = 'khaTipNext';
      tipBtn.type = 'button';
      tipBtn.addEventListener('click', function (e) { e.preventDefault(); nextTip(); });
      pActions.appendChild(tipBtn);
      var resetBtn = el('button', '', 'Reset defaults');
      resetBtn.id = 'khaReset';
      resetBtn.type = 'button';
      resetBtn.addEventListener('click', function (e) { e.preventDefault(); resetPrefs(); });
      pActions.appendChild(resetBtn);
      secCoach.appendChild(pActions);
      card.appendChild(secCoach);

      var meta = el('section', 'kha-meta');
      var metaStatus = el('div');
      metaStatus.id = 'khaMetaStatus';
      meta.appendChild(metaStatus);
      card.appendChild(meta);

      panel.appendChild(card);
      document.body.appendChild(panel);
    }

    S.domReady = true;
  }

  function otherOverlayOpen() {
    try {
      var khd = window.__KHD;
      if (khd && typeof khd.status === 'function') {
        var ks = khd.status();
        if (ks && ks.open) return true;
      }
    } catch (e1) {}
    try {
      var khx = window.__KHX;
      if (khx && typeof khx.status === 'function') {
        var xs = khx.status();
        if (xs && (xs.panelOpen || xs.open || xs.modalOpen)) return true;
      }
    } catch (e2) {}
    var ids = ['khdOverlay', 'khxPanel', 'khxModal'];
    for (var i = 0; i < ids.length; i++) {
      var node = $(ids[i]);
      if (!node) continue;
      var cs = window.getComputedStyle ? window.getComputedStyle(node) : null;
      if (cs && cs.display !== 'none' && cs.visibility !== 'hidden' && node.getClientRects && node.getClientRects().length > 0) return true;
    }
    return false;
  }

  function applyClasses() {
    if (!document.body) return;
    document.body.classList.toggle('kha-hc', !!P.highContrast);
    document.body.classList.toggle('kha-reduce-motion', !!P.reduceMotion);
    for (var i = 0; i < 3; i++) {
      var cls = ['kha-text-normal', 'kha-text-large', 'kha-text-xl'][i];
      document.body.classList.remove(cls);
    }
    document.body.classList.add('kha-text-' + P.textScale);
  }

  function applyTextScale() {
    var ids = ['sub', 'tut', 'big'];
    var factor = TEXT_SCALES[P.textScale] || 1;
    for (var i = 0; i < ids.length; i++) {
      var node = $(ids[i]);
      if (!node) continue;
      if (!S.baseFonts[ids[i]]) {
        var fs = parseFloat(window.getComputedStyle(node).fontSize);
        if (fs > 0) S.baseFonts[ids[i]] = fs;
      }
      if (factor === 1) {
        node.style.removeProperty('font-size');
      } else if (S.baseFonts[ids[i]]) {
        node.style.setProperty('font-size', (S.baseFonts[ids[i]] * factor).toFixed(1) + 'px', 'important');
      }
    }
  }

  function applyAll() {
    applyClasses();
    applyTextScale();
  }

  function coachText() {
    var tip = COACH_TIPS[Math.abs(Number(P.tipIndex) || 0) % COACH_TIPS.length];
    var prefix = '';
    try {
      var g = window.__G;
      if (g && g.mode === 'play' && g.p) {
        var hp = Number(g.p.hp);
        var maxHp = Number(g.p.maxHp || g.p.hpMax || 100);
        if (isFinite(hp) && isFinite(maxHp) && maxHp > 0 && hp / maxHp < 0.35) {
          prefix = 'Health is low — retreat and break line of sight. ';
        } else if (g.p.crouch) {
          prefix = 'Crouched: quieter but slower. ';
        }
      }
    } catch (e) {}
    return prefix + tip;
  }

  function updateCoach() {
    var text = coachText();
    S.lastTip = text;
    var box = $('khaCoachText');
    if (box && box.textContent !== text) box.textContent = text;
    var pre = $('khaPreview');
    if (pre) pre.textContent = text;
  }

  function renderPanel() {
    var sel = $('khaTextScale');
    if (sel) sel.value = P.textScale;
    var hc = $('khaHC');
    if (hc) hc.checked = !!P.highContrast;
    var rm = $('khaRM');
    if (rm) rm.checked = !!P.reduceMotion;
    var ct = $('khaCoachToggle');
    if (ct) ct.checked = !!P.coach;
    updateCoach();
    var meta = $('khaMetaStatus');
    if (meta) {
      var g = window.__G;
      var mode = g && g.mode ? g.mode : 'loading';
      var sub = $('sub');
      var px = sub ? parseFloat(window.getComputedStyle(sub).fontSize) : 0;
      meta.textContent = 'Version ' + VERSION + ' • Offline • Mode: ' + mode + ' • Subtitle size: ' + (px ? px.toFixed(0) + 'px' : 'n/a') + ' • Prefs: ' + PREF_KEY;
    }
  }

  function openPanel() {
    ensureDom();
    applyAll();
    S.open = true;
    renderPanel();
    var panel = $('khaPanel');
    if (panel) {
      panel.classList.add('on');
      panel.removeAttribute('aria-hidden');
    }
    var btn = $('khaBtn');
    if (btn) btn.style.display = 'none';
    var coach = $('khaCoach');
    if (coach) coach.style.display = 'none';
    return status();
  }

  function closePanel() {
    S.open = false;
    var panel = $('khaPanel');
    if (panel) panel.classList.remove('on');
    return status();
  }

  function setPrefs(patch) {
    if (!patch || typeof patch !== 'object') return status();
    for (var k in patch) {
      if (!hasOwn(patch, k) || !hasOwn(DEFAULTS, k)) continue;
      P[k] = patch[k];
    }
    P = sanitizePrefs(P);
    if (patch.coach === true) P.coachDismissed = false;
    if (patch.coachDismissed === true) P.coach = false;
    savePrefs();
    ensureDom();
    applyAll();
    renderPanel();
    tick();
    return status();
  }

  function resetPrefs() {
    P = sanitizePrefs(DEFAULTS);
    savePrefs();
    ensureDom();
    applyAll();
    renderPanel();
    tick();
    return status();
  }

  function nextTip() {
    P.tipIndex = (Math.abs(Number(P.tipIndex) || 0) + 1) % COACH_TIPS.length;
    savePrefs();
    updateCoach();
    renderPanel();
    return S.lastTip;
  }

  function status() {
    var applied = { textScale: P.textScale };
    try {
      var sub = $('sub');
      applied.subFontPx = sub ? parseFloat(window.getComputedStyle(sub).fontSize) : null;
      applied.highContrast = !!(document.body && document.body.classList.contains('kha-hc'));
      applied.reduceMotion = !!(document.body && document.body.classList.contains('kha-reduce-motion'));
      var tut = $('tut');
      applied.tutFontPx = tut ? parseFloat(window.getComputedStyle(tut).fontSize) : null;
    } catch (e) {}
    var coachBox = $('khaCoach');
    var coachVisible = !!(coachBox && coachBox.style.display === 'block');
    return {
      version: VERSION,
      open: S.open,
      prefKey: PREF_KEY,
      prefs: copyPrefs(P),
      applied: applied,
      coach: { visible: coachVisible, text: coachVisible ? (($('khaCoachText') && $('khaCoachText').textContent) || '') : S.lastTip },
      tipCount: COACH_TIPS.length
    };
  }

  function tick() {
    if (!window.__G) return;
    ensureDom();
    var g = window.__G;
    var overlay = otherOverlayOpen();
    if (S.open && overlay) closePanel();

    var btn = $('khaBtn');
    if (btn) {
      var menuLike = g.mode === 'menu' || g.mode === 'pause';
      btn.style.display = (menuLike && !S.open && !overlay) ? 'block' : 'none';
    }

    var coach = $('khaCoach');
    if (coach) {
      var showCoach = g.mode === 'play' && !!P.coach && !P.coachDismissed && !S.open && !overlay;
      coach.style.display = showCoach ? 'block' : 'none';
      if (showCoach) updateCoach();
    }
    if (S.open) renderPanel();
  }

  function onKeyCapture(e) {
    if (!S.open) return;
    var code = e && e.code;
    if (code === 'Escape' || code === 'Back' || code === 'GoBack' || e.keyCode === 27 || e.keyCode === 4) {
      e.preventDefault();
      e.stopImmediatePropagation();
      closePanel();
      return;
    }
    e.stopImmediatePropagation();
  }
  function onKeyUpCapture(e) {
    if (S.open) e.stopImmediatePropagation();
  }

  window.addEventListener('keydown', onKeyCapture, true);
  window.addEventListener('keyup', onKeyUpCapture, true);

  window.__KHA = {
    version: VERSION,
    open: openPanel,
    openPanel: openPanel,
    close: closePanel,
    closePanel: closePanel,
    status: status,
    setPrefs: setPrefs,
    nextTip: nextTip,
    resetPrefs: resetPrefs,
    tips: COACH_TIPS.slice()
  };

  function init() {
    ensureDom();
    applyAll();
    updateCoach();
    tick();
    window.setInterval(tick, 250);
  }

  if (document.body) init();
  else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else window.setTimeout(init, 0);
})();
