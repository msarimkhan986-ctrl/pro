#!/usr/bin/env node
/*
 * Full offline audit of KOMAL HORROR 5.6 in desktop Chromium (Playwright).
 *
 * Drives the real user flow for every audit item that can be verified outside
 * an Android device:
 *   T4  Game ID creation            T5  New Game start
 *   T6  3D gameplay (render/move)   T7  Sound effects + voice engine
 *   T8  Save + reload + Continue    T9  No network dependencies
 *   T10 Crashes / JS errors / missing assets
 *
 * Usage: node tools/audit-browser.cjs [path-to-Komal-5.6.html]
 * Prints PASS/FAIL lines plus a machine-readable AUDIT_JSON line.
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFileSync } = require('child_process');

let chromium;
for (const p of ['/opt/appjet/browser/node_modules/playwright', 'playwright']) {
  try { chromium = require(p).chromium; break; } catch (e) { /* next */ }
}
if (!chromium) { console.error('playwright not found'); process.exit(2); }

const file = process.argv[2] || path.join(__dirname, '..', 'Komal-5.6.html');
const fileUrl = 'file://' + path.resolve(file);

const results = [];
const rec = (task, name, status, detail) => {
  results.push({ task, name, status, detail: detail || '' });
  console.log(`${status.padEnd(10)} [T${task}] ${name}${detail ? ' — ' + detail : ''}`);
};

// Runs in the page before any game script: taps the real WebAudio graph so we
// can prove sound is actually produced (not merely that an object exists).
function INSTRUMENT() {
  const A = (window.__audit = {
    contexts: [], ctx: null, starts: 0, oscStarts: 0, destConnects: 0,
    startedDurations: [], analysers: [], errors: [],
  });
  const OrigAC = window.AudioContext || window.webkitAudioContext;
  if (OrigAC) {
    const Wrapped = function (...args) {
      const ctx = new OrigAC(...args);
      A.contexts.push(ctx);
      A.ctx = ctx;
      return ctx;
    };
    Wrapped.prototype = OrigAC.prototype;
    try {
      window.AudioContext = Wrapped;
      window.webkitAudioContext = Wrapped;
    } catch (e) { A.errors.push('wrap:' + e); }
    const p = OrigAC.prototype;
    const origCBS = p.createBufferSource;
    p.createBufferSource = function () {
      const node = origCBS.call(this);
      const origStart = node.start.bind(node);
      node.start = function (...a) {
        A.starts++;
        A.startedDurations.push(node.buffer ? +node.buffer.duration.toFixed(3) : -1);
        return origStart(...a);
      };
      return node;
    };
    const origCO = p.createOscillator;
    p.createOscillator = function () {
      const o = origCO.call(this);
      const st = o.start.bind(o);
      o.start = function (...a) { A.oscStarts++; return st(...a); };
      return o;
    };
  }
  // Tap every audio connection that reaches the speakers with an analyser.
  try {
    const origConnect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (dest, ...rest) {
      const r = origConnect.call(this, dest, ...rest);
      try {
        const ctx = this.context;
        if (ctx && dest === ctx.destination && typeof ctx.createAnalyser === 'function') {
          A.destConnects++;
          const map = (A.analysersByCtx = A.analysersByCtx || new Map());
          let an = map.get(ctx);
          if (!an) {
            an = ctx.createAnalyser();
            an.fftSize = 2048;
            an.smoothingTimeConstant = 0;
            map.set(ctx, an);
            A.analysers.push(an);
          }
          origConnect.call(this, an);
        }
      } catch (e) { A.errors.push('tap:' + e); }
      return r;
    };
  } catch (e) { A.errors.push('connect:' + e); }
  A.sample = function () {
    return A.analysers.map((an) => {
      const buf = new Float32Array(an.fftSize);
      an.getFloatTimeDomainData(buf);
      let peak = 0, sq = 0;
      for (let i = 0; i < buf.length; i++) { const v = Math.abs(buf[i]); if (v > peak) peak = v; sq += v * v; }
      return { peak: +peak.toFixed(5), rms: +Math.sqrt(sq / buf.length).toFixed(5), state: an.context.state, t: +an.context.currentTime.toFixed(3) };
    });
  };
}

const SAMPLER = [
  'import sys, json',
  'from PIL import Image',
  'im = Image.open(sys.argv[1]).convert("RGB")',
  'px = list(im.resize((64, 64)).getdata())',
  'lit = sum(1 for r, g, b in px if r + g + b > 30)',
  'avg = round(sum(r + g + b for r, g, b in px) / (len(px) * 3))',
  'print(json.dumps({"w": im.size[0], "h": im.size[1], "avg": avg, "litPct": round(100 * lit / len(px))}))',
].join('\n');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const args = ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu-sandbox', '--mute-audio',
    '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    '--autoplay-policy=no-user-gesture-required'];
  let browser;
  try { browser = await chromium.launch({ args, channel: 'chromium' }); }
  catch (e) { browser = await chromium.launch({ args }); }

  const context = await browser.newContext({ viewport: { width: 960, height: 540 }, offline: true });
  await context.addInitScript(INSTRUMENT);
  const page = await context.newPage();
  page.setDefaultTimeout(60000);

  const requests = [], failed = [], pageErrors = [], consoleErrors = [], consoleWarnings = [], crashes = [];
  page.on('request', (r) => requests.push(r.url()));
  page.on('requestfailed', (r) => failed.push(r.url() + ' :: ' + (r.failure() && r.failure().errorText)));
  page.on('pageerror', (e) => pageErrors.push(String((e && e.stack) || e).slice(0, 400)));
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300));
    else if (m.type() === 'warning') consoleWarnings.push(m.text().slice(0, 300));
  });
  page.on('crash', () => crashes.push('page crashed'));

  // ---------- load ----------
  const t0 = Date.now();
  await page.goto(fileUrl, { waitUntil: 'load', timeout: 120000 });
  await page.waitForSelector('#login.on, #menu.on', { state: 'attached', timeout: 120000 });
  await page.waitForTimeout(700);
  console.log('loaded in', Date.now() - t0, 'ms');

  // ---------- T4: Game ID creation ----------
  let t4 = false;
  try {
    const loginOn = await page.evaluate(() => document.querySelector('#login').classList.contains('on'));
    if (loginOn) {
      if (await page.locator('#lgAdd').isVisible().catch(() => false)) await page.locator('#lgAdd').click();
      await page.locator('#lgName').fill('AuditBot');
      await page.locator('#lgMake').click();
    }
    const menuShown = await page.waitForSelector('#menu.on', { state: 'attached', timeout: 30000 }).then(() => true).catch(() => false);
    const bNewVisible = menuShown && await page.locator('#bNew').isVisible().catch(() => false);
    const storage = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)])));
    const idsKey = Object.keys(storage).find((k) => /ids/.test(k));
    // The game intentionally normalizes Game IDs to title case (AuditBot -> Auditbot).
    t4 = !!(loginOn && menuShown && bNewVisible && idsKey && storage[idsKey].includes('Auditbot'));
    rec(4, 'Game ID creation persists ID and opens main menu', t4 ? 'PASS' : 'FAIL',
      `loginOn=${loginOn} menu=${menuShown} bNewVisible=${bNewVisible} idsKey=${idsKey} ids=${idsKey ? String(storage[idsKey]).slice(0, 120) : 'none'}`);
    console.log('localStorage after ID:', JSON.stringify(storage).slice(0, 500));
  } catch (e) {
    rec(4, 'Game ID creation persists ID and opens main menu', 'FAIL', 'error: ' + String(e).slice(0, 200));
  }

  // ---------- T5: New Game ----------
  const modesSeen = [];
  try {
    await page.locator('#bNew').click();
  } catch (e) { console.log('bNew click error', String(e).slice(0, 160)); }
  const state = () => page.evaluate(() => {
    const g = window.__G || {};
    let pos = null;
    try { if (g.p && g.p.pos) pos = { x: +g.p.pos.x.toFixed(3), y: +g.p.pos.y.toFixed(3), z: +g.p.pos.z.toFixed(3) }; } catch (e) {}
    return { mode: g.mode, time: g.time, wk: g.wk, pos, pro: g.pro, m: g.m, hud: document.querySelector('#hud') ? document.querySelector('#hud').classList.contains('on') : null, err: window.__audit ? window.__audit.errors : null };
  });
  let st = {};
  const boxOf = async () => {
    const b = await page.locator('canvas').first().boundingBox({ timeout: 3000 }).catch(() => null);
    return b;
  };
  for (let i = 0; i < 120 && !crashes.length; i++) {
    st = await state().catch(() => ({}));
    if (st.mode && modesSeen[modesSeen.length - 1] !== st.mode) modesSeen.push(st.mode);
    if (st.mode === 'play') break;
    try {
      if (st.mode === 'intro') {
        const b = await boxOf();
        if (b) await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
        await page.keyboard.press('Enter');
      } else if (st.mode === 'note') await page.keyboard.press('Escape');
      else if (st.mode === 'cine') await page.keyboard.press('Space');
      else if (i % 6 === 3) { const b = await boxOf(); if (b) await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); }
    } catch (e) { /* keep polling */ }
    await page.waitForTimeout(500);
  }
  const t5 = st.mode === 'play';
  rec(5, 'New Game reaches play mode offline (modes: ' + [...new Set(modesSeen)].join(' -> ') + ')', t5 ? 'PASS' : 'FAIL',
    `mode=${st.mode} time=${st.time} pos=${JSON.stringify(st.pos)} hud=${st.hud}`);

  // ---------- T6: 3D gameplay ----------
  let t6 = false;
  try {
    const info = await page.evaluate(() => {
      const g = window.__G || {};
      const out = { three: window.__THREE__, mode: g.mode, time: g.time, gl: false, renderer: null };
      try {
        const canvas = document.querySelector('canvas');
        out.canvas = canvas ? { w: canvas.width, h: canvas.height, cssW: canvas.clientWidth, cssH: canvas.clientHeight } : null;
        const gl = canvas && (canvas.getContext('webgl2') || canvas.getContext('webgl'));
        out.gl = !!gl;
        if (gl) { out.glError = gl.getError(); const ext = gl.getExtension('WEBGL_debug_renderer_info'); out.unmaskedRenderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); }
      } catch (e) { out.glErr = String(e).slice(0, 160); }
      try {
        const A = g.A;
        if (A && A.info && A.info.render) out.renderer = { calls: A.info.render.calls, triangles: A.info.render.triangles, geometries: A.info.memory ? A.info.memory.geometries : null, textures: A.info.memory ? A.info.memory.textures : null };
      } catch (e) { out.rendererErr = String(e).slice(0, 160); }
      return out;
    });
    console.log('render info:', JSON.stringify(info));

    // animation loop advancing
    // Software WebGL can run at a few fps with a clamped dt, so sample a
    // longer window and require clear forward progress (not a wall-clock fps).
    const timeA = await page.evaluate(() => (window.__G || {}).time);
    await page.waitForTimeout(2500);
    const timeB = await page.evaluate(() => (window.__G || {}).time);
    const animOk = typeof timeA === 'number' && typeof timeB === 'number' && (timeB - timeA) > 0.08;
    rec(6, 'Game loop animates while in play', animOk ? 'PASS' : 'FAIL', `dt=${(timeB - timeA).toFixed(3)}s over 2.5s wall (software WebGL)`);

    // rendered pixels from a real screenshot
    await page.evaluate(() => {
      for (const id of ['hud', 'tut', 'sub', 'big']) { const el = document.querySelector('#' + id); if (el) el.style.visibility = 'hidden'; }
    }).catch(() => {});
    const box = await boxOf();
    const shotPath = path.join(os.tmpdir(), 'komal-audit-canvas.png');
    let render = null;
    for (let i = 0; i < 8; i++) {
      try {
        const shot = await page.screenshot(box ? { clip: box } : {});
        fs.writeFileSync(shotPath, shot);
        render = JSON.parse(execFileSync('python3', ['-c', SAMPLER, shotPath], { encoding: 'utf8' }));
      } catch (e) { render = { err: String(e).slice(0, 200) }; break; }
      if (render.litPct >= 3 && render.avg > 3) break;
      await page.waitForTimeout(1200);
    }
    // restore visibility
    await page.evaluate(() => {
      for (const id of ['hud', 'tut', 'sub', 'big']) { const el = document.querySelector('#' + id); if (el) el.style.visibility = ''; }
    }).catch(() => {});
    const drawn = !!(render && render.litPct >= 3 && render.avg > 3);
    rec(6, '3D scene renders non-black pixels (screenshot sampling)', drawn ? 'PASS' : 'FAIL', JSON.stringify(render));

    // movement
    // New Game intentionally fades in from the wake-up animation (k.wk=3.6)
    // with movement locked. Wait for that state to finish before pressing W.
    let wkLeft = 999, wkWaited = 0;
    for (let i = 0; i < 150; i++) {
      wkLeft = await page.evaluate(() => (window.__G || {}).wk || 0);
      if (wkLeft <= 0) break;
      await page.waitForTimeout(500);
      wkWaited += 500;
    }
    console.log('wake-up wait:', wkWaited, 'ms wall, wk left', wkLeft);
    const readPos = () => page.evaluate(() => { const p = window.__G && window.__G.p && window.__G.p.pos; return p ? [p.x, p.z] : null; });
    const pos0 = await readPos();
    await page.keyboard.down('KeyW');
    // Software WebGL can render well below real-time; keep W held until at
    // least one simulated frame produces movement (bounded wait).
    let pos1 = pos0, dist = 0, moveWait = 0;
    for (let i = 0; i < 20; i++) {
      await page.waitForTimeout(300);
      moveWait += 300;
      pos1 = await readPos();
      dist = pos0 && pos1 ? Math.hypot(pos1[0] - pos0[0], pos1[1] - pos0[1]) : 0;
      if (dist > 0.05) break;
    }
    const inputState = await page.evaluate(() => {
      const g = window.__G || {};
      return { mode: g.mode, wk: g.wk, keyW: !!(g.keys && g.keys.KeyW), hide: !!(g.p && g.p.hide), focused: document.hasFocus() };
    });
    await page.keyboard.up('KeyW');
    await page.waitForTimeout(200);
    const moved = dist > 0.05;
    rec(6, 'Player responds to WASD movement in 3D scene', moved ? 'PASS' : 'FAIL', `moved ${dist.toFixed(3)} units in ${moveWait}ms after wake-up wait ${wkWaited}ms (wk=${wkLeft}) input=${JSON.stringify(inputState)}`);

    // mouse look (optional evidence)
    try {
      const y0 = await page.evaluate(() => window.__G && window.__G.p && window.__G.p.yaw);
      const b2 = await boxOf();
      if (b2) {
        await page.mouse.click(b2.x + b2.width / 2, b2.y + b2.height / 2);
        await page.mouse.move(b2.x + b2.width / 2 + 120, b2.y + b2.height / 2 + 30, { steps: 6 });
        await page.waitForTimeout(350);
      }
      const y1 = await page.evaluate(() => window.__G && window.__G.p && window.__G.p.yaw);
      console.log('yaw before/after mouse:', y0, y1);
      if (typeof y0 === 'number' && typeof y1 === 'number' && Math.abs(y1 - y0) > 1e-4) rec(6, 'Mouse look rotates the camera (pointer lock)', 'PASS', `yaw ${y0.toFixed(3)} -> ${y1.toFixed(3)}`);
      else rec(6, 'Mouse look rotates the camera (pointer lock)', 'NOT TESTED', 'headless pointer-lock produced no yaw change; movement check above is the input evidence');
    } catch (e) {
      rec(6, 'Mouse look rotates the camera (pointer lock)', 'NOT TESTED', 'error: ' + String(e).slice(0, 120));
    }

    t6 = animOk && drawn && moved;
  } catch (e) {
    rec(6, '3D gameplay', 'FAIL', 'error: ' + String(e).slice(0, 240));
  }

  // ---------- T7: sound effects + voice ----------
  let t7 = false;
  try {
    // ensure a user gesture unlocked audio (click canvas like a real player)
    const b3 = await boxOf();
    if (b3) await page.mouse.click(b3.x + b3.width / 2, b3.y + b3.height / 2);
    await page.waitForTimeout(600);
    const audioInfo = await page.evaluate(() => {
      const A = window.__audit || {};
      return { contexts: A.contexts.length, state: A.ctx ? A.ctx.state : null, sampleRate: A.ctx ? A.ctx.sampleRate : null, starts: A.starts, destConnects: A.destConnects, analysers: A.analysers.length, errors: A.errors, sample: A.sample ? A.sample() : [] };
    });
    console.log('audio after unlock:', JSON.stringify(audioInfo).slice(0, 900));

    // background/ambient sounds after a moment in play
    let ambPeak = 0;
    for (let i = 0; i < 10; i++) {
      const s = await page.evaluate(() => (window.__audit.sample ? window.__audit.sample() : []));
      const pk = Math.max(0, ...s.map((x) => x.peak));
      if (pk > ambPeak) ambPeak = pk;
      if (ambPeak > 0.001) break;
      await page.waitForTimeout(350);
    }

    // explicit SFX
    const sfx = await page.evaluate(() => {
      const g = window.__G || {}; const p = g.p && g.p.pos;
      const before = window.__audit.starts;
      let ret = null, err = null;
      try { ret = g.sfx ? g.sfx('step', p ? p.x : 0, 1, p ? p.z : 0, 1.2) : 'no-sfx-api'; } catch (e) { err = String(e); }
      return { ret: ret === undefined ? 'played' : ret, err, startsBefore: before };
    });
    await page.waitForTimeout(250);
    let sfxPeak = 0;
    for (let i = 0; i < 8; i++) {
      const s = await page.evaluate(() => window.__audit.sample());
      sfxPeak = Math.max(sfxPeak, ...s.map((x) => x.peak));
      if (sfxPeak > 0.001) break;
      await page.waitForTimeout(150);
    }
    const afterSfx = await page.evaluate(() => window.__audit.starts);
    const sfxOk = afterSfx > sfx.startsBefore;

    // voice line via the game's voice API (uses eSpeak NG rendered buffers)
    const voice = await page.evaluate(() => {
      const g = window.__G || {};
      const before = window.__audit.starts;
      let ret = null, err = null;
      // story:true bypasses the intentional quiet first-play voice gate (k.voiceAt)
      // so this probes the embedded eSpeak voice buffer/engine directly.
      try { ret = g.speak ? g.speak('dhoond', { force: 1, dry: 1, rate: 1, story: 1 }) : 'no-speak-api'; } catch (e) { err = String(e).slice(0, 200); }
      return { ret, err, startsBefore: before };
    });
    await page.waitForTimeout(300);
    let voicePeak = 0;
    for (let i = 0; i < 15; i++) {
      const s = await page.evaluate(() => window.__audit.sample());
      voicePeak = Math.max(voicePeak, ...s.map((x) => x.peak));
      if (voicePeak > 0.001) break;
      await page.waitForTimeout(150);
    }
    const afterVoice = await page.evaluate(() => window.__audit.starts);
    const voiceOk = voice.ret === true && afterVoice > voice.startsBefore;

    const ctxRunning = audioInfo.state === 'running';
    t7 = ctxRunning && sfxOk && sfxPeak > 0.001 && voiceOk && voicePeak > 0.001;
    rec(7, 'AudioContext is running offline', ctxRunning ? 'PASS' : 'FAIL', `state=${audioInfo.state} sr=${audioInfo.sampleRate} starts=${audioInfo.starts} destConnects=${audioInfo.destConnects}`);
    rec(7, 'Sound effects produce audible signal', sfxOk && sfxPeak > 0.001 ? 'PASS' : 'FAIL', `starts ${sfx.startsBefore}->${afterSfx} peak=${sfxPeak} ret=${JSON.stringify(sfx.ret)} err=${sfx.err || 'none'}`);
    rec(7, 'Voice engine (speak) produces audible signal', voiceOk && voicePeak > 0.001 ? 'PASS' : 'FAIL', `speak('dhoond') -> ${JSON.stringify(voice.ret)} starts ${voice.startsBefore}->${afterVoice} peak=${voicePeak} err=${voice.err || 'none'}`);
    rec(7, 'Ambient/gameplay audio present', ambPeak > 0.001 ? 'PASS' : 'FAIL', `peak=${ambPeak}`);
  } catch (e) {
    rec(7, 'Sound effects and voice engine', 'FAIL', 'error: ' + String(e).slice(0, 240));
  }

  // ---------- T8: save -> reload -> continue ----------
  let t8 = false;
  try {
    // The save button refuses while the prologue (outside the haveli) is active.
    const beforePro = await page.evaluate(() => ({ pro: window.__G && window.__G.pro, mode: window.__G && window.__G.mode }));
    const posBefore = await page.evaluate(() => { const p = window.__G && window.__G.p && window.__G.p.pos; return p ? { x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2) } : null; });

    await page.keyboard.press('Escape');
    let pauseVisible = await page.locator('#pSave').isVisible().catch(() => false);
    if (!pauseVisible) {
      await page.evaluate(() => { if (window.__G && window.__G.pro) window.__G.pro = false; });
      await page.keyboard.press('Escape');
      await page.waitForTimeout(300);
      pauseVisible = await page.locator('#pSave').isVisible().catch(() => false);
    }
    if (!pauseVisible) {
      // try opening pause through keyboard again after forcing prologue off
      await page.evaluate(() => { if (window.__G && window.__G.pro) window.__G.pro = false; });
      await page.mouse.click(10, 10);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(400);
      pauseVisible = await page.locator('#pSave').isVisible().catch(() => false);
    }
    console.log('pause visible:', pauseVisible, 'pro before:', JSON.stringify(beforePro));
    let saveRaw = null;
    if (pauseVisible) {
      // The game intentionally refuses saving during the opening prologue (k.pro truthy)
      // before the player has entered the palace. Clear only that story flag so the real
      // pause -> Save -> localStorage -> reload -> Continue code path can be exercised
      // without replaying the full opening sequence (same setup as audit-android.cjs).
      const proNow = await page.evaluate(() => !!(window.__G && window.__G.pro));
      if (proNow) {
        // A real save is only allowed after the prologue: k.pro=0 AND flags.entered=1.
        // Without flags.entered=1, Continue intentionally replays the opening prologue.
        await page.evaluate(() => { const g = window.__G; if (!g) return; g.pro = 0; if (g.flags) g.flags.entered = 1; });
        console.log('prepared post-prologue save state (k.pro=0, flags.entered=1)');
      }
      await page.locator('#pSave').click();
      await page.waitForTimeout(800);
      saveRaw = await page.evaluate(() => localStorage.getItem('aakhri-saans-save-1'));
      const marker = await page.evaluate(() => {
        const nodes = [...document.querySelectorAll('div,p,span')].map((n) => n.textContent || '');
        return nodes.filter((t) => /Save|save/.test(t)).slice(0, 4).map((t) => t.replace(/\s+/g, ' ').slice(0, 90));
      });
      console.log('save markers:', JSON.stringify(marker));
    }
    let saveObj = null;
    try { saveObj = saveRaw ? JSON.parse(saveRaw) : null; } catch (e) { saveObj = null; }
    console.log('save exists:', !!saveRaw, 'len:', saveRaw ? saveRaw.length : 0, 'keys:', saveObj ? Object.keys(saveObj).join(',') : 'none');
    const savedPos = saveObj && saveObj.p && saveObj.p.pos ? saveObj.p.pos : (saveObj && saveObj.pos) || (saveObj && saveObj.x !== undefined ? { x: saveObj.x, z: saveObj.z } : null);
    console.log('saved pos candidate:', JSON.stringify(savedPos), 'pos before save:', JSON.stringify(posBefore));

    // reload the whole page (fresh WebView/browser boot) and continue
    await page.reload({ waitUntil: 'load', timeout: 120000 });
    await page.waitForSelector('#login.on, #menu.on', { state: 'attached', timeout: 120000 });
    await page.waitForTimeout(500);
    let contVisible = false;
    if (await page.evaluate(() => document.querySelector('#login').classList.contains('on'))) {
      const idBtn = page.locator('#lgIds .idr button').first();
      if (await idBtn.isVisible().catch(() => false)) {
        await idBtn.click();
        await page.waitForSelector('#menu.on', { state: 'attached', timeout: 30000 }).catch(() => {});
      }
    }
    contVisible = await page.locator('#bCont').isVisible().catch(() => false);
    if (contVisible) {
      await page.locator('#bCont').click();
      for (let i = 0; i < 60 && !crashes.length; i++) {
        st = await state().catch(() => ({}));
        if (st.mode === 'play') break;
        if (st.mode === 'intro') { await page.keyboard.press('Enter'); }
        else if (st.mode === 'note') await page.keyboard.press('Escape');
        else if (st.mode === 'cine') await page.keyboard.press('Space');
        await page.waitForTimeout(500);
      }
    }
    const posLoaded = st.pos || null;
    let dPos = null;
    if (posLoaded && savedPos) {
      const sx = savedPos.x !== undefined ? savedPos.x : savedPos[0];
      const sz = savedPos.z !== undefined ? savedPos.z : savedPos[2];
      dPos = +Math.hypot(posLoaded.x - sx, posLoaded.z - sz).toFixed(3);
    } else if (posLoaded && posBefore) {
      dPos = +Math.hypot(posLoaded.x - posBefore.x, posLoaded.z - posBefore.z).toFixed(3);
    }
    const missionRestored = !!(saveObj && typeof saveObj.m === 'number' && st.m === saveObj.m && st.m !== 6);
    t8 = !!(saveRaw && saveObj && contVisible && st.mode === 'play' && missionRestored && dPos !== null && dPos < 1.0);
    rec(8, 'Save persists, page reload, Continue restores position and mission', t8 ? 'PASS' : 'FAIL',
      `saveStored=${!!saveRaw} size=${saveRaw ? saveRaw.length : 0} continueVisible=${contVisible} modeAfter=${st.mode} mission=${saveObj && saveObj.m}->${st.m} posLoaded=${JSON.stringify(posLoaded)} dPos=${dPos}`);
  } catch (e) {
    rec(8, 'Save/load round trip', 'FAIL', 'error: ' + String(e).slice(0, 240));
  }

  // ---------- T11: Atmosphere+ offline upgrade layer ----------
  try {
    // The overlay refreshes on its 50 ms frame loop; wait for the observable HUD state after Continue.
    await page.waitForFunction(() => {
      const hud = document.getElementById('khxHud');
      const g = window.__G;
      return !!(hud && hud.classList.contains('on') && g && g.mode === 'play');
    }, null, { timeout: 2500 }).catch(() => {});
    const khx0 = await page.evaluate(() => (window.__KHX && window.__KHX.status) ? window.__KHX.status() : null);
    const hud0 = await page.evaluate(() => {
      const hud = document.getElementById('khxHud');
      const tape = document.getElementById('khxTape');
      return {
        exists: !!hud, on: !!(hud && hud.classList.contains('on')),
        compass: !!document.getElementById('khxCompass'),
        sense: (document.getElementById('khxSenseTxt') || {}).textContent || '',
        tapeKids: tape ? tape.children.length : 0
      };
    });
    const g0 = await page.evaluate(() => ({ mode: window.__G && window.__G.mode, audioState: (window.__G && window.__G.A && typeof window.__G.A.context === 'function' && window.__G.A.context()) ? window.__G.A.context().state : 'none' }));
    const okLayer = !!(khx0 && khx0.attached && khx0.errors === 0 && khx0.audio && khx0.audioState === 'running' && khx0.audioError === '' && !khx0.visClass && !khx0.hudClass);
    rec(11, 'Atmosphere+ layer attached with adaptive audio running and no overlay errors', okLayer ? 'PASS' : 'FAIL', JSON.stringify({ attached: khx0 && khx0.attached, errors: khx0 && khx0.errors, audio: khx0 && khx0.audio, audioState: khx0 && khx0.audioState, audioError: khx0 && khx0.audioError, frames: khx0 && khx0.frames, gameAudioState: g0.audioState }));
    const okHud = g0.mode === 'play' && hud0.exists && hud0.on && hud0.compass && hud0.tapeKids >= 60 && !!hud0.sense && khx0.heading >= 0 && khx0.heading < 360;
    rec(11, 'Offline compass and danger-sense HUD render in play mode', okHud ? 'PASS' : 'FAIL', JSON.stringify({ mode: g0.mode, hud: hud0, heading: khx0 && khx0.heading, sense: khx0 && khx0.awareness }));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    const pauseVisible = await page.locator('#pSave').isVisible().catch(() => false);
    const pBtnVisible = await page.locator('#khxPBtn').isVisible().catch(() => false);
    let panel = { pauseVisible, pBtnVisible, opened: false, toggled: false, persisted: false, closed: false };
    if (pBtnVisible) {
      await page.locator('#khxPBtn').click();
      await page.waitForTimeout(150);
      panel.opened = await page.evaluate(() => document.getElementById('khxPanel').classList.contains('on') && !!(window.__KHX.status().panelOpen));
      const opt = page.locator('#khxOptVis');
      await opt.click();
      await page.waitForTimeout(100);
      const off = await page.evaluate(() => ({
        cls: document.body.classList.contains('khx-no-visuals'), pref: window.__KHX.status().prefs.visuals,
        stored: JSON.parse(localStorage.getItem('komal-upgrade-prefs-v1') || '{}').visuals,
        checked: document.getElementById('khxOptVis').checked
      }));
      await opt.click();
      await page.waitForTimeout(100);
      const on = await page.evaluate(() => ({
        cls: document.body.classList.contains('khx-no-visuals'), pref: window.__KHX.status().prefs.visuals,
        stored: JSON.parse(localStorage.getItem('komal-upgrade-prefs-v1') || '{}').visuals,
        checked: document.getElementById('khxOptVis').checked
      }));
      panel.toggled = off.cls && off.pref === false && off.stored === false && off.checked === false && !on.cls && on.pref === true && on.stored === true && on.checked === true;
      panel.persisted = off.stored === false && on.stored === true;
      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);
      panel.closed = await page.evaluate(() => !document.getElementById('khxPanel').classList.contains('on') && !window.__KHX.status().panelOpen);
      // Pause menu must still be the active layer after closing Atmosphere+.
      panel.pauseStillVisible = await page.locator('#pSave').isVisible().catch(() => false);
      if (panel.pauseStillVisible) {
        await page.keyboard.press('Escape');
        await page.waitForTimeout(350);
      }
      panel.resumed = await page.evaluate(() => window.__G && window.__G.mode === 'play');
    }
    rec(11, 'Atmosphere+ panel opens from pause, toggles visuals live, persists prefs and closes with Escape', (panel.opened && panel.toggled && panel.persisted && panel.closed && panel.pauseStillVisible && panel.resumed) ? 'PASS' : 'FAIL', JSON.stringify(panel));
    const khx1 = await page.evaluate(() => window.__KHX.status());
    rec(11, 'Atmosphere+ leaves zero overlay errors after UI round-trip', (khx1.errors === 0 && !khx1.panelOpen) ? 'PASS' : 'FAIL', JSON.stringify({ errors: khx1.errors, panelOpen: khx1.panelOpen, prefs: khx1.prefs }));
  } catch (e) {
    rec(11, 'Atmosphere+ layer verification', 'FAIL', 'error: ' + String(e).slice(0, 300));
  }

  // ---------- T12: Definitive Edition 2.0 offline layer (journal, vault, controller) ----------
  try {
    const def0 = await page.evaluate(() => (window.__KHD && window.__KHD.status) ? { version: window.__KHD.version, status: window.__KHD.status() } : null);
    const layerLoaded = !!(def0 && typeof def0.version === 'string' && def0.status && def0.status.vault);
    // Normalize to play, then open pause so the Field Journal launcher must appear.
    for (let i = 0; i < 12; i++) {
      const m = await page.evaluate(() => window.__G && window.__G.mode);
      if (m === 'play') break;
      if (m === 'pause' || m === 'note' || m === 'inv' || m === 'map') await page.keyboard.press('Escape');
      else await page.waitForTimeout(250);
      await page.waitForTimeout(250);
    }
    let modeBeforePause = await page.evaluate(() => window.__G && window.__G.mode);
    if (modeBeforePause === 'play') { await page.keyboard.press('Escape'); await page.waitForTimeout(350); }
    const inPause = await page.evaluate(() => window.__G && window.__G.mode === 'pause');
    const launcherVisible = await page.locator('#khdLauncher').isVisible().catch(() => false);
    await page.locator('#khdLauncher').click();
    await page.waitForTimeout(350);
    const openState = await page.evaluate(() => {
      const ov = document.getElementById('khdOverlay');
      const stats = [...document.querySelectorAll('#khdSummary .khd-stat')].map((n) => n.textContent.trim());
      return {
        open: window.__KHD.status().open,
        on: !!(ov && ov.classList.contains('on')),
        ariaHidden: ov && ov.getAttribute('aria-hidden'),
        statsCount: stats.length,
        statsText: stats.join(' | '),
        journeyStats: document.querySelectorAll('#khdJourney .khd-stat').length,
        journeyMissions: document.querySelectorAll('#khdMissions .khd-mission').length,
        journeyText: [...document.querySelectorAll('#khdMissions .khd-mission')].map((n) => n.textContent.trim()).join(' | '),
        journeyNow: document.getElementById('khdJourneyBarWrap') ? document.getElementById('khdJourneyBarWrap').getAttribute('aria-valuenow') : null,
        padState: (document.getElementById('khdPadState') || {}).textContent || '',
        launcherHidden: getComputedStyle(document.getElementById('khdLauncher')).display === 'none',
        mode: window.__G && window.__G.mode
      };
    });
    // Save vault: auto snapshot must exist, snapshot button must store it, restore must roll back a corrupted key.
    await page.waitForTimeout(1100);
    let vault0 = await page.evaluate(() => window.__KHD.status().vault);
    let forcedSnapshot = false;
    if (!vault0.count) forcedSnapshot = await page.evaluate(() => window.__KHD.snapshotNow(true));
    const saveBefore = await page.evaluate(() => localStorage.getItem('aakhri-saans-save-1'));
    await page.locator('#khdVaultNow').click();
    await page.waitForTimeout(180);
    const vaultAfterButton = await page.evaluate(() => window.__KHD.status().vault);
    const snapshotMsg = await page.locator('#khdMsg').textContent();
    await page.evaluate(() => localStorage.setItem('aakhri-saans-save-1', 'not-a-valid-save'));
    await page.locator('#khdVaultRestore').click();
    await page.waitForTimeout(180);
    const restored = await page.evaluate(() => ({
      raw: localStorage.getItem('aakhri-saans-save-1'),
      msg: (document.getElementById('khdMsg') || {}).textContent || '',
      vault: window.__KHD.status().vault
    }));
    // Settings: controller sensitivity + FPS readout persistence.
    await page.locator('#khdPrefSens').selectOption('1.5');
    await page.waitForTimeout(120);
    const sensState = await page.evaluate(() => ({
      pref: window.__KHD.status().prefs.padSens,
      stored: JSON.parse(localStorage.getItem('komal-definitive-prefs-v1') || '{}').padSens,
      select: document.getElementById('khdPrefSens').value
    }));
    await page.locator('#khdPrefSens').selectOption('1');
    await page.locator('#khdPrefFps').click();
    await page.waitForTimeout(120);
    const fpsPref = await page.evaluate(() => ({
      pref: window.__KHD.status().prefs.fps,
      stored: JSON.parse(localStorage.getItem('komal-definitive-prefs-v1') || '{}').fps,
      checked: document.getElementById('khdPrefFps').checked
    }));
    // Escape closes the journal, pause stays active, and resume returns to play with FPS readout visible.
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    const closedState = await page.evaluate(() => ({
      open: window.__KHD.status().open,
      on: document.getElementById('khdOverlay').classList.contains('on'),
      pauseVisible: !!document.querySelector('#pSave') && document.querySelector('#pSave').offsetParent !== null
    }));
    await page.keyboard.press('Escape');
    const readFpsChip = () => page.evaluate(() => {
      const chip = document.getElementById('khdFpsChip');
      return { mode: window.__G && window.__G.mode, visible: !!(chip && getComputedStyle(chip).display !== 'none'), text: (chip || {}).textContent || '' };
    });
    let fpsChip = await readFpsChip();
    const fpsWaitStart = Date.now();
    while (Date.now() - fpsWaitStart < 10000 && !(fpsChip.mode === 'play' && fpsChip.visible && /\d+\s*FPS/i.test(fpsChip.text))) {
      await page.waitForTimeout(250);
      fpsChip = await readFpsChip();
    }
    fpsChip.waitMs = Date.now() - fpsWaitStart;
    const vaultOk = !!(vault0.valid && (vault0.count >= 1 || forcedSnapshot) && vaultAfterButton.valid && vaultAfterButton.count >= 1 && /snapshot/i.test(snapshotMsg || '') && saveBefore && restored.raw === saveBefore && /restored/i.test(restored.msg || '') && restored.vault.valid);
    const settingsOk = !!(sensState.pref === 1.5 && sensState.stored === 1.5 && sensState.select === '1.5' && fpsPref.pref === true && fpsPref.stored === true && fpsPref.checked === true);
    const journalOk = !!(layerLoaded && inPause && launcherVisible && openState.open && openState.on && openState.ariaHidden === 'false' && openState.statsCount >= 7 && openState.journeyStats >= 10 && openState.journeyMissions === 6 && /Mission 1/i.test(openState.journeyText) && openState.journeyNow !== null && openState.launcherHidden && /controller/i.test(openState.padState) && closedState.open === false && closedState.on === false && closedState.pauseVisible && fpsChip.mode === 'play' && fpsChip.visible && /\d+\s*FPS/i.test(fpsChip.text));
    rec(12, 'Definitive Journal opens from pause, shows live run summary and Campaign Journey & Mastery, persists settings and closes with Escape', (journalOk && settingsOk) ? 'PASS' : 'FAIL', JSON.stringify({ version: def0 && def0.version, inPause, launcherVisible, openState, closedState, sensState, fpsPref, fpsChip }));
    rec(12, 'Offline save vault snapshots and restores a corrupted save key', vaultOk ? 'PASS' : 'FAIL', JSON.stringify({ vault0, forcedSnapshot, vaultAfterButton, snapshotMsg, restoredRawMatches: restored.raw === saveBefore, restoreMsg: restored.msg, restoredVault: restored.vault }));

    // Portable offline backup v2: export must be checksum-protected and include the
    // complete offline profile (saves, progress, endings, Game IDs and settings); a
    // tampered backup must be rejected without mutating anything; a valid backup
    // must restore the exact profile and save.
    try {
      // The earlier journal checks deliberately resumed play, so reopen the Journal
      // before interacting with its export/import controls.
      await page.evaluate(() => { if (window.__KHD && !window.__KHD.status().open) window.__KHD.openOverlay(); });
      await page.waitForTimeout(250);
      const profileSentinel = JSON.stringify({ time: 321, mis: { '1': 1 }, ach: { audit: true } });
      const endingsSentinel = JSON.stringify({ good: true, secret: true });
      await page.evaluate(({ p, e }) => {
        localStorage.setItem('aakhri-saans-prog-audit', p);
        localStorage.setItem('aakhri-saans-endings-audit', e);
      }, { p: profileSentinel, e: endingsSentinel });
      const exp0 = await page.evaluate(() => {
        const raw = window.__KHD.exportBackup();
        let meta = null, exportedSave = null, exportedProfile = null, exportedEndings = null, entriesJson = null;
        try {
          const o = JSON.parse(raw);
          meta = { len: raw.length, format: o.format, version: o.version, keys: o.keys, saveKeys: o.saveKeys, profileKeys: o.profileKeys, sum: o.sum, entryKeys: Object.keys(o.entries || {}) };
          exportedSave = (o.entries || {})['aakhri-saans-save-1'] || null;
          exportedProfile = (o.entries || {})['aakhri-saans-prog-audit'] || null;
          exportedEndings = (o.entries || {})['aakhri-saans-endings-audit'] || null;
          entriesJson = JSON.stringify(o.entries || {});
        } catch (e) { meta = { err: String(e) }; }
        return { raw, meta, exportedSave, exportedProfile, exportedEndings, entriesJson };
      });
      await page.locator('#khdVaultExport').click();
      await page.waitForTimeout(150);
      const exportUi = await page.locator('#khdBackupText').inputValue();
      const exportMsg = await page.locator('#khdMsg').textContent();
      const exportUiParsed = await page.evaluate((raw) => {
        try {
          const o = JSON.parse(raw);
          const parsed = window.__KHD.parseBackup(raw);
          return { entriesJson: JSON.stringify(o.entries || {}), sum: o.sum, keys: o.keys, parsedOk: !!(parsed && parsed.ok) };
        } catch (e) { return { err: String(e) }; }
      }, exportUi);
      const badRaw = await page.evaluate((raw) => {
        try { const o = JSON.parse(raw); o.sum = o.sum === '00000000' ? '11111111' : '00000000'; return JSON.stringify(o); } catch (_) { return ''; }
      }, exp0.raw);
      const corrupted = 'corrupt-before-import';
      const corruptedProfile = '{"tampered":true}';
      await page.evaluate(({ s, p }) => {
        localStorage.setItem('aakhri-saans-save-1', s);
        localStorage.setItem('aakhri-saans-prog-audit', p);
      }, { s: corrupted, p: corruptedProfile });
      await page.locator('#khdBackupText').fill(badRaw);
      await page.locator('#khdVaultImport').click();
      await page.waitForTimeout(150);
      const rejectMsg = await page.locator('#khdMsg').textContent();
      const afterReject = await page.evaluate(() => ({
        save: localStorage.getItem('aakhri-saans-save-1'),
        profile: localStorage.getItem('aakhri-saans-prog-audit')
      }));
      await page.locator('#khdBackupText').fill(exp0.raw);
      await page.locator('#khdVaultImport').click();
      await page.waitForTimeout(200);
      const importMsg = await page.locator('#khdMsg').textContent();
      const afterImport = await page.evaluate(() => ({
        raw: localStorage.getItem('aakhri-saans-save-1'),
        profile: localStorage.getItem('aakhri-saans-prog-audit'),
        endings: localStorage.getItem('aakhri-saans-endings-audit'),
        vault: window.__KHD.status().vault,
        contDisabled: (document.getElementById('bCont') || {}).disabled
      }));
      const backupOk = !!(exp0.meta && !exp0.meta.err && exp0.meta.format === 'komal-save-vault' && exp0.meta.version === 2 && exp0.meta.keys >= 3 && exp0.meta.saveKeys >= 1 && exp0.meta.profileKeys >= 2 && exp0.meta.entryKeys.includes('aakhri-saans-prog-audit') && exp0.meta.entryKeys.includes('aakhri-saans-endings-audit') && !!exp0.exportedSave && exp0.exportedProfile === profileSentinel && exp0.exportedEndings === endingsSentinel && exportUiParsed && !exportUiParsed.err && exportUiParsed.parsedOk && exportUiParsed.entriesJson === exp0.entriesJson && exportUiParsed.sum === exp0.meta.sum && /checksum protected/i.test(exportMsg || '') && /profile keys/i.test(exportMsg || '') && badRaw && /Import rejected \(checksum\)/i.test(rejectMsg || '') && afterReject.save === corrupted && afterReject.profile === corruptedProfile && /Backup imported/i.test(importMsg || '') && /profile key\(s\)/i.test(importMsg || '') && afterImport.raw === exp0.exportedSave && afterImport.profile === profileSentinel && afterImport.endings === endingsSentinel && afterImport.vault.valid && afterImport.vault.count >= 1);
      rec(12, 'Portable offline backup v2 exports full profile with checksum, rejects tampered import safely and restores saves, progress, endings and settings', backupOk ? 'PASS' : 'FAIL', JSON.stringify({ meta: exp0.meta, exportUiLen: (exportUi || '').length, exportUiParsed, exportMsg, rejectMsg, afterReject, importMsg, afterImportRawMatches: afterImport.raw === exp0.exportedSave, afterImportProfileMatches: afterImport.profile === profileSentinel, afterImportEndingsMatches: afterImport.endings === endingsSentinel, afterImportVault: afterImport.vault, contDisabled: afterImport.contDisabled }));
    } catch (e) {
      rec(12, 'Portable offline save backup export/import integrity', 'FAIL', 'error: ' + String(e).slice(0, 300));
    } finally {
      await page.evaluate(() => { const k = window.__KHD; if (k && k.status && k.status().open) k.closeOverlay(); }).catch(() => {});
      await page.waitForTimeout(150);
      if (await page.evaluate(() => window.__G && window.__G.mode) === 'pause') {
        await page.keyboard.press('Escape');
        await page.waitForTimeout(300);
      }
    }

    // Controller path: inject a standards-shaped gamepad and verify movement key, right-stick look, pause and resume.
    await page.evaluate(() => {
      window.__fakePad = {
        id: 'Komal QA Standard Gamepad', connected: true, index: 0, mapping: 'standard',
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }))
      };
      navigator.getGamepads = function () { return [window.__fakePad]; };
    });
    await page.waitForTimeout(450);
    const padConnected = await page.evaluate(() => window.__KHD.status().gamepad);
    const beforePad = await page.evaluate(() => {
      const g = window.__G; const p = g && g.p || {}; let x = null, z = null;
      if (p.pos) { if (Array.isArray(p.pos)) { x = p.pos[0]; z = p.pos[2] !== undefined ? p.pos[2] : p.pos[1]; } else { x = p.pos.x; z = p.pos.z; } }
      if (x === null && p.x !== undefined) { x = p.x; z = p.z; }
      return { x, z, yaw: p.yaw, mode: g && g.mode };
    });
    await page.evaluate(() => { window.__fakePad.axes = [0, -1, 0, 0]; });
    let stickState = { activeKeys: [], keyW: false, mode: null }, moveWait = 0;
    for (let i = 0; i < 20; i++) {
      await page.waitForTimeout(150);
      moveWait += 150;
      stickState = await page.evaluate(() => {
        const g = window.__G;
        return { activeKeys: window.__KHD.status().gamepad.activeKeys, keyW: !!(g && g.keys && g.keys.KeyW), mode: g && g.mode };
      });
      if (stickState.keyW && stickState.activeKeys.includes('KeyW')) break;
    }
    await page.evaluate(() => { window.__fakePad.axes = [0, 0, 1, 0]; });
    // Software WebGL frames and timer callbacks can be starved for several
    // hundred ms. Hold the right stick and sample until the gamepad poll has
    // actually produced yaw movement, instead of assuming one fixed tick.
    let lookState = { yaw: beforePad.yaw, axes: [0, 0, 1, 0] }, lookWait = 0;
    for (let i = 0; i < 20; i++) {
      await page.waitForTimeout(150);
      lookWait += 150;
      lookState = await page.evaluate(() => ({
        yaw: window.__G && window.__G.p && window.__G.p.yaw,
        axes: window.__fakePad.axes.slice()
      }));
      if (beforePad.yaw !== null && lookState.yaw !== null && Math.abs(Number(lookState.yaw) - Number(beforePad.yaw)) > 0.05) break;
    }
    await page.evaluate(() => { window.__fakePad.axes = [0, 0, 0, 0]; });
    await page.waitForTimeout(200);
    const releasedState = await page.evaluate(() => ({ keyW: !!(window.__G && window.__G.keys && window.__G.keys.KeyW), mode: window.__G && window.__G.mode }));
    await page.evaluate(() => { window.__fakePad.buttons[1].pressed = true; window.__fakePad.buttons[1].value = 1; });
    // Poll instead of assuming one fixed frame window: software WebGL scenes can
    // delay timer callbacks for over a second while a frame is being rasterised.
    let pauseByPad = 'play', pauseWait = 0;
    for (let i = 0; i < 30; i++) {
      await page.waitForTimeout(150);
      pauseWait += 150;
      pauseByPad = await page.evaluate(() => window.__G && window.__G.mode);
      if (pauseByPad === 'pause') break;
    }
    await page.evaluate(() => { window.__fakePad.buttons[1].pressed = false; window.__fakePad.buttons[1].value = 0; });
    let pausedHeld = 'play', pauseHeldWait = 0;
    for (let i = 0; i < 6; i++) {
      await page.waitForTimeout(150);
      pauseHeldWait += 150;
      pausedHeld = await page.evaluate(() => window.__G && window.__G.mode);
      if (pausedHeld !== 'pause') break;
    }
    // Start (button 9) is the second standard pause/resume control. Using a
    // fresh button avoids a missed release edge while pause polling is busy.
    await page.evaluate(() => { window.__fakePad.buttons[9].pressed = true; window.__fakePad.buttons[9].value = 1; });
    let resumeByPad = 'pause', resumeWait = 0;
    for (let i = 0; i < 30; i++) {
      await page.waitForTimeout(150);
      resumeWait += 150;
      resumeByPad = await page.evaluate(() => window.__G && window.__G.mode);
      if (resumeByPad === 'play') break;
    }
    const yawDelta = (beforePad.yaw !== null && lookState.yaw !== null) ? Math.abs(Number(lookState.yaw) - Number(beforePad.yaw)) : 0;
    const padOk = !!(padConnected.connected && /Komal QA/.test(padConnected.name || '') && stickState.activeKeys.includes('KeyW') && stickState.keyW && stickState.mode === 'play' && yawDelta > 0.05 && !releasedState.keyW && pauseByPad === 'pause' && pausedHeld === 'pause' && resumeByPad === 'play');
    rec(12, 'Standard gamepad drives movement, right-stick look, pause and resume', padOk ? 'PASS' : 'FAIL', JSON.stringify({ padConnected, stickState, moveWait, beforeYaw: beforePad.yaw, lookYaw: lookState.yaw, yawDelta, lookWait, releasedState, pauseByPad, pauseWait, pausedHeld, pauseHeldWait, resumeByPad, resumeWait }));
    // Clean up test controller and restore default FPS preference for later checks.
    await page.evaluate(() => {
      if (window.__fakePad) { window.__fakePad.axes = [0, 0, 0, 0]; window.__fakePad.buttons.forEach((b) => { b.pressed = false; b.value = 0; }); }
      navigator.getGamepads = function () { return []; };
      window.__KHD.setPref('fps', false);
    });
    await page.waitForTimeout(300);

    // Background/foreground lifecycle handoff used by the Android shell: save active run, pause play, drop held input, then clean resume.
    await page.evaluate(() => { window.__lastBg = window.__KHD.prepareBackground(); });
    await page.waitForTimeout(450);
    const bgState = await page.evaluate(() => {
      const g = window.__G;
      return {
        mode: g && g.mode,
        savePresent: Object.keys(localStorage).some((k) => k.indexOf('aakhri-saans-save-') === 0),
        vault: window.__KHD.status().vault,
        lifecycle: window.__KHD.status().lifecycle,
        anyKeyHeld: !!(g && g.keys && Object.keys(g.keys).some((k) => g.keys[k]))
      };
    });
    const fgState = await page.evaluate(() => { window.__KHD.onForeground(); return window.__KHD.status().lifecycle; });
    await page.waitForTimeout(200);
    const bgOk = !!(bgState.mode === 'pause' && bgState.savePresent && bgState.vault.valid && bgState.vault.count >= 1 && bgState.lifecycle.backgrounds >= 1 && bgState.lifecycle.lastBackgroundAt > 0 && !bgState.anyKeyHeld && fgState.foregrounds >= 1 && fgState.lastForegroundAt >= fgState.lastBackgroundAt);
    rec(12, 'Background prepare saves run, pauses gameplay, clears held input; foreground hook resumes cleanly', bgOk ? 'PASS' : 'FAIL', JSON.stringify({ bgState, fgState }));

    // ---------- T13: Definitive 2.3.0 Apex Comfort & Coach layer ----------
    try {
      const a0 = await page.evaluate(() => (window.__KHA ? { version: window.__KHA.version, status: window.__KHA.status() } : null));
      const aOpen = await page.evaluate(() => {
        const k = window.__KHA;
        const sub = document.getElementById('sub');
        k.setPrefs({ textScale: 'normal', highContrast: false, reduceMotion: false, coach: true, coachDismissed: false });
        const normalPx = sub ? parseFloat(getComputedStyle(sub).fontSize) : 0;
        const opened = k.open();
        const panel = document.getElementById('khaPanel');
        const text = panel ? panel.innerText : '';
        const xl = k.setPrefs({ textScale: 'xl' });
        const hc = k.setPrefs({ highContrast: true });
        const hcStyle = sub ? getComputedStyle(sub) : null;
        const rm = k.setPrefs({ reduceMotion: true });
        const td = sub ? getComputedStyle(sub).transitionDuration : '';
        const beforeTip = k.status().coach.text;
        const afterTip = k.nextTip();
        const storedRaw = localStorage.getItem('komal-apex-prefs-v1');
        let storedParsed = null;
        try { storedParsed = JSON.parse(storedRaw); } catch (_) {}
        let inBackup = false;
        try {
          const b = JSON.parse(window.__KHD.exportBackup());
          inBackup = Object.keys(b.entries || {}).indexOf('komal-apex-prefs-v1') >= 0;
        } catch (_) {}
        const closed = k.close();
        const afterClose = k.status();
        return {
          version: k.version, opened: opened && opened.open, text,
          normalPx, xlPx: xl && xl.applied && xl.applied.subFontPx,
          hcClass: !!(hc && hc.applied && hc.applied.highContrast),
          hcBg: hcStyle ? hcStyle.backgroundColor : '',
          rmClass: !!(rm && rm.applied && rm.applied.reduceMotion),
          transitionDuration: td, beforeTip, afterTip, tipChanged: beforeTip !== afterTip,
          storedParsed, inBackup, closedOpen: closed && closed.open,
          openAfter: afterClose.open, tipCount: afterClose.tipCount, prefKey: afterClose.prefKey
        };
      });
      const modeBeforeCoach = await page.evaluate(() => window.__G && window.__G.mode);
      if (modeBeforeCoach === 'pause') {
        await page.keyboard.press('Escape');
        await page.waitForTimeout(450);
      }
      await page.evaluate(() => window.__KHA.resetPrefs());
      await page.waitForTimeout(500);
      const aCoach = await page.evaluate(() => {
        const k = window.__KHA;
        const box = document.getElementById('khaCoach');
        const st = k.status();
        return { mode: window.__G && window.__G.mode, visible: st.coach.visible, text: st.coach.text,
          display: box ? getComputedStyle(box).display : '', pointerEvents: box ? getComputedStyle(box).pointerEvents : '',
          prefs: st.prefs };
      });
      if (aCoach.mode === 'play') { await page.keyboard.press('Escape'); await page.waitForTimeout(500); }
      const aLauncher = await page.evaluate(() => {
        const btn = document.getElementById('khaBtn');
        return { mode: window.__G && window.__G.mode, display: btn ? getComputedStyle(btn).display : '', text: btn ? btn.textContent : '' };
      });
      const aOk = !!(a0 && a0.version === '2.3.0' && a0.status && a0.status.prefKey === 'komal-apex-prefs-v1' && a0.status.tipCount === 4 &&
        aOpen && aOpen.opened && /Comfort & Coach/i.test(aOpen.text) && /Readability/i.test(aOpen.text) && /Field Coach/i.test(aOpen.text) &&
        /High-contrast text/i.test(aOpen.text) && /Reduce UI motion/i.test(aOpen.text) &&
        aOpen.normalPx > 0 && aOpen.xlPx > aOpen.normalPx * 1.3 &&
        aOpen.hcClass && aOpen.hcBg && !/rgba\(0, 0, 0, 0\)/.test(aOpen.hcBg) &&
        aOpen.rmClass && parseFloat(aOpen.transitionDuration) < 0.01 &&
        aOpen.tipChanged && aOpen.storedParsed && aOpen.storedParsed.textScale === 'xl' && aOpen.storedParsed.highContrast === true && aOpen.storedParsed.reduceMotion === true &&
        aOpen.inBackup && aOpen.closedOpen === false && aOpen.openAfter === false &&
        aCoach && aCoach.mode === 'play' && aCoach.visible && aCoach.text.length > 20 && aCoach.display !== 'none' && aCoach.pointerEvents === 'none' &&
        aLauncher && aLauncher.mode === 'pause' && aLauncher.display !== 'none' && /Comfort & Coach/i.test(aLauncher.text || ''));
      rec(13, 'Definitive 2.3.0 Apex layer: text scaling, high contrast, reduced motion, live Field Coach, persisted prefs in profile backup and pause launcher work offline', aOk ? 'PASS' : 'FAIL', JSON.stringify({ a0, aOpen: Object.assign({}, aOpen, { text: undefined }), aCoach, aLauncher }));
      await page.evaluate(() => { const k = window.__KHA; if (k) { k.close(); k.resetPrefs(); } }).catch(() => {});
      await page.waitForTimeout(150);
      if (await page.evaluate(() => window.__G && window.__G.mode) === 'pause') { await page.keyboard.press('Escape'); await page.waitForTimeout(350); }
    } catch (e) {
      rec(13, 'Definitive 2.3.0 Apex layer verification', 'FAIL', 'error: ' + String(e).slice(0, 300));
    }
  } catch (e) {
    rec(12, 'Definitive Edition 2.0 layer verification', 'FAIL', 'error: ' + String(e).slice(0, 300));
  }

  // ---------- T14: Definitive 2.4.0 Tactical Audio & Telemetry layer ----------
  try {
    const t0 = await page.evaluate(() => (window.__KHT ? { version: window.__KHT.version, status: window.__KHT.status(), hasKhx: !!window.__KHX, hasKha: !!window.__KHA } : null));
    const tRun = await page.evaluate(() => {
      const k = window.__KHT, g = window.__G;
      if (!k || !g) return null;
      const mode0 = g.mode;
      if (mode0 !== 'play') return { mode0 };
      const m = g.mon || {}, p = g.p || {};
      const pp = p.pos || p;
      const saved = {
        state: m.state,
        target: m.target ? { x: m.target.x, z: m.target.z } : null,
        pos: m.pos && typeof m.pos.x === 'number' ? { x: m.pos.x, z: m.pos.z } : null,
        mesh: m.mesh && m.mesh.position ? { x: m.mesh.position.x, z: m.mesh.position.z } : null,
        keys: Object.assign({}, g.keys || {})
      };
      function setP(o, x, z) { if (o && typeof o.x === 'number') { o.x = x; o.z = z; } }
      try {
        k.setPrefs({ radar: true, noise: true, spatialAudio: true, telemetry: true });
        const x = (Number(pp.x) || 0) + 5, z = (Number(pp.z) || 0) + 1;
        m.state = 'chase';
        setP(m.pos, x, z);
        if (m.mesh && m.mesh.position) setP(m.mesh.position, x, z);
        if (m.target) setP(m.target, x, z); else m.target = { x, z };
        if (g.keys) { g.keys.ShiftLeft = 1; g.keys.KeyW = 1; }
        const st = k.refresh();
        const opened = k.open();
        const panelText = document.getElementById('khtPanel') ? document.getElementById('khtPanel').innerText : '';
        const reportText = document.getElementById('khtReport') ? document.getElementById('khtReport').innerText : '';
        const readoutText = document.getElementById('khtReadout') ? document.getElementById('khtReadout').innerText : '';
        const arrow = document.getElementById('khtArrow') ? document.getElementById('khtArrow').style.transform : '';
        let stored = null;
        try { stored = JSON.parse(localStorage.getItem('komal-tactical-prefs-v1') || 'null'); } catch (_) {}
        let inBackup = false;
        try {
          const b = JSON.parse(window.__KHD.exportBackup());
          inBackup = Object.keys(b.entries || {}).indexOf('komal-tactical-prefs-v1') >= 0;
        } catch (_) {}
        k.close();
        const off = k.setPrefs({ radar: false, noise: false, spatialAudio: false, telemetry: false });
        const offHud = document.getElementById('khtHud') ? document.getElementById('khtHud').classList.contains('on') : true;
        return {
          version: k.version, mode0, st, opened: !!(opened && opened.panelOpen), panelText, reportText, readoutText,
          arrow, stored, inBackup, off, offHud,
          closedOpen: k.status().panelOpen, hasKhx: !!window.__KHX, hasKha: !!window.__KHA
        };
      } finally {
        try {
          if (g.keys) Object.keys(g.keys).forEach((key) => { g.keys[key] = saved.keys[key] || 0; });
          m.state = saved.state;
          if (saved.target) { if (!m.target) m.target = {}; m.target.x = saved.target.x; m.target.z = saved.target.z; }
          if (saved.pos && m.pos) { m.pos.x = saved.pos.x; m.pos.z = saved.pos.z; }
          if (saved.mesh && m.mesh && m.mesh.position) { m.mesh.position.x = saved.mesh.x; m.mesh.position.z = saved.mesh.z; }
          k.close();
          k.resetPrefs();
          k.refresh();
        } catch (_) {}
      }
    });
    const tOk = !!(t0 && t0.version === '2.4.0' && t0.hasKhx && t0.hasKha && t0.status && t0.status.prefKey === 'komal-tactical-prefs-v1' &&
      tRun && tRun.mode0 === 'play' && tRun.opened === true && tRun.closedOpen === false &&
      /Tactical Audio/i.test(tRun.panelText) && /Threat Radar/i.test(tRun.panelText) && /Stealth Noise Meter/i.test(tRun.panelText) &&
      /Spatial Threat Cue/i.test(tRun.panelText) && /AI Telemetry/i.test(tRun.panelText) &&
      tRun.st && tRun.st.threat.level === 'hunt' && /HUNTED/.test(tRun.st.threat.label) &&
      Math.abs(tRun.st.threat.dist - 5.1) < 0.25 && Number.isFinite(tRun.st.threat.bearing) && /rotate\(/.test(tRun.arrow || '') &&
      tRun.st.noise === 'Sprint' && tRun.st.noisePct >= 90 &&
      tRun.st.telemetry.chases >= 1 && tRun.st.radarShown && tRun.st.noiseShown && tRun.st.hudOn &&
      tRun.st.audioState === 'running' && tRun.st.cueGain > 0.005 && tRun.st.cueActive &&
      tRun.stored && tRun.stored.radar === true && tRun.stored.spatialAudio === true && tRun.stored.telemetry === true &&
      tRun.inBackup && /RUN REPORT/.test(tRun.reportText) && /Closest approach/.test(tRun.reportText) &&
      /Live threat:/.test(tRun.readoutText) && /HUNTED/.test(tRun.readoutText) &&
      tRun.off && tRun.off.prefs.radar === false && tRun.off.cueGain === 0 && tRun.offHud === false);
    rec(14, 'Definitive 2.4.0 Tactical layer: threat radar bearing/distance, noise meter, stereo threat cue, AI telemetry, Run Report, persisted prefs in backup work offline', tOk ? 'PASS' : 'FAIL',
      JSON.stringify({ t0, tRun: Object.assign({}, tRun, { panelText: tRun && tRun.panelText ? tRun.panelText.slice(0, 180) : '', readoutText: tRun && tRun.readoutText ? tRun.readoutText.slice(0, 180) : '' }) }));
    await page.waitForTimeout(200);
    if (await page.evaluate(() => window.__G && window.__G.mode) === 'pause') { await page.keyboard.press('Escape'); await page.waitForTimeout(350); }
  } catch (e) {
    rec(14, 'Definitive 2.4.0 Tactical layer verification', 'FAIL', 'error: ' + String(e).slice(0, 350));
  }

  // ---------- T15: Definitive 2.5.0 Cinematic Director & Field Guide ----------
  try {
    const c0 = await page.evaluate(() => (window.__KHC ? { version: window.__KHC.version, status: window.__KHC.status(), hasTactical: !!window.__KHT } : null));
    const cRun = await page.evaluate(() => {
      const k = window.__KHC, g = window.__G;
      if (!k || !g) return null;
      const mode0 = g.mode;
      if (mode0 !== 'play') return { mode0 };
      const p = g.p || {}, pp = p.pos || p, m = g.mon || {};
      const saved = {
        state: m.state,
        target: m.target ? { x: m.target.x, z: m.target.z } : null,
        pos: m.pos && typeof m.pos.x === 'number' ? { x: m.pos.x, z: m.pos.z } : null,
        mesh: m.mesh && m.mesh.position ? { x: m.mesh.position.x, z: m.mesh.position.z } : null,
        keys: Object.assign({}, g.keys || {})
      };
      function setP(o, x, z) { if (o && typeof o.x === 'number') { o.x = x; o.z = z; } }
      try {
        const base = k.status().renderer.baseRatio;
        const low = k.setPrefs({ quality: 'low', adaptive: false, dust: true, grade: true, pulse: true, letterbox: true, fieldGuide: true });
        const lowPr = low.renderer.pixelRatio;
        const ultra = k.setQuality('ultra');
        const ultraPr = ultra.renderer.pixelRatio;
        k.setQuality('high');
        const x = (Number(pp.x) || 0) + 5, z = (Number(pp.z) || 0) + 1;
        m.state = 'chase';
        setP(m.pos, x, z);
        if (m.mesh && m.mesh.position) setP(m.mesh.position, x, z);
        if (m.target) setP(m.target, x, z); else m.target = { x, z };
        const st = k.refresh();
        const dustCanvas = document.getElementById('khcDust');
        let dustLit = 0;
        if (dustCanvas) {
          try {
            const ctx = dustCanvas.getContext('2d');
            if (ctx && dustCanvas.width > 0 && dustCanvas.height > 0) {
              const data = ctx.getImageData(0, 0, dustCanvas.width, dustCanvas.height).data;
              for (let i = 3; i < data.length; i += 4 * 53) { if (data[i] > 0) dustLit++; }
            }
          } catch (_) {}
        }
        const opened = k.open();
        const panel = document.getElementById('khcPanel');
        const panelText = panel ? panel.innerText : '';
        const readoutText = document.getElementById('khcReadout') ? document.getElementById('khcReadout').innerText : '';
        const statsText = document.getElementById('khcStats') ? document.getElementById('khcStats').innerText : '';
        const guideText = document.getElementById('khcGuideWrap') ? document.getElementById('khcGuideWrap').innerText : '';
        const classOpen = panel ? panel.classList.contains('on') : false;
        let stored = null;
        try { stored = JSON.parse(localStorage.getItem('komal-cinematic-prefs-v1') || 'null'); } catch (_) {}
        let inBackup = false;
        try {
          const b = JSON.parse(window.__KHD.exportBackup());
          inBackup = Object.keys(b.entries || {}).indexOf('komal-cinematic-prefs-v1') >= 0;
        } catch (_) {}
        k.close();
        const closedOpen = k.status().panelOpen;
        const off = k.setPrefs({ dust: false, grade: false, pulse: false, letterbox: false, fieldGuide: false });
        const fx = document.getElementById('khcFx');
        const fxOff = !fx || (!fx.classList.contains('on') && !fx.classList.contains('letterbox'));
        return {
          version: k.version, mode0, base, lowPr, ultraPr, st, dustLit, classOpen,
          opened: !!(opened && opened.panelOpen), closedOpen, panelText, readoutText, statsText, guideText,
          guide: opened && opened.guide ? opened.guide : null, stored, inBackup, off, fxOff, hasTactical: !!window.__KHT
        };
      } finally {
        try {
          k.close();
          if (g.keys) Object.keys(g.keys).forEach((key) => { g.keys[key] = saved.keys[key] || 0; });
          m.state = saved.state;
          if (saved.target) { if (!m.target) m.target = {}; m.target.x = saved.target.x; m.target.z = saved.target.z; }
          if (saved.pos && m.pos) { m.pos.x = saved.pos.x; m.pos.z = saved.pos.z; }
          if (saved.mesh && m.mesh && m.mesh.position) { m.mesh.position.x = saved.mesh.x; m.mesh.position.z = saved.mesh.z; }
          k.resetPrefs();
          k.refresh();
        } catch (_) {}
      }
    });
    const tOk = !!(c0 && c0.version === '2.5.0' && c0.hasTactical && c0.status && c0.status.prefKey === 'komal-cinematic-prefs-v1' &&
      cRun && cRun.mode0 === 'play' && cRun.opened === true && cRun.closedOpen === false &&
      Number.isFinite(cRun.base) && cRun.base > 0 && cRun.lowPr > 0 && cRun.ultraPr > cRun.lowPr + 0.2 &&
      Math.abs(cRun.lowPr - cRun.base * 0.85) < 0.04 &&
      cRun.st && cRun.st.renderer && Math.abs(cRun.st.renderer.pixelRatio - cRun.base) < 0.04 &&
      cRun.st.visuals.overlayOn === true && cRun.st.visuals.letterbox === true && cRun.st.visuals.dustDrawn === true &&
      cRun.dustLit > 0 && /hunt/.test(cRun.st.visuals.pulse || '') &&
      /Cinematic Director/i.test(cRun.panelText) && /Field Guide/i.test(cRun.panelText) &&
      /Adaptive Quality/i.test(cRun.panelText) && /Atmospheric Dust/i.test(cRun.panelText) &&
      /Letterbox Frame/i.test(cRun.panelText) && cRun.classOpen === true &&
      /Renderer pixel ratio:/.test(cRun.readoutText) && /base/.test(cRun.readoutText) &&
      /HP/.test(cRun.statsText) && /Torch/.test(cRun.statsText) &&
      cRun.guide && cRun.guide.mission >= 1 && cRun.guide.mission <= 5 &&
      cRun.guide.brief && cRun.guide.tip.length > 20 &&
      cRun.stored && cRun.stored.letterbox === true && cRun.stored.quality === 'high' && cRun.stored.adaptive === false &&
      cRun.inBackup && cRun.off && cRun.off.prefs.dust === false && cRun.off.prefs.letterbox === false &&
      cRun.off.visuals.dustOff === true && cRun.off.visuals.gradeOff === true && cRun.fxOff === true);
    rec(15, 'Definitive 2.5.0 Cinematic Director layer: render presets, adaptive guard, dust/grade/pulse/letterbox overlays, Field Guide, prefs in backup work offline', tOk ? 'PASS' : 'FAIL',
      JSON.stringify({ c0, cRun: cRun ? Object.assign({}, cRun, { panelText: cRun.panelText.slice(0, 180), readoutText: cRun.readoutText.slice(0, 180), guideText: cRun.guideText.slice(0, 180) }) : null }));
    await page.waitForTimeout(250);
  } catch (e) {
    rec(15, 'Definitive 2.5.0 Cinematic Director layer verification', 'FAIL', 'error: ' + String(e).slice(0, 350));
  }

  // ---------- T16: Definitive 2.6.1 Director's Cut (Objective/Vitals HUD, Field Brief, AI Coach, Run Grade, accessible dialog) ----------
  try {
    const d0 = await page.evaluate(() => (window.__KHL ? { version: window.__KHL.version, status: window.__KHL.status(), hasCinematic: !!window.__KHC, hasDefinitive: !!window.__KHD } : null));
    const dRun = await page.evaluate(() => {
      const k = window.__KHL, g = window.__G;
      if (!k || !g) return null;
      const mode0 = g.mode;
      if (mode0 !== 'play') return { mode0 };
      const p = g.p || {}, m = g.mon || {};
      const saved = {
        m: g.m, day: g.day, state: m.state,
        hp: p.hp, batt: p.batt,
        inv: Object.assign({}, g.inv || {}),
        stats: g.stats ? Object.assign({}, g.stats) : null
      };
      try {
        g.m = 3; g.day = 2; m.state = 'chase';
        if (g.stats) g.stats.deaths = 2;
        if (p) { p.hp = 27; p.batt = 0.18; }
        if (g.inv) { g.inv.med = 2; g.inv.bat = 1; g.inv.fuse = 3; }
        const guides = [1, 2, 3, 4, 5, 6].map((n) => k.missionGuide(n));
        const coachStates = {};
        for (const cs of ['patrol', 'search', 'chase', 'attack', 'stun', 'scripted']) {
          m.state = cs;
          k.refresh();
          coachStates[cs] = k.status().coach.text;
        }
        m.state = 'chase';
        const st = k.refresh();
        k.open();
        const panel = document.getElementById('khlPanel');
        const panelText = panel ? panel.innerText : '';
        const classOpen = panel ? panel.classList.contains('on') : false;
        const visible = k.status().panelVisible;
        const accessOpen = k.status().accessibility;
        const readout = document.getElementById('khlReadout') ? document.getElementById('khlReadout').innerText : '';
        const brief = document.getElementById('khlBrief') ? document.getElementById('khlBrief').innerText : '';
        const journey = document.getElementById('khlJourney') ? document.getElementById('khlJourney').innerText : '';
        let stored = null;
        try { stored = JSON.parse(localStorage.getItem('komal-directors-prefs-v1') || 'null'); } catch (_) {}
        let inBackup = false;
        try {
          const b = JSON.parse(window.__KHD.exportBackup());
          inBackup = Object.keys(b.entries || {}).indexOf('komal-directors-prefs-v1') >= 0;
        } catch (_) {}
        k.close();
        const closedOpen = k.status().panelOpen;
        const accessClosed = k.status().accessibility;
        const off = k.setPrefs({ tracker: false, vitals: false, coach: false, grade: false });
        const offHud = document.getElementById('khlHud') ? !document.getElementById('khlHud').classList.contains('on') : true;
        const offBody = document.body.classList.contains('khl-hud-off') && document.body.classList.contains('khl-no-vitals') && document.body.classList.contains('khl-no-coach');
        k.resetPrefs();
        const on = k.refresh();
        return {
          version: k.version, mode0, st, panelText, classOpen, visible, accessOpen, accessClosed, readout, brief, journey,
          stored, inBackup, closedOpen, off, offHud, offBody, on, guide: k.missionGuide(3), guides, coachStates
        };
      } finally {
        try {
          g.m = saved.m; g.day = saved.day; m.state = saved.state;
          if (saved.stats && g.stats) Object.assign(g.stats, saved.stats);
          if (p) { p.hp = saved.hp; p.batt = saved.batt; }
          if (g.inv) {
            Object.keys(g.inv).forEach((key) => { if (!(key in saved.inv)) delete g.inv[key]; });
            Object.assign(g.inv, saved.inv);
          }
          k.resetPrefs();
          k.refresh();
        } catch (_) {}
      }
    });
    const dOk = !!(d0 && d0.version === '2.6.1' && d0.hasCinematic && d0.hasDefinitive &&
      d0.status && d0.status.prefKey === 'komal-directors-prefs-v1' &&
      dRun && dRun.mode0 === 'play' && dRun.version === '2.6.1' && dRun.classOpen === true && dRun.visible === true && dRun.closedOpen === false &&
      dRun.accessOpen && dRun.accessOpen.dialogRole === true && dRun.accessOpen.ariaHidden === 'false' && dRun.accessOpen.focusInside === true &&
      dRun.accessClosed && dRun.accessClosed.ariaHidden === 'true' && dRun.accessClosed.focusInside === false &&
      dRun.st && dRun.st.mission === 3 && dRun.st.day === 2 && dRun.st.coach && dRun.st.coach.state === 'chase' && /Hunt/.test(dRun.st.coach.text) &&
      /Restoring the Generator/.test(dRun.st.objective.name) && dRun.st.objective.hint.length > 20 &&
      dRun.st.vitals && dRun.st.vitals.hp === 27 && dRun.st.vitals.torch === 18 &&
      dRun.st.hud.on === true && /Mission 3/i.test(dRun.st.hud.text) && /HP 27/.test(dRun.st.hud.text) && /Hunt/.test(dRun.st.hud.text) &&
      /Director's Cut/i.test(dRun.panelText) && /Objective & Vitals HUD/.test(dRun.panelText) && /AI Coach/.test(dRun.panelText) &&
      /Restoring the Generator/.test(dRun.brief) && /Field hint:/.test(dRun.brief) &&
      /Campaign:/.test(dRun.journey) && /AI Coach:/.test(dRun.journey) &&
      /Run Grade:/.test(dRun.readout) && /deaths 2/.test(dRun.readout) &&
      dRun.stored && dRun.stored.tracker === true && dRun.stored.vitals === true && dRun.stored.coach === true && dRun.stored.grade === true &&
      dRun.inBackup === true && dRun.off && dRun.off.prefs.tracker === false && dRun.off.prefs.vitals === false && dRun.off.prefs.coach === false && dRun.off.prefs.grade === false &&
      dRun.offHud === true && dRun.offBody === true && dRun.on && dRun.on.hud.on === true &&
      dRun.guide && dRun.guide.mission === 3 && /Restoring the Generator/.test(dRun.guide.name) &&
      dRun.guides && dRun.guides.length === 6 && dRun.guides.every((x) => x && x.name && x.hint && x.hint.length > 20) &&
      dRun.coachStates && /Patrol/.test(dRun.coachStates.patrol) && /Searching/.test(dRun.coachStates.search) &&
      /Hunt/.test(dRun.coachStates.chase) && /Too close/.test(dRun.coachStates.attack) &&
      /Stunned/.test(dRun.coachStates.stun) && /Finale/.test(dRun.coachStates.scripted));
    rec(16, 'Definitive 2.6.1 Director\'s Cut: Objective/Vitals HUD, six-mission Field Brief, live AI Coach, Run Grade, accessible dialog, prefs in backup work offline', dOk ? 'PASS' : 'FAIL', JSON.stringify({ d0, dRun: dRun ? Object.assign({}, dRun, { panelText: dRun.panelText.slice(0, 160), readout: dRun.readout.slice(0, 220), brief: dRun.brief.slice(0, 160), journey: dRun.journey.slice(0, 180) }) : null }));
    await page.waitForTimeout(250);
  } catch (e) {
    rec(16, 'Definitive 2.6.1 Director\'s Cut layer verification', 'FAIL', 'error: ' + String(e).slice(0, 350));
  }

  // ---------- T17: Campaign 1-6, AI coach states, ending seal, overlay performance ----------
  try {
    const c17 = await page.evaluate(async () => {
      const k = window.__KHL, g = window.__G, d = window.__KHD, m = g && g.mon;
      if (!k || !g || !d || !m) return { err: 'missing-layer-or-game' };
      const save = {
        m: g.m, day: g.day, state: m.state,
        target: m.target ? { x: m.target.x, z: m.target.z } : null,
        mpos: m.pos ? { x: m.pos.x, z: m.pos.z } : null,
        inv: Object.assign({}, g.inv || {}),
        stats: Object.assign({}, g.stats || {}),
        hp: g.p ? g.p.hp : null,
        batt: g.p ? g.p.batt : null
      };
      const pg = typeof g.PG === 'function' ? g.PG() : null;
      const pgEndsRef = pg ? pg.ends : null;
      const pgEndsBackup = Array.isArray(pgEndsRef) ? pgEndsRef.slice() : Object.assign({}, pgEndsRef || {});
      const out = {};
      try {
        out.version = k.version;
        out.guides = [];
        for (let n = 1; n <= 6; n++) {
          g.m = n; if (typeof g.day === 'number') g.day = Math.min(5, n);
          k.refresh();
          const st = k.status(), gd = k.missionGuide(n);
          out.guides.push({ n, name: gd.name, hint: gd.hint, mission: st.mission, day: st.day, obj: st.objective.objective });
        }
        g.m = 3; if (typeof g.day === 'number') g.day = 2;
        k.open();
        const pst = k.status();
        out.panel = { visible: pst.panelVisible, hasGuide: /Restoring the Generator/.test(pst.panelText), hasVitals: /Vitals:/.test(pst.panelText), hasGrade: /Run Grade:/.test(pst.panelText) };
        k.close();
        const states = ['idle', 'patrol', 'suspicious', 'investigate', 'search', 'hunt', 'chase', 'attack', 'stun', 'scripted'];
        out.coaches = states.map((s) => {
          m.state = s; k.refresh();
          const co = k.status().coach;
          return { s, state: co.state, threat: !!co.threat, textLen: co.text.length };
        });
        out.journeyBefore = d.journey ? d.journey() : null;
        if (pg) {
          pg.ends = Array.isArray(pgEndsRef)
            ? pgEndsBackup.concat(['good', 'secret'])
            : Object.assign({}, pgEndsBackup, { good: true, secret: true });
        }
        out.journeyAfter = d.journey ? d.journey() : null;
        m.state = 'chase';
        if (g.p) { g.p.hp = 27; g.p.batt = 0.18; }
        if (g.inv) Object.assign(g.inv, { med: 2, bat: 1, fuse: 3 });
        if (g.stats) g.stats.deaths = 2;
        k.setPrefs({ tracker: true, vitals: true, coach: true, grade: true });
        const st3 = k.refresh();
        out.hud = { on: st3.hud.on, text: st3.hud.text.slice(0, 600), mission: st3.mission, day: st3.day, hp: st3.vitals.hp, torch: st3.vitals.torch, coach: st3.coach.state, threat: st3.coach.threat, grade: st3.grade, best: st3.best };
        const t0 = performance.now(), tick0 = st3.ticks, time0 = Number(g.time) || 0;
        let frames = 0;
        await new Promise((resolve) => {
          const maxWaitMs = 15000;
          function step() {
            frames++;
            const cur = k.refresh();
            const elapsed = performance.now() - t0;
            const ticksDelta = cur.ticks - tick0;
            const gameDelta = (Number(g.time) || 0) - time0;
            if ((elapsed >= 800 && frames >= 2 && ticksDelta >= 2 && gameDelta > 0.05) || elapsed >= maxWaitMs) resolve();
            else requestAnimationFrame(step);
          }
          requestAnimationFrame(step);
        });
        const st4 = k.refresh();
        out.perf = { elapsedMs: Math.round(performance.now() - t0), frames, ticksDelta: st4.ticks - tick0, gameTimeDelta: +(Number((Number(g.time) || 0) - time0).toFixed(3)), errors: st4.errors };
        k.setPrefs({ tracker: false, vitals: false, coach: false, grade: false });
        const stOff = k.status();
        out.off = { hudOn: stOff.hud.on, bodyOff: stOff.hud.hidden, vitalsOff: stOff.hud.vitalsOff, coachOff: stOff.hud.coachOff };
      } finally {
        g.m = save.m; if (typeof g.day === 'number') g.day = save.day;
        m.state = save.state;
        if (save.target && m.target) { m.target.x = save.target.x; m.target.z = save.target.z; }
        if (save.mpos && m.pos) { m.pos.x = save.mpos.x; m.pos.z = save.mpos.z; }
        if (g.inv) { Object.keys(g.inv).forEach((x) => delete g.inv[x]); Object.assign(g.inv, save.inv); }
        if (g.stats) { Object.keys(g.stats).forEach((x) => delete g.stats[x]); Object.assign(g.stats, save.stats); }
        if (g.p) { if (save.hp !== null) g.p.hp = save.hp; if (save.batt !== null) g.p.batt = save.batt; }
        if (pg) { if (pgEndsRef === undefined) delete pg.ends; else pg.ends = pgEndsRef; }
        k.resetPrefs(); k.close(); k.refresh();
      }
      return out;
    });
    const ch = (s) => (c17.coaches || []).find((x) => x.s === s) || {};
    const names = new Set((c17.guides || []).map((x) => x.name));
    const c17Ok = !!(c17 && !c17.err && c17.version === '2.6.1' &&
      c17.guides && c17.guides.length === 6 && names.size === 6 &&
      c17.guides.every((x, i) => x && x.name && x.hint && x.hint.length > 20 && x.mission === i + 1 && x.day === Math.min(5, i + 1) && x.obj && x.obj.length > 5) &&
      c17.panel && c17.panel.visible === true && c17.panel.hasGuide && c17.panel.hasVitals && c17.panel.hasGrade &&
      c17.coaches && c17.coaches.length === 10 && c17.coaches.every((x) => x.textLen > 15) &&
      ch('idle').state === 'patrol' && ch('idle').threat === false &&
      ch('patrol').state === 'patrol' && ch('patrol').threat === false &&
      ch('suspicious').state === 'suspicious' && ch('suspicious').threat === false &&
      ch('search').state === 'search' && ch('search').threat === false &&
      ch('chase').state === 'chase' && ch('chase').threat === true &&
      ch('attack').state === 'attack' && ch('attack').threat === true &&
      ch('stun').state === 'stun' && ch('stun').threat === false &&
      ch('scripted').state === 'scripted' && ch('scripted').threat === true &&
      c17.journeyAfter && c17.journeyAfter.endingCount >= 2 &&
      c17.hud && c17.hud.on === true && /Mission 3/i.test(c17.hud.text) && /HP 27/.test(c17.hud.text) && /Torch 18%/.test(c17.hud.text) &&
      c17.hud.coach === 'chase' && c17.hud.threat === true && c17.hud.grade && c17.hud.grade.score > 0 && c17.hud.best && c17.hud.best.score > 0 &&
      c17.perf && c17.perf.elapsedMs >= 800 && c17.perf.frames >= 2 && c17.perf.ticksDelta >= 2 && c17.perf.gameTimeDelta > 0.05 && c17.perf.errors === 0 &&
      c17.off && c17.off.hudOn === false && c17.off.bodyOff === true && c17.off.vitalsOff === true && c17.off.coachOff === true);
    rec(17, 'Campaign guides 1-6, ten AI coach states, ending seal, HUD sync and 1s overlay performance remain stable offline', c17Ok ? 'PASS' : 'FAIL',
      JSON.stringify(c17 ? Object.assign({}, c17, { hud: c17.hud ? Object.assign({}, c17.hud, { text: c17.hud.text.slice(0, 180) }) : null }) : null));
    await page.waitForTimeout(250);
  } catch (e) {
    rec(17, 'Campaign/AI/endings/performance regression verification', 'FAIL', 'error: ' + String(e).slice(0, 350));
  }

  // ---------- T18: Definitive 2.7.0 Ascendant (auto frame-budget governor, renderer pixel-ratio scaling, film grain, accessible Performance Lab) ----------
  try {
    const pRun = await page.evaluate(async () => {
      const k = window.__KHP, g = window.__G;
      if (!k || !g) return { err: 'missing-layer-or-game' };
      const mode0 = g.mode;
      if (mode0 !== 'play') return { mode0 };
      const m = g.mon || {};
      const save = { m: g.m, day: g.day, state: m.state, hp: g.p ? g.p.hp : null };
      const out = { mode0 };
      try {
        k.refresh();
        out.version = k.version;
        out.prefKey = k.prefKey;
        out.flags = { cinematic: !!window.__KHC, directors: !!window.__KHL, definitive: !!window.__KHD };
        out.btn = !!(document.getElementById('khpBtn') && document.getElementById('khpPBtn'));
        k.resetPrefs();
        const st0 = k.refresh();
        out.base = { attached: st0.attached, scale: st0.governor.scale, level: st0.governor.level, virtualRatio: st0.governor.virtualRatio, actualRatio: st0.governor.actualRatio, buffer: st0.governor.buffer, grainOn: st0.grain.on, grainGenerated: st0.grain.generated, errors: st0.errors };
        const perf = k.setPrefs({ perfMode: true });
        out.perf = { scale: perf.governor.scale, level: perf.governor.effectiveLevel, virtualRatio: perf.governor.virtualRatio, actualRatio: perf.governor.actualRatio, buffer: perf.governor.buffer, grainOn: perf.grain.on, perfFlag: perf.prefs.perfMode };
        const grainOff = k.setPrefs({ perfMode: false, grain: false, governor: true });
        out.grainOff = { classOff: grainOff.grain.offClass, grainOn: grainOff.grain.on, enabled: grainOff.grain.enabled };
        const restored = k.resetPrefs();
        out.restored = { scale: restored.governor.scale, level: restored.governor.level, virtualRatio: restored.governor.virtualRatio, actualRatio: restored.governor.actualRatio, perfMode: restored.prefs.perfMode, grainEnabled: restored.prefs.grain, grainOn: restored.grain.on };
        m.state = 'chase'; g.m = 3;
        if (g.p) { g.p.hp = 31; }
        const live = k.refresh();
        out.ai = { state: live.ai.state, mission: live.ai.mission, hp: g.p ? g.p.hp : null };
        const btn = document.getElementById('khpBtn');
        if (btn) btn.focus();
        const opened = k.open();
        const panel = document.getElementById('khpPanel');
        const focusInOpen = !!(panel && document.activeElement && panel.contains(document.activeElement));
        const readout = document.getElementById('khpReadout') ? document.getElementById('khpReadout').innerText : '';
        const panelText = panel ? panel.innerText : '';
        out.accessOpen = { role: !!(panel && panel.querySelector('[role="dialog"]')), ariaHidden: panel ? panel.getAttribute('aria-hidden') : null, focusInside: focusInOpen };
        out.opened = { visible: opened.panelOpen, classOpen: !!(panel && panel.classList.contains('on')) };
        k.close();
        const focusAfterClose = document.activeElement ? document.activeElement.id : '';
        out.panelClosed = { open: k.status().panelOpen, ariaHidden: panel ? panel.getAttribute('aria-hidden') : null, focusInside: !!(panel && document.activeElement && panel.contains(document.activeElement)), focusRestored: focusAfterClose === 'khpBtn' };
        k.open();
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        out.escapeClosed = k.status().panelOpen;
        k.setPrefs({ perfMode: true });
        let stored = null; try { stored = JSON.parse(localStorage.getItem(k.prefKey) || 'null'); } catch (_) {}
        let inBackup = false;
        try { const b = JSON.parse(window.__KHD.exportBackup()); inBackup = Object.keys(b.entries || {}).indexOf(k.prefKey) >= 0; } catch (_) {}
        out.stored = stored; out.inBackup = inBackup;
        const frames0 = k.status().governor.frames;
        let stt = k.refresh();
        const waitStart = performance.now();
        while (performance.now() - waitStart < 10000 && !(stt.governor.frames - frames0 > 0 && stt.governor.samples > 0)) {
          await new Promise((resolve) => setTimeout(resolve, 250));
          stt = k.refresh();
        }
        out.telemetry = { frames: stt.governor.frames - frames0, samples: stt.governor.samples, fps: stt.governor.fps, p95Ms: stt.governor.p95Ms, low1: stt.governor.low1, ticks: stt.ticks };
        out.readout = readout.slice(0, 560);
        out.panelText = panelText.slice(0, 900);
      } finally {
        try {
          g.m = save.m; g.day = save.day; m.state = save.state;
          if (g.p && save.hp !== null) g.p.hp = save.hp;
          k.close(); k.resetPrefs(); k.refresh();
        } catch (_) {}
      }
      return out;
    });
    const pOk = !!(pRun && !pRun.err && pRun.mode0 === 'play' && pRun.version === '2.7.0' && pRun.prefKey === 'komal-ascendant-prefs-v1' &&
      pRun.flags && pRun.flags.cinematic && pRun.flags.directors && pRun.flags.definitive && pRun.btn &&
      pRun.base && pRun.base.attached === true && pRun.base.scale === 1 && pRun.base.virtualRatio > 0 && pRun.base.grainGenerated === true &&
      pRun.opened && pRun.opened.visible === true && pRun.opened.classOpen === true &&
      pRun.perf && pRun.perf.perfFlag === true && Math.abs(pRun.perf.scale - 0.78) < 0.001 && pRun.perf.level === 2 &&
      Math.abs(pRun.perf.actualRatio - pRun.perf.virtualRatio * 0.78) < 0.03 && pRun.perf.grainOn === false &&
      pRun.perf.buffer && pRun.base.buffer && pRun.perf.buffer.w < pRun.base.buffer.w && pRun.perf.buffer.h < pRun.base.buffer.h &&
      pRun.grainOff && pRun.grainOff.classOff === true && pRun.grainOff.grainOn === false && pRun.grainOff.enabled === false &&
      pRun.restored && pRun.restored.scale === 1 && pRun.restored.perfMode === false && pRun.restored.grainEnabled === true && pRun.restored.grainOn === true &&
      Math.abs(pRun.restored.actualRatio - pRun.restored.virtualRatio) < 0.03 &&
      pRun.ai && pRun.ai.state === 'chase' && pRun.ai.mission === 3 && pRun.ai.hp === 31 &&
      pRun.accessOpen && pRun.accessOpen.role === true && pRun.accessOpen.ariaHidden === 'false' && pRun.accessOpen.focusInside === true &&
      pRun.panelClosed && pRun.panelClosed.open === false && pRun.panelClosed.ariaHidden === 'true' && pRun.panelClosed.focusInside === false &&
      pRun.escapeClosed === false && pRun.stored && pRun.stored.perfMode === true && pRun.inBackup === true &&
      pRun.telemetry && pRun.telemetry.frames > 0 && pRun.telemetry.samples > 0 &&
      /Ascendant v2.7.0/.test(pRun.readout) && /FPS:/.test(pRun.readout) && /P95 frame:/.test(pRun.readout) && /Enemy state: chase/.test(pRun.readout) && /Mission 3/.test(pRun.readout) &&
      /Ascendant/.test(pRun.panelText) && /Automatic Performance Governor/.test(pRun.panelText) && /Emergency Performance Mode/.test(pRun.panelText) && /Cinematic Film Grain/.test(pRun.panelText));
    let pauseFocus = null;
    try {
      await page.keyboard.press('Escape');
      await page.waitForTimeout(350);
      pauseFocus = await page.evaluate(() => {
        const b = document.getElementById('khpPBtn');
        if (!b || b.offsetParent === null) return { visible: false, mode: window.__G ? window.__G.mode : null };
        b.focus();
        const focusBefore = document.activeElement ? document.activeElement.id : '';
        b.click();
        const panel = document.getElementById('khpPanel');
        const opened = window.__KHP.status().panelOpen === true && panel && panel.classList.contains('on') && panel.contains(document.activeElement);
        const c = document.getElementById('khpClose');
        if (c) c.click();
        const focusAfter = document.activeElement ? document.activeElement.id : '';
        const closed = window.__KHP.status().panelOpen === false && panel && !panel.classList.contains('on') && !panel.contains(document.activeElement);
        return { visible: true, focusBefore, opened: !!opened, closed: !!closed, focusAfter, focusRestored: focusAfter === 'khpPBtn' };
      });
      const curMode = await page.evaluate(() => window.__G ? window.__G.mode : null);
      if (curMode === 'pause') { await page.keyboard.press('Escape'); await page.waitForTimeout(350); }
      pauseFocus.modeAfterResume = await page.evaluate(() => window.__G ? window.__G.mode : null);
    } catch (e) { pauseFocus = { err: String(e).slice(0, 200) }; }
    const pauseFocusOk = !!(pauseFocus && pauseFocus.visible === true && pauseFocus.focusBefore === 'khpPBtn' && pauseFocus.opened === true && pauseFocus.closed === true && pauseFocus.focusRestored === true && pauseFocus.focusAfter === 'khpPBtn');
    rec(18, 'Definitive 2.7.0 Ascendant: frame telemetry, Emergency renderer 0.78x scaling, film grain toggle, accessible Performance Lab dialog, pause-menu focus restore, prefs in backup work offline', (pOk && pauseFocusOk) ? 'PASS' : 'FAIL',
      JSON.stringify(Object.assign({}, pRun ? Object.assign({}, pRun, { panelText: (pRun.panelText || '').slice(0, 160), readout: (pRun.readout || '').slice(0, 260) }) : { pRun }, { pauseFocus })));
    await page.waitForTimeout(250);
  } catch (e) {
    rec(18, 'Definitive 2.7.0 Ascendant layer verification', 'FAIL', 'error: ' + String(e).slice(0, 400));
    await page.waitForTimeout(150);
  }

  // ---------- T19: Definitive 2.8.0 Ultimate (threat coach, accessible dialog, save guard, nav telemetry, reduced FX) ----------
  try {
    const uRun = await page.evaluate(async () => {
      const k = window.__KHU, g = window.__G, m = g && g.mon;
      if (!k || !g || !m) return { err: 'missing-layer-or-game' };
      const out = { mode0: g.mode, version: k.version, prefKey: k.prefKey, attached: k.status().attached };
      const save = {
        m: g.m, day: g.day, state: m.state,
        hp: g.p && typeof g.p.hp === 'number' ? g.p.hp : null,
        batt: g.p && typeof g.p.batt === 'number' ? g.p.batt : null,
        hide: g.p ? g.p.hide : undefined,
        pos: g.p && g.p.pos ? { x: g.p.pos.x, z: g.p.pos.z } : null
      };
      try {
        g.m = 4; g.day = 5;
        if (g.p) { g.p.hp = 82; if (typeof g.p.batt === 'number') g.p.batt = 0.64; }
        g.p && g.p.pos && (g.p.pos.x = 22, g.p.pos.z = 40.6);
        await new Promise((r) => setTimeout(r, 1350));
        g.m = 4; g.day = 5;
        if (g.p) { g.p.hp = 82; if (typeof g.p.batt === 'number') g.p.batt = 0.64; }
        const states = ['patrol', 'suspicious', 'investigate', 'search', 'chase'];
        out.states = {};
        for (const st of states) {
          m.state = st;
          if (g.p && g.p.pos) { g.p.pos.x = st === 'chase' ? 24 : 22; g.p.pos.z = 40.6; }
          const r = k.refresh();
          out.states[st] = {
            state: r.enemy.state, danger: r.enemy.danger, tension: r.enemy.tension,
            coach: r.coach.text, threat: r.coach.threat, threatClass: r.hud.threatClass,
            panicClass: r.hud.panicClass, history: r.enemy.history.length,
            hudOn: r.hud.on, live: r.accessibility.coachLive
          };
        }
        m.state = 'patrol';
        if (g.p) g.p.hp = 24;
        out.lowHp = k.refresh().coach.text;
        if (g.p && g.p.pos) { g.p.pos.x = 21.2; g.p.pos.z = 39.8; }
        const moved = k.refresh();
        out.nav = { distance: moved.navigation.distance, pathPoints: moved.navigation.pathPoints, waypoint: moved.navigation.waypoint, hint: moved.navigation.hint };
        out.saveGuard = { ok: moved.saveGuard.ok, writes: moved.saveGuard.writes, snapshots: moved.saveGuard.snapshots, stored: moved.saveGuard.stored, checkpoint: moved.saveGuard.checkpoint };
        out.performance = moved.performance;

        const btn = document.getElementById('khuBtn');
        if (btn) btn.focus();
        const opened = k.open();
        const panel = document.getElementById('khuPanel');
        const focusInOpen = !!(panel && document.activeElement && panel.contains(document.activeElement));
        const readout = document.getElementById('khuReadout') ? document.getElementById('khuReadout').innerText : '';
        const panelText = panel ? panel.innerText : '';
        out.open = {
          visible: opened.panelOpen, classOpen: !!(panel && panel.classList.contains('on')),
          role: !!(panel && panel.querySelector('[role="dialog"]')),
          ariaHidden: panel ? panel.getAttribute('aria-hidden') : null, focusInside: focusInOpen,
          readout: readout.slice(0, 500), panelText: panelText.slice(0, 1000)
        };
        k.close();
        out.closed = {
          open: k.status().panelOpen, ariaHidden: panel ? panel.getAttribute('aria-hidden') : null,
          focusRestored: document.activeElement ? document.activeElement.id === 'khuBtn' : false
        };
        k.open();
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        out.escapeClosed = k.status().panelOpen;
        k.setPrefs({ threatHud: false, coach: false, reducedFx: true });
        let storedPrefs = null; try { storedPrefs = JSON.parse(localStorage.getItem(k.prefKey) || 'null'); } catch (_) {}
        let inBackup = false;
        try { const b = JSON.parse(window.__KHD.exportBackup()); inBackup = Object.keys(b.entries || {}).indexOf(k.prefKey) >= 0; } catch (_) {}
        out.prefs = {
          disabled: k.status().hud.on === false, reducedClass: k.status().hud.reducedClass,
          storedReduced: storedPrefs && storedPrefs.reducedFx === true, inBackup: inBackup
        };
        const restored = k.resetPrefs();
        out.restored = { reducedFx: restored.prefs.reducedFx, hudOn: restored.hud.on, reducedClass: restored.hud.reducedClass };
        await new Promise((resolve) => setTimeout(resolve, 240));
      } finally {
        try {
          g.m = save.m; g.day = save.day; m.state = save.state;
          if (g.p && save.hp !== null) g.p.hp = save.hp;
          if (g.p && save.batt !== null) g.p.batt = save.batt;
          if (g.p && save.hide !== undefined) g.p.hide = save.hide;
          if (g.p && g.p.pos && save.pos) { g.p.pos.x = save.pos.x; g.p.pos.z = save.pos.z; }
          k.close(); k.resetPrefs(); k.refresh();
        } catch (_) {}
      }
      return out;
    });
    let uPauseFocus = null, uPauseBefore = null, uModeAfterFocus = null;
    if (uRun && !uRun.err) {
      await page.keyboard.press('Escape');
      for (let i = 0; i < 16; i++) {
        await page.waitForTimeout(200);
        uPauseBefore = await page.evaluate(() => window.__G && window.__G.mode);
        if (uPauseBefore === 'pause') break;
      }
      if (uPauseBefore === 'pause') {
        uPauseFocus = await page.evaluate(() => {
          const k = window.__KHU, g = window.__G, btn = document.getElementById('khuPBtn');
          if (!k || !g || !btn) return { err: 'missing-pause-button-or-layer' };
          const mode0 = g.mode;
          btn.focus();
          const op = k.open();
          const panel = document.getElementById('khuPanel');
          const focusInside = !!(panel && document.activeElement && panel.contains(document.activeElement));
          k.close();
          return { mode0, panelOpen: op.panelOpen, focusInside, focusRestored: document.activeElement === btn, modeAfter: g.mode };
        });
        await page.waitForTimeout(420);
        await page.keyboard.press('Escape');
        for (let i = 0; i < 16; i++) {
          await page.waitForTimeout(200);
          uModeAfterFocus = await page.evaluate(() => window.__G && window.__G.mode);
          if (uModeAfterFocus === 'play') break;
        }
      } else {
        uPauseFocus = { err: 'escape-did-not-pause', mode: uPauseBefore };
      }
    }
    const uOk = !!(uRun && !uRun.err && uRun.mode0 === 'play' && uRun.version === '2.8.0' && uRun.prefKey === 'komal-ultimate-prefs-v1' && uRun.attached === true &&
      uRun.states && ['patrol', 'suspicious', 'investigate', 'search', 'chase'].every((st) => uRun.states[st] && uRun.states[st].state === st && uRun.states[st].hudOn === true && uRun.states[st].live === 'polite' && uRun.states[st].coach && uRun.states[st].coach.length > 14) &&
      uRun.states.patrol.danger < uRun.states.investigate.danger && uRun.states.investigate.danger < uRun.states.chase.danger &&
      uRun.states.chase.threat === true && uRun.states.chase.threatClass === true && uRun.states.chase.panicClass === true &&
      uRun.states.patrol.threatClass === false && uRun.states.patrol.history >= 1 &&
      /medkit|Low health/i.test(uRun.lowHp || '') &&
      uRun.nav.distance > 0 && uRun.nav.pathPoints > 0 && !!uRun.nav.waypoint && !!uRun.nav.hint &&
      uRun.saveGuard.ok === true && uRun.saveGuard.writes > 0 && uRun.saveGuard.snapshots > 0 && uRun.saveGuard.stored === true && uRun.saveGuard.checkpoint && uRun.saveGuard.checkpoint.mission === 4 &&
      uRun.performance && typeof uRun.performance.fps === 'number' &&
      uRun.open.visible === true && uRun.open.classOpen === true && uRun.open.role === true && uRun.open.ariaHidden === 'false' && uRun.open.focusInside === true &&
      /Ultimate v2\.8\.0/.test(uRun.open.readout) && /Enemy: patrol/.test(uRun.open.readout) && /Mission 4/.test(uRun.open.readout) && /Save guard: OK/.test(uRun.open.readout) && /checkpoint stored/.test(uRun.open.readout) &&
      /Ultimate 2\.8\.0/.test(uRun.open.panelText) && /Enemy-state Coach/.test(uRun.open.panelText) && /Reduced effects/.test(uRun.open.panelText) &&
      uRun.closed.open === false && uRun.closed.ariaHidden === 'true' && uRun.escapeClosed === false &&
      uPauseFocus && uPauseFocus.mode0 === 'pause' && uPauseFocus.panelOpen === true && uPauseFocus.focusInside === true && uPauseFocus.focusRestored === true && uPauseFocus.modeAfter === 'pause' && uModeAfterFocus === 'play' &&
      uRun.prefs.disabled === true && uRun.prefs.reducedClass === true && uRun.prefs.storedReduced === true && uRun.prefs.inBackup === true &&
      uRun.restored.reducedFx === false && uRun.restored.hudOn === true && uRun.restored.reducedClass === false);
    rec(19, 'Definitive 2.8.0 Ultimate: enemy-state coach/threat HUD, panic guidance, save guard snapshots, navigation retrace, accessible dialog, reduced-FX and prefs backup work offline', uOk ? 'PASS' : 'FAIL',
      JSON.stringify({
        version: uRun && uRun.version, mode0: uRun && uRun.mode0,
        states: uRun && uRun.states ? Object.keys(uRun.states).reduce((a, key) => { const s = uRun.states[key]; a[key] = { state: s.state, danger: s.danger, coach: s.coach.slice(0, 60), threatClass: s.threatClass }; return a; }, {}) : null,
        nav: uRun && uRun.nav, saveGuard: uRun && uRun.saveGuard, open: uRun && uRun.open ? { visible: uRun.open.visible, focusInside: uRun.open.focusInside, panelText: uRun.open.panelText.slice(0, 160) } : null,
        closed: uRun && uRun.closed, pauseFocus: uPauseFocus, modeAfterFocus: uModeAfterFocus, prefs: uRun && uRun.prefs, restored: uRun && uRun.restored, err: uRun && uRun.err
      }));
    await page.waitForTimeout(250);
  } catch (e) {
    rec(19, 'Definitive 2.8.0 Ultimate layer verification', 'FAIL', 'error: ' + String(e).slice(0, 400));
    await page.waitForTimeout(150);
  }

  // ---------- T20: Crown 2.9.0 ----------
  try {
    const cRun = await page.evaluate(async () => {
      const k = window.__KHF || window.__KHR;
      const g = window.__G;
      const out = {};
      if (!k || !g) return { err: 'missing-crown-or-game' };
      out.version = k.version;
      out.prefKey = k.status().prefKey;
      out.menuButton = !!document.getElementById('khrBtn');
      out.pauseButton = !!document.getElementById('khrPBtn');
      const save = {
        m: g.m, day: g.day, state: g.mon ? g.mon.state : null,
        diff: g.diff ? JSON.parse(JSON.stringify(g.diff)) : null,
        hp: g.p ? g.p.hp : null, batt: g.p ? g.p.batt : null,
        hide: g.p ? g.p.hide : undefined,
        pos: g.p && g.p.pos ? { x: g.p.pos.x, z: g.p.pos.z } : null
      };
      const origSave = localStorage.getItem('aakhri-saans-save-1');
      const origOpts = localStorage.getItem('aakhri-saans-opts-1');
      try {
        for (let n = 1; n <= 3; n++) k.deleteSlot(n);
        k.resetPrefs();
        const opened = k.open();
        const panel = document.getElementById('khrCard');
        out.open = {
          panelOpen: opened.panelOpen,
          classOpen: !!(panel && panel.classList.contains('on')),
          ariaHidden: panel ? panel.getAttribute('aria-hidden') : null,
          role: !!(panel && panel.querySelector('[role="dialog"]')),
          focusInside: !!(panel && document.activeElement && panel.contains(document.activeElement)),
          panelText: panel ? panel.innerText.slice(0, 700) : ''
        };
        k.close();
        out.closed = {
          panelOpen: k.status().panelOpen,
          ariaHidden: panel ? panel.getAttribute('aria-hidden') : null
        };
        try { if (typeof g.save === 'function') g.save(); } catch (_) {}
        const saved1 = k.saveSlot(1);
        const saved2 = k.saveSlot(2);
        const saved3 = k.saveSlot(3);
        const slot1 = JSON.parse(localStorage.getItem('komal-crown-slot-1') || 'null');
        const slotStatus = k.status().slots;
        out.slots = {
          save1: saved1.ok, save2: saved2.ok,
          slot1Valid: !!(slotStatus[0] && slotStatus[0].valid),
          slot1Meta: slotStatus[0] && slotStatus[0].meta,
          hasChecksum: !!(slot1 && typeof slot1.sum === 'string' && slot1.sum.length > 3),
          saveKeyPresent: k.status().saveKeyPresent
        };
        const env2 = JSON.parse(localStorage.getItem('komal-crown-slot-2') || 'null');
        if (env2 && env2.data) { env2.data.tampered = true; localStorage.setItem('komal-crown-slot-2', JSON.stringify(env2)); }
        const bad = k.restoreSlot(2);
        out.badRestore = {
          ok: bad.ok, rejected: !!bad.reason,
          slot2Valid: !!(k.status().slots[1] && k.status().slots[1].valid)
        };
        localStorage.setItem('aakhri-saans-save-1', '{"mock":true}');
        const restored = k.restoreSlot(1);
        out.restore = {
          ok: restored.ok, continueEnabled: restored.continueEnabled,
          matches: slot1 ? localStorage.getItem('aakhri-saans-save-1') === JSON.stringify(slot1.data) : false
        };
        let backupKeys = [];
        try { backupKeys = Object.keys((JSON.parse(window.__KHD.exportBackup()) || {}).entries || {}); } catch (_) {}
        out.inBackup = {
          prefs: backupKeys.indexOf(k.status().prefKey) >= 0,
          slot1: backupKeys.indexOf('komal-crown-slot-1') >= 0,
          slot3: backupKeys.indexOf('komal-crown-slot-3') >= 0
        };
        const rel = k.setDifficulty('relaxed');
        const bal = k.setDifficulty('balanced');
        const ngt = k.setDifficulty('nightmare');
        out.difficulty = {
          relaxed: rel.prefs.difficulty, balanced: bal.prefs.difficulty, nightmare: ngt.prefs.difficulty,
          relDmg: rel.difficulty.current && rel.difficulty.current.dmg,
          balDmg: bal.difficulty.current && bal.difficulty.current.dmg,
          ngtDmg: ngt.difficulty.current && ngt.difficulty.current.dmg,
          relOpts: rel.difficulty.storedOptsDiff, ngtOpts: ngt.difficulty.storedOptsDiff
        };
        const cue = k.testCue();
        const st = k.status().stingers;
        out.stingers = {
          ok: cue.ok, cues: cue.cues, statusCues: st.cues, lastCue: st.lastCue,
          error: cue.error || st.error || null
        };
        k.setPrefs({ stingers: false });
        let storedPrefs = null;
        try { storedPrefs = JSON.parse(localStorage.getItem(k.status().prefKey) || 'null'); } catch (_) {}
        const restoredPrefs = k.resetPrefs();
        out.prefs = {
          storedOff: !!(storedPrefs && storedPrefs.stingers === false),
          resetDifficulty: restoredPrefs.prefs.difficulty,
          resetStingers: restoredPrefs.prefs.stingers
        };
      } finally {
        try {
          for (let n = 1; n <= 3; n++) k.deleteSlot(n);
          k.close(); k.resetPrefs(); k.refresh();
          if (origSave === null) localStorage.removeItem('aakhri-saans-save-1');
          else localStorage.setItem('aakhri-saans-save-1', origSave);
          if (origOpts === null) localStorage.removeItem('aakhri-saans-opts-1');
          else localStorage.setItem('aakhri-saans-opts-1', origOpts);
          if (save.diff) g.diff = JSON.parse(JSON.stringify(save.diff));
          g.m = save.m; g.day = save.day;
          if (g.mon && save.state !== null) g.mon.state = save.state;
          if (g.p && save.hp !== null) g.p.hp = save.hp;
          if (g.p && save.batt !== null) g.p.batt = save.batt;
          if (g.p && save.hide !== undefined) g.p.hide = save.hide;
          if (g.p && g.p.pos && save.pos) { g.p.pos.x = save.pos.x; g.p.pos.z = save.pos.z; }
        } catch (_) {}
      }
      return out;
    });
    const cOk = !!(cRun && !cRun.err &&
      cRun.version === '2.9.0' && cRun.prefKey === 'komal-crown-prefs-v1' &&
      cRun.menuButton === true && cRun.pauseButton === true &&
      cRun.open && cRun.open.panelOpen === true && cRun.open.classOpen === true && cRun.open.ariaHidden === 'false' &&
      cRun.open.role === true && cRun.open.focusInside === true &&
      /Crown 2\.9\.0/.test(cRun.open.panelText) && /Save Library/.test(cRun.open.panelText) &&
      /Difficulty preset/.test(cRun.open.panelText) && /Horror stinger cues/.test(cRun.open.panelText) && /Stinger test/.test(cRun.open.panelText) &&
      cRun.closed && cRun.closed.panelOpen === false && cRun.closed.ariaHidden === 'true' &&
      cRun.slots && cRun.slots.save1 === true && cRun.slots.save2 === true && cRun.slots.slot1Valid === true &&
      cRun.slots.hasChecksum === true && cRun.slots.saveKeyPresent === true &&
      cRun.badRestore && cRun.badRestore.ok === false && cRun.badRestore.rejected === true && cRun.badRestore.slot2Valid === false &&
      cRun.restore && cRun.restore.ok === true && cRun.restore.continueEnabled === true && cRun.restore.matches === true &&
      cRun.inBackup && cRun.inBackup.prefs === true && cRun.inBackup.slot1 === true && cRun.inBackup.slot3 === true &&
      cRun.difficulty && cRun.difficulty.relaxed === 'relaxed' && cRun.difficulty.balanced === 'balanced' && cRun.difficulty.nightmare === 'nightmare' &&
      typeof cRun.difficulty.relDmg === 'number' && cRun.difficulty.relDmg < cRun.difficulty.balDmg && cRun.difficulty.balDmg < cRun.difficulty.ngtDmg &&
      cRun.difficulty.relOpts === 'easy' && cRun.difficulty.ngtOpts === 'night' &&
      cRun.stingers && cRun.stingers.ok === true && cRun.stingers.cues >= 1 && cRun.stingers.statusCues >= 1 &&
      cRun.prefs && cRun.prefs.storedOff === true && cRun.prefs.resetDifficulty === 'original' && cRun.prefs.resetStingers === true);
    rec(20, 'Definitive 2.9.0 Crown: three checksum-validated offline save slots, difficulty presets, procedural stingers, accessible dialog and prefs backup work offline', cOk ? 'PASS' : 'FAIL', JSON.stringify(cRun));
    await page.waitForTimeout(200);
  } catch (e) {
    rec(20, 'Definitive 2.9.0 Crown layer verification', 'FAIL', 'error: ' + String(e).slice(0, 400));
    await page.waitForTimeout(150);
  }

  // ---------- T21: Final Polish 2.9.1 ----------
  try {
    const fRun = await page.evaluate(async () => {
      const k = window.__KHS, g = window.__G;
      if (!k || !g) return { err: 'missing-final-polish-or-game' };
      const out = {};
      if (g.mode !== 'play') {
        const resume = document.getElementById('pRes');
        if (resume) resume.click();
        await new Promise((r) => setTimeout(r, 300));
      }
      out.mode0 = g.mode;
      out.version = k.version;
      out.prefKey = k.status().prefKey;
      out.menuButton = !!document.getElementById('khfBtn');
      out.pauseButton = !!document.getElementById('khfPBtn');
      const origPrefs = localStorage.getItem(k.status().prefKey);
      const save = {
        m: g.m, day: g.day, mode: g.mode, state: g.mon ? g.mon.state : null,
        diff: g.diff ? JSON.parse(JSON.stringify(g.diff)) : null,
        hp: g.p ? g.p.hp : null, batt: g.p ? g.p.batt : null,
        hide: g.p ? g.p.hide : undefined,
        pos: g.p && g.p.pos ? { x: g.p.pos.x, z: g.p.pos.z } : null
      };
      try {
        k.open();
        const pst = k.status();
        const panel = document.getElementById('k31Card');
        out.open = {
          panelOpen: pst.ui.panelOpen,
          classOpen: !!(document.getElementById('k31Modal') && document.getElementById('k31Modal').classList.contains('on')),
          role: pst.ui.role, ariaHidden: pst.ui.ariaHidden, focusInside: pst.ui.focusInside,
          panelText: panel ? panel.innerText.slice(0, 800) : ''
        };
        k.close();
        out.closed = { panelOpen: k.status().ui.panelOpen, ariaHidden: k.status().ui.ariaHidden };
        const campaign = k.auditCampaign();
        out.campaign = {
          ok: campaign.ok, restored: campaign.restored, missionsOk: campaign.missionsOk,
          missionCount: campaign.missions.length, objectivesMatched: campaign.objectivesMatched, objectivesDistinct: campaign.objectivesDistinct,
          stateRestored: campaign.stateRestored,
          missions: campaign.missions.map(m => ({ n: m.mission, ok: m.ok, name: m.name, text: (m.objective && m.objective.text) || '', match: !!(m.objective && m.objective.match), guide: !!m.guide })),
          endings: campaign.endings
        };
        k.setPrefs({ artPolish: true, audioPolish: true, ambient: true, spatial: true });
        await new Promise((r) => setTimeout(r, 1200));
        const prof = k.profile();
        out.profile = {
          fps: prof.fps, samples: prof.fpsSamples, frames: prof.framesObserved,
          drawCalls: prof.drawCalls, triangles: prof.triangles,
          geometries: prof.geometries, textures: prof.textures,
          jsHeapMB: prof.jsHeapMB, domNodes: prof.domNodes, longTasks: prof.longTasks,
          renderer: prof.renderer, canvas: prof.canvas, avgFrameMs: prof.avgFrameMs,
          worstFrameMs: prof.worstFrameMs, dpr: prof.dpr
        };
        const cue = k.playCue('whisper');
        out.audio = { cueOk: cue.ok, cues: cue.cues, ctxState: cue.ctxState || null, status: k.status().audio };
        await new Promise((r) => setTimeout(r, 350));
        out.after = {
          artVisible: !!document.getElementById('k31Fx') && document.getElementById('k31Fx').classList.contains('on'),
          audioPref: k.status().prefs.audioPolish
        };
        const qa = k.runQA();
        out.qa = { ok: qa.ok, calls: k.qa().calls, passed: k.qa().passed };
        k.resetPrefs();
        out.reset = { artPolish: k.status().prefs.artPolish, audioPolish: k.status().prefs.audioPolish };
      } finally {
        try {
          if (origPrefs === null) localStorage.removeItem(k.status().prefKey);
          else localStorage.setItem(k.status().prefKey, origPrefs);
          k.setPrefs(JSON.parse(origPrefs || '{}'));
          g.m = save.m; g.day = save.day;
          if (g.mon && save.state !== null) g.mon.state = save.state;
          if (g.p && save.hp !== null) g.p.hp = save.hp;
          if (g.p && save.batt !== null) g.p.batt = save.batt;
          if (g.p && save.hide !== undefined) g.p.hide = save.hide;
          if (g.p && g.p.pos && save.pos) { g.p.pos.x = save.pos.x; g.p.pos.z = save.pos.z; }
          if (save.diff) g.diff = JSON.parse(JSON.stringify(save.diff));
          if (typeof g.UP === 'function') g.UP();
        } catch (_) {}
      }
      return out;
    });
    const fOk = !!(fRun && !fRun.err && fRun.mode0 === 'play' && fRun.version === '2.9.1' &&
      fRun.prefKey === 'komal-crown-prefs-v1' && fRun.menuButton === true && fRun.pauseButton === true &&
      fRun.open && fRun.open.panelOpen === true && fRun.open.classOpen === true && fRun.open.ariaHidden === 'false' &&
      fRun.open.role === true && fRun.open.focusInside === true && /Final Polish 2\.9\.1/.test(fRun.open.panelText) &&
      fRun.closed && fRun.closed.panelOpen === false && fRun.closed.ariaHidden === 'true' &&
      fRun.campaign && fRun.campaign.ok === true && fRun.campaign.restored === true && fRun.campaign.missionsOk === true &&
      fRun.campaign.missionCount === 6 && fRun.campaign.objectivesMatched === true && fRun.campaign.objectivesDistinct === true && fRun.campaign.stateRestored === true &&
      fRun.campaign.endings && fRun.campaign.endings.good === true && fRun.campaign.endings.secret === true && fRun.campaign.endings.journalUpdated === true && fRun.campaign.endings.restored === true &&
      fRun.profile && fRun.profile.samples > 0 && fRun.profile.frames > 0 && fRun.profile.domNodes > 0 && typeof fRun.profile.drawCalls === 'number' &&
      fRun.audio && fRun.audio.cueOk === true && fRun.audio.cues >= 1 && fRun.audio.status &&
      fRun.audio.status.convolver === true && typeof fRun.audio.status.master === 'number' && fRun.audio.status.master >= 0 &&
      fRun.after && fRun.after.artVisible === true && fRun.qa && fRun.qa.ok === true && fRun.qa.calls >= 1 &&
      fRun.qa.passed >= 1 && fRun.reset && fRun.reset.artPolish === true && fRun.reset.audioPolish === true);
    rec(21, 'Final Polish 2.9.1: offline art polish, layered ambient audio, six-mission/ending audit, observed runtime profile and QA dialog work', fOk ? 'PASS' : 'FAIL', JSON.stringify(fRun));
    await page.waitForTimeout(200);
  } catch (e) {
    rec(21, 'Final Polish 2.9.1 layer verification', 'FAIL', 'error: ' + String(e).slice(0, 400));
    await page.waitForTimeout(150);
  }

  // ---------- T9 + T10: network, errors, assets ----------
  const nonLocal = requests.filter((u) => !u.startsWith('file://') && !u.startsWith('data:') && !u.startsWith('blob:'));
  const localOnly = requests.filter((u) => u.startsWith('file://'));
  const resourceStats = await page.evaluate(() => {
    const res = performance.getEntriesByType('resource');
    return { count: res.length, names: res.slice(0, 8).map((r) => r.name.split('/').slice(-1)[0]), initiators: [...new Set(res.map((r) => r.initiatorType))] };
  }).catch(() => ({ count: -1 }));
  console.log('requests total', requests.length, 'local', localOnly.length, 'resources', JSON.stringify(resourceStats));
  rec(9, 'No network/external requests (offline context)', nonLocal.length === 0 ? 'PASS' : 'FAIL', `nonFileRequests=${nonLocal.length} ${JSON.stringify(nonLocal.slice(0, 5))} all=${requests.length}`);
  rec(10, 'No failed resource loads / missing assets', failed.length === 0 ? 'PASS' : 'FAIL', `failed=${failed.length} ${JSON.stringify(failed.slice(0, 5))}`);
  rec(10, 'No uncaught JavaScript errors', pageErrors.length === 0 ? 'PASS' : 'FAIL', `pageErrors=${pageErrors.length} ${JSON.stringify(pageErrors.slice(0, 3))}`);
  rec(10, 'No console errors', consoleErrors.length === 0 ? 'PASS' : 'FAIL', `consoleErrors=${consoleErrors.length} ${JSON.stringify(consoleErrors.slice(0, 5))}`);
  rec(10, 'No renderer crash', crashes.length === 0 ? 'PASS' : 'FAIL', JSON.stringify(crashes));
  if (consoleWarnings.length) console.log('console warnings:', JSON.stringify(consoleWarnings.slice(0, 5)));

  // Software-WebGL pages can occasionally stall the optional final screenshot or
  // browser teardown. Keep those cleanup steps bounded so the completed audit
  // result is always printed; functional assertions above are unchanged.
  await Promise.race([
    page.screenshot({ path: path.join(os.tmpdir(), 'komal-audit-final.png'), timeout: 8000 }).catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, 9000))
  ]);
  await Promise.race([
    browser.close().catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, 8000))
  ]);
  console.log('\nAUDIT_JSON=' + JSON.stringify({ results, modesSeen }));
  const failedCount = results.filter((r) => r.status === 'FAIL').length;
  if (failedCount) {
    for (const fail of results.filter((r) => r.status === 'FAIL')) {
      console.log(`FAIL_CHECK T${fail.task}: ${fail.name} :: ${String(fail.detail || '').slice(0, 450)}`);
    }
  }
  console.log(failedCount ? `\nAUDIT RESULT: FAIL (${failedCount} failing checks)` : '\nAUDIT RESULT: ALL PASSED');
  process.exit(failedCount ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });
