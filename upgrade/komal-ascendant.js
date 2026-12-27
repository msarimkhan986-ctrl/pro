/*
 * KOMAL HORROR 5.6 — Definitive Edition 2.7.0 "Ascendant" offline layer.
 *
 * Purely additive and rollback-safe. Layered above Atmosphere+ (__KHX),
 * Definitive 2.2 (__KHD), Apex 2.3 (__KHA), Tactical 2.4 (__KHT),
 * Cinematic 2.5 (__KHC) and Director's Cut 2.6.1 (__KHL). The original game is
 * never rewritten and all previous layers keep working independently.
 *
 * Features (all optional, stored in komal-ascendant-prefs-v1):
 *  - Frame-budget telemetry: rolling FPS, P95 frame time and 1% low FPS
 *  - Automatic resolution governor: transparently scales renderer pixel ratio
 *    (1.00 / 0.84 / 0.68) when sustained low frame rate is detected and
 *    restores the full ratio when the frame budget recovers
 *  - Emergency Performance Mode: one-switch 0.68x scale floor for weak devices
 *  - Cinematic Film Grain: offline procedural grain overlay with reduced-motion
 *    support, blending with the existing colour grade without touching saves
 *  - Accessible Performance Lab dialog with live telemetry and focus restore
 *
 * Public API: window.__KHP
 */
(function () {
  'use strict';

  var VERSION = '2.7.0';
  if (window.__KHP && window.__KHP.version) return;

  var PREF_KEY = 'komal-ascendant-prefs-v1';
  var DEFAULTS = { governor: false, perfMode: false, grain: true };
  var LEVEL_SCALE = [1, 0.92, 0.84];
  var PERF_MODE_SCALE = 0.78;
  var SAMPLE_MAX = 180;
  var S = {
    g: null, ticks: 0, errors: 0, lastErr: '',
    panelOpen: false, lastFocus: null, startedAt: 0,
    renderer: null, wrapped: false, origSet: null, origGet: null,
    virtualRatio: 0, level: 0, downs: 0, ups: 0,
    frames: 0, fps: 0, p95: 0, low1: 0, samples: [],
    windowStart: 0, windowFrames: 0, lowWindows: 0, highWindows: 0,
    lastFrame: 0, lastAdapt: 0, grainData: false, refs: {}
  };

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function round(v, n) { var p = Math.pow(10, n || 0); return Math.round(v * p) / p; }
  function $(id) { return document.getElementById(id); }
  function escapeHtml(text) {
    return String(text == null ? '' : text)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function loadPrefs() {
    var p = Object.assign({}, DEFAULTS);
    try {
      var raw = JSON.parse(localStorage.getItem(PREF_KEY) || '{}') || {};
      Object.keys(DEFAULTS).forEach(function (k) {
        if (typeof DEFAULTS[k] === 'boolean' && typeof raw[k] === 'boolean') p[k] = raw[k];
      });
    } catch (_) {}
    return p;
  }
  var prefs = loadPrefs();
  function savePrefs() {
    try { localStorage.setItem(PREF_KEY, JSON.stringify(prefs)); } catch (_) {}
  }

  var CSS = [
    '#khpGrain{position:fixed;inset:-48px;z-index:6;pointer-events:none;opacity:0;transition:opacity .35s;background-repeat:repeat;',
    '  mix-blend-mode:overlay;will-change:transform}',
    '#khpGrain.on{opacity:.035;animation:khpGrainShift 1.15s steps(6) infinite}',
    '@keyframes khpGrainShift{0%{transform:translate3d(0,0,0)}18%{transform:translate3d(-17px,11px,0)}34%{transform:translate3d(13px,-19px,0)}',
    '  52%{transform:translate3d(-11px,-9px,0)}70%{transform:translate3d(19px,14px,0)}86%{transform:translate3d(-7px,17px,0)}100%{transform:translate3d(0,0,0)}}',
    'body.khp-grain-off #khpGrain,body.khp-panel-open #khpGrain{opacity:0!important;animation:none!important}',
    'body.kha-reduce-motion #khpGrain.on,body.khp-reduce-motion #khpGrain.on{animation:none!important}',
    '@media(prefers-reduced-motion:reduce){#khpGrain.on{animation:none!important}}',
    '#khpPanel{position:fixed;inset:0;z-index:47;display:none;align-items:center;justify-content:center;padding:14px;',
    '  background:rgba(5,3,2,.82);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}',
    '#khpPanel.on{display:flex}',
    '#khpPanel .kpanel{width:min(660px,calc(100vw - 26px));max-height:calc(100vh - 28px);overflow:auto;',
    '  background:linear-gradient(155deg,rgba(24,24,18,.985),rgba(7,8,7,.985));border:1px solid rgba(190,210,150,.28);border-radius:12px;',
    '  padding:clamp(18px,3vw,30px);color:#eae2cd;box-shadow:0 24px 80px #000,inset 0 1px 0 rgba(225,235,190,.09)}',
    '#khpPanel h2{margin:0;font-family:"Big Shoulders Display",Georgia,serif;font-size:clamp(28px,5vw,42px);font-weight:500;',
    '  letter-spacing:.06em;color:#dce7b8}',
    '#khpPanel .ksub{color:#a8ad91;font-size:12px;line-height:1.55;margin:8px 0 16px;letter-spacing:.03em}',
    '#khpPanel .krow{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:11px 0;border-top:1px solid rgba(200,220,160,.12)}',
    '#khpPanel .krow b{font-size:14px;letter-spacing:.04em;display:block;color:#edf1d7}',
    '#khpPanel .krow small{display:block;color:#989d84;font-size:11px;line-height:1.4;margin-top:3px}',
    '#khpPanel input[type=checkbox]{appearance:none;-webkit-appearance:none;width:42px;height:23px;border-radius:999px;background:#262b20;',
    '  border:1px solid rgba(205,225,160,.26);position:relative;cursor:pointer;transition:background .2s;flex:0 0 auto}',
    '#khpPanel input[type=checkbox]:after{content:"";position:absolute;top:2px;left:2px;width:17px;height:17px;border-radius:50%;background:#7e856a;transition:transform .2s,background .2s}',
    '#khpPanel input[type=checkbox]:checked{background:#4d6427;border-color:#b7d078}',
    '#khpPanel input[type=checkbox]:checked:after{transform:translateX(19px);background:#efffd0}',
    '#khpPanel button.kbtn{background:#14160f;color:#e6e9cc;border:1px solid rgba(200,220,150,.32);border-radius:6px;padding:8px 12px;font:inherit;font-size:13px;cursor:pointer}',
    '#khpPanel button.kbtn:focus-visible,#khpPanel input[type=checkbox]:focus-visible{outline:2px solid #d6f08f;outline-offset:3px}',
    '@media(prefers-reduced-motion:reduce){#khpPanel input[type=checkbox],#khpPanel input[type=checkbox]:after{transition:none!important}}',
    '#khpPanel .kactions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:10px;margin-top:18px;padding-top:14px;border-top:1px solid rgba(200,220,160,.14)}',
    '#khpPanel button.kclose{background:linear-gradient(180deg,#51602e,#273017);border-color:#9ab45f;color:#f6ffe2;padding:10px 24px;letter-spacing:.08em;text-transform:uppercase}',
    '#khpPanel .kstatus{margin-top:10px;color:#939980;font-size:11px;line-height:1.45}',
    '#khpReadout{margin-top:12px;padding:12px 14px;border-radius:8px;background:rgba(3,4,3,.6);border:1px solid rgba(200,220,160,.16);',
    '  font-size:11px;line-height:1.7;color:#cfd4bb;white-space:normal}',
    '#khpReadout b{color:#dce7b8}',
    '#khpBtn:after,#khpPBtn:after{content:"◆";margin-left:8px;color:#b7d078;font-size:11px}',
    '@media(max-height:380px){#khpPanel .ksub{display:none}#khpPanel .krow{padding:8px 0}#khpPanel .kpanel{padding:14px 20px}#khpPanel h2{font-size:26px}}'
  ].join('\n');

  function addStyle() {
    if ($('khpStyle')) return;
    var st = document.createElement('style');
    st.id = 'khpStyle';
    st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);
  }

  function panelMarkup() {
    return [
      '<div class="kpanel" role="dialog" aria-modal="true" aria-labelledby="khpTitle">',
      '<h2 id="khpTitle">Ascendant — Performance Lab</h2>',
      '<p class="ksub">Offline adaptive resolution governor, emergency performance mode and cinematic film grain. Every option is reversible; your Game ID, saves and original settings stay untouched.</p>',
      '<div class="krow"><span><b>Automatic Performance Governor</b><small>Lowers renderer resolution when sustained low frame rate is detected and restores it after recovery</small></span><input id="khpOptGovernor" type="checkbox" aria-label="Automatic Performance Governor"></div>',
      '<div class="krow"><span><b>Emergency Performance Mode</b><small>Forces a 0.78x resolution floor and pauses cosmetic grain for weak devices</small></span><input id="khpOptPerf" type="checkbox" aria-label="Emergency Performance Mode"></div>',
      '<div class="krow"><span><b>Cinematic Film Grain</b><small>Offline procedural grain texture blended with the existing colour grade</small></span><input id="khpOptGrain" type="checkbox" aria-label="Cinematic Film Grain"></div>',
      '<div id="khpReadout">Loading live performance telemetry…</div>',
      '<div class="kactions"><button id="khpReset" class="kbtn" type="button">Reset defaults</button><button id="khpClose" class="kbtn kclose" type="button">Close</button></div>',
      '<p class="kstatus" id="khpStatus">Offline Ascendant layer v' + VERSION + ' · no network required</p>',
      '</div>'
    ].join('');
  }

  function focusableInPanel(el) {
    if (!el) return [];
    return Array.prototype.filter.call(
      el.querySelectorAll('button,input,[tabindex]:not([tabindex="-1"])'),
      function (n) { return !n.disabled && n.offsetParent !== null; }
    );
  }

  function installGrain() {
    if ($('khpGrain')) return;
    var el = document.createElement('div');
    el.id = 'khpGrain';
    el.setAttribute('aria-hidden', 'true');
    document.body.appendChild(el);
    try {
      var c = document.createElement('canvas');
      c.width = 128; c.height = 128;
      var ctx = c.getContext('2d');
      if (ctx) {
        var img = ctx.createImageData(128, 128), d = img.data;
        var seed = 0x9e3779b9 >>> 0;
        function rnd() {
          seed ^= seed << 13; seed >>>= 0;
          seed ^= seed >>> 17;
          seed ^= seed << 5; seed >>>= 0;
          return seed / 4294967296;
        }
        for (var i = 0; i < d.length; i += 4) {
          var v = Math.floor(108 + rnd() * 40);
          d[i] = v; d[i + 1] = v; d[i + 2] = v; d[i + 3] = 255;
        }
        ctx.putImageData(img, 0, 0);
        el.style.backgroundImage = 'url(' + c.toDataURL('image/png') + ')';
        el.style.backgroundSize = '180px 180px';
        S.grainData = true;
      }
    } catch (e) { noteError(e); }
    S.refs.grain = el;
  }

  function installUI() {
    if ($('khpPanel')) return;
    addStyle();
    installGrain();

    var panel = document.createElement('div');
    panel.id = 'khpPanel';
    panel.setAttribute('aria-hidden', 'true');
    panel.innerHTML = panelMarkup();
    document.body.appendChild(panel);

    function addEntry(parent, beforeSel, fallbackSel, id, label) {
      if (!parent || $(id)) return;
      var b = document.createElement('button');
      b.id = id;
      b.type = 'button';
      b.className = 'kbtn';
      b.textContent = label;
      b.setAttribute('aria-label', 'Open Ascendant performance and visual settings');
      b.addEventListener('click', openPanel);
      var ref = parent.querySelector(beforeSel) || parent.querySelector(fallbackSel);
      parent.insertBefore(b, ref || null);
    }
    addEntry(document.querySelector('#menu .list'), '#khlBtn', '#bCred', 'khpBtn', 'Ascendant');
    addEntry(document.querySelector('#pause .list'), '#khlPBtn', '#pSave', 'khpPBtn', 'Ascendant');

    S.refs = {
      panel: panel,
      optGovernor: $('khpOptGovernor'),
      optPerf: $('khpOptPerf'),
      optGrain: $('khpOptGrain'),
      readout: $('khpReadout'),
      reset: $('khpReset'),
      close: $('khpClose'),
      grain: $('khpGrain')
    };
    var r = S.refs;
    function sync() {
      if (r.optGovernor) r.optGovernor.checked = !!prefs.governor;
      if (r.optPerf) r.optPerf.checked = !!prefs.perfMode;
      if (r.optGrain) r.optGrain.checked = !!prefs.grain;
      savePrefs();
      applyFlags();
      applyLevel();
      updateGrain(S.g || window.__G);
      updateReadout();
    }
    S.sync = sync;
    if (r.optGovernor) r.optGovernor.onchange = function () {
      prefs.governor = r.optGovernor.checked;
      if (!prefs.governor) resetAdaptation(false);
      sync();
    };
    if (r.optPerf) r.optPerf.onchange = function () {
      prefs.perfMode = r.optPerf.checked;
      resetAdaptation(true);
      sync();
    };
    if (r.optGrain) r.optGrain.onchange = function () {
      prefs.grain = r.optGrain.checked;
      sync();
    };
    if (r.reset) r.reset.onclick = resetPrefs;
    if (r.close) r.close.onclick = closePanel;
    panel.addEventListener('click', function (ev) { if (ev.target === panel) closePanel(); });
    document.addEventListener('keydown', function (ev) {
      if (!S.panelOpen) return;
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
        var next = at < 0 ? (ev.shiftKey ? list.length - 1 : 0)
          : (at + (ev.shiftKey ? -1 : 1) + list.length) % list.length;
        ev.preventDefault();
        ev.stopPropagation();
        try { list[next].focus(); } catch (_) {}
      }
    }, true);
    S.g = window.__G || null;
    sync();
  }

  function applyFlags() {
    var b = document.body;
    if (!b) return;
    b.classList.toggle('khp-grain-off', !prefs.grain);
    b.classList.toggle('khp-panel-open', !!S.panelOpen);
    b.classList.toggle('khp-perf-mode', !!prefs.perfMode);
  }

  function scaleNow() {
    if (prefs.perfMode) return PERF_MODE_SCALE;
    return LEVEL_SCALE[clamp(S.level, 0, LEVEL_SCALE.length - 1)] || 1;
  }

  function noteError(e) {
    S.errors++;
    S.lastErr = String(e && e.message || e).slice(0, 240);
  }

  function attachRenderer() {
    var g = window.__G || S.g;
    if (!g || !g.renderer) return false;
    S.g = g;
    if (S.renderer === g.renderer && S.wrapped) return true;
    var r = g.renderer;
    try {
      var origGet = r.getPixelRatio, origSet = r.setPixelRatio;
      if (typeof origGet !== 'function' || typeof origSet !== 'function') return false;
      S.renderer = r;
      S.origGet = origGet;
      S.origSet = origSet;
      S.virtualRatio = Number(origGet.call(r)) || 1;
      r.getPixelRatio = function () {
        var v = Number(S.virtualRatio);
        return (isFinite(v) && v > 0) ? v : (Number(origGet.call(r)) || 1);
      };
      r.setPixelRatio = function (v) {
        var n = Number(v);
        if (isFinite(n) && n > 0) S.virtualRatio = n;
        var base = (isFinite(n) && n > 0) ? n : (Number(S.virtualRatio) || 1);
        try { return origSet.call(r, base * scaleNow()); } catch (e) { noteError(e); return undefined; }
      };
      S.wrapped = true;
      applyLevel();
      return true;
    } catch (e) { noteError(e); return false; }
  }

  function applyLevel() {
    if (!S.wrapped || !S.renderer || !S.origSet) return false;
    var base = Number(S.virtualRatio) || 1;
    try {
      S.origSet.call(S.renderer, base * scaleNow());
      return true;
    } catch (e) { noteError(e); return false; }
  }

  function resetAdaptation(alsoZeroLevel) {
    S.lowWindows = 0;
    S.highWindows = 0;
    if (alsoZeroLevel) S.level = 0;
  }

  function updateGrain(g) {
    var el = S.refs.grain || $('khpGrain');
    if (!el) return;
    var on = !!(prefs.grain && !prefs.perfMode && g && g.mode === 'play' && !S.panelOpen);
    el.classList.toggle('on', on);
  }

  function adapt(now) {
    var g = S.g || window.__G;
    if (!g || (g.mode !== 'play' && g.mode !== 'cctv') || document.hidden || S.panelOpen) return;
    if (!prefs.governor || prefs.perfMode) { S.lowWindows = 0; S.highWindows = 0; return; }
    var fps = S.fps;
    if (!(fps > 0)) return;
    if (fps < 22 && S.level < LEVEL_SCALE.length - 1) {
      S.lowWindows++;
      S.highWindows = 0;
      if (S.lowWindows >= 2) {
        S.level++;
        S.downs++;
        S.lowWindows = 0;
        S.lastAdapt = now;
        applyLevel();
        updateReadout();
      }
    } else if (fps > 47 && S.level > 0) {
      S.highWindows++;
      S.lowWindows = 0;
      if (S.highWindows >= 3) {
        S.level--;
        S.ups++;
        S.highWindows = 0;
        S.lastAdapt = now;
        applyLevel();
        updateReadout();
      }
    } else {
      S.lowWindows = 0;
      S.highWindows = 0;
    }
  }

  function frame(now) {
    window.requestAnimationFrame(frame);
    if (!S.lastFrame) { S.lastFrame = now; S.windowStart = now; return; }
    var dt = now - S.lastFrame;
    S.lastFrame = now;
    if (!(dt > 0) || dt > 5000) {
      S.windowStart = now; S.windowFrames = 0; S.samples = [];
      return;
    }
    S.frames++;
    S.windowFrames++;
    S.samples.push(dt);
    if (S.samples.length > SAMPLE_MAX) S.samples.shift();
    if (!S.windowStart) S.windowStart = now;
    var win = now - S.windowStart;
    if (win >= 1000) {
      S.fps = S.windowFrames * 1000 / win;
      S.windowFrames = 0;
      S.windowStart = now;
      var arr = S.samples.slice().sort(function (a, b) { return a - b; });
      var n = arr.length;
      S.p95 = n ? round(arr[Math.min(n - 1, Math.floor(n * 0.95))], 1) : 0;
      var k = Math.max(1, Math.floor(n * 0.01));
      var worst = arr.slice(Math.max(0, n - k));
      var sum = 0;
      for (var i = 0; i < worst.length; i++) sum += worst[i];
      S.low1 = worst.length ? round(1000 / (sum / worst.length), 1) : 0;
      adapt(now);
    }
    if (S.panelOpen && (now - (S.lastReadout || 0) > 450)) {
      S.lastReadout = now;
      updateReadout();
    }
  }

  function tick() {
    var now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    S.g = window.__G || S.g;
    S.ticks++;
    try {
      attachRenderer();
      var g = S.g || window.__G;
      applyFlags();
      updateGrain(g);
      if (S.panelOpen) updateReadout();
    } catch (e) { noteError(e); }
  }

  function updateReadout() {
    var out = S.refs.readout || $('khpReadout');
    if (!out) return;
    var g = S.g || window.__G;
    var r = (g && g.renderer) || S.renderer;
    var dom = r && r.domElement;
    var scale = scaleNow();
    var lines = [];
    lines.push('<b>Ascendant v' + VERSION + '</b> · offline, reversible, saves untouched');
    lines.push('FPS: ' + (S.fps ? round(S.fps, 1) : 'warming up') +
      ' · P95 frame: ' + (S.p95 ? round(S.p95, 1) : '—') + ' ms' +
      ' · 1% low: ' + (S.low1 ? round(S.low1, 1) : '—') + ' FPS');
    lines.push('Resolution scale: ×' + scale.toFixed(2) +
      ' · auto level ' + S.level + '/' + (LEVEL_SCALE.length - 1) +
      ' · ' + (prefs.perfMode ? 'Emergency Performance Mode' : (prefs.governor ? 'Auto Governor' : 'Governor off')));
    lines.push('Canvas buffer: ' + (dom ? (dom.width + '×' + dom.height) : 'not attached') +
      ' · requested ratio ' + round(Number(S.virtualRatio) || 1, 3) +
      ' · active ratio ' + (S.origGet && S.renderer ? round(Number(S.origGet.call(S.renderer)) || 0, 3) : '—'));
    lines.push('Enemy state: ' + escapeHtml(g && g.mon ? String(g.mon.state) : '—') +
      ' · Mission ' + escapeHtml(g && g.m ? g.m : 1) +
      ' · HP ' + escapeHtml(g && g.p && typeof g.p.hp === 'number' ? Math.round(g.p.hp) : '—'));
    lines.push('Governor events: ' + S.downs + ' step-downs · ' + S.ups + ' recoveries · rAF frames sampled: ' + S.frames);
    out.innerHTML = lines.join('<br>');
  }

  function status() {
    var g = S.g || window.__G;
    var r = (g && g.renderer) || S.renderer;
    var dom = r && r.domElement;
    var grain = S.refs.grain || $('khpGrain');
    var actual = null;
    try { actual = S.origGet && S.renderer ? round(Number(S.origGet.call(S.renderer)) || 0, 3) : null; } catch (_) {}
    return {
      version: VERSION,
      prefKey: PREF_KEY,
      attached: !!(S.wrapped && r && S.renderer === r),
      mode: g ? g.mode : null,
      panelOpen: !!S.panelOpen,
      prefs: Object.assign({}, prefs),
      governor: {
        enabled: !!prefs.governor,
        perfMode: !!prefs.perfMode,
        level: S.level,
        maxLevel: LEVEL_SCALE.length - 1,
        effectiveLevel: prefs.perfMode ? LEVEL_SCALE.length - 1 : S.level,
        scale: round(scaleNow(), 3),
        wrapped: !!S.wrapped,
        fps: round(S.fps, 1),
        p95Ms: round(S.p95, 1),
        low1: round(S.low1, 1),
        frames: S.frames,
        samples: S.samples.length,
        downs: S.downs,
        ups: S.ups,
        virtualRatio: round(Number(S.virtualRatio) || 0, 3),
        actualRatio: actual,
        buffer: dom ? { w: Number(dom.width) || 0, h: Number(dom.height) || 0 } : null,
        canvas: dom ? { w: Number(dom.clientWidth) || 0, h: Number(dom.clientHeight) || 0 } : null
      },
      grain: {
        enabled: !!prefs.grain,
        generated: !!S.grainData,
        on: !!(grain && grain.classList.contains('on')),
        offClass: !!(document.body && document.body.classList.contains('khp-grain-off'))
      },
      ai: {
        state: g && g.mon ? String(g.mon.state) : null,
        mission: g && g.m ? Number(g.m) : null
      },
      errors: S.errors,
      ticks: S.ticks,
      lastError: S.lastErr
    };
  }

  function openPanel() {
    if (!S.refs.panel) installUI();
    S.lastFocus = document.activeElement;
    S.panelOpen = true;
    if (S.refs.panel) {
      S.refs.panel.classList.add('on');
      S.refs.panel.setAttribute('aria-hidden', 'false');
    }
    applyFlags();
    updateGrain(S.g || window.__G);
    updateReadout();
    var list = focusableInPanel(S.refs.panel);
    if (list.length) { try { list[0].focus(); } catch (_) {} }
    return status();
  }

  function closePanel() {
    S.panelOpen = false;
    if (S.refs.panel) {
      S.refs.panel.classList.remove('on');
      S.refs.panel.setAttribute('aria-hidden', 'true');
    }
    applyFlags();
    updateGrain(S.g || window.__G);
    var back = S.lastFocus;
    S.lastFocus = null;
    var panel = S.refs.panel;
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

  function setPrefs(patch) {
    if (!patch || typeof patch !== 'object') return status();
    var wasPerf = prefs.perfMode;
    Object.keys(DEFAULTS).forEach(function (k) {
      if (typeof patch[k] === 'boolean') prefs[k] = patch[k];
    });
    if ((prefs.perfMode && !wasPerf) || !prefs.perfMode) resetAdaptation(true);
    if (!prefs.governor) resetAdaptation(true);
    savePrefs();
    if (S.sync) S.sync();
    else { applyFlags(); applyLevel(); updateGrain(S.g || window.__G); updateReadout(); }
    return status();
  }

  function resetPrefs() {
    prefs = Object.assign({}, DEFAULTS);
    S.level = 0; S.downs = 0; S.ups = 0;
    resetAdaptation(true);
    savePrefs();
    if (S.sync) S.sync();
    else { applyFlags(); applyLevel(); updateGrain(S.g || window.__G); updateReadout(); }
    return status();
  }

  function init() {
    addStyle();
    installUI();
    S.g = window.__G || null;
    S.startedAt = Date.now();
    tick();
    updateReadout();
    window.setInterval(tick, 160);
    window.requestAnimationFrame(frame);
    document.addEventListener('visibilitychange', function () {
      S.lastFrame = 0; S.windowStart = 0; S.windowFrames = 0; S.samples = [];
      S.lowWindows = 0; S.highWindows = 0;
    });
  }

  window.__KHP = {
    version: VERSION,
    prefKey: PREF_KEY,
    open: openPanel,
    openPanel: openPanel,
    close: closePanel,
    closePanel: closePanel,
    status: status,
    setPrefs: setPrefs,
    resetPrefs: resetPrefs,
    refresh: function () { attachRenderer(); tick(); updateReadout(); return status(); }
  };

  if (document.body) init();
  else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else window.setTimeout(init, 0);
})();
