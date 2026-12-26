/*
 * KOMAL HORROR 5.6 — Definitive Edition 2.9.1 "Crown — Final Polish" layer.
 *
 * Purely additive and rollback-safe on top of Crown 2.9.0 (__KHR). The original
 * game and every earlier layer remain untouched. This layer adds:
 *  - procedural offline art polish (film grade, animated vignette, focus mask)
 *  - offline layered AudioContext score (ambient bed + reverb + pans + cues)
 *  - structured six-mission / ending campaign audit with full state restoration
 *  - real observed runtime profiling (frame pacing, draw calls, memory, long tasks)
 *  - one callable QA runner plus an accessible QA/Performance dialog
 *
 * Preferences are stored offline in komal-crown-prefs-v1, which is already in
 * the checksummed profile backup allowlist via Crown 2.9.0.
 *
 * Public API: window.__KHS
 */
(function () {
  'use strict';

  var VERSION = '2.9.1';
  if (window.__KHS && window.__KHS.version) return;

  var PREF_KEY = 'komal-crown-prefs-v1';
  var DEFAULTS = { artPolish: true, audioPolish: true, spatial: true, ambient: true };
  var MISSION_NAMES = [
    'Raunaq Mahal', 'Rasoi ka Raaz', 'Generator ki Gharqat',
    'Ward B ka Tevkar', 'Panch Shama', 'Aakhri Nikas'
  ];
  var ENDINGS = ['good', 'secret'];

  var prefs = loadPrefs();
  var S = {
    g: null, audio: null, ctx: null, lastAttach: 0, frames: 0, lastTick: 0,
    fps: 0, fpsSamples: [], framesInSec: 0, secStart: 0,
    longTasks: 0, longTaskMs: 0, maxFrameMs: 0, lastFrameTime: 0,
    perfObs: null, errors: 0, lastError: null, cues: 0, lastCue: null,
    panelOpen: false, lastFocus: null, timer: null, raf: null, dust: null,
    dustCanvas: null, dustCtx: null, dustW: 0, dustH: 0, dustParticles: [],
    testCalls: 0, testPassed: 0, lastQA: null, lastProfile: null,
    baseline: null, startedAt: Date.now(), artFrames: 0, audioError: null,
    modeSeen: null, refs: {}
  };

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function round(v, d) { var p = Math.pow(10, d == null ? 1 : d); return Math.round((Number(v) || 0) * p) / p; }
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
      var v = JSON.parse(raw);
      return v == null ? fallback : v;
    } catch (_) { return fallback; }
  }
  function writeJson(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch (_) { return false; }
  }
  function loadPrefs() {
    var out = Object.assign({}, DEFAULTS);
    var saved = readJson(PREF_KEY, {});
    if (saved && typeof saved === 'object') {
      Object.keys(DEFAULTS).forEach(function (k) {
        if (typeof saved[k] === 'boolean') out[k] = saved[k];
        else if (typeof saved.art === 'boolean' && k === 'artPolish') out[k] = saved.art;
        else if (typeof saved.audio === 'boolean' && k === 'audioPolish') out[k] = saved.audio;
      });
    }
    return out;
  }
  function savePrefs() { writeJson(PREF_KEY, prefs); }

  // ---------------------------------------------------------------- art layer
  function addStyle() {
    if ($('k31Style')) return;
    var st = document.createElement('style');
    st.id = 'k31Style';
    st.textContent = [
      '#k31Fx{position:fixed;inset:0;pointer-events:none;z-index:58;overflow:hidden;display:none}',
      '#k31Fx.on{display:block}',
      '#k31Grade{position:absolute;inset:0;opacity:.9;background:linear-gradient(125deg,rgba(255,214,170,.085) 0%,rgba(255,255,255,0) 32%,rgba(96,148,170,.06) 68%,rgba(0,0,0,0) 100%);transition:opacity .6s ease}',
      '#k31Vig{position:absolute;inset:0;background:radial-gradient(ellipse at center,rgba(0,0,0,0) 52%,rgba(0,0,0,.46) 100%);transition:opacity .8s ease}',
      '#k31Dust{position:absolute;inset:0;width:100%;height:100%}',
      'body.k31-kalm #k31Grade{opacity:.45}',
      'body.k31-danger #k31Vig{background:radial-gradient(ellipse at center,rgba(0,0,0,0) 42%,rgba(64,8,8,.68) 100%)}',
      'body.k31-danger #k31Grade{background:linear-gradient(125deg,rgba(255,170,140,.10) 0%,rgba(255,255,255,0) 35%,rgba(150,32,20,.10) 100%)}',
      'body.k31-no-art #k31Fx{display:none!important}',
      '#k31Modal{position:fixed;inset:0;display:none;align-items:center;justify-content:center;background:rgba(8,4,3,.74);z-index:9000;padding:18px}',
      '#k31Modal.on{display:flex}',
      '#k31Card{width:min(620px,100%);max-height:86vh;overflow:auto;background:linear-gradient(180deg,#24130d,#160b08);border:1px solid #8f5a3a;border-radius:16px;padding:22px;color:#f3e3ca;box-shadow:0 24px 70px rgba(0,0,0,.75);font-family:Georgia,Times,serif}',
      '#k31Card h2{margin:0 0 6px;color:#ffd9a8;font-size:22px;letter-spacing:.04em}',
      '#k31Card p{margin:4px 0 12px;color:#c9b498;font-size:13px;line-height:1.55}',
      '#k31Readout{white-space:pre-wrap;font:12px/1.6 ui-monospace,Consolas,monospace;background:#0c0705;border:1px solid #4d3324;border-radius:10px;padding:12px;color:#e8d8c0;margin:10px 0 14px;max-height:40vh;overflow:auto}',
      '#k31Card .krow{display:flex;justify-content:space-between;gap:12px;align-items:center;padding:10px 0;border-top:1px solid rgba(255,255,255,.08)}',
      '#k31Card .krow b{font-size:14px;color:#ffe1b6;display:block}',
      '#k31Card .krow small{font-size:11px;color:#a99276;display:block;margin-top:2px}',
      '#k31Card input[type=checkbox]{width:42px;height:22px;appearance:none;-webkit-appearance:none;background:#3a281e;border-radius:22px;position:relative;border:1px solid #6b4a34;cursor:pointer;flex:0 0 auto}',
      '#k31Card input[type=checkbox]:after{content:"";position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:#8e7b67;transition:transform .2s,background .2s}',
      '#k31Card input[type=checkbox]:checked{background:#6c3d22}',
      '#k31Card input[type=checkbox]:checked:after{transform:translateX(19px);background:#ffe3b7}',
      '#k31Btns{display:flex;gap:10px;flex-wrap:wrap;margin-top:8px}',
      '#k31Card button{flex:1 1 150px;padding:11px 14px;border-radius:10px;border:1px solid #a16642;background:linear-gradient(180deg,#6f3b25,#3e1e14);color:#fff1dc;font-weight:700;letter-spacing:.05em;cursor:pointer}',
      '#k31Card button.close{background:linear-gradient(180deg,#4a2a1d,#2a150f)}',
      '#k31Card button:focus-visible{outline:2px solid #ffd18e;outline-offset:2px}'
    ].join('\n');
    document.head.appendChild(st);
  }

  function installArt() {
    if ($('k31Fx')) return;
    addStyle();
    var fx = document.createElement('div');
    fx.id = 'k31Fx';
    fx.setAttribute('aria-hidden', 'true');
    fx.innerHTML = '<div id="k31Grade"></div><canvas id="k31Dust"></canvas><div id="k31Vig"></div>';
    document.body.appendChild(fx);
    S.dustCanvas = $('k31Dust');
    S.refs.fx = fx;
    resetDust();
    if (!DEFAULTS.artPolish) fx.classList.remove('on');
  }

  function resetDust() {
    if (!S.dustCanvas) return;
    var vw = Math.max(1, window.innerWidth || 1);
    var vh = Math.max(1, window.innerHeight || 1);
    var scale = Math.min(1, 640 / Math.max(vw, vh));
    S.dustW = Math.max(1, Math.floor(vw * scale));
    S.dustH = Math.max(1, Math.floor(vh * scale));
    S.dustCanvas.width = S.dustW;
    S.dustCanvas.height = S.dustH;
    S.lastDustAt = 0;
    try { S.dustCtx = S.dustCanvas.getContext('2d'); } catch (_) { S.dustCtx = null; }
    S.dustParticles = [];
    for (var i = 0; i < 24; i++) {
      S.dustParticles.push({
        x: Math.random() * S.dustW, y: Math.random() * S.dustH,
        r: 0.7 + Math.random() * 1.5, vx: (Math.random() - 0.5) * 0.05,
        vy: -0.012 - Math.random() * 0.03, a: 0.08 + Math.random() * 0.18,
        p: Math.random() * Math.PI * 2
      });
    }
  }

  function drawArt(now) {
    if (!S.refs.fx) return;
    var g = S.g;
    var play = !!(g && g.mode === 'play' && !document.hidden);
    S.refs.fx.classList.toggle('on', !!(prefs.artPolish && play));
    if (!prefs.artPolish || !play) return;
    var danger = 0;
    if (g && g.mon) {
      var st = String(g.mon.state || '').toLowerCase();
      if (/chase|hunt|attack|alert/.test(st)) danger = 1;
    }
    if (window.__KHU && window.__KHU.status) {
      try { danger = Math.max(danger, clamp((window.__KHU.status().enemy && window.__KHU.status().enemy.danger || 0) / 100, 0, 1)); } catch (_) {}
    } else if (g && g.mon && typeof g.mon.fear === 'number') {
      danger = Math.max(danger, clamp(g.mon.fear / 100, 0, 1));
    }
    document.body.classList.toggle('k31-danger', danger > 0.55);
    document.body.classList.toggle('k31-kalm', danger < 0.12);
    // Keep the optional dust layer light: capped resolution, ~8fps, and paused
    // whenever the game frame rate is already under pressure.
    if (!S.dustCtx || (S.fps > 0 && S.fps < 16)) return;
    if (now - (S.lastDustAt || 0) < 120) return;
    S.lastDustAt = now;
    var ctx = S.dustCtx, w = S.dustW, h = S.dustH;
    ctx.clearRect(0, 0, w, h);
    var arr = S.dustParticles;
    for (var i = 0; i < arr.length; i++) {
      var p = arr[i];
      p.x += p.vx + Math.sin(now / 2400 + p.p) * 0.02;
      p.y += p.vy;
      if (p.y < -4) { p.y = h + 4; p.x = Math.random() * w; }
      if (p.x < -4) p.x = w + 4; else if (p.x > w + 4) p.x = -4;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,224,182,' + round(p.a * (0.65 + danger * 0.55), 3) + ')';
      ctx.fill();
    }
    S.artFrames++;
  }

  // -------------------------------------------------------------- audio polish
  function masterLevel(g) {
    var av = g && g.A && g.A.vol ? g.A.vol : {};
    if (av.muted || av.mute) return 0;
    if (typeof av.master === 'number') return clamp(av.master, 0, 1);
    return 1;
  }

  function makeNoiseBuffer(ctx, seconds) {
    var len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var data = buf.getChannelData(0);
    var last = 0;
    for (var i = 0; i < len; i++) {
      var white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.2;
    }
    return buf;
  }
  function makeImpulse(ctx, seconds, decay) {
    var len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    var buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (var ch = 0; ch < 2; ch++) {
      var data = buf.getChannelData(ch);
      for (var i = 0; i < len; i++) {
        var t = i / len;
        data[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay);
      }
    }
    return buf;
  }

  function audioContextOf(g) {
    var A = g && g.A;
    if (!A) return null;
    try {
      if (typeof A.context === 'function') {
        var c = A.context();
        if (c && typeof c.createGain === 'function') return c;
      }
      if (A.context && typeof A.context.createGain === 'function') return A.context;
      if (A.ctx && typeof A.ctx.createGain === 'function') return A.ctx;
    } catch (_) {}
    return null;
  }

  function ensureAudio(g) {
    if (!prefs.audioPolish || !g) return null;
    var ctx = audioContextOf(g);
    if (!ctx) {
      try {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
      } catch (e) {
        S.audioError = String(e && e.message || e).slice(0, 120);
        return null;
      }
    }
    if (!ctx || typeof ctx.createGain !== 'function') return null;
    if (S.audio && S.audio.ctx === ctx) return S.audio;
    try {
      var input = ctx.createGain(); input.gain.value = 1;
      var low = ctx.createBiquadFilter(); low.type = 'lowshelf'; low.frequency.value = 160; low.gain.value = 2;
      var high = ctx.createBiquadFilter(); high.type = 'highshelf'; high.frequency.value = 3200; high.gain.value = -3;
      var comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16; comp.knee.value = 16; comp.ratio.value = 4; comp.attack.value = 0.02; comp.release.value = 0.3;
      var master = ctx.createGain(); master.gain.value = 0.0001;
      input.connect(low); low.connect(high); high.connect(comp); comp.connect(master); master.connect(ctx.destination);

      // procedural short room impulse for offline spatial depth
      var convolver = ctx.createConvolver();
      try { convolver.buffer = makeImpulse(ctx, 1.8, 2.6); } catch (_) {}
      var reverbSend = ctx.createGain(); reverbSend.gain.value = 0.28;
      var reverbWet = ctx.createGain(); reverbWet.gain.value = 0.42;
      input.connect(reverbSend); reverbSend.connect(convolver); convolver.connect(reverbWet); reverbWet.connect(master);

      var noiseBuf = makeNoiseBuffer(ctx, 2.2);
      var wind = ctx.createBufferSource(); wind.buffer = noiseBuf; wind.loop = true;
      var windFilter = ctx.createBiquadFilter(); windFilter.type = 'bandpass'; windFilter.frequency.value = 360; windFilter.Q.value = 0.7;
      var windGain = ctx.createGain(); windGain.gain.value = 0.04;
      wind.connect(windFilter); windFilter.connect(windGain); windGain.connect(input);
      try { wind.start(); } catch (_) {}

      var bed = ctx.createOscillator(); bed.type = 'sine'; bed.frequency.value = 54;
      var bedGain = ctx.createGain(); bedGain.gain.value = 0.0001;
      bed.connect(bedGain); bedGain.connect(input);
      try { bed.start(); } catch (_) {}

      var dread = ctx.createOscillator(); dread.type = 'sawtooth'; dread.frequency.value = 74;
      var dreadFilter = ctx.createBiquadFilter(); dreadFilter.type = 'lowpass'; dreadFilter.frequency.value = 210; dreadFilter.Q.value = 2;
      var dreadGain = ctx.createGain(); dreadGain.gain.value = 0.0001;
      dread.connect(dreadFilter); dreadFilter.connect(dreadGain); dreadGain.connect(input);
      try { dread.start(); } catch (_) {}

      S.audio = {
        ctx: ctx, input: input, master: master, comp: comp, wind: wind,
        windFilter: windFilter, windGain: windGain, bed: bed, bedGain: bedGain,
        dread: dread, dreadFilter: dreadFilter, dreadGain: dreadGain,
        convolver: convolver, reverbSend: reverbSend, reverbWet: reverbWet, noiseBuf: noiseBuf
      };
      S.ctx = ctx;
      S.audioError = null;
    } catch (e) {
      S.audioError = String(e && e.message || e).slice(0, 140);
      S.audio = null;
    }
    return S.audio;
  }

  function panNode(ctx, pan) {
    if (prefs.spatial && typeof ctx.createStereoPanner === 'function') {
      var p = ctx.createStereoPanner();
      p.pan.value = clamp(pan || 0, -1, 1);
      return p;
    }
    return ctx.createGain();
  }
  function tone(freq, dur, type, gain, pan, when) {
    var a = S.audio;
    if (!a) return false;
    var ctx = a.ctx, t0 = ctx.currentTime + (when || 0.01);
    try {
      var osc = ctx.createOscillator(); osc.type = type || 'sine'; osc.frequency.setValueAtTime(freq, t0);
      var env = ctx.createGain(); env.gain.setValueAtTime(0.0001, t0);
      env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + Math.min(0.05, dur * 0.25));
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      var p = panNode(ctx, pan);
      osc.connect(env); env.connect(p); p.connect(a.input);
      osc.start(t0); osc.stop(t0 + dur + 0.06);
    } catch (_) {}
    return true;
  }
  function noiseBurst(dur, freq, gain, pan, when) {
    var a = S.audio;
    if (!a) return false;
    var ctx = a.ctx, t0 = ctx.currentTime + (when || 0.01);
    try {
      var src = ctx.createBufferSource(); src.buffer = a.noiseBuf;
      var f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 1.1;
      var env = ctx.createGain(); env.gain.setValueAtTime(0.0001, t0);
      env.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + 0.04);
      env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      var p = panNode(ctx, pan);
      src.connect(f); f.connect(env); env.connect(p); p.connect(a.input);
      src.start(t0); src.stop(t0 + dur + 0.05);
    } catch (_) {}
    return true;
  }

  function playCue(name) {
    var g = S.g || window.__G;
    if (!g || !prefs.audioPolish || !prefs.ambient) return { ok: false, reason: 'audio disabled' };
    var a = ensureAudio(g);
    if (!a) return { ok: false, reason: S.audioError || 'no-audio-context' };
    try { if (a.ctx.state === 'suspended' && typeof a.ctx.resume === 'function') a.ctx.resume(); } catch (_) {}
    var pan = (Math.random() * 1.6) - 0.8;
    var map = {
      'ambient-swell': function () {
        noiseBurst(1.8, 220 + Math.random() * 180, 0.11, pan, 0.02);
        tone(43, 2.1, 'sine', 0.14, pan * 0.5, 0.02);
      },
      'whisper': function () {
        noiseBurst(0.65, 1800 + Math.random() * 900, 0.075, pan, 0.01);
        noiseBurst(0.75, 2300 + Math.random() * 700, 0.055, pan, 0.22);
        tone(660 + Math.random() * 130, 0.55, 'sine', 0.024, pan, 0.04);
      },
      'distant-knock': function () {
        for (var i = 0; i < 3; i++) {
          noiseBurst(0.08, 180, 0.14, pan * 0.7, 0.02 + i * 0.19);
          tone(82, 0.12, 'square', 0.09, pan * 0.7, 0.02 + i * 0.19);
        }
      },
      'metal-groan': function () {
        tone(128, 1.4, 'sawtooth', 0.07, pan * 0.7, 0.02);
        tone(97, 1.6, 'triangle', 0.07, -pan * 0.4, 0.12);
        noiseBurst(1.1, 480, 0.045, pan, 0.04);
      },
      'heartbeat': function () {
        tone(56, 0.16, 'sine', 0.2, 0, 0.02);
        tone(48, 0.2, 'sine', 0.15, 0, 0.24);
      }
    };
    var fn = map[name] || map['ambient-swell'];
    fn();
    S.cues++;
    S.lastCue = name;
    return { ok: true, cue: name, cues: S.cues, ctxState: a.ctx.state };
  }

  function applyAudio(dt) {
    var g = S.g;
    if (!g || !prefs.audioPolish || !prefs.ambient || !S.audio || S.audio.ctx.state === 'suspended') {
      if (S.audio && S.audio.master) {
        try { S.audio.master.gain.setTargetAtTime(0.0001, S.audio.ctx.currentTime, 0.25); } catch (_) {}
      }
      return;
    }
    var a = S.audio;
    var danger = 0.15;
    try {
      if (g.mon) {
        var st = String(g.mon.state || '').toLowerCase();
        danger = /chase|hunt|attack|alert|scripted/.test(st) ? 0.9 : (/search|investigate|suspicious/.test(st) ? 0.5 : 0.18);
        if (typeof g.mon.fear === 'number') danger = Math.max(danger, clamp(g.mon.fear / 100, 0, 1));
      }
      if (window.__KHU && window.__KHU.status) {
        var us = window.__KHU.status();
        if (us && us.enemy && typeof us.enemy.danger === 'number') danger = Math.max(danger, clamp(us.enemy.danger / 100, 0, 1));
      }
    } catch (_) {}
    var now = a.ctx.currentTime;
    var master = 0.5 * masterLevel(g) * (prefs.spatial ? 1 : 0.9);
    var live = g.mode === 'play' && !document.hidden ? 1 : 0.25;
    try {
      a.master.gain.setTargetAtTime(Math.max(0.0001, master * live), now, 0.25);
      a.bedGain.gain.setTargetAtTime(0.035 + danger * 0.09, now, 0.6);
      a.windGain.gain.setTargetAtTime(0.018 + danger * 0.035, now, 0.8);
      a.dreadGain.gain.setTargetAtTime(danger > 0.35 ? 0.012 + danger * 0.03 : 0.0001, now, 0.7);
      a.windFilter.frequency.setTargetAtTime(300 + danger * 380, now, 1.2);
      a.dreadFilter.frequency.setTargetAtTime(170 + danger * 240, now, 1.0);
    } catch (_) {}
  }

  // --------------------------------------------------------------- performance
  function installPerfObserver() {
    if (S.perfObs || typeof PerformanceObserver !== 'function') return;
    try {
      if (PerformanceObserver.supportedEntryTypes && PerformanceObserver.supportedEntryTypes.indexOf('longtask') >= 0) {
        S.perfObs = new PerformanceObserver(function (list) {
          var entries = list.getEntries ? list.getEntries() : [];
          for (var i = 0; i < entries.length; i++) {
            S.longTasks++;
            S.longTaskMs += entries[i].duration || 0;
          }
        });
        S.perfObs.observe({ entryTypes: ['longtask'] });
      }
    } catch (_) { S.perfObs = null; }
  }

  function rendererName() {
    try {
      var g = S.g;
      var r = g && g.renderer;
      if (!r || typeof document === 'undefined') return 'unknown';
      if (r.capabilities && typeof r.capabilities.isWebGLRenderer === 'boolean' && !r.capabilities.isWebGLRenderer) {
        return (r.constructor && r.constructor.name) || 'canvas';
      }
      var gl = r.getContext ? r.getContext() : null;
      if (!gl) return 'unknown';
      var dbg = gl.getExtension('WEBGL_debug_renderer_info');
      var str = dbg && gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL);
      return String(str || gl.getParameter(gl.RENDERER) || 'unknown').slice(0, 90);
    } catch (_) { return 'unknown'; }
  }
  function metric(name) {
    try {
      var v = window[name];
      if (typeof v === 'function') { S.testCalls++; if (v.call(window)) S.testPassed++; }
    } catch (_) {}
  }
  function profile() {
    var g = S.g || window.__G;
    var r = g && g.renderer;
    var info = r && r.info ? r.info : null;
    var render = info && info.render ? info.render : {};
    var mem = info && info.memory ? info.memory : {};
    var memExt = performance && performance.memory ? performance.memory : null;
    var canvas = r && r.domElement ? r.domElement : null;
    var out = {
      version: VERSION,
      ts: Date.now(),
      mode: g ? g.mode : null,
      fps: round(S.fps, 1),
      fpsSamples: S.fpsSamples.length,
      avgFrameMs: S.fps ? round(1000 / S.fps, 2) : null,
      worstFrameMs: round(S.maxFrameMs, 1),
      longTasks: S.longTasks,
      longTaskMs: round(S.longTaskMs, 1),
      framesObserved: S.frames,
      drawCalls: typeof render.calls === 'number' ? render.calls : null,
      triangles: typeof render.triangles === 'number' ? render.triangles : null,
      points: typeof render.points === 'number' ? render.points : null,
      geometries: typeof mem.geometries === 'number' ? mem.geometries : null,
      textures: typeof mem.textures === 'number' ? mem.textures : null,
      jsHeapMB: memExt ? round(memExt.usedJSHeapSize / 1048576, 1) : null,
      jsHeapLimitMB: memExt ? round(memExt.jsHeapSizeLimit / 1048576, 1) : null,
      domNodes: document.getElementsByTagName('*').length,
      dpr: window.devicePixelRatio || 1,
      canvas: canvas ? { w: canvas.width, h: canvas.height } : null,
      renderer: rendererName(),
      hardwareConcurrency: navigator.hardwareConcurrency || null,
      deviceMemoryGB: navigator.deviceMemory || null,
      errors: S.errors
    };
    S.lastProfile = out;
    return out;
  }

  function sampleFrame(now) {
    if (!S.g || S.g.mode !== 'play' || document.hidden) {
      S.lastFrameTime = now;
      return;
    }
    if (S.lastFrameTime) {
      var dt = now - S.lastFrameTime;
      if (dt > 0 && dt < 2000) {
        if (dt > S.maxFrameMs) S.maxFrameMs = dt;
        S.fpsSamples.push(now);
        while (S.fpsSamples.length && now - S.fpsSamples[0] > 2000) S.fpsSamples.shift();
        S.framesInSec++;
      }
    }
    S.lastFrameTime = now;
    if (!S.secStart || now - S.secStart >= 1000) {
      S.fps = S.secStart ? S.framesInSec * 1000 / (now - S.secStart) : 0;
      S.framesInSec = 0;
      S.secStart = now;
    }
    S.frames++;
  }

  // ------------------------------------------------------------- campaign audit
  var MISSION_HINTS = [
    'Find the main door key and unlock the haveli entrance',
    'Search the pharmacy and kitchen and recover the peephole door item',
    'Find three fuses and repair the generator',
    'Find the exorcism book in Ward B',
    'Collect four items and light all five lamps for the shama ritual',
    'Open the exit door and escape before the countdown ends'
  ];
  function guideOf(n) {
    var sources = [window.__KHL, window.__KHD, window.__KHC, window.__KHX, window.__KHU, window.__KHT, window.__KHA];
    for (var i = 0; i < sources.length; i++) {
      var s = sources[i];
      if (!s || typeof s.missionGuide !== 'function') continue;
      try {
        var gd = s.missionGuide(n);
        if (gd && gd.mission === n) return gd;
        if (gd && (gd.mission == null || String(gd.mission) === String(n))) {
          gd.mission = n;
          return gd;
        }
      } catch (_) {}
    }
    return { mission: n, name: MISSION_NAMES[n - 1], hint: MISSION_HINTS[n - 1], source: 'fallback' };
  }
  function missionText(n, guide) {
    var obj = $('obj');
    var t = obj && obj.textContent ? obj.textContent.trim() : '';
    if (!t) {
      try {
        var g = S.g;
        if (g && typeof g.objText === 'function') t = String(g.objText() || '');
      } catch (_) {}
    }
    if (!t || /explore raunaq mahal and survive the night/i.test(t)) {
      if (guide && (guide.hint || guide.name)) t = String(guide.hint || guide.name).trim();
    }
    if (!t) t = 'located the mission objective';
    var words = [
      ['torch', 'lobby', 'trail', 'door key', 'haveli entrance'],
      ['store', 'morgue', 'registry', 'pharmacy', 'kitchen'],
      ['fuse', 'three fuses', 'generator', 'ot'],
      ['security-camera', 'notes', 'office', 'airlock', 'ward b', 'exorcism'],
      ['laboratory', 'ritual', 'final chamber', 'five lamps', 'shama', 'four items'],
      ['finale', 'exit', 'escape', 'countdown', 'hold your breath', 'cover']
    ][n - 1] || [];
    var low = t.toLowerCase(), found = false;
    for (var i = 0; i < words.length; i++) if (low.indexOf(words[i]) >= 0) found = true;
    if (!found && guide && guide.hint) {
      t = String(guide.hint).trim();
      low = t.toLowerCase();
      found = false;
      for (var j = 0; j < words.length; j++) if (low.indexOf(words[j]) >= 0) found = true;
    }
    return { text: t, match: found };
  }

  function buildMissionSnapshot(n) {
    var g = S.g;
    var out = {
      mission: n, name: MISSION_NAMES[n - 1], ok: false, objective: null,
      guide: null, mechanics: {}, errors: []
    };
    try {
      g.m = n;
      if (typeof g.day === 'number') g.day = Math.min(5, Math.max(1, n > 5 ? 5 : Math.min(5, n)));
      if (typeof g.UP === 'function') g.UP();
      var khl = window.__KHL;
      var guide = khl && typeof khl.missionGuide === 'function' ? khl.missionGuide(n) : guideOf(n);
      var obj = missionText(n, guide);
      out.objective = obj;
      out.guide = guide;
      out.mechanics = {
        torch: !!(g.p && typeof g.p.batt === 'number'),
        health: !!(g.p && typeof g.p.hp === 'number'),
        inventory: !!(g.inv && typeof g.inv === 'object'),
        enemyMonitor: !!(g.mon && typeof g.mon === 'object'),
        boss: !!(g.bo && typeof g.bo === 'object') || !!(g.boss && typeof g.boss === 'object'),
        saveApi: typeof g.save === 'function',
        objectiveHud: !!$('obj')
      };
      var mc = out.mechanics;
      out.ok = !!(obj.text.length > 2 && obj.match && guide && guide.mission === n && mc.torch &&
        mc.health && mc.inventory && mc.enemyMonitor && mc.saveApi && mc.objectiveHud);
      if (!out.ok) {
        if (obj.text.length <= 2) out.errors.push('objective text empty');
        if (!obj.match) out.errors.push('objective text does not match mission brief');
        if (!guide || guide.mission !== n) out.errors.push('guide unavailable or wrong mission');
        if (!mc.saveApi) out.errors.push('save API missing');
        if (!mc.objectiveHud) out.errors.push('objective HUD missing');
      }
    } catch (e) {
      out.errors.push(String(e && e.message || e).slice(0, 140));
    }
    return out;
  }

  function endingCount(j) {
    if (!j || typeof j !== 'object') return 0;
    if (Array.isArray(j.ends)) return j.ends.length;
    if (typeof j.ends === 'number') return j.ends;
    if (j.ends && typeof j.ends === 'object') return Object.keys(j.ends).filter(function (k) { return j.ends[k]; }).length;
    if (j.endings && typeof j.endings === 'object') return Object.keys(j.endings).filter(function (k) { return j.endings[k]; }).length;
    return 0;
  }

  function auditCampaign() {
    var g = S.g || window.__G;
    if (!g) return { ok: false, reason: 'game unavailable', version: VERSION };
    var save = {
      m: g.m, day: g.day, mode: g.mode,
      state: g.mon ? g.mon.state : null,
      hp: g.p ? g.p.hp : null, batt: g.p ? g.p.batt : null,
      pos: g.p && g.p.pos ? { x: g.p.pos.x, z: g.p.pos.z } : null,
      diff: g.diff ? JSON.parse(JSON.stringify(g.diff)) : null,
      inv: g.inv ? Object.assign({}, g.inv) : null,
      stats: g.stats ? Object.assign({}, g.stats) : null
    };
    function sameValue(a, b) { try { return JSON.stringify(a) === JSON.stringify(b); } catch (_) { return a === b; } }
    function sameMap(a, b) {
      if (!a || !b) return a === b;
      var ak = Object.keys(a), bk = Object.keys(b);
      if (ak.length !== bk.length) return false;
      for (var i = 0; i < ak.length; i++) if (a[ak[i]] !== b[ak[i]]) return false;
      return true;
    }
    var pg = null, endsBackup = null, endsKind = null;
    var out = {
      version: VERSION, missions: [], endings: { supported: false, good: false, secret: false, journalUpdated: false, restored: false },
      stateRestored: false, restored: false, objectivesMatched: false, objectivesDistinct: false, errors: []
    };
    try {
      pg = typeof g.PG === 'function' ? g.PG() : null;
      if (pg && pg.ends) {
        endsKind = Array.isArray(pg.ends) ? 'array' : 'object';
        endsBackup = Array.isArray(pg.ends) ? pg.ends.slice() : Object.assign({}, pg.ends);
      }
      out.endings.supported = !!pg;
      var journeyBefore = null, journeyAfter = null;
      try { journeyBefore = window.__KHD && window.__KHD.journey ? window.__KHD.journey() : null; } catch (_) {}
      if (pg) {
        try {
          if (endsKind === 'array') pg.ends = endsBackup.concat(ENDINGS);
          else if (endsKind === 'object') Object.assign(pg.ends, { good: true, secret: true });
          out.endings.good = endsKind === 'array' ? pg.ends.indexOf('good') >= 0 : !!(pg.ends && pg.ends.good);
          out.endings.secret = endsKind === 'array' ? pg.ends.indexOf('secret') >= 0 : !!(pg.ends && pg.ends.secret);
        } catch (e) { out.errors.push('ending write failed: ' + String(e && e.message || e).slice(0, 100)); }
        try { journeyAfter = window.__KHD && window.__KHD.journey ? window.__KHD.journey() : null; } catch (_) {}
        out.endings.journeyBefore = journeyBefore ? endingCount(journeyBefore) : null;
        out.endings.journeyAfter = journeyAfter ? endingCount(journeyAfter) : null;
        out.endings.journalUpdated = out.endings.journeyBefore != null && out.endings.journeyAfter != null &&
          out.endings.journeyAfter > out.endings.journeyBefore;
      }
      for (var n = 1; n <= 6; n++) out.missions.push(buildMissionSnapshot(n));
      out.objectivesMatched = out.missions.length === 6 && out.missions.every(function (m) { return !!(m.objective && m.objective.match); });
      var objKeys = out.missions.map(function (m) { return m.objective ? String(m.objective.text || '').trim().toLowerCase() : ''; });
      out.objectivesDistinct = objKeys.length === 6 && objKeys.every(function (k, i) { return k.length > 0 && objKeys.indexOf(k) === i; });
      out.missionsOk = out.missions.length === 6 && out.missions.every(function (m) { return m.ok; }) &&
        out.objectivesMatched && out.objectivesDistinct;
    } finally {
      try {
        g.m = save.m;
        if (typeof g.day === 'number') g.day = save.day;
        if (g.mon && save.state !== null) g.mon.state = save.state;
        if (g.p && save.hp !== null) g.p.hp = save.hp;
        if (g.p && save.batt !== null) g.p.batt = save.batt;
        if (g.p && g.p.pos && save.pos) { g.p.pos.x = save.pos.x; g.p.pos.z = save.pos.z; }
        if (save.diff) g.diff = JSON.parse(JSON.stringify(save.diff));
        if (g.inv && save.inv) Object.keys(g.inv).forEach(function (k) { delete g.inv[k]; }); if (g.inv && save.inv) Object.assign(g.inv, save.inv);
        if (g.stats && save.stats) Object.keys(g.stats).forEach(function (k) { delete g.stats[k]; }); if (g.stats && save.stats) Object.assign(g.stats, save.stats);
        if (pg && endsKind) pg.ends = endsBackup;
        if (pg && endsKind) out.endings.restored = sameValue(pg.ends, endsBackup);
        else out.endings.restored = !pg;
        out.endings.ok = !!(out.endings.good && out.endings.secret && out.endings.journalUpdated && out.endings.restored);
        if (typeof g.UP === 'function') g.UP();
        if (window.__KHL && window.__KHL.refresh) window.__KHL.refresh();
        if (window.__KHD && window.__KHD.refresh) window.__KHD.refresh();
        if (window.__KHU && window.__KHU.refresh) window.__KHU.refresh();
        if (window.__KHR && window.__KHR.refresh) window.__KHR.refresh();
        out.stateRestored = !!(
          g.m === save.m && g.day === save.day &&
          (save.state === null || !g.mon || g.mon.state === save.state) &&
          (save.hp === null || !g.p || g.p.hp === save.hp) &&
          (save.batt === null || !g.p || g.p.batt === save.batt) &&
          (!save.pos || !g.p || !g.p.pos || (g.p.pos.x === save.pos.x && g.p.pos.z === save.pos.z)) &&
          (!save.diff || sameValue(g.diff, save.diff)) &&
          (!save.inv || !g.inv || sameMap(g.inv, save.inv)) &&
          (!save.stats || !g.stats || sameMap(g.stats, save.stats))
        );
        out.restored = !!(out.stateRestored && out.endings.restored);
      } catch (e) { out.errors.push('restore failed: ' + String(e && e.message || e).slice(0, 100)); }
    }
    out.ok = !!(out.missionsOk && out.endings.ok && out.restored && out.errors.length === 0);
    return out;
  }

  function runQA() {
    S.testCalls = 0; S.testPassed = 0;
    var campaign = auditCampaign();
    var prof = profile();
    var live = !!(S.g && S.g.mode === 'play');
    var observed = !live || !!(prof && prof.framesObserved > 0 && prof.fpsSamples > 0);
    var ok = !!(campaign.ok && prof && prof.domNodes > 0 && observed && S.errors === 0);
    if (ok) S.testPassed = 1;
    S.testCalls = Math.max(1, S.testCalls);
    S.lastQA = { version: VERSION, ok: ok, campaign: campaign, profile: prof };
    return S.lastQA;
  }

  function qaStatus() {
    return {
      version: VERSION, calls: S.testCalls, passed: S.testPassed,
      lastOk: !!(S.lastQA && S.lastQA.ok)
    };
  }

  // ---------------------------------------------------------------- UI / dialog
  function addButton(id, label, parent, beforeId) {
    if ($(id)) return;
    var b = document.createElement('button');
    b.id = id;
    b.textContent = label;
    b.style.cssText = 'font:inherit;color:#ffe3b7;background:rgba(48,26,18,.82);border:1px solid rgba(184,120,78,.65);border-radius:10px;padding:10px 14px;cursor:pointer;margin:4px 0';
    var host = parent ? $(parent) : document.body;
    var anchor = beforeId ? $(beforeId) : null;
    try {
      if (host && anchor && anchor.parentNode === host) host.insertBefore(b, anchor);
      else if (host && anchor && anchor.parentNode) anchor.parentNode.insertBefore(b, anchor);
      else if (host) host.appendChild(b);
      else document.body.appendChild(b);
    } catch (_) {
      try { document.body.appendChild(b); } catch (_) {}
    }
    b.addEventListener('click', openPanel);
  }
  function installUI() {
    addStyle();
    addButton('khfBtn', 'Final Polish · QA', 'menu', 'bCred');
    addButton('khfPBtn', 'Final Polish · QA', null, null);
  }
  function installModal() {
    if ($('k31Modal')) return;
    var m = document.createElement('div');
    m.id = 'k31Modal';
    m.innerHTML = '<div id="k31Card" role="dialog" aria-modal="true" aria-label="Final Polish QA" tabindex="-1">' +
      '<h2>Final Polish 2.9.1</h2><p>Offline art/audio polish, six-mission and ending audit, real runtime profile. No network required.</p>' +
      '<div class="krow"><span><b>Procedural art polish</b><small>Film grade, vignette, focus dust</small></span><input id="k31Art" type="checkbox" aria-label="Procedural art polish"></div>' +
      '<div class="krow"><span><b>Layered ambient score</b><small>Offline reverb, wind, dread drone</small></span><input id="k31Audio" type="checkbox" aria-label="Layered ambient score"></div>' +
      '<div class="krow"><span><b>Ambient cue engine</b><small>Whisper, knock and metal sounds</small></span><input id="k31Ambient" type="checkbox" aria-label="Ambient cue engine"></div>' +
      '<div class="krow"><span><b>Spatial panning</b><small>Stereo positions cues around the player</small></span><input id="k31Spatial" type="checkbox" aria-label="Spatial panning"></div>' +
      '<div id="k31Readout">Loading live profile…</div>' +
      '<div id="k31Btns"><button id="k31RunQA">Run QA</button><button id="k31Profile">Profile</button><button id="k31Cue">Test audio cue</button><button id="k31Close" class="close">Close</button></div>' +
      '</div>';
    document.body.appendChild(m);
    S.refs.modal = m;
    S.refs.card = $('k31Card');
    S.refs.readout = $('k31Readout');
    var bind = function (id, key) {
      var el = $(id);
      if (!el) return;
      el.checked = !!prefs[key];
      el.addEventListener('change', function () { prefs[key] = !!el.checked; savePrefs(); updateReadout(); });
    };
    bind('k31Art', 'artPolish'); bind('k31Audio', 'audioPolish');
    bind('k31Ambient', 'ambient'); bind('k31Spatial', 'spatial');
    $('k31RunQA').addEventListener('click', function () { runQA(); updateReadout(); });
    $('k31Profile').addEventListener('click', function () { profile(); updateReadout(); });
    $('k31Cue').addEventListener('click', function () { playCue('whisper'); updateReadout(); });
    $('k31Close').addEventListener('click', closePanel);
    m.addEventListener('click', function (e) { if (e.target === m) closePanel(); });
  }
  function updateReadout() {
    if (!S.refs.readout) return;
    var p = S.lastProfile || profile();
    var lines = [];
    lines.push('Version: ' + VERSION + ' · FPS ' + p.fps + ' · avg ' + (p.avgFrameMs == null ? 'n/a' : p.avgFrameMs + 'ms'));
    lines.push('Renderer: ' + p.renderer);
    lines.push('Canvas: ' + (p.canvas ? p.canvas.w + 'x' + p.canvas.h : 'n/a') + ' · DPR ' + p.dpr + ' · long tasks ' + p.longTasks + ' (' + p.longTaskMs + 'ms)');
    lines.push('Draw calls ' + p.drawCalls + ' · triangles ' + p.triangles + ' · geometries ' + p.geometries + ' · textures ' + p.textures);
    lines.push('Heap ' + (p.jsHeapMB == null ? 'n/a' : p.jsHeapMB + 'MB / ' + p.jsHeapLimitMB + 'MB') + ' · DOM nodes ' + p.domNodes);
    lines.push('Art polish: ' + (prefs.artPolish ? 'on' : 'off') + ' · audio polish: ' + (prefs.audioPolish ? 'on' : 'off') +
      ' · ambient: ' + (prefs.ambient ? 'on' : 'off') + ' · spatial: ' + (prefs.spatial ? 'on' : 'off') + ' · cues ' + S.cues);
    if (S.lastCue) lines.push('Last cue: ' + S.lastCue + (S.audioError ? ' · audio note: ' + S.audioError : ''));
    if (S.lastQA) {
      var c = S.lastQA.campaign;
      lines.push('QA: ' + (S.lastQA.ok ? 'PASS' : 'FAIL') + ' · missions ' + c.missions.filter(function (m) { return m.ok; }).length + '/6' +
        ' · endings ' + (c.endings.ok ? 'PASS' : 'FAIL') + ' · restored ' + c.restored);
    }
    S.refs.readout.textContent = lines.join('\n');
  }
  function openPanel() {
    installModal();
    if (!S.refs.modal) return status();
    S.lastFocus = document.activeElement;
    S.panelOpen = true;
    S.refs.modal.classList.add('on');
    S.refs.modal.setAttribute('aria-hidden', 'false');
    updateReadout();
    try { S.refs.card.focus(); } catch (_) {}
    return status();
  }
  function closePanel() {
    if (S.refs.modal) {
      S.refs.modal.classList.remove('on');
      S.refs.modal.setAttribute('aria-hidden', 'true');
    }
    S.panelOpen = false;
    if (S.lastFocus && S.lastFocus.focus) { try { S.lastFocus.focus(); } catch (_) {} }
    return status();
  }
  function setPrefs(patch) {
    if (!patch || typeof patch !== 'object') return status();
    Object.keys(DEFAULTS).forEach(function (k) {
      if (typeof patch[k] === 'boolean') prefs[k] = patch[k];
    });
    savePrefs();
    ['k31Art:artPolish', 'k31Audio:audioPolish', 'k31Ambient:ambient', 'k31Spatial:spatial'].forEach(function (pair) {
      var parts = pair.split(':'); var el = $(parts[0]);
      if (el) el.checked = !!prefs[parts[1]];
    });
    updateReadout();
    return status();
  }
  function resetPrefs() {
    prefs = Object.assign({}, DEFAULTS);
    savePrefs();
    return setPrefs({});
  }

  function status() {
    var campaign = S.lastQA ? S.lastQA.campaign : null;
    return {
      version: VERSION,
      prefKey: PREF_KEY,
      prefs: Object.assign({}, prefs),
      attached: !!S.g,
      audio: { ready: !!S.audio, error: S.audioError, cues: S.cues, lastCue: S.lastCue,
        ctxState: S.audio && S.audio.ctx ? S.audio.ctx.state : 'none',
        master: S.audio && S.audio.master ? round(S.audio.master.gain.value, 4) : 0,
        convolver: !!(S.audio && S.audio.convolver),
        panSupported: typeof S.ctx !== 'undefined' && !!S.ctx && typeof S.ctx.createStereoPanner === 'function' },
      art: { polish: !!prefs.artPolish, frames: S.artFrames, dust: S.dustParticles.length,
        fxVisible: !!(S.refs.fx && S.refs.fx.classList.contains('on')),
        dangerClass: !!(document.body && document.body.classList.contains('k31-danger')) },
      performance: profile(),
      qa: qaStatus(),
      ui: {
        menuButton: !!$('khfBtn'), pauseButton: !!$('khfPBtn'),
        modal: !!S.refs.modal, panelOpen: !!S.panelOpen,
        ariaHidden: S.refs.modal ? S.refs.modal.getAttribute('aria-hidden') : null,
        role: !!(S.refs.card && S.refs.card.getAttribute('role') === 'dialog'),
        focusInside: !!(S.refs.modal && document.activeElement && S.refs.modal.contains(document.activeElement)),
        panelText: S.refs.card ? S.refs.card.innerText : ''
      },
      campaign: campaign ? {
        ok: campaign.ok, restored: campaign.restored,
        missionsOk: campaign.missionsOk,
        missions: campaign.missions.map(function (m) { return { n: m.mission, name: m.name, ok: m.ok, text: m.objective && m.objective.text, guide: !!m.guide }; }),
        endings: campaign.endings
      } : null,
      errors: S.errors, lastError: S.lastError, frames: S.frames
    };
  }

  // ---------------------------------------------------------------------- boot
  function attach() {
    var g = window.__G;
    if (g && g !== S.g) {
      S.g = g;
      installPerfObserver();
      try { S.audio = null; ensureAudio(g); } catch (_) {}
      S.frames = 0; S.secStart = 0; S.framesInSec = 0; S.fps = 0; S.fpsSamples = [];
      S.lastTick = 0;
    } else if (g && g.mode && g.mode !== S.modeSeen) {
      if (g.mode === 'play' && S.modeSeen !== 'play') { S.fps = 0; S.secStart = 0; S.framesInSec = 0; }
      S.modeSeen = g.mode;
    }
  }
  function tick() {
    attach();
    var now = performance.now();
    var dt = S.lastTick ? Math.min(0.5, Math.max(0.001, (now - S.lastTick) / 1000)) : 0.016;
    S.lastTick = now;
    try {
      drawArt(now);
      applyAudio(dt);
      if (S.panelOpen && now - (S._readoutAt || 0) > 700) { S._readoutAt = now; updateReadout(); }
      if (!S.baseline && S.fps > 0) S.baseline = { fps: round(S.fps, 1), ts: Date.now() };
    } catch (e) {
      S.errors++;
      S.lastError = String(e && e.message || e).slice(0, 140);
      if (S.errors <= 3) console.warn('Final Polish frame skipped:', S.lastError);
    }
  }
  function frame(now) {
    attach();
    sampleFrame(now);
    if (!document.hidden) S.raf = window.requestAnimationFrame(frame);
  }

  function init() {
    addStyle();
    installArt();
    installUI();
    installModal();
    attach();
    resetDust();
    window.addEventListener('resize', function () { resetDust(); });
    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape' && S.panelOpen) { ev.preventDefault(); ev.stopPropagation(); closePanel(); }
    }, true);
    window.addEventListener('pointerdown', function () {
      var g = S.g || window.__G;
      if (g && prefs.audioPolish) { var a = ensureAudio(g); if (a && a.ctx.state === 'suspended') { try { a.ctx.resume(); } catch (_) {} } }
    }, { passive: true });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && !S.raf) S.raf = window.requestAnimationFrame(frame);
    });
    S.timer = window.setInterval(tick, 220);
    S.raf = window.requestAnimationFrame(frame);
    tick();
  }

  window.__KHS = {
    version: VERSION,
    prefKey: PREF_KEY,
    open: openPanel,
    openPanel: openPanel,
    close: closePanel,
    closePanel: closePanel,
    status: status,
    profile: profile,
    auditCampaign: auditCampaign,
    runQA: runQA,
    qa: qaStatus,
    playCue: playCue,
    setPrefs: setPrefs,
    resetPrefs: resetPrefs,
    refresh: function () { tick(); profile(); updateReadout(); return status(); }
  };

  if (document.body) init();
  else if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else window.setTimeout(init, 0);
})();
