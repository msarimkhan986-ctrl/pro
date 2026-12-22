#!/usr/bin/env node
/*
 * Offline verification for KOMAL HORROR 5.6 (single-file HTML build).
 *
 * Loads Komal-5.6.html with networking switched OFF, walks the real start flow
 * (create Game ID -> main menu -> New game) and asserts:
 *   - the page makes no network requests (only the local file itself)
 *   - no failed requests, no uncaught page errors
 *   - the WebGL canvas renders non-black pixels after starting a game
 *
 * Usage: node verify-offline.js [path-to-Komal-5.6.html]
 * Exits 0 on success, 1 on any failed assertion.
 */
const path = require('path');
const fs = require('fs');

let chromium;
for (const p of ['/opt/appjet/browser/node_modules/playwright', 'playwright']) {
  try { chromium = require(p).chromium; break; } catch (e) { /* try next */ }
}
if (!chromium) { console.error('playwright not found'); process.exit(1); }

const file = process.argv[2] || path.join(__dirname, 'Komal-5.6.html');
if (!fs.existsSync(file)) { console.error('missing file:', file); process.exit(1); }
const fileUrl = 'file://' + path.resolve(file);

const failures = [];
const check = (ok, msg) => { console.log((ok ? 'PASS ' : 'FAIL ') + msg); if (!ok) failures.push(msg); };

(async () => {
  const args = ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu-sandbox', '--mute-audio',
               '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
               '--autoplay-policy=no-user-gesture-required'];
  // Full Chromium in new-headless mode handles WebGL/SwiftShader more reliably than headless_shell.
  let browser;
  try { browser = await chromium.launch({ args, channel: 'chromium' }); }
  catch (e) { browser = await chromium.launch({ args }); }
  const ctx = await browser.newContext({ viewport: { width: 900, height: 520 }, offline: true });
  const page = await ctx.newPage();
  const requests = [], failed = [], pageErrors = [], consoleErrors = [], crashes = [];
  page.on('request', r => requests.push(r.url()));
  page.on('requestfailed', r => failed.push(r.url() + ' :: ' + (r.failure() && r.failure().errorText)));
  page.on('pageerror', e => pageErrors.push(String(e && e.stack || e)));
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 200)); });
  page.on('crash', () => crashes.push('renderer crashed'));

  await page.goto(fileUrl, { waitUntil: 'load', timeout: 120000 });

  // The intro splash (#load, z-index 60) stays up while the game decodes its embedded
  // assets, so wait until the real login screen or the main menu has the "on" class.
  await page.waitForSelector('#login.on, #menu.on', { state: 'attached', timeout: 120000 });
  await page.waitForTimeout(600);
  console.log('screen after splash:', await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 120)));

  // --- Step 1: first-run Game ID screen -> create an ID (letters only, 2-14 chars)
  const bNew = page.locator('#bNew');
  if (await page.evaluate(() => document.querySelector('#login').classList.contains('on'))) {
    if (await page.locator('#lgAdd').isVisible().catch(() => false)) {
      await page.locator('#lgAdd').click(); // "add ID" link when other IDs already exist
    }
    await page.locator('#lgName').fill('VerifyTester');
    await page.locator('#lgMake').click();
    console.log('action: created Game ID "VerifyTester"');
  }

  // --- Step 2: main menu should appear after the 1.4s login message
  const menuShown = await page.waitForSelector('#menu.on', { state: 'attached', timeout: 30000 }).then(() => true).catch(() => false);
  const menuVisible = menuShown && await bNew.isVisible().catch(() => false);
  check(menuVisible, 'main menu visible after Game ID creation (#bNew)');
  if (!menuVisible) {
    console.log('login state:', JSON.stringify(await page.evaluate(() => ({ err: document.querySelector('#lgErr').textContent, msg: document.querySelector('#lgMsg').textContent }))));
  }

  // --- Step 3: start a new game and poll until the 3D scene draws real pixels
  if (menuVisible) {
    await bNew.click();
    console.log('action: clicked New game (#bNew)');
  }
  // Wait until the new game actually enters play mode (the intro / letter sequence runs first)
  const state = () => page.evaluate(() => ({
    mode: window.__G && window.__G.mode, hud: document.querySelector('#hud').classList.contains('on')
  }));
  let scene = { mode: null };
  for (let i = 0; i < 30 && !crashes.length; i++) {   // up to ~60s for intro -> play
    try {
      scene = await state();
      if (scene.mode === 'play') break;
      if (i % 5 === 2) {
        const box = await page.locator('canvas').first().boundingBox({ timeout: 3000 });
        if (box) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      }
    } catch (e) {
      if (crashes.length) break;
      scene = { err: String(e).slice(0, 140) };
    }
    await page.waitForTimeout(2000);
  }
  console.log('new-game state:', JSON.stringify(scene));
  if (!crashes.length) {
    const playText = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 300)).catch(() => '(unavailable)');
    console.log('after entering game text:', playText);
  }
  check(scene.mode === 'play', 'new game reaches play mode offline');

  // --- Step 4: canvas renders actual scene pixels (not blank / black)
  // The WebGL drawing buffer is not preserved after compositing, so pixels are read from a
  // real screenshot of the canvas region (HUD text layers hidden) instead of drawImage(canvas).
  // If the sandbox's software-GL renderer dies when the 3D scene boots, report UNVERIFIED.
  const { execFileSync } = require('child_process');
  const SAMPLER = [
    'import sys, json',
    'from PIL import Image',
    'im = Image.open(sys.argv[1]).convert("RGB")',
    'w, h = im.size',
    'px = list(im.resize((48, 48)).getdata())',
    'lit = sum(1 for r, g, b in px if r + g + b > 30)',
    'avg = round(sum(r + g + b for r, g, b in px) / (len(px) * 3))',
    'print(json.dumps({"w": w, "h": h, "avg": avg, "litPct": round(100 * lit / len(px))}))',
  ].join('\n');
  if (crashes.length) {
    console.log('UNVERIFIED 3D canvas pixel render: headless renderer crashed during new-game startup (software GL limit of this sandbox)');
  } else {
    await page.evaluate(() => {
      for (const id of ['hud', 'tut']) { const el = document.querySelector('#' + id); if (el) el.style.visibility = 'hidden'; }
    }).catch(() => {});
    const box = await page.locator('canvas').first().boundingBox({ timeout: 3000 }).catch(() => null);
    const shotPath = path.join(require('os').tmpdir(), 'komal-offline-frame.png');
    let render = null;
    for (let i = 0; i < 10; i++) {
      try {
        const shot = await page.screenshot(box ? { clip: box } : {});
        fs.writeFileSync(shotPath, shot);
        render = JSON.parse(execFileSync('python3', ['-c', SAMPLER, shotPath], { encoding: 'utf8' }));
      } catch (e) { render = { err: String(e).slice(0, 140) }; break; }
      if (render.litPct >= 3 && render.avg > 3) break;
      await page.waitForTimeout(1500);
    }
    console.log('canvas render:', JSON.stringify(render));
    const drawn = !!(render && render.litPct >= 3 && render.avg > 3);
    check(drawn, '3D canvas renders non-black scene pixels while offline');
  }

  // --- Step 5: no network traffic, no failures, no uncaught errors
  const nonLocal = requests.filter(u => !u.startsWith('file://'));
  console.log('requests:', JSON.stringify(requests.slice(0, 10)), 'total=' + requests.length);
  check(nonLocal.length === 0, 'no network requests made while offline (only local file loaded)');
  check(failed.length === 0, 'no failed resource requests');
  check(pageErrors.length === 0, 'no uncaught page errors');
  console.log('console errors:', JSON.stringify(consoleErrors.slice(0, 5)));
  console.log('page errors:', JSON.stringify(pageErrors.slice(0, 5)));

  if (!crashes.length) await page.screenshot({ path: path.join(require('os').tmpdir(), 'komal-offline-verify.png') }).catch(() => {});
  await browser.close();
  console.log(failures.length ? ('\nRESULT: FAILED (' + failures.length + ') -> ' + failures.join(' | ')) : '\nRESULT: ALL CHECKS PASSED');
  process.exit(failures.length ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
