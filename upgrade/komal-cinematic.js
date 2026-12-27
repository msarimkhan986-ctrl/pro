/*
 * KOMAL HORROR 5.6 — Definitive Edition 2.5.0 Cinematic Director & Field Guide
 *
 * Offline add-on layered above Atmosphere+ (__KHX), Definitive 2.2 (__KHD),
 * Apex 2.3 (__KHA) and Tactical 2.4 (__KHT). The original game is never rewritten.
 *
 * Features (all optional, stored in komal-cinematic-prefs-v1):
 *  - Render quality presets (Low / Balanced / High / Ultra) driving renderer pixel ratio
 *  - Adaptive quality guard that steps down when frame rate drops and recovers later
 *  - Animated atmospheric dust motes, film grade overlay, danger pulse and optional letterbox
 *  - Field Guide with live mission objective, health/battery/stealth status, controls and tips
 *  - Persistent preferences that participate in the profile backup allowlist
 *
 * Public API: window.__KHC
 */
(function () {
  'use strict';
  var VERSION = '2.5.0';
  if (window.__KHC && window.__KHC.version) return;

  var PREF_KEY = 'komal-cinematic-prefs-v1';
  var QUALITY_ORDER = ['low', 'balanced', 'high', 'ultra'];
  var QUALITY_SCALE = { low: 0.85, balanced: 0.94, high: 1.0, ultra: 1.15 };
  var DUST_COUNT = { low: 26, balanced: 44, high: 64, ultra: 92 };
  var QUALITY_LABEL = { low: 'Low', balanced: 'Balanced', high: 'High', ultra: 'Ultra' };
  var DEFAULTS = { quality: 'high', adaptive: false, dust: true, grade: true, pulse: true, letterbox: false, fieldGuide: true };
  var S = {
    g: null, open: false, errors: 0, lastErr: '', lastTick: 0, ticks: 0,
    baseRatio: 0, lastApplied: null, adaptLevel: 0, adaptDowns: 0, adaptUps: 0,
    fps: 0, frames: 0, windowStart: 0, windowFrames: 0, lastAdaptAt: 0, highWindows: 0,
    dust: null, dustW: 1, dustH: 1, dustStatic: false, lastFrame: 0, lastDust: 0,
    pulseClass: '', refs: {}, guideTimer: 0, startedAt: 0
  };

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function round(v, n) { var p = Math.pow(10, n || 0); return Math.round(v * p) / p; }
  function $(id) { return document.getElementById(id); }

  function loadPrefs() {
    var p = Object.assign({}, DEFAULTS);
    try {
      var raw = JSON.parse(localStorage.getItem(PREF_KEY) || '{}') || {};
      if (QUALITY_ORDER.indexOf(raw.quality) >= 0) p.quality = raw.quality;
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
    '#khcFx{position:fixed;inset:0;z-index:5;pointer-events:none;overflow:hidden;opacity:0;transition:opacity .35s}',
    '#khcFx.on{opacity:1}',
    '#khcDust{position:absolute;inset:0;width:100%;height:100%;opacity:.72}',
    '#khcGrade{position:absolute;inset:0;background:radial-gradient(ellipse at 50% 48%,rgba(0,0,0,0) 52%,rgba(3,3,4,.24) 100%),linear-gradient(180deg,rgba(39,25,15,.06),rgba(3,7,11,.10))}',
    '#khcPulse{position:absolute;inset:0;opacity:0;transition:opacity .45s;background:radial-gradient(ellipse at 50% 50%,rgba(0,0,0,0) 56%,rgba(120,26,16,.14) 100%)}',
    '#khcPulse.watch{opacity:.65;background:radial-gradient(ellipse at 50% 50%,rgba(0,0,0,0) 58%,rgba(196,136,48,.10) 100%)}',
    '#khcPulse.hunt{opacity:.85;background:radial-gradient(ellipse at 50% 50%,rgba(0,0,0,0) 54%,rgba(150,30,20,.22) 100%);animation:khcPulse 1.45s ease-in-out infinite}',
    '@keyframes khcPulse{0%,100%{opacity:.4}50%{opacity:.85}}',
    '#khcBars{position:absolute;inset:0;pointer-events:none}',
    '#khcBars i{position:absolute;left:0;right:0;height:0;background:#020202;transition:height .35s ease}',
    '#khcBars .khcTop{top:0}#khcBars .khcBot{bottom:0}',
    '#khcFx.letterbox #khcBars .khcTop,#khcFx.letterbox #khcBars .khcBot{height:6.2vh}',
    'body.khc-grade-off #khcGrade,body.khc-dust-off #khcDust,body.khc-pulse-off #khcPulse{display:none!important}',
    'body.kha-reduce-motion #khcPulse{animation:none!important}',
    'body.khc-panel-open #khcFx{opacity:0!important}',
    '#khcPanel{position:fixed;inset:0;z-index:100060;display:none;align-items:center;justify-content:center;padding:14px;',
    '  background:rgba(5,3,2,.82);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}',
    '#khcPanel.on{display:flex}',
    '#khcPanel .khcCard{width:min(690px,calc(100vw - 26px));max-height:calc(100vh - 28px);overflow:auto;',
    '  background:linear-gradient(155deg,rgba(32,22,15,.985),rgba(8,6,5,.985));border:1px solid rgba(230,190,130,.30);border-radius:13px;',
    '  padding:clamp(18px,3vw,30px);color:#eee2cb;box-shadow:0 24px 80px #000,inset 0 1px 0 rgba(255,230,180,.09)}',
    '#khcPanel h2{margin:0;font-family:"Big Shoulders Display",Georgia,serif;font-size:clamp(28px,5vw,42px);font-weight:500;',
    '  letter-spacing:.06em;color:#f0d39c}',
    '#khcPanel .khcSub{color:#ad9c83;font-size:12px;line-height:1.55;margin:8px 0 16px;letter-spacing:.03em}',
    '#khcPanel .khcRow{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:11px 0;border-top:1px solid rgba(230,190,130,.12)}',
    '#khcPanel .khcRow b{font-size:14px;letter-spacing:.04em;display:block;color:#f2e4cc}',
    '#khcPanel .khcRow small{display:block;color:#9d8d78;font-size:11px;line-height:1.4;margin-top:3px}',
    '#khcPanel input[type=checkbox]{appearance:none;-webkit-appearance:none;width:42px;height:23px;border-radius:999px;background:#30241f;',
    '  border:1px solid rgba(240,200,140,.25);position:relative;cursor:pointer;transition:background .2s;flex:0 0 auto}',
    '#khcPanel input[type=checkbox]:after{content:"";position:absolute;top:2px;left:2px;width:17px;height:17px;border-radius:50%;background:#8e7b67;transition:transform .2s,background .2s}',
    '#khcPanel input[type=checkbox]:checked{background:#8b4b2d;border-color:#e1ab6d}',
    '#khcPanel input[type=checkbox]:checked:after{transform:translateX(19px);background:#ffe3b7}',
    '#khcPanel .khcPresets{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin:12px 0 4px}',
    '#khcPanel .khcQBtn{padding:10px 6px;border-radius:8px;border:1px solid rgba(235,190,125,.26);background:#17100d;color:#d8c4a4;',
    '  font:inherit;font-size:11px;letter-spacing:.06em;text-transform:uppercase;cursor:pointer;line-height:1.4}',
    '#khcPanel .khcQBtn b{display:block;font-size:13px;color:#f2ddb8;letter-spacing:.04em}',
    '#khcPanel .khcQBtn.on{background:linear-gradient(180deg,#74331f,#3e1b13);border-color:#d58e5e;color:#fff1dc;box-shadow:0 0 18px rgba(190,80,40,.24)}',
    '#khcPanel .khcReadout{margin:12px 0 4px;padding:11px 13px;border-radius:8px;background:rgba(4,3,2,.58);border:1px solid rgba(230,190,130,.16);',
    '  font-size:11px;line-height:1.65;color:#d4c2a6;white-space:pre-line}',
    '#khcPanel .khcReadout b{color:#f1d59f}',
    '#khcPanel .khcGuide{margin-top:12px;padding:13px 14px;border-radius:9px;background:linear-gradient(145deg,rgba(30,20,13,.72),rgba(10,7,6,.62));',
    '  border:1px solid rgba(230,190,130,.17)}',
    '#khcPanel .khcGuide h3{margin:0 0 8px;font-family:"Big Shoulders Display",Georgia,serif;font-size:20px;letter-spacing:.08em;color:#e8c78f}',
    '#khcPanel .khcGuide .khcMission{font-size:10px;letter-spacing:.14em;text-transform:uppercase;color:#b9915c;margin-bottom:4px}',
    '#khcPanel .khcGuide .khcBrief{font-size:13px;line-height:1.55;color:#f1e3ca;margin:0 0 8px}',
    '#khcPanel .khcGuide .khcObj{font-size:12px;line-height:1.5;color:#d6c4a7;margin:0 0 10px}',
    '#khcPanel .khcGuide .khcStats{display:flex;flex-wrap:wrap;gap:7px;margin:8px 0}',
    '#khcPanel .khcGuide .khcStat{padding:5px 9px;border-radius:6px;background:rgba(255,230,190,.07);border:1px solid rgba(230,190,130,.13);',
    '  font-size:10px;letter-spacing:.05em;color:#d7c6aa}',
    '#khcPanel .khcGuide .khcStat b{color:#f1d7a5}',
    '#khcPanel .khcGuide .khcTip{font-size:11px;line-height:1.55;color:#c8b394;margin:7px 0 0;padding-top:7px;border-top:1px dashed rgba(230,190,130,.14)}',
    '#khcPanel .khcGuide .khcKeys{font-size:10px;line-height:1.65;color:#a38c6f;margin-top:8px}',
    '#khcPanel .khcActions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:10px;margin-top:18px;padding-top:15px;border-top:1px solid rgba(230,190,130,.14)}',
    '#khcPanel button.khcBtn{background:#18100d;color:#f1dfbf;border:1px solid rgba(235,190,125,.34);border-radius:6px;padding:8px 12px;font:inherit;font-size:13px;cursor:pointer}',
    '#khcPanel button.khcClose{background:linear-gradient(180deg,#7e3726,#512318);border-color:#c47852;color:#fff5e4;padding:10px 24px;letter-spacing:.08em;text-transform:uppercase}',
    '#khcPanel .khcStatus{margin-top:11px;color:#9f8d78;font-size:11px;line-height:1.45}',
    'body.khc-guide-off #khcGuideWrap{display:none!important}',
    'body.tc #khcPanel .khcCard{padding:14px 16px}',
    '@media(max-height:390px){#khcPanel .khcSub{display:none}#khcPanel .khcRow{padding:7px 0}#khcPanel .khcCard{padding:14px 18px}#khcPanel h2{font-size:26px}}',
    '@media(max-width:430px){#khcPanel .khcPresets{grid-template-columns:repeat(2,minmax(0,1fr))}}'
  ].join('\n');

  function addStyle() {
    if ($('khcStyle')) return;
    var st = document.createElement('style');
    st.id = 'khcStyle';
    st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);
  }

  function panelMarkup() {
    return [
      '<div class="khcCard" role="dialog" aria-modal="true" aria-labelledby="khcTitle">',
      '<h2 id="khcTitle">Cinematic Director &amp; Field Guide</h2>',
      '<p class="khcSub">Live graphics tuning, adaptive performance protection, atmospheric overlay and mission guidance — fully offline and reversible. Your saves, Game ID and original settings stay untouched.</p>',
      '<div class="khcRow" style="border-top:0;display:block"><span><b>Render quality</b><small>Scales the 3D renderer resolution for sharper visuals or smoother frame rate</small></span>',
      '<div class="khcPresets" role="group" aria-label="Render quality preset">',
      '<button type="button" class="khcQBtn" data-q="low" aria-label="Low quality preset"><b>Low</b>0.62×</button>',
      '<button type="button" class="khcQBtn" data-q="balanced" aria-label="Balanced quality preset"><b>Balanced</b>0.82×</button>',
      '<button type="button" class="khcQBtn" data-q="high" aria-label="High quality preset"><b>High</b>1.00×</button>',
      '<button type="button" class="khcQBtn" data-q="ultra" aria-label="Ultra quality preset"><b>Ultra</b>1.20×</button>',
      '</div></div>',
      '<div class="khcRow"><span><b>Adaptive Quality Guard</b><small>Automatically reduces resolution during heavy scenes and restores it when FPS recovers</small></span><input id="khcOptAdaptive" type="checkbox" aria-label="Adaptive Quality Guard"></div>',
      '<div class="khcRow"><span><b>Atmospheric Dust</b><small>Drifting motes with subtle parallax in the air around the camera</small></span><input id="khcOptDust" type="checkbox" aria-label="Atmospheric Dust"></div>',
      '<div class="khcRow"><span><b>Film Color Grade</b><small>Restrained cinematic vignette and warm/cool contrast layer</small></span><input id="khcOptGrade" type="checkbox" aria-label="Film Color Grade"></div>',
      '<div class="khcRow"><span><b>Danger Pulse</b><small>Edge glow intensifies while Komal is suspicious or hunting</small></span><input id="khcOptPulse" type="checkbox" aria-label="Danger Pulse"></div>',
      '<div class="khcRow"><span><b>Letterbox Frame</b><small>Optional widescreen cinematic bars during gameplay</small></span><input id="khcOptLetterbox" type="checkbox" aria-label="Letterbox Frame"></div>',
      '<div class="khcRow"><span><b>Field Guide</b><small>Show live objective, health, battery and tactical tips in this panel</small></span><input id="khcOptGuide" type="checkbox" aria-label="Field Guide"></div>',
      '<div id="khcReadout" class="khcReadout">Loading renderer telemetry…</div>',
      '<div id="khcGuideWrap" class="khcGuide"><h3>Field Guide</h3><div class="khcMission" id="khcMission">Mission 1 / 5</div>',
      '<p class="khcBrief" id="khcBrief">—</p><p class="khcObj" id="khcObj"></p><div class="khcStats" id="khcStats"></div>',
      '<p class="khcTip" id="khcTip">—</p><p class="khcKeys" id="khcKeys"></p></div>',
      '<div class="khcActions"><button id="khcReset" class="khcBtn" type="button">Reset defaults</button><button id="khcClose" class="khcBtn khcClose" type="button">Close</button></div>',
      '<p class="khcStatus" id="khcStatus">Offline cinematic layer v' + VERSION + ' · no network required</p>',
      '</div>'
    ].join('');
  }

  function installFX() {
    if ($('khcFx')) return;
    var fx = document.createElement('div');
    fx.id = 'khcFx';
    fx.setAttribute('aria-hidden', 'true');
    fx.innerHTML = '<canvas id="khcDust"></canvas><div id="khcGrade"></div><div id="khcPulse"></div>' +
      '<div id="khcBars"><i class="khcTop"></i><i class="khcBot"></i></div>';
    document.body.appendChild(fx);
    S.refs.fx = fx;
    S.refs.dust = $('khcDust');
    S.refs.pulse = $('khcPulse');
    initDust();
  }

  function initDust() {
    if (S.dust) return;
    var canvas = $('khcDust');
    if (!canvas) return;
    var ctx = null;
    try { ctx = canvas.getContext('2d'); } catch (_) {}
    if (!ctx) return;
    var particles = [];
    var seed = 1337;
    function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
    for (var i = 0; i < 160; i++) {
      particles.push({
        x: rnd(), y: rnd(), z: 0.35 + rnd() * 0.9, r: 0.5 + rnd() * 1.7,
        vx: (rnd() - 0.5) * 0.006, vy: -0.001 - rnd() * 0.005,
        a: 0.045 + rnd() * 0.19, warm: rnd() > 0.42, phase: rnd() * Math.PI * 2
      });
    }
    S.dust = { canvas: canvas, ctx: ctx, particles: particles, scale: 1 };
    resizeDust();
  }

  function resizeDust() {
    if (!S.dust) return;
    var w = Math.max(1, window.innerWidth || 1);
    var h = Math.max(1, window.innerHeight || 1);
    var dpr = Math.min(1, window.devicePixelRatio || 1);
    if (w > 900) dpr = Math.max(0.5, Math.min(dpr, 900 / w));
    S.dustW = w; S.dustH = h; S.dust.scale = dpr;
    S.dust.canvas.width = Math.max(1, Math.floor(w * dpr));
    S.dust.canvas.height = Math.max(1, Math.floor(h * dpr));
    try { S.dust.ctx.setTransform(dpr, 0, 0, dpr, 0, 0); } catch (_) {}
  }

  function effectiveQuality() {
    var sel = QUALITY_ORDER.indexOf(prefs.quality);
    if (sel < 0) sel = 2;
    return QUALITY_ORDER[Math.max(0, sel - (prefs.adaptive ? S.adaptLevel : 0))];
  }

  function drawDust(now, dt, forceDraw) {
    if (!S.dust) initDust();
    if (!S.dust) return;
    if (!forceDraw && now - (S.lastDust || 0) < 110) return;
    S.lastDust = now;
    var ctx = S.dust.ctx;
    var w = S.dustW, h = S.dustH;
    if (!w || !h) return;
    ctx.clearRect(0, 0, w, h);
    if (!prefs.dust) return;
    var reduce = !!(document.body && document.body.classList.contains('kha-reduce-motion'));
    if (reduce && S.dustStatic) return;
    S.dustStatic = reduce;
    var count = DUST_COUNT[effectiveQuality()] || DUST_COUNT.high;
    if (reduce) count = Math.min(count, 48);
    var step = reduce ? 0 : Math.min(0.05, dt || 0);
    var t = reduce ? 0 : now / 1000;
    var g = S.g || window.__G;
    var px = g && g.p && g.p.pos ? Number(g.p.pos.x) * 0.0012 : 0;
    var pz = g && g.p && g.p.pos ? Number(g.p.pos.z) * 0.0012 : 0;
    var arr = S.dust.particles;
    for (var i = 0; i < count; i++) {
      var p = arr[i];
      if (!reduce) {
        p.x += (p.vx + Math.sin(t * 0.35 + p.phase) * 0.002) * step * 20;
        p.y += p.vy * step * 10;
        if (p.y < -0.03) { p.y = 1.03; p.x = (p.x + 0.37) % 1; }
        if (p.x < -0.03) p.x = 1.03;
        if (p.x > 1.03) p.x = -0.03;
      }
      var sx = ((p.x + px * p.z) % 1 + 1) % 1 * w;
      var sy = ((p.y + pz * p.z) % 1 + 1) % 1 * h;
      var a = p.a * (reduce ? 0.8 : (0.72 + 0.28 * Math.sin(t * 0.7 + p.phase)));
      if (a <= 0.01) continue;
      ctx.beginPath();
      ctx.fillStyle = p.warm ? 'rgba(246,220,177,' + a.toFixed(3) + ')' : 'rgba(186,211,222,' + a.toFixed(3) + ')';
      ctx.arc(sx, sy, p.r * (0.75 + p.z * 0.35), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function installPanel() {
    if ($('khcPanel')) return;
    var panel = document.createElement('div');
    panel.id = 'khcPanel';
    panel.innerHTML = panelMarkup();
    document.body.appendChild(panel);

    S.refs.panel = panel;
    S.refs.optAdaptive = $('khcOptAdaptive');
    S.refs.optDust = $('khcOptDust');
    S.refs.optGrade = $('khcOptGrade');
    S.refs.optPulse = $('khcOptPulse');
    S.refs.optLetterbox = $('khcOptLetterbox');
    S.refs.optGuide = $('khcOptGuide');
    S.refs.readout = $('khcReadout');
    S.refs.mission = $('khcMission');
    S.refs.brief = $('khcBrief');
    S.refs.obj = $('khcObj');
    S.refs.stats = $('khcStats');
    S.refs.tip = $('khcTip');
    S.refs.keys = $('khcKeys');
    S.refs.reset = $('khcReset');
    S.refs.close = $('khcClose');

    function bindCheck(el, key) {
      if (!el) return;
      el.onchange = function () { prefs[key] = !!el.checked; savePrefs(); applyVisuals(); updateReadout(); };
    }
    bindCheck(S.refs.optAdaptive, 'adaptive');
    bindCheck(S.refs.optDust, 'dust');
    bindCheck(S.refs.optGrade, 'grade');
    bindCheck(S.refs.optPulse, 'pulse');
    bindCheck(S.refs.optLetterbox, 'letterbox');
    bindCheck(S.refs.optGuide, 'fieldGuide');

    var qbtns = panel.querySelectorAll('.khcQBtn');
    Array.prototype.forEach.call(qbtns, function (btn) {
      btn.addEventListener('click', function () { setQuality(btn.getAttribute('data-q')); });
    });
    if (S.refs.reset) S.refs.reset.onclick = function () {
      prefs = Object.assign({}, DEFAULTS);
      S.adaptLevel = 0; S.adaptDowns = 0; S.adaptUps = 0; S.highWindows = 0;
      savePrefs(); applyVisuals(); applyQuality(); updateReadout(); renderGuide();
    };
    if (S.refs.close) S.refs.close.onclick = closePanel;
    panel.addEventListener('pointerdown', function (e) { if (e.target === panel) closePanel(); });
  }

  function installLaunchers() {
    function addEntry(parent, beforeSel, id, label, aria) {
      if (!parent || $(id)) return;
      var b = document.createElement('button');
      b.id = id;
      b.type = 'button';
      b.className = 'kbtn';
      b.textContent = label;
      b.setAttribute('aria-label', aria);
      b.addEventListener('click', function () { openPanel(); });
      parent.insertBefore(b, parent.querySelector(beforeSel) || null);
    }
    addEntry(document.querySelector('#menu .list'), '#bCred', 'khcBtn', 'Cinematics & Guide', 'Open Cinematic Director and Field Guide');
    addEntry(document.querySelector('#pause .list'), '#pSave', 'khcPBtn', 'Cinematics & Guide', 'Open Cinematic Director and Field Guide');
  }

  function installUI() {
    installFX();
    installPanel();
    installLaunchers();
    if (!S.uiBound) {
      S.uiBound = true;
      window.addEventListener('keydown', function (e) {
        if (!S.open) return;
        if (e.key === 'Escape' || e.key === 'Backspace') {
          e.preventDefault(); e.stopImmediatePropagation(); closePanel(); return;
        }
        if (!/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(e.target && e.target.tagName ? e.target.tagName : '')) {
          e.stopImmediatePropagation();
        }
      }, true);
      window.addEventListener('resize', resizeDust);
    }
    syncUI();
  }

  function syncUI() {
    var r = S.refs;
    var panel = $('khcPanel');
    if (!panel) return;
    if (r.optAdaptive) r.optAdaptive.checked = !!prefs.adaptive;
    if (r.optDust) r.optDust.checked = !!prefs.dust;
    if (r.optGrade) r.optGrade.checked = !!prefs.grade;
    if (r.optPulse) r.optPulse.checked = !!prefs.pulse;
    if (r.optLetterbox) r.optLetterbox.checked = !!prefs.letterbox;
    if (r.optGuide) r.optGuide.checked = !!prefs.fieldGuide;
    var qbtns = panel.querySelectorAll('.khcQBtn');
    Array.prototype.forEach.call(qbtns, function (btn) {
      var on = btn.getAttribute('data-q') === prefs.quality;
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    applyVisuals();
  }

  function applyVisuals() {
    var body = document.body;
    if (!body) return;
    body.classList.toggle('khc-grade-off', !prefs.grade);
    body.classList.toggle('khc-dust-off', !prefs.dust);
    body.classList.toggle('khc-pulse-off', !prefs.pulse);
    body.classList.toggle('khc-guide-off', !prefs.fieldGuide);
    body.classList.toggle('khc-panel-open', !!S.open);
    var g = S.g || window.__G;
    if (g) updateOverlay(g);
  }

  function refreshRendererBase(g) {
    var r = g && g.renderer;
    if (!r || typeof r.getPixelRatio !== 'function') return null;
    var cur = Number(r.getPixelRatio()) || 1;
    if (!S.baseRatio) S.baseRatio = cur;
    else if (S.lastApplied != null && Math.abs(cur - S.lastApplied) > 0.004) {
      S.baseRatio = cur;
      S.lastApplied = cur;
    }
    return r;
  }

  function applyQuality() {
    var g = S.g || window.__G;
    var r = refreshRendererBase(g);
    if (!r || typeof r.setPixelRatio !== 'function') return;
    var eff = effectiveQuality();
    var target = clamp((S.baseRatio || 1) * (QUALITY_SCALE[eff] || 1), 0.68, 2.2);
    target = round(target, 3);
    try {
      if (Math.abs((Number(r.getPixelRatio()) || 0) - target) > 0.003) r.setPixelRatio(target);
      S.lastApplied = target;
    } catch (e) {
      S.errors++; S.lastErr = String(e);
    }
  }

  function modeAllowsFx(g) {
    if (!g) return false;
    return ['play', 'pause', 'menu', 'intro', 'cine', 'load', 'cctv', 'pad'].indexOf(g.mode) >= 0;
  }

  function dangerClass(g) {
    if (!g) return '';
    var st = '';
    try { st = window.__KHT && window.__KHT.status ? window.__KHT.status().threat.level : ''; } catch (_) {}
    var ai = (g.mon && g.mon.state) || '';
    if (st === 'hunt' || /(chase|attack)/i.test(ai)) return 'hunt';
    if (st === 'watch' || /(search|suspicious|investigate)/i.test(ai)) return 'watch';
    return '';
  }

  function updateReadout() {
    var g = S.g || window.__G;
    var r = g && g.renderer;
    var eff = effectiveQuality();
    var ratio = r && typeof r.getPixelRatio === 'function' ? Number(r.getPixelRatio()) : 0;
    var lines = [];
    lines.push('Profile: ' + QUALITY_LABEL[prefs.quality] + ' · Effective: ' + QUALITY_LABEL[eff] + (S.adaptLevel > 0 ? ' (auto −' + S.adaptLevel + ')' : ''));
    lines.push('Renderer pixel ratio: ' + (ratio ? round(ratio, 3) + '×' : 'n/a') + ' · base ' + (S.baseRatio ? round(S.baseRatio, 3) + '×' : 'n/a') + ' · target ' + QUALITY_SCALE[eff] + '×');
    lines.push('Frame rate: ' + (S.fps ? round(S.fps, 1) + ' fps' : 'warming up…') + ' · Adaptive steps down ' + S.adaptDowns + ' / up ' + S.adaptUps);
    lines.push('Overlay: dust ' + (prefs.dust ? 'on' : 'off') + ' · grade ' + (prefs.grade ? 'on' : 'off') + ' · pulse ' + (prefs.pulse ? 'on' : 'off') + ' · letterbox ' + (prefs.letterbox ? 'on' : 'off'));
    if (S.refs.readout) S.refs.readout.textContent = lines.join('\n');
  }

  function missionOf(g) {
    var n = Number(g && g.day);
    if (!n || !isFinite(n)) n = Number(g && g.m);
    if (!n || !isFinite(n)) n = 1;
    return clamp(Math.floor(n), 1, 5);
  }

  function objectiveText(g) {
    var sub = $('sub'), obj = $('obj');
    var brief = sub && sub.textContent ? sub.textContent.trim() : '';
    var objective = obj && obj.textContent ? obj.textContent.trim() : '';
    if (!objective && brief) objective = '';
    if (!brief) brief = 'Mission ' + missionOf(g) + ' — Explore Raunaq Mahal';
    return { brief: brief, objective: objective };
  }

  function guideTip(g) {
    var p = (g && g.p) || {};
    var ai = (g && g.mon && g.mon.state) || '';
    var threat = '';
    try { threat = window.__KHT && window.__KHT.status ? window.__KHT.status().threat.level : ''; } catch (_) {}
    if (p.hide) return 'Tum chhupe ho — jab tak Komal paas se guzarti hai, saans roko (Space) aur halka bhi mat hilna.';
    if (threat === 'hunt' || /chase|attack/i.test(ai)) return 'Komal tumhe dhoond rahi hai — bhaago mat, locker/almari/charpai ke neeche chhuper chup jao.';
    if (threat === 'watch' || /search|suspicious|investigate/i.test(ai)) return 'Woh shak me hai — slow/crouch chalo (C), torch band karo aur door reh kar naya rasta lo.';
    if (p.crouch) return 'Crouch movement sabse chup hai — andhere kamron me torch sirf zarurat par on karo.';
    if (p.run) return 'Sprint bahut awaz karti hai — Komal ke paas ho to walk ya crouch use karo.';
    var tips = [
      'Dheere chalo aur sunte raho: awaz se darwaze, sabut aur Komal pehle hi pata chalti hai.',
      'Music box Komal ka dhyan kheenche ke liye hai — bheed se pehle use plan karo.',
      'Har jagah breath hold (Space) try karo: chhupe hue andar saans rokna sabse safe hai.',
      'Torch bachat se jalao: roshni tumhara battery khatam karti hai aur door se nazar aa sakte ho.'
    ];
    var idx = Math.abs(Math.floor(Number(g && g.day) || 1)) % tips.length;
    return tips[idx];
  }

  function renderGuide() {
    var g = S.g || window.__G;
    var refs = S.refs;
    if (!refs || !refs.mission) return;
    var p = (g && g.p) || {};
    var mission = missionOf(g);
    var txt = objectiveText(g);
    var mode = g && g.mode ? g.mode : 'menu';
    var ai = (g && g.mon && g.mon.state) || '';
    var threat = '';
    try { threat = window.__KHT && window.__KHT.status ? window.__KHT.status().threat.label : ''; } catch (_) {}
    refs.mission.textContent = 'Mission ' + mission + ' / 5 · ' + (mode === 'play' ? 'LIVE PLAY' : String(mode).toUpperCase());
    refs.brief.textContent = txt.brief;
    refs.obj.textContent = txt.objective ? ('Objective: ' + txt.objective) : 'Objective: Explore Raunaq Mahal and survive the night.';
    var stats = [];
    stats.push('<span class="khcStat">HP <b>' + Math.round(clamp(Number(p.hp) || 100, 0, 100)) + '%</b></span>');
    stats.push('<span class="khcStat">Stamina <b>' + Math.round(clamp((Number(p.stam) || 0) * 100, 0, 100)) + '%</b></span>');
    if (typeof p.batt === 'number') stats.push('<span class="khcStat">Battery <b>' + Math.round(clamp(p.batt * 100, 0, 100)) + '%</b></span>');
    if (threat) stats.push('<span class="khcStat">Threat <b>' + String(threat).replace(/[<>&]/g, '') + '</b></span>');
    else if (ai) stats.push('<span class="khcStat">AI <b>' + String(ai).replace(/[<>&]/g, '') + '</b></span>');
    stats.push('<span class="khcStat">Torch <b>' + (p.flash ? 'ON' : 'OFF') + '</b></span>');
    if (p.hide) stats.push('<span class="khcStat">Hidden <b>YES</b></span>');
    refs.stats.innerHTML = stats.join('');
    refs.tip.textContent = guideTip(g);
    var touch = !!(document.body && document.body.classList.contains('tc'));
    refs.keys.textContent = touch
      ? 'Controls: Joystick = move · drag = camera · Interact / Torch / Crouch buttons · Pause = menu. Field Guide update hoti rehti hai.'
      : 'Controls: WASD = move · Shift = sprint · C = crouch · E = interact · F = torch · Space = hold breath · Esc = pause. Field Guide updates live.';
  }

  function openPanel() {
    installUI();
    S.open = true;
    if (S.refs.panel) S.refs.panel.classList.add('on');
    applyVisuals();
    syncUI();
    updateReadout();
    renderGuide();
    return status();
  }

  function closePanel() {
    S.open = false;
    if (S.refs.panel) S.refs.panel.classList.remove('on');
    var g = S.g || window.__G;
    if (g && g.keys) {
      for (var k in g.keys) { if (g.keys[k]) g.keys[k] = 0; }
    }
    applyVisuals();
    return status();
  }

  function setQuality(q) {
    if (QUALITY_ORDER.indexOf(q) < 0) return status();
    prefs.quality = q;
    S.adaptLevel = 0;
    S.highWindows = 0;
    savePrefs();
    syncUI();
    applyQuality();
    updateReadout();
    return status();
  }

  function setPrefs(patch) {
    if (!patch || typeof patch !== 'object') return status();
    if (typeof patch.quality === 'string' && QUALITY_ORDER.indexOf(patch.quality) >= 0) {
      prefs.quality = patch.quality;
      S.adaptLevel = 0; S.highWindows = 0;
    }
    Object.keys(DEFAULTS).forEach(function (k) {
      if (k !== 'quality' && typeof patch[k] === 'boolean') prefs[k] = patch[k];
    });
    savePrefs();
    syncUI();
    applyQuality();
    updateReadout();
    if (S.open) renderGuide();
    return status();
  }

  function resetPrefs() {
    prefs = Object.assign({}, DEFAULTS);
    S.adaptLevel = 0; S.adaptDowns = 0; S.adaptUps = 0; S.highWindows = 0;
    savePrefs();
    syncUI();
    applyQuality();
    updateReadout();
    if (S.open) renderGuide();
    return status();
  }

  function updateOverlay(g) {
    var fx = $('khcFx'), pulse = $('khcPulse');
    var anyFx = !!(prefs.dust || prefs.grade || prefs.pulse || prefs.letterbox);
    var fxOn = modeAllowsFx(g) && !S.open && anyFx;
    if (fx) {
      fx.classList.toggle('on', fxOn);
      fx.classList.toggle('letterbox', !!(prefs.letterbox && modeAllowsFx(g) && g && g.mode === 'play' && !S.open));
    }
    if (pulse) pulse.style.display = prefs.pulse ? '' : 'none';
    if (prefs.dust && fxOn) { var canvas = $('khcDust'); if (canvas) canvas.style.display = ''; }
    var cls = (g && g.mode === 'play' && prefs.pulse) ? dangerClass(g) : '';
    if (pulse && cls !== S.pulseClass) {
      pulse.className = cls;
      S.pulseClass = cls;
    }
  }

  function adaptQuality(now, g) {
    if (!g || g.mode !== 'play' || document.hidden || S.open) return;
    if (now - S.lastAdaptAt < 1800) return;
    var sel = QUALITY_ORDER.indexOf(prefs.quality);
    if (sel < 0) sel = 2;
    var fps = S.fps;
    if (!prefs.adaptive) { S.highWindows = 0; return; }
    if (fps > 0 && fps < 23 && S.adaptLevel < sel) {
      S.adaptLevel++;
      S.adaptDowns++;
      S.highWindows = 0;
      S.lastAdaptAt = now;
      applyQuality();
      updateReadout();
    } else if (fps > 49 && S.adaptLevel > 0) {
      S.highWindows++;
      if (S.highWindows >= 2) {
        S.adaptLevel--;
        S.adaptUps++;
        S.highWindows = 0;
        S.lastAdaptAt = now;
        applyQuality();
        updateReadout();
      }
    } else {
      S.highWindows = 0;
    }
  }

  function tick() {
    var now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    var g = window.__G;
    S.g = g || S.g;
    S.ticks++;
    if (g) {
      refreshRendererBase(g);
      applyQuality();
      updateOverlay(g);
    }
    if (!S.open && prefs.fieldGuide && now - (S.guideTimer || 0) > 900) {
      S.guideTimer = now;
    }
    if (S.open) renderGuide();
    if (now - (S.lastTick || 0) > 900) {
      S.lastTick = now;
      updateReadout();
    }
  }

  function frame(now) {
    window.requestAnimationFrame(frame);
    var dt = S.lastFrame ? (now - S.lastFrame) / 1000 : 0.016;
    S.lastFrame = now;
    S.frames++;
    if (!S.windowStart) S.windowStart = now;
    S.windowFrames++;
    var win = now - S.windowStart;
    if (win >= 1000) {
      S.fps = S.windowFrames * 1000 / win;
      S.windowStart = now; S.windowFrames = 0;
      adaptQuality(now, S.g || window.__G);
    }
    var g = S.g || window.__G;
    if (!document.hidden && modeAllowsFx(g) && !S.open && prefs.dust) drawDust(now, dt, false);
  }

  function status() {
    var g = S.g || window.__G;
    var r = g && g.renderer;
    var eff = effectiveQuality();
    var txt = objectiveText(g);
    var p = (g && g.p) || {};
    var fx = $('khcFx'), pulse = $('khcPulse');
    return {
      version: VERSION,
      attached: !!S.g,
      mode: g ? g.mode : null,
      panelOpen: !!S.open,
      prefKey: PREF_KEY,
      prefs: Object.assign({}, prefs),
      renderer: {
        selected: prefs.quality,
        effective: eff,
        baseRatio: S.baseRatio ? round(S.baseRatio, 3) : null,
        pixelRatio: r && typeof r.getPixelRatio === 'function' ? round(Number(r.getPixelRatio()), 3) : null,
        adaptLevel: S.adaptLevel,
        adaptDowns: S.adaptDowns,
        adaptUps: S.adaptUps,
        fps: round(S.fps, 1),
        frames: S.frames,
        canvas: r && r.domElement ? { w: r.domElement.width, h: r.domElement.height } : null
      },
      visuals: {
        overlayOn: !!(fx && fx.classList.contains('on')),
        letterbox: !!(fx && fx.classList.contains('letterbox')),
        pulse: pulse ? pulse.className : '',
        dustDrawn: !!(prefs.dust && S.dust),
        gradeOff: !!(document.body && document.body.classList.contains('khc-grade-off')),
        dustOff: !!(document.body && document.body.classList.contains('khc-dust-off'))
      },
      guide: {
        mission: missionOf(g),
        brief: txt.brief,
        objective: txt.objective,
        hp: typeof p.hp === 'number' ? Math.round(p.hp) : null,
        battery: typeof p.batt === 'number' ? round(p.batt * 100, 0) : null,
        hidden: !!p.hide,
        tip: guideTip(g),
        guideOff: !!(document.body && document.body.classList.contains('khc-guide-off'))
      },
      errors: S.errors,
      ticks: S.ticks,
      lastError: S.lastErr
    };
  }

  window.__KHC = {
    version: VERSION,
    open: openPanel,
    openPanel: openPanel,
    close: closePanel,
    closePanel: closePanel,
    status: status,
    setPrefs: setPrefs,
    setQuality: setQuality,
    resetPrefs: resetPrefs,
    refresh: function () {
      tick();
      var g = S.g || window.__G;
      var now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (!S.open && prefs.dust && modeAllowsFx(g)) drawDust(now, 0.016, true);
      updateReadout(); renderGuide(); return status();
    }
  };

  function init() {
    addStyle();
    installUI();
    S.g = window.__G || null;
    S.startedAt = Date.now();
    tick();
    updateReadout();
    renderGuide();
    window.setInterval(tick, 160);
    window.requestAnimationFrame(frame);
    document.addEventListener('visibilitychange', function () {
      S.lastFrame = 0; S.windowStart = 0; S.windowFrames = 0;
      if (!document.hidden) resizeDust();
    });
  }

  if (document.body) init();
  else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else window.setTimeout(init, 0);
})();
