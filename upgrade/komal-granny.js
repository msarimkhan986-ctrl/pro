/*
 * KOMAL HORROR 5.6 — Granny Escape layer (offline, additive, rollback-safe).
 *
 * Adds:
 *  - sleeping / wake-up intro with Komal voice line "I see you"
 *  - four Granny-style escapes: Car, Main Door, Helicopter, Hot-Air Balloon
 *  - 2 collectible parts per escape (8 glowing pickups)
 *  - Komal-held 3D bat (attached to her right hand, swings when she attacks)
 *  - clean screen (center/status text lines hidden with opacity only)
 *  - Komal-only audio: rain/thunder/lightning/weather/ambient music muted,
 *    Komal voice line via offline SpeechSynthesis + eerie WebAudio fallback
 *  - zero per-frame allocations: one 140ms lightweight tick, 8 tiny pickups
 *
 * Public API: window.__KG
 */
(function () {
  'use strict';
  if (window.__KG && window.__KG.version) return;

  var VERSION = '3.3.0';
  var SEEN_KEY = 'komal-granny-intro-seen-v1';
  var STATS_KEY = 'komal-granny-escapes-v1';

  var CSS = `
#kgSleep{position:fixed;left:0;top:0;right:0;bottom:0;z-index:9400;pointer-events:none;opacity:0;transition:opacity .45s ease;overflow:hidden;background:#030203;font-family:"Segoe UI",Roboto,system-ui,sans-serif}
#kgSleep.on{opacity:1;transition:none}
#kgSleep .kgDream{position:absolute;left:0;top:0;right:0;bottom:0;opacity:0;background:radial-gradient(ellipse at 50% 44%,rgba(120,24,20,.42) 0%,rgba(42,18,28,.78) 44%,rgba(4,3,6,.98) 100%)}
#kgSleep.on .kgDream{animation:kgDream 1.1s ease .25s forwards}
#kgSleep .kgFace{position:absolute;left:50%;top:19%;width:180px;height:260px;margin-left:-90px;border-radius:46% 46% 38% 38%;background:radial-gradient(ellipse at 50% 38%,#1c0c0f 0%,#12080b 52%,rgba(8,5,8,0) 74%);opacity:.92}
#kgSleep .kgFace:before,#kgSleep .kgFace:after{content:"";position:absolute;top:86px;width:20px;height:5px;border-radius:50%;background:#f4ecd8;box-shadow:0 0 16px #fff2cc,0 0 34px #ff2b1f;opacity:.82}
#kgSleep .kgFace:before{left:48px}
#kgSleep .kgFace:after{right:48px}
#kgSleep .kgLid{position:absolute;left:-10%;width:120%;height:55%;background:linear-gradient(#040203,#1b090b);z-index:3;box-shadow:0 0 40px #000}
#kgSleep .kgLidTop{top:0;transform:translateY(0);border-bottom:2px solid rgba(130,20,16,.35)}
#kgSleep .kgLidBot{bottom:0;transform:translateY(0);border-top:2px solid rgba(130,20,16,.35)}
#kgSleep.on .kgLidTop{animation:kgLidTop 1.15s cubic-bezier(.2,.86,.25,1) .08s forwards}
#kgSleep.on .kgLidBot{animation:kgLidBot 1.15s cubic-bezier(.2,.86,.25,1) .08s forwards}
@keyframes kgLidTop{to{transform:translateY(-50%)}}
@keyframes kgLidBot{to{transform:translateY(50%)}}
@keyframes kgDream{to{opacity:1}}
#kgSleep .kgSleepText{position:absolute;left:14px;right:14px;bottom:9%;z-index:5;text-align:center;color:#e9dfd1;opacity:0;text-shadow:0 2px 18px #000;letter-spacing:.03em}
#kgSleep.on .kgSleepText{opacity:1}
#kgSleep .kgSleepText b{display:block;margin-top:4px;font-family:Georgia,"Times New Roman",serif;font-size:clamp(22px,4.3vw,40px);font-weight:700;color:#ffd7c8;letter-spacing:.06em}
#kgSleep .kgSleepText span{display:block;margin-top:12px;font-size:clamp(11px,1.7vw,14px);color:#b9a99a;letter-spacing:.14em;text-transform:uppercase}
@keyframes kgFadeIn{to{opacity:1}}
#kgWelcome{position:fixed;left:50%;bottom:150px;transform:translateX(-50%);z-index:9200;pointer-events:none;color:#ffe2d4;font:500 12px/1.4 "Segoe UI",Roboto,sans-serif;letter-spacing:.18em;text-transform:uppercase;text-shadow:0 2px 12px #000;opacity:0;transition:opacity .35s}
#kgPrompt{position:fixed;left:50%;bottom:94px;transform:translateX(-50%);z-index:9200;pointer-events:none;opacity:0;transition:opacity .18s;max-width:92vw;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:8px 14px;border-radius:9px;background:rgba(8,7,8,.72);border:1px solid rgba(255,214,150,.24);color:#f4e9d8;font:600 13px/1.2 "Segoe UI",Roboto,sans-serif;letter-spacing:.03em;text-shadow:0 1px 4px #000;box-shadow:0 8px 26px rgba(0,0,0,.45)}
#kgPrompt.on{opacity:1}
#kgPrompt.kgNotice{color:#ffd166;border-color:rgba(255,209,102,.46)}
#kgPrompt.kgReady{color:#ffe9b8;border-color:rgba(255,209,102,.58);background:rgba(24,10,6,.82)}
#kgPrompt.kgLocked{color:#ffb3a1;border-color:rgba(255,92,72,.7);background:rgba(34,8,7,.88);font-weight:700}
#kgUse{position:fixed;right:24px;bottom:136px;z-index:9300;display:none;align-items:center;justify-content:center;width:62px;height:62px;border-radius:50%;border:2px solid rgba(255,220,160,.5);background:rgba(14,10,10,.72);color:#ffe6bd;font:700 13px/1 "Segoe UI",Roboto,sans-serif;letter-spacing:.06em;box-shadow:0 6px 22px rgba(0,0,0,.55);touch-action:none;user-select:none;-webkit-user-select:none}
#kgUse.on{display:flex}
@media (pointer:coarse),(max-width:820px){
  #kgUse{display:none}
  #kgUse.on{display:flex}
  #kgPrompt{bottom:154px;font-size:12px;padding:7px 11px}
  #kgVoice{bottom:214px;font-size:13px}
}
#kgVoice{position:fixed;left:50%;bottom:158px;transform:translateX(-50%);z-index:9200;pointer-events:none;opacity:0;transition:opacity .3s;color:#ffd9cb;font:italic 600 15px/1.3 Georgia,"Times New Roman",serif;letter-spacing:.03em;text-shadow:0 2px 14px #000,0 0 22px rgba(160,18,12,.65);white-space:nowrap}
#kgVoice.on{opacity:1}
#kgFade{position:fixed;left:0;top:0;right:0;bottom:0;z-index:9300;pointer-events:none;opacity:0;background:#020202;transition:opacity .25s}
#kgFade.on{opacity:.52}
#kgFadeTxt{position:fixed;left:50%;bottom:7%;transform:translateX(-50%);z-index:9301;pointer-events:none;opacity:0;transition:opacity .25s;color:#f1e4cf;font:600 12px/1.4 "Segoe UI",Roboto,sans-serif;letter-spacing:.18em;text-transform:uppercase;text-shadow:0 2px 12px #000;white-space:nowrap;max-width:92vw;overflow:hidden;text-overflow:ellipsis}
#kgFade.on+#kgFadeTxt,#kgFadeTxt.on{opacity:1}
#kgWin{position:fixed;left:0;top:0;right:0;bottom:0;z-index:9900;display:flex;align-items:center;justify-content:center;padding:12px;overflow:auto;box-sizing:border-box;background:radial-gradient(ellipse at 50% 36%,rgba(92,18,14,.62),rgba(6,4,5,.97) 70%);opacity:0;pointer-events:none;visibility:hidden;transition:none;font-family:"Segoe UI",Roboto,system-ui,sans-serif}
#kgWin.on{opacity:1;pointer-events:auto;visibility:visible}
#kgLeaf{width:min(94vw,520px);max-height:calc(100vh - 24px);max-height:calc(100dvh - 24px);overflow:auto;box-sizing:border-box;padding:26px 24px 22px;border-radius:16px;background:linear-gradient(160deg,rgba(28,13,13,.97),rgba(10,7,8,.98));border:1px solid rgba(255,196,120,.28);box-shadow:0 24px 80px rgba(0,0,0,.7);text-align:center}
#kgWin .kgKick{font-size:11px;letter-spacing:.28em;text-transform:uppercase;color:#bf8d72}
#kgWin h1{margin:8px 0 10px;font:700 clamp(24px,5vw,38px)/1.08 Georgia,"Times New Roman",serif;color:#ffe2c7;letter-spacing:.03em}
#kgWin p{margin:0 0 6px;color:#cfc0b2;font-size:clamp(13px,2vw,15px);line-height:1.55;pointer-events:none}
#kgWinStats{margin:14px 0 18px;color:#ffd166;font-size:13px;letter-spacing:.06em;pointer-events:none}
#kgWinBtns{display:flex;gap:12px;justify-content:center;flex-wrap:wrap;position:relative;z-index:4}
#kgWin button{cursor:pointer;border-radius:10px;padding:11px 18px;font:700 12px/1 "Segoe UI",Roboto,sans-serif;letter-spacing:.14em;text-transform:uppercase;border:1px solid rgba(255,220,180,.32);background:rgba(70,24,18,.72);color:#fff0dc;min-height:42px;position:relative;z-index:5;touch-action:manipulation}
#kgWin button#kgStay{background:rgba(20,18,20,.76);color:#d9cdbf}
#kgWin button:active{transform:translateY(1px)}
@media (max-height:430px){#kgWin{padding:8px}#kgLeaf{padding:12px 14px 10px;border-radius:12px}#kgWin .kgKick{font-size:9px;line-height:1.1}#kgWin h1{margin:2px 0 4px;font-size:21px;line-height:1}#kgWin p{margin:0 0 3px;font-size:11.5px;line-height:1.3}#kgWinStats{margin:6px 0 8px;font-size:11px;line-height:1.2}#kgWin button{min-height:34px;padding:8px 12px;font-size:11px}}
#kgSleep,#kgPrompt,#kgUse,#kgVoice,#kgWin,#kgFade,#kgFadeTxt{box-sizing:border-box}
.kgGhost{opacity:0!important;pointer-events:none!important}
`;

  var S = {
    g: null, ready: false, worldBuilt: false, audioPatched: false,
    readyAt: 0, lastFail: '', template: null,
    pickups: [], routes: {}, inventory: {},
    target: null, promptKey: '', notice: '', noticeUntil: 0,
    seq: null, won: false, prevGod: false, prevFreeze: null,
    lockGuard: false,
    introShowing: false, introHideAt: 0, introChecked: false, introStretched: false,
    lastVoiceAt: -99999, lastSeeAt: -99999, voiceHideAt: 0, lastTickAt: 0,
    ghostLast: 0, playingClass: null, lastSeqEnd: 0,
    batMon: null, komalBat: null, komalBatPivot: null, batSwings: 0,
    batAttackActive: false, batHitClaimed: false, lastBatAttack: 0, lastBatHit: 0,
    lastPlayerHp: null, lastHitAt: 0,
    weatherMuted: false, baseGate: null, prevMode: '', startLightDone: false
  };

  var ITEM_DEFS = {
    carKey:      { label: 'Car Key',      color: 0xffd166, pos: [84.5, 1.05, 23.2] },
    fuel:        { label: 'Fuel Can',     color: 0xff7b3d, pos: [79.5, 1.05, 22.0] },
    doorKey:     { label: 'Door Key',     color: 0xffe08a, pos: [88.0, 1.05, 18.5] },
    boltCutter:  { label: 'Bolt Cutter',  color: 0x9fd6ff, pos: [92.5, 1.05, 18.8] },
    helKey:      { label: 'Chopper Key',  color: 0xffd166, pos: [95.2, 1.05, 23.8] },
    rotorBlade:  { label: 'Rotor Pin',    color: 0xa8e6c1, pos: [98.2, 1.05, 21.0] },
    balloonRope: { label: 'Balloon Rope', color: 0xd5a6ff, pos: [95.8, 1.05, 17.2] },
    burner:      { label: 'Burner Valve', color: 0xff954a, pos: [97.0, 1.05, 19.3] }
  };

  var ROUTE_DEFS = [
    { id: 'car', title: 'CAR ESCAPE', short: 'Car Escape', action: 'Starting the car and smashing through the yard…', pos: [82.0, 0, 23.2],
      items: ['carKey', 'fuel'], color: 0xa31f1f },
    { id: 'door', title: 'MAIN GATE ESCAPE', short: 'Main Gate', action: 'Unlocking the main gate and escaping the haveli…', pos: [90.0, 0, 6.55],
      items: ['doorKey', 'boltCutter'], color: 0xc29b4a },
    { id: 'heli', title: 'HELICOPTER ESCAPE', short: 'Helicopter Escape', action: 'Igniting the rotors and lifting off…', pos: [97.8, 0, 23.5],
      items: ['helKey', 'rotorBlade'], color: 0x7fa7c4 },
    { id: 'balloon', title: 'BALLOON ESCAPE', short: 'Hot-Air Balloon Escape', action: 'Igniting the burner and rising over the haveli…', pos: [98.2, 0, 18.2],
      items: ['balloonRope', 'burner'], color: 0xc23c3c }
  ];

  var GATE_NAMES = {
    sec: 'Main Gate', kothri: 'Secret Room Gate', hall: 'Barred Gate', secret: 'Cupboard Door',
    rust: 'Rusty Gate', lab: 'Laboratory Door', tunnel: 'Tunnel Exit Gate', sh: 'Shutter Gate'
  };

  function $(id) { return document.getElementById(id); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function isTouch() {
    try { return window.matchMedia && window.matchMedia('(pointer: coarse)').matches; } catch (e) { return false; }
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }

  function ensureDom() {
    if (!$('kgStyle')) {
      var st = document.createElement('style');
      st.id = 'kgStyle';
      st.textContent = CSS;
      (document.head || document.documentElement).appendChild(st);
    }
    if ($('kgRoot')) return;
    var root = document.createElement('div');
    root.id = 'kgRoot';
    root.innerHTML = [
      '<div id="kgSleep" aria-hidden="true">',
        '<div class="kgDream"></div>',
        '<div class="kgFace"></div>',
        '<div class="kgLid kgLidTop"></div>',
        '<div class="kgLid kgLidBot"></div>',
        '<div class="kgSleepText">Komal<b>I see you…</b><span>Wake up — tap or press any key</span></div>',
      '</div>',
      '<div id="kgFade" aria-hidden="true"></div>',
      '<div id="kgFadeTxt" aria-hidden="true"></div>',
      '<div id="kgPrompt" role="status"></div>',
      '<button id="kgUse" type="button" aria-label="Use">USE</button>',
      '<div id="kgVoice" role="status"></div>',
      '<div id="kgWin" aria-hidden="true">',
        '<div id="kgLeaf">',
          '<div class="kgKick">ESCAPED RAUNAQ MAHAL</div>',
          '<h1 id="kgWinTitle">ESCAPE COMPLETE</h1>',
          '<p id="kgWinText">Komal’s hunt is behind you.</p>',
          '<div id="kgWinStats"></div>',
          '<div id="kgWinBtns">',
            '<button id="kgAgain" type="button">Play Again</button>',
            '<button id="kgStay" type="button">Keep Exploring</button>',
          '</div>',
        '</div>',
      '</div>'
    ].join('');
    document.body.appendChild(root);
    var useBtn = $('kgUse');
    if (useBtn) {
      var handler = function (e) { if (e && e.preventDefault) e.preventDefault(); useTarget(); };
      useBtn.addEventListener('pointerdown', handler, { passive: false });
      useBtn.addEventListener('click', function (e) { if (e && e.preventDefault) e.preventDefault(); }, { passive: false });
    }
    var again = $('kgAgain');
    if (again) {
      var againHandler = function (e) {
        if (!S.won) return;
        if (e) {
          if (e.type === 'pointerdown' && typeof e.button === 'number' && e.button !== 0) return;
          if (e.preventDefault) e.preventDefault();
          if (e.stopPropagation) e.stopPropagation();
        }
        try { window.location.reload(); } catch (err) {}
      };
      again.addEventListener('pointerdown', againHandler, { passive: false });
      again.addEventListener('click', againHandler);
    }
    var stay = $('kgStay');
    if (stay) {
      var stayHandler = function (e) {
        if (!S.won) return;
        if (e) {
          if (e.type === 'pointerdown' && typeof e.button === 'number' && e.button !== 0) return;
          if (e.preventDefault) e.preventDefault();
          if (e.stopPropagation) e.stopPropagation();
        }
        closeWin();
      };
      stay.addEventListener('pointerdown', stayHandler, { passive: false });
      stay.addEventListener('click', stayHandler);
    }
  }

  function addGhosts() {
    var nodes = document.querySelectorAll('[id]');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el.classList && el.classList.contains('kgGhost')) continue;
      var id = el.id || '';
      if (!id || id.indexOf('kg') === 0) continue;
      if (id === 'khaCoach') { el.classList.add('kgGhost'); continue; }
      if (!/(hud|readout|coach|guide|tip|toast|banner|hint|objective|obj|big|stat|items|sub|notice|whisper|mission|ticker|line)/i.test(id)) continue;
      if (/(panel|btn|back|close|touch|stick|pause|menu|set|login|rows|prompt|use|joy)/i.test(id)) continue;
      var tag = (el.tagName || '').toUpperCase();
      if (tag === 'BUTTON' || tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || tag === 'A') continue;
      if (el.querySelector && el.querySelector('button,input,select,textarea')) continue;
      if (el.children && el.children.length > 0) {
        // keep containers that hold interactive controls
        if (el.querySelector && el.querySelector('[role="button"],button')) continue;
      }
      el.classList.add('kgGhost');
    }
  }

  function findTemplate(g) {
    if (!g || !g.scene || typeof g.scene.traverse !== 'function') return null;
    var P = { Mesh: null, Group: null, boxGeo: null, boxMesh: null, baseMat: null };
    var fallbackMesh = null;
    try {
      g.scene.traverse(function (o) {
        if (!P.Group && o && o.isGroup && o.constructor) P.Group = o.constructor;
        if (o && o.isMesh && o.constructor && o.geometry && o.material && !Array.isArray(o.material)) {
          if (!fallbackMesh) fallbackMesh = o;
          if (!P.boxMesh && o.geometry && (o.geometry.type === 'BoxGeometry' || (o.geometry.parameters && o.geometry.parameters.width != null))) {
            P.boxMesh = o;
          }
        }
      });
    } catch (e) { S.lastFail = 'template:' + e; }
    if (!P.boxMesh && fallbackMesh) P.boxMesh = fallbackMesh;
    if (!P.boxMesh || !P.Group) return null;
    P.Mesh = P.boxMesh.constructor;
    P.boxGeo = P.boxMesh.geometry;
    P.baseMat = P.boxMesh.material;
    if (!P.boxGeo || !P.baseMat) return null;
    try {
      P.unitGeo = new P.boxGeo.constructor(1, 1, 1);
    } catch (e) {
      P.unitGeo = null;
    }
    P.geoScale = null;
    if (!P.unitGeo) {
      var pa = P.boxGeo.parameters || {};
      P.geoScale = { x: pa.width || 1, y: pa.height || 1, z: pa.depth || 1 };
    }
    P.matCache = {};
    P.vec = g.cam && g.cam.position ? g.cam.position.constructor : null;
    return P;
  }

  function matFor(P, color, glow) {
    var key = String(color) + ':' + (glow ? '1' : '0');
    if (P.matCache[key]) return P.matCache[key];
    var m;
    try { m = P.baseMat.clone(); } catch (e) { m = P.baseMat; }
    try {
      if (m.color && m.color.setHex) m.color.setHex(color);
      if (m.map) m.map = null;
      var maps = ['bumpMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap', 'aoMap', 'lightMap', 'envMap'];
      for (var i = 0; i < maps.length; i++) { if (m[maps[i]]) m[maps[i]] = null; }
      if (typeof m.vertexColors !== 'undefined') m.vertexColors = false;
      if (typeof m.roughness === 'number') m.roughness = 0.62;
      if (typeof m.metalness === 'number') m.metalness = 0.08;
      if (m.emissive && m.emissive.setHex) {
        m.emissive.setHex(glow ? color : 0x000000);
        if (typeof m.emissiveIntensity === 'number') m.emissiveIntensity = glow ? 1.15 : 0.08;
      }
      if ('fog' in m && glow) m.fog = false;
      if (typeof m.transparent !== 'undefined') m.transparent = false;
      if (typeof m.opacity !== 'undefined') m.opacity = 1;
      m.needsUpdate = true;
    } catch (e) {}
    P.matCache[key] = m;
    return m;
  }

  function addBox(P, parent, w, h, d, x, y, z, color, opt) {
    opt = opt || {};
    var mesh;
    try {
      var m = matFor(P, color, !!opt.glow);
      var geo = P.unitGeo || P.boxGeo;
      mesh = new P.Mesh(geo, m);
      if (P.unitGeo) mesh.scale.set(w, h, d);
      else mesh.scale.set(w / P.geoScale.x, h / P.geoScale.y, d / P.geoScale.z);
      mesh.position.set(x, y, z);
      if (opt.rot) mesh.rotation.set(opt.rot[0] || 0, opt.rot[1] || 0, opt.rot[2] || 0);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      if (parent && parent.add) parent.add(mesh);
    } catch (e) {
      S.lastFail = 'box:' + e;
      return null;
    }
    return mesh;
  }

  function newGroup(P) {
    try { return new P.Group(); } catch (e) { return null; }
  }

  function mergedMat(P) {
    if (P.mergedMat) return P.mergedMat;
    var m;
    try { m = P.baseMat.clone(); } catch (e) { m = null; }
    if (!m || m === P.baseMat) throw new Error('material clone unavailable');
    try {
      if (m.color && m.color.setHex) m.color.setHex(0xffffff);
      if (m.map) m.map = null;
      var maps = ['bumpMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'alphaMap', 'aoMap', 'lightMap', 'envMap'];
      for (var i = 0; i < maps.length; i++) { if (m[maps[i]]) m[maps[i]] = null; }
      if (typeof m.vertexColors !== 'undefined') m.vertexColors = true;
      if (typeof m.roughness === 'number') m.roughness = 0.72;
      if (typeof m.metalness === 'number') m.metalness = 0.05;
      if (m.emissive && m.emissive.setHex) m.emissive.setHex(0x000000);
      if (typeof m.emissiveIntensity === 'number') m.emissiveIntensity = 0.05;
      if (typeof m.transparent !== 'undefined') m.transparent = false;
      if (typeof m.opacity !== 'undefined') m.opacity = 1;
      m.needsUpdate = true;
    } catch (e) {}
    P.mergedMat = m;
    return m;
  }

  // Build all boxes of one model/object group into a single BufferGeometry (one draw call).
  function buildMerged(P, boxes) {
    try {
      var base = P.unitGeo;
      if (!base || typeof base.clone !== 'function') throw new Error('unit geometry unavailable');
      var proto = base.clone();
      var pa = proto.getAttribute('position');
      var na = proto.getAttribute('normal');
      if (!pa || !na || typeof pa.count !== 'number') throw new Error('base attributes missing');
      var vc = pa.count;
      var ia = proto.getIndex ? proto.getIndex() : null;
      var ic = ia ? ia.count : vc;
      var totalV = vc * boxes.length;
      var pos = new Float32Array(totalV * 3);
      var nor = new Float32Array(totalV * 3);
      var col = new Float32Array(totalV * 3);
      var idx = new Array(ic * boxes.length);
      var vo = 0, io = 0;
      for (var bi = 0; bi < boxes.length; bi++) {
        var b = boxes[bi];
        var w = b[0], h = b[1], d = b[2], x = b[3], y = b[4], z = b[5], hex = b[6] || 0xffffff;
        var cr = ((hex >> 16) & 255) / 255, cg = ((hex >> 8) & 255) / 255, cb = (hex & 255) / 255;
        for (var v = 0; v < vc; v++) {
          var o = (vo + v) * 3;
          pos[o] = pa.getX(v) * w + x;
          pos[o + 1] = pa.getY(v) * h + y;
          pos[o + 2] = pa.getZ(v) * d + z;
          nor[o] = na.getX(v);
          nor[o + 1] = na.getY(v);
          nor[o + 2] = na.getZ(v);
          col[o] = cr; col[o + 1] = cg; col[o + 2] = cb;
        }
        for (var k = 0; k < ic; k++) idx[io + k] = (ia ? ia.getX(k) : k) + vo;
        vo += vc; io += ic;
      }
      var Ctor = pa.constructor;
      proto.setAttribute('position', new Ctor(pos, 3));
      proto.setAttribute('normal', new Ctor(nor, 3));
      proto.setAttribute('color', new Ctor(col, 3));
      try {
        if (proto.deleteAttribute) {
          proto.deleteAttribute('uv');
          if (proto.deleteAttribute) proto.deleteAttribute('uv1');
          proto.deleteAttribute('tangent');
        }
      } catch (e) {}
      proto.setIndex(idx);
      if (proto.computeBoundingSphere) proto.computeBoundingSphere();
      if (proto.computeBoundingBox) proto.computeBoundingBox();
      var mesh = new P.Mesh(proto, mergedMat(P));
      mesh.position.set(0, 0, 0);
      mesh.rotation.set(0, 0, 0);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      return mesh;
    } catch (e) {
      S.lastFail = 'merged:' + e;
      return null;
    }
  }

  function routeBoxes(id) {
    if (id === 'car') return [
      [1.22, .72, 2.58, 0, .84, 0, 0x8b1d1d],
      [1.16, .42, 1.32, 0, 1.4, -.12, 0x17232e],
      [1.3, .16, 2.36, 0, .49, 0, 0x3a0c0c],
      [1.38, .56, .56, 0, .31, -.82, 0x090909],
      [1.38, .56, .56, 0, .31, .82, 0x090909],
      [.28, .17, .08, -.39, .94, 1.315, 0xfff0a8],
      [.28, .17, .08, .39, .94, 1.315, 0xfff0a8],
      [.26, .14, .06, -.39, .86, -1.315, 0xff3b24],
      [.26, .14, .06, .39, .86, -1.315, 0xff3b24]
    ];
    if (id === 'door') return [
      [.18, 2.35, .18, -.99, 1.17, 0, 0xc29b4a],
      [.18, 2.35, .18, .99, 1.17, 0, 0xc29b4a],
      [2.16, .17, .18, 0, 2.34, 0, 0xc29b4a],
      [1.56, 2.08, .09, 0, 1.08, .02, 0x4b2c16],
      [.32, .44, .12, .46, 1.06, .08, 0xc29b4a]
    ];
    if (id === 'heli') return [
      [1.42, .82, 2.05, 0, 1.25, 0, 0x24384a],
      [.9, .6, .95, 0, 1.2, 1.38, 0x1b2b3a],
      [.34, .34, 2.1, 0, 1.5, -2.0, 0x24384a],
      [.12, .82, .5, 0, 1.9, -2.95, 0xc23c3c],
      [1.38, .14, 2.3, 0, .28, 0, 0x0b0b0b],
      [.27, .16, .08, -.45, 1.0, 1.8, 0xfff0a8],
      [.27, .16, .08, .45, 1.0, 1.8, 0xfff0a8]
    ];
    // balloon
    return [
      [1.28, .88, 1.28, 0, .55, 0, 0x72502d],
      [1.4, .14, 1.4, 0, 1.04, 0, 0x3b2816],
      [.3, .3, .3, 0, 1.3, 0, 0xff7b2f],
      [3.9, 1.5, 3.9, 0, 3.9, 0, 0xd64532],
      [2.7, 1.25, 2.7, 0, 5.4, 0, 0xf0dfbd]
    ];
  }

  function buildRouteModel(P, id, def) {
    var boxes = routeBoxes(id);
    var mesh = buildMerged(P, boxes);
    var rotor = null;
    if (mesh) mesh.position.set(def.pos[0], def.pos[1], def.pos[2]);
    if (id === 'heli') {
      rotor = buildMerged(P, [
        [4.5, .07, .2, 0, 0, 0, 0xbfc7cc],
        [.2, .07, 4.5, 0, 0, 0, 0x9aa3a8]
      ]);
      if (rotor) rotor.position.set(def.pos[0], def.pos[1] + 2.12, def.pos[2]);
    }
    return { model: mesh, rotor: rotor, main: mesh };
  }

  function rebuildPickupMesh() {
    var P = S.template;
    if (!P) return false;
    if (S.pickupMesh) {
      try { if (S.pickupMesh.parent) S.pickupMesh.parent.remove(S.pickupMesh); } catch (e) {}
      try { if (S.pickupMesh.geometry && S.pickupMesh.geometry.dispose) S.pickupMesh.geometry.dispose(); } catch (e) {}
      S.pickupMesh = null;
    }
    var boxes = [];
    for (var i = 0; i < S.pickups.length; i++) {
      var p = S.pickups[i];
      if (p.taken) continue;
      var def = ITEM_DEFS[p.id];
      boxes.push([.3, .3, .3, p.x, p.y, p.z, def.color]);
      boxes.push([.16, .16, .16, p.x, p.y + .25, p.z, 0xfff4d6]);
    }
    if (!boxes.length) return false;
    var mesh = buildMerged(P, boxes);
    if (!mesh) return false;
    S.pickupMesh = mesh;
    if (S.g && S.g.scene) S.g.scene.add(mesh);
    for (var j = 0; j < S.pickups.length; j++) {
      if (!S.pickups[j].taken) S.pickups[j].mesh = mesh;
    }
    return true;
  }

  function buildWorld(g) {
    var P = findTemplate(g);
    if (!P) return false;
    S.template = P;
    // pickups (all rendered as ONE merged vertex-colour mesh)
    for (var id in ITEM_DEFS) {
      if (!Object.prototype.hasOwnProperty.call(ITEM_DEFS, id)) continue;
      var def = ITEM_DEFS[id];
      S.pickups.push({ id: id, label: def.label, x: def.pos[0], y: def.pos[1], z: def.pos[2], mesh: null, taken: false, phase: (S.pickups.length + 1) * 1.7 });
    }
    rebuildPickupMesh();
    // routes: one merged model per route (+ one rotor mesh for helicopter)
    var built = [];
    for (var i = 0; i < ROUTE_DEFS.length; i++) {
      var rd = ROUTE_DEFS[i];
      var b = buildRouteModel(P, rd.id, rd);
      built.push(b);
      if (b.model) g.scene.add(b.model);
      if (b.rotor) g.scene.add(b.rotor);
      S.routes[rd.id] = {
        id: rd.id, title: rd.title, short: rd.short, action: rd.action, color: rd.color,
        x: rd.pos[0], y: rd.pos[1], z: rd.pos[2], items: rd.items.slice(), used: false,
        model: b.model, wheels: null, rotor: b.rotor, doorPivot: null
      };
    }
    S.worldBuilt = true;
    return true;
  }

  function detachKomalBat() {
    if (S.komalBatPivot) {
      try { if (S.komalBatPivot.parent) S.komalBatPivot.parent.remove(S.komalBatPivot); } catch (e) {}
    }
    if (S.komalBat && S.komalBat.geometry && S.komalBat.geometry.dispose) {
      try { S.komalBat.geometry.dispose(); } catch (e) {}
    }
    S.komalBat = null;
    S.komalBatPivot = null;
    S.batMon = null;
    S.batAttackActive = false;
    S.batHitClaimed = false;
  }

  function animateKomalBat(mon) {
    var pivot = S.komalBatPivot;
    if (!pivot || S.batMon !== mon) return;
    var st = String(mon.state || '');
    var attacking = st === 'attack';
    var k = 0;
    if (attacking) {
      k = clamp((Number(mon.t) || 0) / 0.95, 0, 1);
      if (!S.batAttackActive) {
        S.batAttackActive = true;
        S.batSwings++;
        S.lastBatAttack = performance.now();
      }
      if (mon.hit && !S.batHitClaimed) {
        S.batHitClaimed = true;
        S.lastBatHit = performance.now();
      }
    } else {
      S.batAttackActive = false;
      S.batHitClaimed = false;
    }
    var reach = mon.pose && typeof mon.pose.reach === 'number' ? mon.pose.reach : 0;
    var swing = attacking ? Math.sin(k * Math.PI) : 0;
    var alert = st === 'chase' || st === 'alert' || st === 'investigate' || st === 'search' ? 0.12 : 0;
    pivot.rotation.x = 0.06 - reach * 1.05 - swing * 1.35;
    pivot.rotation.z = 0.18 - swing * 0.42;
    pivot.rotation.y = 0.04 + Math.sin((Number(mon.phase) || 0) * 1.1 + (Number(mon.t) || 0) * 3.1) * alert * 0.4;
    pivot.position.y = 0.03;
  }

  function attachKomalBat(g) {
    var mon = g && g.mon;
    if (!mon || !mon.bones || !mon.bones.handR) return false;
    if (S.batMon === mon && S.komalBatPivot && S.komalBatPivot.parent === mon.bones.handR) return true;
    detachKomalBat();
    var P = S.template || findTemplate(g);
    if (!P) return false;
    var bat = buildMerged(P, [
      [.07, .30, .07, 0, -.09, 0, 0x3b2412],
      [.09, .16, .09, 0, .14, 0, 0x7b4b22],
      [.13, .22, .13, 0, .32, 0, 0xa06a32],
      [.18, .50, .18, 0, .68, 0, 0xb57a3c],
      [.11, .05, .11, 0, .95, 0, 0xd49a56]
    ]);
    if (!bat) return false;
    var pivot = newGroup(P) || bat;
    if (pivot !== bat) {
      try { pivot.add(bat); } catch (e) { pivot = bat; }
    }
    try {
      pivot.position.set(0, 0.03, 0);
      pivot.rotation.set(0.06, 0.04, 0.18);
      mon.bones.handR.add(pivot);
      bat.castShadow = false;
      bat.receiveShadow = false;
    } catch (e) {
      S.lastFail = 'bat-attach:' + e;
      return false;
    }
    S.komalBat = bat;
    S.komalBatPivot = pivot;
    S.batMon = mon;
    if (!mon.__kgBatHooked && typeof mon.animate === 'function') {
      var origAnimate = mon.animate;
      mon.animate = function () {
        var out = origAnimate.apply(this, arguments);
        try { animateKomalBat(this); } catch (e) { S.lastFail = 'bat-animate:' + e; }
        return out;
      };
      mon.__kgBatHooked = true;
    }
    return true;
  }

  function weatherRe() { return /rain|thunder|lightning|storm|wind|ambient|weather|electric|generator|buzz|zap|spark|music|lullaby|tanpura|drone|dread/i; }

  function patchAudio(g) {
    if (S.audioPatched || !g) return;
    S.audioPatched = true;
    var re = weatherRe();
    var A = g.A;
    if (A) {
      try { if (A.vol) { A.vol.amb = 0; A.vol.music = 0; } } catch (e) { S.lastFail = 'audio-vol:' + e; }
      try { if (typeof A.setVol === 'function') A.setVol(); } catch (e) {}
      try { if (typeof A.rainLevel === 'function') A.rainLevel(0, false); } catch (e) {}
      try { if (typeof A.music === 'function') A.music(0); } catch (e) {}
      try { if (typeof A.lullaby === 'function') A.lullaby(0); } catch (e) {}
      try {
        if (typeof A.play === 'function' && !A.play.__kg) {
          var op = A.play;
          var fn = function (name) { if (re.test(String(name || ''))) return; return op.apply(A, arguments); };
          fn.__kg = true;
          try { A.play = fn; } catch (e) { try { Object.defineProperty(A, 'play', { value: fn, configurable: true }); } catch (e2) {} }
        }
      } catch (e) {}
      S.weatherMuted = true;
    }
    try {
      if (g.sfx && !g.sfx.__kg) {
        var orig = g.sfx;
        var wrapped = function (name) {
          if (re.test(String(name || ''))) return;
          return orig.apply(g, arguments);
        };
        wrapped.__kg = true;
        g.sfx = wrapped;
      }
    } catch (e) {}
    try { if (A && A.vol) { if (A.vol.amb !== 0 || A.vol.music !== 0) { A.vol.amb = 0; A.vol.music = 0; } } } catch (e) {}
  }

  function audioCtx(g) {
    var A = g && g.A;
    if (!A) return null;
    try {
      if (typeof A.context === 'function') { var c = A.context(); if (c) return c; }
      if (A.context && typeof A.context.createGain === 'function') return A.context;
      if (A.ctx && typeof A.ctx.createGain === 'function') return A.ctx;
    } catch (e) {}
    return null;
  }

  function ghostWhisper() {
    var g = S.g;
    var c = audioCtx(g);
    if (!c || c.state !== 'running') return;
    try {
      var t = c.currentTime;
      var osc = c.createOscillator();
      var filter = c.createBiquadFilter();
      var gain = c.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(92, t);
      osc.frequency.exponentialRampToValueAtTime(66, t + 1.25);
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1100, t);
      filter.frequency.exponentialRampToValueAtTime(420, t + 1.2);
      filter.Q.value = 6.5;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.11, t + 0.14);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.38);
      osc.connect(filter); filter.connect(gain); gain.connect(c.destination);
      osc.start(t); osc.stop(t + 1.42);
      var osc2 = c.createOscillator();
      var g2 = c.createGain();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(148, t);
      osc2.frequency.exponentialRampToValueAtTime(104, t + 1.1);
      g2.gain.setValueAtTime(0.0001, t);
      g2.gain.exponentialRampToValueAtTime(0.05, t + 0.22);
      g2.gain.exponentialRampToValueAtTime(0.0001, t + 1.3);
      osc2.connect(g2); g2.connect(c.destination);
      osc2.start(t); osc2.stop(t + 1.34);
    } catch (e) {}
  }

  function showVoiceSubtitle(text) {
    var el = $('kgVoice');
    if (!el) return;
    el.textContent = text;
    el.classList.add('on');
    S.voiceHideAt = performance.now() + 2200;
  }

  function sayKomal() {
    if (!S.ready || !S.g) return;
    if (S.introShowing) {
      var st = document.querySelector('#kgSleep .kgSleepText');
      if (st) {
        st.innerHTML = 'Komal<b>I see you…</b><span>Wake up — tap or press any key</span>';
      }
    }
    showVoiceSubtitle('Komal: I see you');
    try {
      if (window.speechSynthesis && typeof window.SpeechSynthesisUtterance === 'function') {
        var u = new window.SpeechSynthesisUtterance('I see you');
        u.lang = 'en-IN';
        u.pitch = 0.12;
        u.rate = 0.55;
        u.volume = 1;
        try {
          var voices = window.speechSynthesis.getVoices();
          if (voices && voices.length) {
            var pick = null;
            for (var i = 0; i < voices.length; i++) {
              if (/en(-|_)/i.test(voices[i].lang) && /female|komal|girl|hindi|indian/i.test(voices[i].name || '')) { pick = voices[i]; break; }
            }
            if (!pick) {
              for (var j = 0; j < voices.length; j++) {
                if (/en(-|_)/i.test(voices[j].lang)) { pick = voices[j]; break; }
              }
            }
            if (pick) u.voice = pick;
          }
        } catch (e) {}
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(u);
      }
    } catch (e) {}
    ghostWhisper();
    S.lastVoiceAt = performance.now();
  }

  function showIntro() {
    if (S.introShowing) return;
    S.introShowing = true;
    S.introStretched = false;
    S.introHideAt = performance.now() + 9000;
    try { sessionStorage.setItem(SEEN_KEY, '1'); } catch (e) {}
    // While the sleep/wake intro is on screen the player is defenceless; keep
    // Komal from ending the run before the player can even see the room.
    var g = window.__G;
    if (g && typeof g === 'object' && !S.godHeld) {
      S.prevGod = !!g.god;
      g.god = true;
      S.godHeld = true;
    }
    var el = $('kgSleep');
    if (el) el.classList.add('on');
    document.body.classList.remove('kg-batOn');
    sayKomal();
    S.lastSeeAt = performance.now() - 9000;
  }

  function ensureStartLight(g) {
    if (!g || g.mode !== 'play' || !g.p) return false;
    var changed = false;
    try {
      if (!g.flags) g.flags = {};
      if (!g.flags.flash) { g.flags.flash = 1; changed = true; }
      if (!g.p.flash) { g.p.flash = true; changed = true; }
      if (typeof g.p.batt === 'number' && g.p.batt <= 0) { g.p.batt = 1; changed = true; }
      if (typeof g.batt === 'number' && g.batt <= 0) { g.batt = 1; changed = true; }
    } catch (e) {}
    if (!S.startLightDone) {
      S.startLightDone = true;
      if (!S.introShowing && !S.seq && !S.won) setNotice('Torch light ON — press F / Torch button to toggle', 2200);
    }
    return changed || S.startLightDone;
  }

  function hideIntro() {
    if (!S.introShowing) return;
    S.introShowing = false;
    if (S.godHeld) {
      var g = window.__G;
      if (g && typeof g === 'object') g.god = S.prevGod;
      S.godHeld = false;
    }
    var el = $('kgSleep');
    if (el) el.classList.remove('on');
  }

  function targetOf(x, z, g) {
    var best = null, bd = 99;
    for (var i = 0; i < S.pickups.length; i++) {
      var p = S.pickups[i];
      if (p.taken) continue;
      var d = Math.sqrt((p.x - x) * (p.x - x) + (p.z - z) * (p.z - z));
      if (d <= 2.9 && d < bd) { bd = d; best = { type: 'pickup', id: p.id, ref: p, label: p.label }; }
    }
    for (var k in S.routes) {
      if (!Object.prototype.hasOwnProperty.call(S.routes, k)) continue;
      var r = S.routes[k];
      if (r.used) continue;
      var rd = Math.sqrt((r.x - x) * (r.x - x) + (r.z - z) * (r.z - z));
      var rad = r.id === 'door' ? 3.7 : 4.2;
      if (rd <= rad && rd - 0.75 < bd) {
        bd = rd - 0.75;
        best = { type: 'route', id: r.id, ref: r, label: r.short };
      }
    }
    return best;
  }

  function missingFor(route) {
    var miss = [];
    for (var i = 0; i < route.items.length; i++) {
      if (!S.inventory[route.items[i]]) miss.push(ITEM_DEFS[route.items[i]].label);
    }
    return miss;
  }

  function promptFor(t) {
    if (!t) return '';
    var key = isTouch() ? 'USE' : 'E';
    if (t.type === 'pickup') {
      return t.label + '  ·  ' + key;
    }
    var route = t.ref;
    var miss = missingFor(route);
    if (miss.length) return 'GATE LOCKED — ' + route.short + ' · Need: ' + miss.join(', ') + '  ·  ' + key;
    return route.short + ' — GATE OPEN — ESCAPE NOW  ·  ' + key;
  }

  function baseGateInfo(g) {
    if (!g || g.mode !== 'play' || typeof g.tgt !== 'function') return null;
    var t = null;
    try { t = g.tgt(); } catch (e) { return null; }
    if (!t || typeof t !== 'object') return null;
    var q = t.q || null;
    var lock = (q && typeof q.lock === 'string' && q.lock) || (typeof t.lock === 'string' && t.lock) || '';
    var isDoorTarget = !!(t.door && q) || !!(q && /^door_/.test(String(t.id || '')));
    var isGateNamed = !!(t.id && /gate/i.test(String(t.id)));
    var isGate = isDoorTarget || isGateNamed || !!(typeof t.t === 'string' && /^[dDgMS]$/.test(t.t));
    if (!isGate) return null;
    var locked = lock.length > 0;
    var name = (locked && GATE_NAMES[lock]) || (q && GATE_NAMES[q.lock]) || (t.n && String(t.n)) || (t.name && String(t.name)) || 'Gate';
    var key = isTouch() ? 'USE' : 'E';
    var text = locked ? 'GATE LOCKED — ' + name + ' locked hai' + (g.inv && g.inv.key && lock === 'sec' ? ' — Chaabi use karo' : ' — key dhundo') + ' · ' + key : name + ' — GATE OPEN · ' + key;
    return { ref: t, door: q, locked: locked, name: name, lock: lock, text: text };
  }

  function currentNotice() {
    if (S.notice && performance.now() < S.noticeUntil) return S.notice;
    if (S.notice && performance.now() >= S.noticeUntil) S.notice = '';
    return '';
  }

  function updatePrompt() {
    var pr = $('kgPrompt');
    var use = $('kgUse');
    if (!pr) return;
    var notice = currentNotice();
    var gate = (!notice && !S.target) ? S.baseGate : null;
    var text = notice || promptFor(S.target) || (gate ? gate.text : '');
    var routeReady = !notice && !!S.target && S.target.type === 'route' && missingFor(S.target.ref).length === 0;
    var gateOpen = !notice && !!gate && !gate.locked;
    var key = text + '|' + (notice ? 'n' : 'p') + '|' + (routeReady ? 'r' : '') + '|' + (gate && gate.locked ? 'l' : '');
    if (key !== S.promptKey) {
      S.promptKey = key;
      pr.textContent = text || '';
      pr.classList.toggle('on', !!text);
      pr.classList.toggle('kgNotice', (!!notice && !(/ESCAPE NOW|GATE OPEN/.test(text))) || (!!gate && gate.locked));
      pr.classList.toggle('kgReady', routeReady || gateOpen);
      pr.classList.toggle('kgLocked', !!gate && gate.locked);
    }
    if (use) use.classList.toggle('on', (!!S.target || !!gate) && !S.seq && !S.won && !S.introShowing && S.g && S.g.mode === 'play');
  }

  function setNotice(text, ms) {
    S.notice = text;
    S.noticeUntil = performance.now() + (ms || 1700);
    S.promptKey = '';
    updatePrompt();
  }

  function batSwing() {
    // Komal now carries the only bat; player interactions do not swing a weapon.
  }

  function interactBaseGate() {
    var g = S.g;
    if (!g || g.mode !== 'play' || !window.__komalKey) return false;
    var gate = S.baseGate;
    var wasLocked = !!(gate && gate.locked);
    var ev = {
      code: 'KeyE', key: 'e', keyCode: 69, which: 69, target: window, repeat: false,
      ctrlKey: false, metaKey: false, altKey: false,
      preventDefault: function () {}, stopPropagation: function () {}, stopImmediatePropagation: function () {}
    };
    try { window.__komalKey(ev); } catch (e) {}
    try {
      window.dispatchEvent(new KeyboardEvent('keyup', { key: 'e', code: 'KeyE', keyCode: 69, which: 69, bubbles: true, cancelable: true }));
    } catch (e) {}
    window.setTimeout(function () {
      if (wasLocked) {
        var q = gate && gate.door;
        var lockNow = (q && q.lock) || (gate && gate.lock) || '';
        if (lockNow || (g.mode === 'play' && gate && gate.locked)) {
          setNotice('GATE LOCKED — ' + ((gate && gate.name) || 'Gate') + ' locked hai — key ya required item find karo.', 2200);
        }
      } else if (g.mode === 'play') {
        setNotice(((gate && gate.name) || 'Gate') + ' — GATE OPEN', 1500);
      }
      S.promptKey = '';
      updatePrompt();
    }, 180);
    return true;
  }

  function useTarget() {
    var g = S.g;
    if (!g || g.mode !== 'play' || S.seq || S.won || S.introShowing) return false;
    if (!S.target) S.target = targetOf(g.p.pos.x, g.p.pos.z, g);
    var t = S.target;
    if (!t) {
      if (S.baseGate) return interactBaseGate();
      return false;
    }
    batSwing();
    if (t.type === 'pickup') {
      var p = t.ref;
      if (p.taken) return false;
      p.taken = true;
      S.inventory[p.id] = true;
      rebuildPickupMesh();
      var routeId = null;
      for (var k in S.routes) {
        if (Object.prototype.hasOwnProperty.call(S.routes, k) && S.routes[k].items.indexOf(p.id) >= 0) routeId = k;
      }
      var r = routeId ? S.routes[routeId] : null;
      if (r) {
        var left = missingFor(r).length;
        setNotice(left === 0 ? p.label + ' collected — ' + r.short + ' is ready!' : p.label + ' collected · ' + left + ' part' + (left > 1 ? 's' : '') + ' left for ' + r.short, 1500);
      } else {
        setNotice(p.label + ' collected', 1400);
      }
      S.target = null;
      updatePrompt();
      return true;
    }
    if (t.type === 'route') {
      var route = t.ref;
      if (route.used) return false;
      var miss = missingFor(route);
      if (miss.length) {
        setNotice('GATE LOCKED — ' + route.short + ' · Need: ' + miss.join(', '), 2200);
        return false;
      }
      startSequence(route);
      return true;
    }
    return false;
  }

  function startSequence(route) {
    var g = S.g;
    if (!g || S.seq || S.won) return;
    S.seq = {
      route: route, t0: performance.now(), dur: 2250,
      baseX: route.model ? route.model.position.x : route.x,
      baseY: route.model ? route.model.position.y : route.y,
      baseZ: route.model ? route.model.position.z : route.z,
      finished: false
    };
    S.prevGod = !!g.god;
    g.god = true;
    if (g.mon) { S.prevFreeze = g.mon.freeze; g.mon.freeze = true; }
    S.target = null;
    S.notice = '';
    updatePrompt();
    var fade = $('kgFade');
    var cap = $('kgFadeTxt');
    if (fade) { fade.classList.add('on'); fade.style.opacity = ''; }
    if (cap) { cap.textContent = route.action; cap.classList.add('on'); }
    document.body.classList.remove('kg-batOn');
    batSwing();
  }

  function tickSequence(now) {
    if (!S.seq) return;
    var route = S.seq.route;
    var k = clamp((now - S.seq.t0) / S.seq.dur, 0, 1);
    var ease = k * k;
    var model = route.model;
    if (model) {
      try {
        if (route.id === 'car') {
          model.position.z = S.seq.baseZ + ease * 14;
          if (route.wheels) {
            for (var i = 0; i < route.wheels.length; i++) route.wheels[i].rotation.x = k * 22;
          }
        } else if (route.id === 'heli') {
          model.position.y = S.seq.baseY + ease * 6.4;
          model.rotation.z = Math.sin(k * 9) * 0.05;
          if (route.rotor) route.rotor.rotation.y = k * 38;
        } else if (route.id === 'balloon') {
          model.position.y = S.seq.baseY + ease * 8.2;
          model.position.x = S.seq.baseX + Math.sin(k * 4.2) * 1.3;
          model.rotation.z = Math.sin(k * 5) * 0.06;
        } else if (route.id === 'door') {
          if (route.doorPivot) route.doorPivot.rotation.y = -ease * 1.5;
          model.rotation.y = ease * 0.08;
        }
      } catch (e) {}
    }
    var fade = $('kgFade');
    if (fade) {
      var targetOpacity = 0.16 + 0.5 * ease;
      fade.style.opacity = targetOpacity.toFixed(3);
    }
    if (k >= 1) finishSequence();
  }

  function readStats() {
    try {
      var raw = localStorage.getItem(STATS_KEY);
      if (raw) { var d = JSON.parse(raw); if (d && typeof d === 'object') return d; }
    } catch (e) {}
    return { escapes: [] };
  }
  function writeStats(d) {
    try { localStorage.setItem(STATS_KEY, JSON.stringify(d)); } catch (e) {}
  }

  function fmtTime(sec) {
    sec = Math.max(0, Math.round(sec || 0));
    var m = Math.floor(sec / 60);
    var s = sec % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }

  function releaseLockForOverlay() {
    try {
      if (document.pointerLockElement) {
        var g = S.g || window.__G;
        if (g) { try { g.drag = 1; } catch (e) {} }
        S.lockGuard = true;
        try { document.exitPointerLock(); } catch (e) {}
      }
    } catch (e) {}
  }

  function finishSequence() {
    if (!S.seq || S.seq.finished) return;
    S.seq.finished = true;
    var route = S.seq.route;
    var g = S.g;
    var elapsed = g && g.time ? g.time : 0;
    route.used = true;
    S.won = true;
    releaseLockForOverlay();
    var fade = $('kgFade');
    var cap = $('kgFadeTxt');
    if (fade) { fade.classList.remove('on'); fade.style.opacity = '0'; }
    if (cap) { cap.classList.remove('on'); cap.textContent = ''; }
    S.seq = null;
    var stats = readStats();
    if (!Array.isArray(stats.escapes)) stats.escapes = [];
    if (stats.escapes.indexOf(route.id) < 0) stats.escapes.push(route.id);
    stats.last = route.id;
    stats.time = Math.round(elapsed);
    stats.at = Date.now();
    writeStats(stats);
    var title = $('kgWinTitle');
    var text = $('kgWinText');
    var st = $('kgWinStats');
    if (title) title.textContent = route.title + ' COMPLETE';
    if (text) text.textContent = route.id === 'car' ? 'You slipped behind the wheel and drove out of Raunaq Mahal alive. Komal’s voice fades into the night.'
      : route.id === 'door' ? 'The padlocks fell and the main door opened. You walked out past Komal’s reach.'
      : route.id === 'heli' ? 'The rotors tore through the fog. Raunaq Mahal shrank below you.'
      : 'The burner roared and the balloon carried you into the clouds. Komal can’t follow.';
    if (st) st.textContent = 'Escape time ' + fmtTime(elapsed) + '  ·  Escapes found ' + stats.escapes.length + '/4';
    var win = $('kgWin');
    if (win) { win.classList.add('on'); win.setAttribute('aria-hidden', 'false'); }
    if (g) {
      g.god = true;
      // Keep the freeze that startSequence applied; do not overwrite S.prevFreeze here,
      // otherwise closeWin() restores freeze=true and Komal stays frozen forever.
      if (g.mon) g.mon.freeze = true;
    }
    document.body.classList.remove('kg-batOn');
    batSwing();
  }

  function closeWin() {
    var win = $('kgWin');
    if (win) { win.classList.remove('on'); win.setAttribute('aria-hidden', 'true'); }
    var g = S.g;
    S.won = false;
    if (g) {
      if (g.mon && S.prevFreeze !== null && typeof S.prevFreeze !== 'undefined') {
        try { g.mon.freeze = S.prevFreeze; } catch (e) {}
      }
      try { g.god = !!S.prevGod; } catch (e) {}
    }
    if (S.lockGuard) {
      S.lockGuard = false;
      try { if (g) g.drag = 0; } catch (e) {}
    }
    S.promptKey = '';
    S.target = null;
    updatePrompt();
  }

  function hasOpenModal() {
    try {
      if (document.body && (document.body.classList.contains('khp-panel-open') || document.body.classList.contains('khu-panel-open'))) return true;
      var d = document.querySelector('[role="dialog"][aria-hidden="false"]');
      return !!(d && d.getClientRects().length);
    } catch (_) { return false; }
  }

  function schedulePauseFallback() {
    window.setTimeout(function () {
      var g = window.__G;
      if (!g || g.mode !== 'play' || S.seq || S.won || hasOpenModal()) return;
      try {
        if (typeof window.__komalKey === 'function') {
          window.__komalKey({
            code: 'Escape', key: 'Escape', keyCode: 27, which: 27,
            target: window, repeat: false, ctrlKey: false, metaKey: false, altKey: false,
            preventDefault: function () {},
            stopPropagation: function () {},
            stopImmediatePropagation: function () {}
          });
        }
      } catch (err) {}
    }, 80);
  }

  function onKeyDown(e) {
    if (!e) return;
    if (S.introShowing) {
      if (e.key === 'Escape') {
        // Hide intro visually; the game's own Escape handler opens pause.
        hideIntro();
        schedulePauseFallback();
        return;
      }
      if (e.key === 'Enter' || e.key === ' ' || e.code === 'KeyE') {
        hideIntro();
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
    }
    if (S.won && (e.key === 'Escape' || e.code === 'Enter')) {
      if (e.key === 'Escape') { closeWin(); e.preventDefault(); e.stopImmediatePropagation(); return; }
    }
    // Android WebView occasionally misses the game's own Escape listener after
    // complex touch input; guarantee pause with a deferred direct call if the
    // game is still in play once the current event has been fully handled.
    if (e.key === 'Escape' && !e.repeat && !S.seq && !S.won && window.__G && window.__G.mode === 'play' && !hasOpenModal()) {
      schedulePauseFallback();
    }
    if (S.seq || S.won || S.introShowing) return;
    if (!S.g || S.g.mode !== 'play') return;
    var isUse = e.code === 'KeyE' || e.key === 'e' || e.key === 'E' || e.key === 'Enter';
    if (!isUse || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    var tag = (document.activeElement && document.activeElement.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (!S.target) {
      if (S.baseGate) {
        e.preventDefault();
        e.stopImmediatePropagation();
        interactBaseGate();
      }
      return;
    }
    e.preventDefault();
    e.stopImmediatePropagation();
    useTarget();
  }

  function onPointerDown() {
    if (S.introShowing) hideIntro();
  }

  function updateBodyClasses(g) {
    var play = !!(g && g.mode === 'play');
    if (play !== S.playingClass) {
      S.playingClass = play;
      if (document.body) document.body.classList.toggle('kg-playing', play);
    }
  }

  function tick() {
    var now = performance.now();
    var g = window.__G;
    if (!g || !g.scene) return;
    if (!S.worldBuilt || S.g !== g) {
      if (S.g !== g) { S.g = g; S.audioPatched = false; S.ready = false; }
      if (!S.worldBuilt) {
        if (!buildWorld(g)) return;
      }
    }
    if (!S.audioPatched) patchAudio(g);
    if (!S.ready) {
      S.ready = true;
      S.readyAt = now;
      if (window.console && console.info) console.info('[KG] ready ' + VERSION);
    }
    updateBodyClasses(g);
    try { if (g.mon) attachKomalBat(g); } catch (e) { S.lastFail = 'bat:' + e; }

    // Intro wake-up once per app session, when play starts.
    if (g.mode === 'play' && !S.introChecked) {
      S.introChecked = true;
      var seen = false;
      try { seen = sessionStorage.getItem(SEEN_KEY) === '1'; } catch (e) {}
      if (!seen) showIntro();
    }
    if (S.introShowing) {
      if (S.lastTickAt && now - S.lastTickAt > 900 && !S.introStretched) {
        S.introStretched = true;
        S.introHideAt = now + 5000;
      }
      if (g.mode !== 'play' || now > S.introHideAt) hideIntro();
      updatePrompt();
      S.lastTickAt = now;
      return;
    }

    // Starting torch: whenever a new run enters play (not pause/menu resume).
    if (S.prevMode !== g.mode) {
      var enteredPlay = g.mode === 'play' && S.prevMode !== 'pause' && S.prevMode !== 'inv' &&
        S.prevMode !== 'map' && S.prevMode !== 'note' && S.prevMode !== 'pad' && S.prevMode !== 'cctv';
      S.prevMode = g.mode;
      if (enteredPlay) ensureStartLight(g);
    }

    // Clean screen: ghost HUD/center text once every 1.5s.
    if (now - S.ghostLast > 1500) {
      S.ghostLast = now;
      addGhosts();
    }

    // Reticle proximity target.
    if (g.mode === 'play' && !S.seq && !S.won) {
      var pp = g.p && g.p.pos;
      if (pp) {
        var nt = targetOf(pp.x, pp.z, g);
        var oldId = S.target ? (S.target.type + ':' + S.target.id) : '';
        var newId = nt ? (nt.type + ':' + nt.id) : '';
        S.target = nt;
        if (oldId !== newId) { S.notice = ''; S.promptKey = ''; }
      } else {
        S.target = null;
      }
      S.baseGate = (!S.target && !S.seq && !S.won) ? baseGateInfo(g) : null;
      if (S.baseGate && S.baseGate.locked) S.promptLocked = true;
      updatePrompt();
    } else {
      S.target = null;
      S.baseGate = null;
      updatePrompt();
    }


    // Komal voice cue when she sees / closes in on the player.
    if (g.mode === 'play' && !S.seq && !S.won) {
      var mon = g.mon;
      var ppos = g.p && g.p.pos;
      var hpNow = g.p && typeof g.p.hp === 'number' ? g.p.hp : null;
      if (hpNow !== null && S.lastPlayerHp !== null && hpNow < S.lastPlayerHp) S.lastHitAt = now;
      S.lastPlayerHp = hpNow;
      if (mon && ppos && mon.pos) {
        var dx = (mon.pos.x || 0) - ppos.x;
        var dz = (mon.pos.z || 0) - ppos.z;
        var md = Math.sqrt(dx * dx + dz * dz);
        var sees = md < 9.5 || (mon.state && /chase|hunt|alert|search/i.test(String(mon.state))) || mon.chase === true || mon.alert > 0.68;
        if (sees && now - S.lastSeeAt > 15000 && now - S.lastVoiceAt > 6000) {
          S.lastSeeAt = now;
          sayKomal();
        }
      }
    }

    // Voice subtitle fade
    if (S.voiceHideAt && now > S.voiceHideAt) {
      S.voiceHideAt = 0;
      var v = $('kgVoice');
      if (v) v.classList.remove('on');
    }

    // Notice expiration
    if (S.notice && now > S.noticeUntil) {
      S.notice = '';
      S.promptKey = '';
      updatePrompt();
    }

    if (S.seq) tickSequence(now);
    S.lastTickAt = now;
  }

  function state() {
    var inv = [];
    for (var k in S.inventory) if (Object.prototype.hasOwnProperty.call(S.inventory, k) && S.inventory[k]) inv.push(k);
    var routes = [];
    for (var id in S.routes) {
      if (!Object.prototype.hasOwnProperty.call(S.routes, id)) continue;
      var r = S.routes[id];
      routes.push({
        id: r.id, title: r.title, short: r.short, used: r.used, missing: missingFor(r),
        x: r.x, z: r.z, model: !!r.model,
        modelPos: r.model ? { x: +r.model.position.x.toFixed(2), y: +r.model.position.y.toFixed(2), z: +r.model.position.z.toFixed(2) } : null
      });
    }
    var pk = S.pickups.map(function (p) { return { id: p.id, label: p.label, x: p.x, z: p.z, taken: p.taken, mesh: !!p.mesh }; });
    var ghosts = document.querySelectorAll('.kgGhost').length;
    return {
      version: VERSION, ready: S.ready, worldBuilt: S.worldBuilt, template: !!S.template,
      introShowing: S.introShowing, introChecked: S.introChecked,
      won: S.won, sequence: S.seq ? S.seq.route.id : null,
      inventory: inv, pickups: pk, routes: routes,
      target: S.target ? { type: S.target.type, id: S.target.id } : null,
      baseGate: S.baseGate ? { locked: S.baseGate.locked, name: S.baseGate.name, lock: S.baseGate.lock } : null,
      startLight: !!(S.g && S.g.p && S.g.p.flash && S.g.flags && S.g.flags.flash),
      prompt: ($('kgPrompt') && $('kgPrompt').textContent) || '',
      promptShown: !!($('kgPrompt') && $('kgPrompt').classList.contains('on')),
      ghosts: ghosts,
      clean: ghosts > 0 && !!($('kgPrompt') && !$('kgPrompt').classList.contains('on')),
      weatherMuted: S.weatherMuted,
      audio: {
        amb: (S.g && S.g.A && S.g.A.vol) ? S.g.A.vol.amb : null,
        music: (S.g && S.g.A && S.g.A.vol) ? S.g.A.vol.music : null,
        sfxWrapped: !!(S.g && S.g.sfx && S.g.sfx.__kg),
        playWrapped: !!(S.g && S.g.A && S.g.A.play && S.g.A.play.__kg)
      },
      batOn: false,
      playerBat: false,
      komalBat: {
        attached: !!(S.komalBat && S.komalBat.parent),
        onKomal: !!(S.batMon && S.g && S.batMon === S.g.mon),
        hand: !!(S.komalBatPivot && S.batMon && S.batMon.bones && S.batMon.bones.handR && S.komalBatPivot.parent === S.batMon.bones.handR),
        visible: !!(S.komalBat && S.komalBat.visible && S.batMon && S.batMon.root && S.batMon.root.visible),
        meshVisible: !!(S.komalBat && S.komalBat.visible),
        swings: S.batSwings,
        swinging: !!(S.lastBatAttack && performance.now() - S.lastBatAttack < 450),
        attacking: !!(S.batMon && String(S.batMon.state || '') === 'attack'),
        lastHit: S.lastBatHit || 0
      },
      playerHp: (S.g && S.g.p && typeof S.g.p.hp === 'number') ? S.g.p.hp : null,
      lastHitAt: S.lastHitAt || 0,
      voiceCount: S.lastVoiceAt > 0 ? 1 : 0,
      stats: readStats(),
      lastFail: S.lastFail
    };
  }

  window.__KG = {
    version: VERSION,
    state: state,
    interact: useTarget,
    startLight: function () { return ensureStartLight(S.g); },
    dismissIntro: hideIntro,
    closeWin: closeWin,
    sayKomal: sayKomal,
    targets: function () { return S.target; }
  };

  ensureDom();
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('pointerdown', onPointerDown, true);
  setInterval(tick, 240);
  tick();
})();
