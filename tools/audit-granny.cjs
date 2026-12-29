#!/usr/bin/env node
/*
 * Focused offline regression for the KOMAL GRANNY ESCAPE layer (window.__KG).
 *
 * Verifies in real Chromium (file://, offline):
 *  - sleeping/wake intro with Komal "I see you" subtitle
 *  - clean screen (center/status lines ghosted via opacity, no mid-screen text)
 *  - bat removed from player hand and attached to Komal's right hand; Komal swings it to damage player
 *  - 4 escape routes (car, main door, helicopter, balloon) + 8 collectible parts
 *  - E-key pickup, missing-part lock message, escape animation, win overlay,
 *    Keep Exploring continue flow, and 4/4 escape persistence
 *  - audio routing: weather/ambient/music muted, Komal voice-only path wired
 *  - no page errors and no network requests
 *
 * Usage: node tools/audit-granny.cjs [path-to-Komal-5.6.html] [--shots]
 */
const path = require('path');
const fs = require('fs');

let chromium;
for (const p of ['/opt/appjet/browser/node_modules/playwright', 'playwright']) {
  try { chromium = require(p).chromium; break; } catch (e) { /* next */ }
}
if (!chromium) { console.error('playwright not found'); process.exit(2); }

const file = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : path.join(__dirname, '..', 'Komal-5.6.html');
const fileUrl = 'file://' + path.resolve(file);
const shots = process.argv.includes('--shots');
const shotDir = path.join(__dirname, '..', 'tools', 'shots');

const results = [];
const rec = (name, ok, detail) => {
  results.push({ name, ok: !!ok, detail: detail || '' });
  console.log((ok ? 'PASS' : 'FAIL').padEnd(5) + ' ' + name + (detail ? ' — ' + detail : ''));
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function INSTRUMENT() {
  const A = (window.__kgAudit = { starts: 0, oscStarts: 0, errors: [] });
  const OrigAC = window.AudioContext || window.webkitAudioContext;
  if (OrigAC) {
    const Wrapped = function (...args) { return new OrigAC(...args); };
    Wrapped.prototype = OrigAC.prototype;
    try { window.AudioContext = Wrapped; window.webkitAudioContext = Wrapped; } catch (e) { A.errors.push(String(e)); }
    const p = OrigAC.prototype;
    const origCBS = p.createBufferSource;
    p.createBufferSource = function () {
      const node = origCBS.call(this);
      const st = node.start.bind(node);
      node.start = function (...a) { A.starts++; return st(...a); };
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
}

(async () => {
  const args = ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu-sandbox', '--mute-audio',
    '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
    '--autoplay-policy=no-user-gesture-required'];
  let browser;
  try { browser = await chromium.launch({ args, channel: 'chromium' }); }
  catch (e) { browser = await chromium.launch({ args }); }
  const context = await browser.newContext({ viewport: { width: 640, height: 360 }, offline: true });
  await context.addInitScript(INSTRUMENT);
  const page = await context.newPage();
  page.setDefaultTimeout(45000);

  const requests = [], pageErrors = [], consoleErrors = [];
  page.on('request', (r) => requests.push(r.url()));
  page.on('pageerror', (e) => pageErrors.push(String((e && e.stack) || e).slice(0, 400)));
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300)); });

  await page.goto(fileUrl, { waitUntil: 'load', timeout: 120000 });
  await page.waitForSelector('#login.on, #menu.on', { state: 'attached', timeout: 120000 });
  await page.waitForTimeout(600);

  try {
    const loginOn = await page.evaluate(() => document.querySelector('#login').classList.contains('on'));
    if (loginOn) {
      if (await page.locator('#lgAdd').isVisible().catch(() => false)) await page.locator('#lgAdd').click();
      await page.locator('#lgName').fill('GrannyTest');
      await page.locator('#lgMake').click();
      await page.waitForSelector('#menu.on', { state: 'attached', timeout: 30000 });
    }
    await page.locator('#bNew').click();
    const box = await page.locator('canvas').first().boundingBox().catch(() => null);
    for (let i = 0; i < 100; i++) {
      const m = await page.evaluate(() => (window.__G || {}).mode);
      if (m === 'play') break;
      try {
        if (m === 'intro' && box) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        else await page.keyboard.press('Enter');
      } catch (e) {}
      await page.waitForTimeout(350);
    }
    await page.waitForFunction(() => window.__G && window.__G.mode === 'play', null, { timeout: 30000 });
    await page.waitForFunction(() => window.__KG && window.__KG.state().ready, null, { timeout: 15000 });
    await page.evaluate(() => { window.__G.god = true; });

    // 1. Intro (wait for the sleep/wake overlay, then sample it atomically)
    await page.waitForFunction(() => window.__KG && window.__KG.state().introShowing === true, null, { timeout: 30000 });
    const intro = await page.evaluate(() => {
      const el = document.getElementById('kgSleep');
      const v = document.getElementById('kgVoice');
      const txt = el && el.querySelector('.kgSleepText') ? el.querySelector('.kgSleepText').innerText : '';
      return {
        st: window.__KG.state(),
        visible: !!el && el.classList.contains('on') && parseFloat(getComputedStyle(el).opacity) >= 0.5,
        voice: !!v && v.classList.contains('on') && /I see you/i.test(v.textContent), voiceText: v ? v.textContent : '',
        text: txt
      };
    });
    let st = intro.st;
    rec('world built with 8 pickups + 4 route models', st.pickups.length === 8 && st.pickups.every((p) => p.mesh) && st.routes.length === 4 && st.routes.every((r) => r.model),
      `pickups=${st.pickups.length} routes=${st.routes.map((r) => r.id + ':' + r.model).join(',')}`);
    rec('sleep/wake intro appears before play with Komal "I see you"', intro.st.introShowing === true && intro.visible && intro.voice && /I see you/i.test(intro.text),
      `visible=${intro.visible} voice=${intro.voice} voiceText=${JSON.stringify(intro.voiceText)} text=${JSON.stringify(intro.text.replace(/\s+/g, ' ').slice(0, 80))}`);
    if (shots) {
      fs.mkdirSync(shotDir, { recursive: true });
      await page.screenshot({ path: path.join(shotDir, 'granny-intro.png') });
    }
    // dismiss intro with click and wait
    await page.locator('#kgSleep').click({ force: true });
    await sleep(450);
    st = await page.evaluate(() => window.__KG.state());
    rec('intro dismisses on tap and restores play', st.introShowing === false, `introShowing=${st.introShowing}`);
    await sleep(250);
    const startLight = await page.evaluate(() => {
      const g = window.__G, s = window.__KG.state();
      return { s: s.startLight, pf: !!(g.p && g.p.flash), ff: !!(g.flags && g.flags.flash), batt: g.p && g.p.batt };
    });
    rec('game starts with player torch light ON', startLight.s === true && startLight.pf === true && startLight.ff === true && typeof startLight.batt === 'number' && startLight.batt > 0, JSON.stringify(startLight));
    const winHiddenHit = await page.evaluate(() => {
      const win = document.getElementById('kgWin');
      const again = document.getElementById('kgAgain');
      const r = again.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return {
        on: !!win && win.classList.contains('on'),
        visibility: win ? getComputedStyle(win).visibility : '',
        pe: getComputedStyle(again).pointerEvents,
        hitAgain: hit === again || (!!hit && again.contains(hit)),
        hit: hit ? (hit.id || hit.tagName) : null
      };
    });
    rec('hidden win overlay is not hit-testable during play (no accidental Play Again reload)',
      !winHiddenHit.on && winHiddenHit.visibility !== 'visible' && !winHiddenHit.hitAgain && winHiddenHit.pe === 'none',
      JSON.stringify(winHiddenHit));

    // 2. Clean screen + bat
    await page.waitForFunction(() => { const s = window.__KG.state(); return !s.introShowing && s.komalBat && s.komalBat.attached && s.komalBat.hand && s.komalBat.onKomal; }, null, { timeout: 20000 });
    await sleep(250);
    const clean = await page.evaluate(() => {
      const s = window.__KG.state();
      const probe = ['sub', 'obj', 'big', 'stat', 'toast', 'tut', 'khaCoach', 'khcGuideWrap', 'khcReadout', 'khuHud', 'khlHud', 'khxHud'].map((id) => {
        const el = document.getElementById(id);
        if (!el) return null;
        const cs = getComputedStyle(el);
        return { id, cls: el.classList.contains('kgGhost'), opacity: parseFloat(cs.opacity), visibility: cs.visibility };
      }).filter(Boolean);
      const pb = document.getElementById('kgBat');
      const pbCs = pb ? getComputedStyle(pb) : null;
      const pr = document.getElementById('kgPrompt');
      return { s, probe,
        playerBat: pb ? { opacity: parseFloat(pbCs.opacity), visibility: pbCs.visibility, display: pbCs.display, parts: pb.querySelectorAll('path,rect,circle,line,polygon').length, text: pb.textContent.trim().length } : null,
        playerBatVisible: !!(pb && parseFloat(pbCs.opacity) > 0.05 && pbCs.display !== 'none' && pbCs.visibility !== 'hidden'),
        komalBat: s.komalBat || null,
        prompt: pr ? { on: pr.classList.contains('on'), text: pr.textContent } : null };
    });
    const hiddenProbes = clean.probe.filter((p) => p.id !== 'tut');
    const allHidden = hiddenProbes.every((p) => p.opacity < 0.05);
    rec('clean screen hides center/status lines with opacity only', clean.s.ghosts >= 5 && allHidden && clean.prompt.on === false,
      `ghosts=${clean.s.ghosts} probes=${hiddenProbes.map((p) => p.id + ':' + p.opacity).join(',')}`);
    rec('bat is removed from player hand and attached to Komal right hand',
      !clean.playerBatVisible && !clean.playerBat && clean.komalBat && clean.komalBat.attached && clean.komalBat.hand && clean.komalBat.onKomal && clean.komalBat.meshVisible,
      `playerBat=${JSON.stringify(clean.playerBat)} komal=${JSON.stringify(clean.komalBat)}`);
    if (shots) await page.screenshot({ path: path.join(shotDir, 'granny-clean.png') });

    // 2b. Base gate locked/open prompt feedback
    const baseGate = await page.evaluate(async () => {
      const g = window.__G;
      const orig = g.tgt;
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const out = {};
      g.tgt = () => ({ door: true, id: 'door_audit', q: { lock: 'sec' }, name: 'Main Gate' });
      await wait(420);
      let st = window.__KG.state();
      let pr = document.getElementById('kgPrompt');
      out.locked = { baseGate: st.baseGate, prompt: st.prompt, cls: pr ? pr.className : '', text: pr ? pr.textContent : '' };
      g.tgt = () => ({ door: true, id: 'door_audit', q: { lock: '' }, name: 'Main Gate' });
      await wait(420);
      st = window.__KG.state();
      out.open = { baseGate: st.baseGate, prompt: st.prompt };
      g.tgt = orig;
      await wait(220);
      return out;
    });
    rec('locked gate shows GATE LOCKED message and unlocked gate shows open prompt',
      !!(baseGate.locked.baseGate && baseGate.locked.baseGate.locked) && /GATE LOCKED/i.test(baseGate.locked.prompt || '') && /locked hai/i.test(baseGate.locked.text || '') && /kgLocked/.test(baseGate.locked.cls || '') && !!(baseGate.open.baseGate && !baseGate.open.baseGate.locked) && /GATE OPEN/i.test(baseGate.open.prompt || ''),
      JSON.stringify(baseGate));

    // 3. Audio routing
    const audio = await page.evaluate(() => {
      const g = window.__G;
      const s = window.__KG.state();
      const before = window.__kgAudit.starts;
      try { if (g.sfx) g.sfx('rain', {}); } catch (e) {}
      try { if (g.A && g.A.rainLevel) g.A.rainLevel(1, true); } catch (e) {}
      const afterBlocked = window.__kgAudit.starts;
      const volAfter = g.A && g.A.vol ? { amb: g.A.vol.amb, music: g.A.vol.music } : { amb: null, music: null };
      try { if (g.sfx) g.sfx('step', { x: 0, z: 0 }); } catch (e) {}
      const afterStep = window.__kgAudit.starts;
      return { s, before, afterBlocked, afterStep, volAfter };
    });
    rec('weather/ambient/music are muted (rain blocked, no thunder/rain bus)',
      audio.s.weatherMuted === true && audio.volAfter.amb === 0 && audio.volAfter.music === 0 && audio.s.audio.sfxWrapped && (audio.afterBlocked - audio.before) === 0,
      `amb=${audio.volAfter.amb} music=${audio.volAfter.music} rainDelta=${audio.afterBlocked - audio.before} stepDelta=${audio.afterStep - audio.afterBlocked}`);
    // Komal voice path: speech synth + ghost whisper starts oscillators
    const voice = await page.evaluate(() => {
      const before = window.__kgAudit.oscStarts;
      window.__KG.sayKomal();
      const el = document.getElementById('kgVoice');
      return { delta: window.__kgAudit.oscStarts - before, text: el ? el.textContent : '', on: el ? el.classList.contains('on') : false, speech: typeof window.SpeechSynthesisUtterance === 'function', voices: window.speechSynthesis ? (window.speechSynthesis.getVoices() || []).length : 0 };
    });
    rec('Komal voice line triggers offline voice/whisper path', voice.on === true && /I see you/.test(voice.text) && (voice.delta > 0 || voice.voices > 0),
      `delta=${voice.delta} speechAPI=${voice.speech} voices=${voice.voices}`);

    // 4. Pickup lock message: stand near car before parts
    const carRoute = st.routes.find((r) => r.id === 'car');
    await page.evaluate((r) => { window.__G.p.pos.x = r.x; window.__G.p.pos.z = r.z; }, carRoute);
    await page.waitForFunction(() => {
      const t = window.__KG.state().target;
      return !!t && t.type === 'route' && t.id === 'car';
    }, null, { timeout: 4000 }).catch(() => {});
    st = await page.evaluate(() => window.__KG.state());
    await page.keyboard.press('e');
    await sleep(250);
    const lockState = await page.evaluate(() => ({ s: window.__KG.state(), win: document.getElementById('kgWin').classList.contains('on'), seq: window.__KG.state().sequence }));
    rec('route with missing parts shows lock message and does not start escape',
      st.target && st.target.type === 'route' && st.target.id === 'car' && lockState.seq === null && lockState.win === false && /Need:/i.test(lockState.s.prompt) && /GATE LOCKED/i.test(lockState.s.prompt),
      `target=${JSON.stringify(st.target)} prompt=${JSON.stringify(lockState.s.prompt)}`);

    // 5. All 4 route flows
    for (const route of st.routes) {
      const parts = st.pickups.filter((p) => ((route.id === 'car' && (p.id === 'carKey' || p.id === 'fuel')) ||
        (route.id === 'door' && (p.id === 'doorKey' || p.id === 'boltCutter')) ||
        (route.id === 'heli' && (p.id === 'helKey' || p.id === 'rotorBlade')) ||
        (route.id === 'balloon' && (p.id === 'balloonRope' || p.id === 'burner'))));
      for (const part of parts) {
        await page.evaluate((p) => { window.__G.p.pos.x = p.x; window.__G.p.pos.z = p.z; }, part);
        await page.waitForFunction((id) => {
          const t = window.__KG.state().target;
          return !!t && t.type === 'pickup' && t.id === id;
        }, part.id, { timeout: 4000 }).catch(() => {});
        const near = await page.evaluate(() => window.__KG.state());
        if (!near.target || near.target.id !== part.id) {
          rec('pickup ' + part.id, false, 'target=' + JSON.stringify(near.target) + ' pos=' + part.x + ',' + part.z);
          continue;
        }
        await page.keyboard.press('e');
        await sleep(210);
        const got = await page.evaluate((id) => ({ inv: window.__KG.state().inventory.includes(id), prompt: window.__KG.state().prompt }), part.id);
        rec('pickup ' + part.id + ' collected with E', got.inv, got.prompt);
      }
      await page.evaluate((r) => { window.__G.p.pos.x = r.x; window.__G.p.pos.z = r.z; }, route);
      await page.waitForFunction((id) => {
        const t = window.__KG.state().target;
        return !!t && t.type === 'route' && t.id === id;
      }, route.id, { timeout: 4000 }).catch(() => {});
      const atRoute = await page.evaluate(() => window.__KG.state());
      if (!atRoute.target || atRoute.target.type !== 'route' || atRoute.target.id !== route.id) {
        rec(route.id + ' route target reachable', false, 'target=' + JSON.stringify(atRoute.target));
        continue;
      }
      await page.keyboard.press('e');
      await sleep(220);
      const started = await page.evaluate(() => window.__KG.state());
      const okStart = started.sequence === route.id && started.won === false;
      let won = false, last = null;
      for (let i = 0; i < 30; i++) {
        await sleep(150);
        last = await page.evaluate(() => window.__KG.state());
        if (last.won) { won = true; break; }
      }
      const winVisible = await page.locator('#kgWin').evaluate((el) => el.classList.contains('on') && /COMPLETE/.test(document.getElementById('kgWinTitle').textContent)).catch(() => false);
      rec(route.id + ' escape animation runs and win screen appears', okStart && won && winVisible,
        `start=${okStart} seq=${started.sequence} won=${won} title=${await page.locator('#kgWinTitle').textContent().catch(() => '')}`);
      if (route.id === 'car' && shots) {
        await page.waitForTimeout(250);
        await page.screenshot({ path: path.join(shotDir, 'granny-win.png') });
      }
      await page.evaluate(() => {
        window.__kgEv = [];
        ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'touchstart'].forEach((t) => window.addEventListener(t, (e) => window.__kgEv.push(t + ':' + ((e.target && (e.target.id || e.target.tagName)) || '?')), true));
        const b = document.getElementById('kgStay');
        if (b) {
          b.addEventListener('pointerdown', () => window.__kgEv.push('stayPD'), true);
          b.addEventListener('click', () => window.__kgEv.push('stayCL'), true);
        }
      });
      const pt = await page.evaluate(() => {
        const b = document.getElementById('kgStay');
        if (!b) return { error: 'missing kgStay' };
        const r = b.getBoundingClientRect();
        const x = r.x + r.width / 2, y = r.y + r.height / 2;
        const h = document.elementFromPoint(x, y);
        return { x, y, hit: h ? (h.id || h.tagName) : null, w: r.width, h: r.height };
      });
      if (pt.error || pt.hit !== 'kgStay') throw new Error('kgStay not hit-testable at center: ' + JSON.stringify(pt));
      await page.mouse.click(pt.x, pt.y);
      await sleep(300);
      const afterStay = await page.evaluate(() => {
        const b = document.getElementById('kgStay');
        const cs = b ? getComputedStyle(b) : null;
        const win = document.getElementById('kgWin');
        const r = b ? b.getBoundingClientRect() : null;
        const el = r ? document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) : null;
        return {
          s: window.__KG.state(), winOn: win ? win.classList.contains('on') : null,
          ev: window.__kgEv || [], pe: cs ? cs.pointerEvents : null, vis: cs ? cs.visibility : null,
          disabled: b ? b.disabled : null, inertWin: win ? win.inert : null, winCls: win ? win.className : null,
          rect: r ? [r.x, r.y, r.width, r.height] : null, hit: el ? (el.id || el.tagName) : null
        };
      });
      let direct = null;
      if (route.id === 'car' && afterStay.s.won) {
        direct = await page.evaluate(() => { window.__KG.closeWin(); return { won: window.__KG.state().won, winOn: document.getElementById('kgWin').classList.contains('on') }; });
      }
      rec(route.id + ' Keep Exploring closes win screen and stays playable',
        afterStay.s.won === false && afterStay.winOn === false && afterStay.s.sequence === null,
        `won=${afterStay.s.won} winOn=${afterStay.winOn} dbg=${JSON.stringify({ ev: afterStay.ev, pe: afterStay.pe, vis: afterStay.vis, disabled: afterStay.disabled, inert: afterStay.inertWin, winCls: afterStay.winCls, rect: afterStay.rect, hit: afterStay.hit, direct })}`);
    }

    // 6. Final state: all routes used, persisted 4/4
    st = await page.evaluate(() => window.__KG.state());
    const used = st.routes.filter((r) => r.used).map((r) => r.id);
    const saved = await page.evaluate(() => { try { return JSON.parse(localStorage.getItem('komal-granny-escapes-v1')); } catch (e) { return null; } });
    rec('all 4 escapes complete and persist 4/4 locally', used.length === 4 && st.inventory.length === 8 && saved && Array.isArray(saved.escapes) && saved.escapes.length === 4 && st.won === false,
      `used=${used.join(',')} inv=${st.inventory.length} saved=${saved ? saved.escapes.join(',') : 'none'} target=${JSON.stringify(st.target)}`);

    // 6b. Escape closing an open custom dialog must not leak a deferred pause toggle
    const escModal = await page.evaluate(async () => {
      if (!window.__G || window.__G.mode !== 'play' || !window.__KHP) return { skipped: true, mode: window.__G ? window.__G.mode : null };
      window.__KHP.open();
      const opened = window.__KHP.status().panelOpen === true;
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true, cancelable: true }));
      const closedNow = window.__KHP.status().panelOpen === false;
      await new Promise((r) => setTimeout(r, 180));
      return { opened, closedNow, modeAfter: window.__G.mode, panelOpenAfter: window.__KHP.status().panelOpen };
    });
    rec('Escape closing custom dialog does not toggle pause', escModal.skipped !== true && escModal.opened === true && escModal.closedNow === true && escModal.modeAfter === 'play' && escModal.panelOpenAfter === false, JSON.stringify(escModal));

    // 7. Health
    const urlIssues = requests.filter((u) => !u.startsWith('file:') && !u.startsWith('data:') && !u.startsWith('blob:'));
    rec('offline: no external requests and no page JS errors', urlIssues.length === 0 && pageErrors.length === 0 && consoleErrors.length === 0,
      `net=${urlIssues.length} pageErrors=${pageErrors.length} consoleErrors=${consoleErrors.length}` + (pageErrors[0] ? ' :: ' + pageErrors[0] : '') + (consoleErrors[0] ? ' :: ' + consoleErrors[0] : ''));

    // 8. Komal swings the bat in her hand and hits the player (end: death state is expected)
    const batAttack = await page.evaluate(() => {
      const g = window.__G;
      const mon = g && g.mon;
      if (!g || !mon || !window.__KG || !mon.pos || typeof mon.set !== 'function' || typeof mon.update !== 'function') return { skipped: true, mode: g ? g.mode : null };
      const prevGod = !!g.god;
      const prevHp = g.p && typeof g.p.hp === 'number' ? g.p.hp : null;
      const prevSwings = window.__KG.state().komalBat.swings;
      const freeze0 = mon.freeze;
      const active0 = mon.active;
      g.god = false;
      if (g.p) g.p.hide = null;
      try { if (typeof mon.wake === 'function') mon.wake(); } catch (e) {}
      const px = g.p.pos.x, pz = g.p.pos.z;
      try { mon.pos.set(px, 0, pz + 0.85); mon.yaw = Math.PI; } catch (e) {}
      try { mon.set('attack'); } catch (e) { try { mon.state = 'attack'; mon.t = 0; } catch (e2) {} }
      const tStart = mon.t;
      let updateError = null;
      try {
        for (let i = 0; i < 32; i++) mon.update(0.05);
      } catch (e) { updateError = String(e && e.stack || e); }
      const st = window.__KG.state();
      const hpNow = g.p && typeof g.p.hp === 'number' ? g.p.hp : null;
      const out = { prevHp, hpNow, swingsDelta: st.komalBat.swings - prevSwings, state: mon.state, hitFlag: mon.hit, monT0: tStart, monT: +mon.t.toFixed(2), freeze0, freeze: mon.freeze, active0, active: mon.active, hide: g.p.hide, dist: mon.dist, mode: g.mode, attacking: st.komalBat.attacking, lastHit: st.komalBat.lastHit, batHand: !!(st.komalBat && st.komalBat.hand),
        damaged: hpNow !== null && prevHp !== null && hpNow < prevHp, dead: g.mode === 'kill' || g.mode === 'dead', updateError };
      try { g.god = prevGod; } catch (e) {}
      return out;
    });
    rec('Komal swings the hand-held bat and damages the player', batAttack.skipped !== true && !batAttack.freeze0 && batAttack.batHand && batAttack.swingsDelta >= 1 && batAttack.damaged && batAttack.dead && !batAttack.updateError, JSON.stringify(batAttack));
  } catch (e) {
    rec('audit script completed', false, 'error: ' + String((e && e.stack) || e).slice(0, 1500));
  } finally {
    await browser.close();
  }
  const failed = results.filter((r) => !r.ok);
  console.log('\nKG_AUDIT_JSON ' + JSON.stringify({ passed: results.length - failed.length, failed: failed.length, total: results.length, results }));
  process.exit(failed.length ? 1 : 0);
})();
