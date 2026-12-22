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
  const browser = await chromium.launch({
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
           '--autoplay-policy=no-user-gesture-required']
  });
  const ctx = await browser.newContext({ viewport: { width: 900, height: 520 }, offline: true });
  const page = await ctx.newPage();
  const requests = [], failed = [], pageErrors = [], consoleErrors = [];
  page.on('request', r => requests.push(r.url()));
  page.on('requestfailed', r => failed.push(r.url() + ' :: ' + (r.failure() && r.failure().errorText)));
  page.on('pageerror', e => pageErrors.push(String(e && e.stack || e)));
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 200)); });

  await page.goto(fileUrl, { waitUntil: 'load', timeout: 120000 });
  await page.waitForTimeout(4000);

  // --- Step 1: first-run Game ID screen -> create an ID
  const lgMake = page.locator('#lgMake');
  const bNew = page.locator('#bNew');
  let mode = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 120));
  console.log('start screen text:', mode);

  if (await lgMake.isVisible().catch(() => false)) {
    await page.locator('#lgName').fill('VerifyTester');
    await lgMake.click();
    console.log('action: created Game ID "VerifyTester"');
  } else if (await page.locator('#lgAdd').isVisible().catch(() => false)) {
    await page.locator('#lgAdd').click();
    await page.locator('#lgName').fill('VerifyTester');
    await page.locator('#lgMake').click();
    console.log('action: added new Game ID "VerifyTester"');
  }
  await page.waitForTimeout(2500);

  // --- Step 2: main menu should now offer "Nayi game shuru karo" (#bNew)
  const menuVisible = await bNew.isVisible().catch(() => false);
  check(menuVisible, 'main menu visible after Game ID creation (#bNew)');
  const menuText = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 200));
  console.log('after login text:', menuText);

  // --- Step 3: start a new game and let it load
  if (menuVisible) {
    await bNew.click();
    console.log('action: clicked New game (#bNew)');
  }
  await page.waitForTimeout(12000);
  // enter gameplay (pointer-lock / start overlay) by clicking centre of canvas
  const box = await page.locator('canvas').first().boundingBox();
  if (box) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(6000);
  const playText = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 300));
  console.log('after entering game text:', playText);

  // --- Step 4: canvas renders actual scene pixels (not blank / black)
  const render = await page.evaluate(() => {
    const cs = [...document.querySelectorAll('canvas')].filter(c => c.clientWidth > 200 && c.width > 0);
    return cs.map(c => {
      try {
        const t = document.createElement('canvas'); t.width = 48; t.height = 48;
        const x = t.getContext('2d', { willReadFrequently: true });
        x.drawImage(c, 0, 0, 48, 48);
        const d = x.getImageData(0, 0, 48, 48).data;
        let sum = 0, lit = 0;
        for (let i = 0; i < d.length; i += 4) {
          const l = d[i] + d[i + 1] + d[i + 2];
          sum += l; if (l > 30) lit++;
        }
        return { w: c.width, h: c.height, cw: c.clientWidth, avg: Math.round(sum / (48 * 48 * 3)), litPct: Math.round(100 * lit / (48 * 48)) };
      } catch (e) { return { err: String(e).slice(0, 120) }; }
    });
  });
  console.log('canvas render:', JSON.stringify(render));
  const drawn = render.some(r => r.litPct >= 3 && r.avg > 3);
  check(drawn, '3D canvas renders non-black scene pixels while offline');

  // --- Step 5: no network traffic, no failures, no uncaught errors
  const nonLocal = requests.filter(u => !u.startsWith('file://'));
  console.log('requests:', JSON.stringify(requests.slice(0, 10)), 'total=' + requests.length);
  check(nonLocal.length === 0, 'no network requests made while offline (only local file loaded)');
  check(failed.length === 0, 'no failed resource requests');
  check(pageErrors.length === 0, 'no uncaught page errors');
  console.log('console errors:', JSON.stringify(consoleErrors.slice(0, 5)));
  console.log('page errors:', JSON.stringify(pageErrors.slice(0, 5)));

  await page.screenshot({ path: path.join(require('os').tmpdir(), 'komal-offline-verify.png') });
  await browser.close();
  console.log(failures.length ? ('\nRESULT: FAILED (' + failures.length + ') -> ' + failures.join(' | ')) : '\nRESULT: ALL CHECKS PASSED');
  process.exit(failures.length ? 1 : 0);
})().catch(e => { console.error('FATAL', e); process.exit(1); });
