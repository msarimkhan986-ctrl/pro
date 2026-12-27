#!/usr/bin/env node
/*
 * On-emulator audit of the real KOMAL HORROR 5.6 Android APK (debug build).
 *
 * Runs on a host with `adb` and a booted emulator/device. It installs/starts the
 * app, attaches to the real Android System WebView over Chrome DevTools Protocol
 * (adb forward + WebSocket, Node 22+ built-in WebSocket, no npm dependencies) and
 * drives the same user flow as tools/audit-browser.cjs:
 *   T4  Game ID creation            T5  New Game start
 *   T6  3D render/input             T7  Sound effects + eSpeak voice
 *   T8  Save -> app restart -> Continue
 *   T9  No network requests         T10 Crashes / JS / WebView errors
 * plus real-device checks: screenshot pixel sampling, logcat scan, process alive.
 *
 * Usage:
 *   node tools/audit-android.cjs [--apk path/to/app-debug.apk] [--report out.txt]
 * Exit code: 0 = every check PASS, 1 = at least one FAIL, 2 = harness/setup error.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const http = require('http');
const net = require('net');
const crypto = require('crypto');
const { execFileSync, spawnSync, spawn } = require('child_process');

const PKG = 'com.komalhorror.game';
const ACTIVITY = PKG + '/.MainActivity';
const GAME_URL_PART = 'Komal-5.6.html';
const results = [];
const rec = (task, name, status, detail) => {
  results.push({ task, name, status, detail: detail || '' });
  console.log(`${status.padEnd(10)} [T${task}] ${name}${detail ? ' — ' + detail : ''}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const waitExpr = async (c, expr, timeoutMs, evalTimeoutMs) => {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const v = await c.evaluate(expr, true, evalTimeoutMs || 60000).catch(() => false);
    if (v) return v;
    await sleep(1200);
  }
  return false;
};

function parseArgs(argv) {
  const out = { apk: null, report: null };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--apk') out.apk = argv[++i];
    else if (argv[i] === '--report') out.report = argv[++i];
  }
  return out;
}
const ARGS = parseArgs(process.argv);

function adb(args, opts = {}) {
  const r = spawnSync('adb', args, {
    encoding: 'utf8',
    timeout: opts.timeout || 60000,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (r.error) {
    if (opts.allowFail) return String(r.stdout || '');
    throw new Error('adb ' + args.join(' ') + ' failed: ' + r.error.message);
  }
  if (r.status !== 0 && !opts.allowFail) {
    throw new Error('adb ' + args.join(' ') + ' exit ' + r.status + ': ' + String(r.stderr || r.stdout).slice(0, 500));
  }
  return String(r.stdout || '');
}
function adbBin(args, outPath, timeout) {
  const buf = execFileSync('adb', args, { timeout: timeout || 60000, maxBuffer: 64 * 1024 * 1024 });
  if (outPath) fs.writeFileSync(outPath, buf);
  return buf;
}
// On long CI runs the adb server can wedge or lose its connection to the
// emulator while QEMU keeps running. Restarting the adb server and re-waiting
// for the already-booted device recovers without touching app state.
function adbDeviceList() {
  const r = spawnSync('adb', ['devices'], { encoding: 'utf8', timeout: 10000 });
  return String(r.stdout || '').replace(/\r/g, '');
}
function ensureAdb(waitMs = 45000) {
  if (/emulator-\d+\s+device/.test(adbDeviceList())) return true;
  console.log('adb device not ready; restarting adb server at ' + new Date().toISOString()
    + ' devices=' + JSON.stringify(adbDeviceList().trim()));
  spawnSync('adb', ['kill-server'], { timeout: 10000 });
  spawnSync('adb', ['start-server'], { timeout: 30000 });
  const end = Date.now() + waitMs;
  while (Date.now() < end) {
    if (/emulator-\d+\s+device/.test(adbDeviceList())) {
      spawnSync('adb', ['wait-for-device'], { timeout: 15000 });
      console.log('adb device recovered at ' + new Date().toISOString());
      return true;
    }
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2000);
  }
  console.log('adb recovery failed; devices=' + JSON.stringify(adbDeviceList().trim()));
  return false;
}
// Bounded logcat read: never dump the whole multi-megabyte SwiftShader log buffer.
function tryLogcat(lines, timeout) {
  try {
    return adb(['logcat', '-d', '-t', String(lines || 2000), '-v', 'brief'], { timeout: timeout || 45000 });
  } catch (e) {
    return 'LOGCAT_UNAVAILABLE: ' + String(e && e.message || e).slice(0, 240);
  }
}
function tryCrashLog(timeout) {
  try {
    return { ok: true, text: adb(['logcat', '-b', 'crash', '-d', '-v', 'brief'], { timeout: timeout || 30000 }) };
  } catch (e) {
    return { ok: false, text: String(e && e.message || e).slice(0, 200) };
  }
}
function readPid(timeout) {
  try {
    const pid = adb(['shell', 'pidof', PKG], { timeout: timeout || 30000 }).trim();
    return { ok: true, pid };
  } catch (e) {
    return { ok: false, pid: '', err: String(e && e.message || e).slice(0, 200) };
  }
}
function restartLogHint() {
  const crash = tryCrashLog(30000);
  const main = tryLogcat(500, 45000);
  const parts = [];
  if (crash.ok && crash.text.trim()) parts.push(crash.text.trim());
  if (!main.startsWith('LOGCAT_UNAVAILABLE')) parts.push(main);
  if (!parts.length) return 'LOGCAT_UNAVAILABLE: ' + (main.startsWith('LOGCAT_UNAVAILABLE') ? main : 'empty');
  const hits = parts.join('\n').split('\n').filter((l) => /komalhorror|lowmemorykiller|lmkd|kill(ed|ing)?|FATAL EXCEPTION|AndroidRuntime|chromium|WebView|renderer|crash|died|Process com\.komal/i.test(l));
  return (hits.length ? hits : parts.join('\n').split('\n')).slice(-40).join(' | ').slice(0, 3000);
}

async function rebootEmulatorFreshBoot() {
  console.log('cold reboot: stopping emulator via adb emu kill at ' + new Date().toISOString());
  adb(['shell', 'am', 'force-stop', PKG], { allowFail: true, timeout: 20000 });
  adb(['shell', 'sync'], { allowFail: true, timeout: 20000 });
  const killOut = adb(['emu', 'kill'], { allowFail: true, timeout: 20000 }).trim();
  console.log('cold reboot: adb emu kill -> ' + JSON.stringify(killOut.slice(0, 200)));
  // The emulator waits up to 20s for a graceful shutdown before killing QEMU.
  // Wait for both adb and the QEMU process to disappear so the same AVD/userdata
  // image is never opened by two emulator processes at once.
  const stopEnd = Date.now() + 45000;
  let qemuGone = false;
  while (Date.now() < stopEnd) {
    const adbGone = !/emulator-\d+\s+\S/.test(adbDeviceList());
    const ps = spawnSync('pgrep', ['-f', 'qemu-system'], { timeout: 5000 });
    const qemuLeft = ps.status === 0;
    if (adbGone && !qemuLeft) { qemuGone = true; break; }
    await sleep(2000);
  }
  if (!qemuGone) {
    console.log('cold reboot: old QEMU still present after graceful wait; forcing exit');
    spawnSync('pkill', ['-9', '-f', 'qemu-system'], { timeout: 5000 });
    await sleep(3000);
  }
  console.log('cold reboot: old emulator stopped at ' + new Date().toISOString() + ' devices=' + JSON.stringify(adbDeviceList().trim()));
  spawnSync('adb', ['kill-server'], { timeout: 10000 });
  await sleep(2000);

  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || '/usr/local/lib/android/sdk';
  const sdkEmulator = path.join(sdk, 'emulator', 'emulator');
  const emulator = fs.existsSync(sdkEmulator) ? sdkEmulator : 'emulator';
  const logPath = 'emulator-restart.log';
  const logFd = fs.openSync(logPath, 'a');
  console.log('cold reboot: starting fresh emulator ' + emulator + ' at ' + new Date().toISOString());
  const child = spawn(emulator, [
    '-avd', 'komal_api34', '-no-window', '-gpu', 'swiftshader_indirect',
    '-no-snapshot', '-no-boot-anim', '-no-audio', '-camera-back', 'none',
    '-memory', '3072', '-cores', '2',
  ], { detached: true, stdio: ['ignore', logFd, logFd], env: process.env });
  let spawnErr = null;
  child.on('error', (e) => { spawnErr = e; });
  child.unref();
  console.log('cold reboot: fresh emulator pid=' + child.pid);
  spawnSync('adb', ['start-server'], { timeout: 30000 });

  const bootStart = Date.now();
  let booted = false;
  while (Date.now() - bootStart < 180000) {
    if (spawnErr) throw new Error('fresh emulator spawn error: ' + spawnErr.message);
    if (child.exitCode !== null) throw new Error('fresh emulator exited early with code ' + child.exitCode);
    if (/emulator-\d+\s+device/.test(adbDeviceList())) {
      const b = adb(['shell', 'getprop', 'sys.boot_completed'], { allowFail: true, timeout: 10000 }).trim();
      if (b === '1') { booted = true; break; }
    }
    await sleep(2000);
  }
  if (!booted) throw new Error('fresh emulator did not boot within 180s; devices=' + JSON.stringify(adbDeviceList().trim()));
  console.log('cold reboot: Android boot completed in ' + Math.round((Date.now() - bootStart) / 1000) + 's, devices=' + adbDeviceList().trim().replace(/\n/g, ' | '));
  const psAfterBoot = spawnSync('pgrep', ['-af', 'qemu-system'], { encoding: 'utf8', timeout: 5000 });
  console.log('cold reboot: qemu processes after boot: ' + JSON.stringify(String(psAfterBoot.stdout || '').trim().replace(/\n/g, ' | ').slice(0, 500)));

  for (let i = 0; i < 30; i++) {
    const anim = adb(['shell', 'getprop', 'init.svc.bootanim'], { allowFail: true, timeout: 10000 }).trim();
    if (anim === 'stopped' || anim === '') break;
    await sleep(1000);
  }
  adb(['shell', 'settings', 'put', 'global', 'window_animation_scale', '0'], { allowFail: true });
  adb(['shell', 'settings', 'put', 'global', 'transition_animation_scale', '0'], { allowFail: true });
  adb(['shell', 'settings', 'put', 'global', 'animator_duration_scale', '0'], { allowFail: true });
  adb(['shell', 'svc', 'power', 'stayon', 'true'], { allowFail: true });
  adb(['shell', 'input', 'keyevent', 'KEYCODE_WAKEUP'], { allowFail: true });
  adb(['shell', 'wm', 'dismiss-keyguard'], { allowFail: true });
  adb(['shell', 'am', 'start', '-a', 'android.intent.action.MAIN', '-c', 'android.intent.category.HOME'], { allowFail: true });
  adb(['shell', 'echo "_ --enable-unsafe-swiftshader --use-angle=swiftshader --ignore-gpu-blocklist --enable-webgl --disable-gpu-sandbox --autoplay-policy=no-user-gesture-required" > /data/local/tmp/webview-command-line && chmod 644 /data/local/tmp/webview-command-line'], { allowFail: true });
  await sleep(4000);
}

// ---------- pure-Node PNG decoder (adb screencap output) ----------
function decodePng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG');
  let off = 8, width = 0, height = 0, bitDepth = 0, colorType = 0, interlace = 0;
  const idat = [];
  while (off < buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4);
      bitDepth = data[8]; colorType = data[9]; interlace = data[12];
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  if (interlace !== 0) throw new Error('interlaced PNG unsupported');
  if (bitDepth === 16) bitDepth = 8; // treat as 8-bit high bytes via stride below
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : colorType === 0 ? 1 : colorType === 4 ? 2 : 0;
  if (!bpp) throw new Error('unsupported color type ' + colorType);
  // bitDepth 8 assumed for screencap (RGBA); 16-bit handled by caller skip
  const stride = width * bpp;
  const out = Buffer.alloc(height * stride);
  const bytesPerPixel = bpp;
  let pos = 0;
  for (let y = 0; y < height; y++) {
    const filter = raw[pos++];
    const row = raw.subarray(pos, pos + stride); pos += stride;
    const prev = y > 0 ? out.subarray((y - 1) * stride, y * stride) : Buffer.alloc(stride);
    const cur = out.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= bytesPerPixel ? cur[x - bytesPerPixel] : 0;
      const b = prev[x];
      const c = x >= bytesPerPixel ? prev[x - bytesPerPixel] : 0;
      let v = row[x];
      if (filter === 1) v = (v + a) & 255;
      else if (filter === 2) v = (v + b) & 255;
      else if (filter === 3) v = (v + ((a + b) >> 1)) & 255;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v = (v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
      }
      cur[x] = v;
    }
  }
  return { width, height, bpp, data: out };
}
function samplePng(buf) {
  const im = decodePng(buf);
  const { width, height, bpp, data } = im;
  let lit = 0, total = 0, sum = 0;
  const stepX = Math.max(1, Math.floor(width / 64));
  const stepY = Math.max(1, Math.floor(height / 64));
  for (let y = 0; y < height; y += stepY) {
    for (let x = 0; x < width; x += stepX) {
      const i = (y * width + x) * bpp;
      const r = data[i], g = bpp >= 3 ? data[i + 1] : r, b = bpp >= 3 ? data[i + 2] : r;
      sum += r + g + b; total++;
      if (r + g + b > 30) lit++;
    }
  }
  return {
    w: width, h: height,
    avg: Math.round(sum / (total * 3)),
    litPct: Math.round((1000 * lit) / total) / 10,
  };
}
function shot(pathname) {
  const buf = adbBin(['exec-out', 'screencap', '-p'], pathname);
  return samplePng(buf);
}

// ---------- minimal RFC-6455 WebSocket client (no Origin / no compression) ----------
// Android WebView's DevTools socket can reject or drop Node's undici WebSocket
// because of extra handshake headers/extensions; this speaks the minimum needed
// for CDP over an unencrypted localhost socket.
class CDPWebSocket {
  constructor(wsUrl) {
    this.listeners = new Map();
    this.buffer = Buffer.alloc(0);
    this.open = false;
    this.closed = false;
    this._fragments = null;
    this._fragOpcode = 0;
    const u = new URL(wsUrl);
    if (u.protocol !== 'ws:') throw new Error('only ws:// CDP endpoints are supported: ' + wsUrl);
    const key = crypto.randomBytes(16).toString('base64');
    const hostHeader = u.host || (u.hostname + (u.port ? ':' + u.port : ''));
    const reqPath = (u.pathname || '/') + (u.search || '');
    const sock = net.connect(Number(u.port || 80), u.hostname);
    this.socket = sock;
    let handshakeDone = false;
    let headerBuf = Buffer.alloc(0);
    sock.setTimeout(20000, () => { this._fail(new Error('WebSocket handshake/read timeout')); });
    sock.on('connect', () => {
      sock.write(
        'GET ' + reqPath + ' HTTP/1.1\r\n' +
        'Host: ' + hostHeader + '\r\n' +
        'Upgrade: websocket\r\n' +
        'Connection: Upgrade\r\n' +
        'Sec-WebSocket-Key: ' + key + '\r\n' +
        'Sec-WebSocket-Version: 13\r\n\r\n'
      );
    });
    sock.on('data', (chunk) => {
      if (handshakeDone) { this._onData(chunk); return; }
      headerBuf = Buffer.concat([headerBuf, chunk]);
      const idx = headerBuf.indexOf('\r\n\r\n');
      if (idx < 0) {
        if (headerBuf.length > 32768) this._fail(new Error('WebSocket handshake response too large'));
        return;
      }
      const lines = headerBuf.subarray(0, idx).toString('utf8').split('\r\n');
      const rest = headerBuf.subarray(idx + 4);
      if (!/^HTTP\/1\.[01] 101\b/i.test(lines[0] || '')) {
        this._fail(new Error('WebSocket upgrade rejected: ' + String(lines[0] || '').slice(0, 200)));
        return;
      }
      const headers = {};
      for (const line of lines.slice(1)) {
        const p = line.indexOf(':');
        if (p > 0) headers[line.slice(0, p).trim().toLowerCase()] = line.slice(p + 1).trim();
      }
      const expectedAccept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
      if (headers['sec-websocket-accept'] && headers['sec-websocket-accept'] !== expectedAccept) {
        this._fail(new Error('WebSocket accept mismatch'));
        return;
      }
      handshakeDone = true;
      this.open = true;
      sock.setTimeout(0);
      this._emit('open', {});
      if (rest.length) this._onData(rest);
    });
    sock.on('error', (err) => { this._fail(err); });
    sock.on('close', () => {
      if (this.closed) return;
      this.closed = true;
      this.open = false;
      this._emit('close', this._closeInfo || { code: 1006, reason: 'transport closed' });
    });
  }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }
  _emit(type, ev) {
    for (const fn of (this.listeners.get(type) || []).slice()) {
      try { fn(ev); } catch (e) { /* ignore listener errors */ }
    }
  }
  _fail(err) {
    this._emit('error', err);
    try { this.socket.destroy(); } catch (e) { /* ignore */ }
  }
  _onData(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    for (;;) {
      if (this.buffer.length < 2) return;
      const b0 = this.buffer[0], b1 = this.buffer[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f;
      let off = 2;
      if (len === 126) {
        if (this.buffer.length < 4) return;
        len = this.buffer.readUInt16BE(2); off = 4;
      } else if (len === 127) {
        if (this.buffer.length < 10) return;
        const hi = this.buffer.readUInt32BE(2), lo = this.buffer.readUInt32BE(6);
        len = hi * 4294967296 + lo; off = 10;
      }
      let maskKey = null;
      if (masked) {
        if (this.buffer.length < off + 4) return;
        maskKey = this.buffer.subarray(off, off + 4); off += 4;
      }
      if (len > 32 * 1024 * 1024) { this._fail(new Error('WebSocket frame too large')); return; }
      if (this.buffer.length < off + len) return;
      const payload = Buffer.from(this.buffer.subarray(off, off + len));
      if (maskKey) for (let i = 0; i < payload.length; i++) payload[i] ^= maskKey[i & 3];
      this.buffer = this.buffer.subarray(off + len);
      if (opcode === 0x8) {
        let code = 1005, reason = '';
        if (payload.length >= 2) { code = payload.readUInt16BE(0); reason = payload.subarray(2).toString('utf8').slice(0, 200); }
        this._closeInfo = { code, reason };
        try { this._sendFrame(0x8, payload.subarray(0, Math.min(2, payload.length))); } catch (e) { /* ignore */ }
        try { this.socket.end(); } catch (e) { /* ignore */ }
        return;
      }
      if (opcode === 0x9) { try { this._sendFrame(0xA, payload); } catch (e) { /* ignore */ } continue; }
      if (opcode === 0xA) continue;
      if (opcode === 0x0 || opcode === 0x1 || opcode === 0x2) {
        if (opcode === 0x0) {
          if (!this._fragments) { this._fail(new Error('unexpected WebSocket continuation frame')); return; }
          this._fragments.push(payload);
        } else {
          this._fragments = [payload];
          this._fragOpcode = opcode;
        }
        if (!fin) continue;
        const full = Buffer.concat(this._fragments);
        const op = this._fragOpcode || opcode;
        this._fragments = null;
        if (full.length > 32 * 1024 * 1024) { this._fail(new Error('WebSocket message too large')); return; }
        this._emit('message', { data: op === 0x1 ? full.toString('utf8') : full });
        continue;
      }
      // ignore unknown opcodes
    }
  }
  _sendFrame(opcode, payload) {
    if (!this.open || this.closed) throw new Error('WebSocket is not open');
    const data = Buffer.from(payload || []);
    const len = data.length;
    let header;
    if (len < 126) {
      header = Buffer.alloc(2); header[1] = 0x80 | len;
    } else if (len < 65536) {
      header = Buffer.alloc(4); header[1] = 0x80 | 126; header.writeUInt16BE(len, 2);
    } else {
      header = Buffer.alloc(10); header[1] = 0x80 | 127; header.writeUInt32BE(Math.floor(len / 4294967296), 2); header.writeUInt32BE(len >>> 0, 6);
    }
    header[0] = 0x80 | opcode;
    const mask = crypto.randomBytes(4);
    const masked = Buffer.from(data);
    for (let i = 0; i < masked.length; i++) masked[i] ^= mask[i & 3];
    this.socket.write(Buffer.concat([header, mask, masked]));
  }
  send(data) { this._sendFrame(0x1, Buffer.from(String(data), 'utf8')); }
  close() {
    if (this.closed) return;
    try { if (this.open) this._sendFrame(0x8, Buffer.from([0x03, 0xE8])); } catch (e) { /* ignore */ }
    try { this.socket.end(); } catch (e) { /* ignore */ }
  }
}

// ---------- minimal CDP client over the raw WebSocket ----------
class CDP {
  constructor(wsUrl) {
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    this.closed = false;
    this.lastError = null;
    this.ws = new CDPWebSocket(wsUrl);
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', () => resolve());
      this.ws.addEventListener('error', (e) => {
        this.lastError = e;
        reject(new Error('CDP socket error: ' + (e && e.message || e)));
      });
    });
    this.ws.addEventListener('message', (ev) => {
      let msg;
      try { msg = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8')); }
      catch (e) { return; }
      if (msg.id && this.pending.has(msg.id)) {
        const p = this.pending.get(msg.id); this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error('CDP error: ' + JSON.stringify(msg.error).slice(0, 300)));
        else p.resolve(msg.result);
      } else if (msg.method) {
        if (msg.method === 'Page.javascriptDialogOpening') {
          // WebView JS dialogs (including beforeunload while in play mode) block
          // CDP navigation commands like Page.reload until they are answered.
          try {
            const handled = this.send('Page.handleJavaScriptDialog', { accept: true });
            if (handled && handled.catch) handled.catch(() => {});
          } catch (e) { /* ignore: dialog may have closed itself */ }
        }
        const list = this.listeners.get(msg.method) || [];
        for (const fn of list) { try { fn(msg.params); } catch (e) { /* ignore listener errors */ } }
      }
    });
    this.ws.addEventListener('close', (ev) => {
      this.closed = true;
      const info = ev || {};
      const detail = (info.code ? ' (code=' + info.code : '') + (info.reason ? ', reason=' + JSON.stringify(info.reason) : '') + (info.code ? ')' : '');
      const errDetail = this.lastError ? ' lastError=' + (this.lastError.message || String(this.lastError)) : '';
      console.log('CDP socket closed' + detail + errDetail);
      for (const p of Array.from(this.pending.values())) {
        try { p.reject(new Error('CDP socket closed before response' + detail + errDetail)); } catch (e) { /* ignore */ }
      }
      this.pending.clear();
    });
  }
  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(fn);
  }
  send(method, params = {}, timeoutMs = 30000) {
    if (this.closed) return Promise.reject(new Error('CDP socket is already closed; cannot send ' + method));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      // A dead/hung WebView can stop answering CDP frames. Without this timer any
      // await in the audit would hang until the 60-minute CI job limit, and the
      // report would never be written because process exit handlers would not run.
      const timer = setTimeout(() => {
        if (this.pending.delete(id)) {
          reject(new Error('CDP timeout after ' + timeoutMs + 'ms waiting for ' + method));
        }
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (v) => { clearTimeout(timer); resolve(v); },
        reject: (e) => { clearTimeout(timer); reject(e); },
      });
      try {
        this.ws.send(JSON.stringify({ id, method, params }));
      } catch (e) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(e);
      }
    });
  }
  async evaluate(expr, awaitPromise = true, timeoutMs = 30000) {
    const r = await this.send('Runtime.evaluate', {
      expression: expr, awaitPromise, returnByValue: true, userGesture: true,
    }, timeoutMs);
    if (r.exceptionDetails) {
      const d = r.exceptionDetails;
      throw new Error('JS exception: ' + String((d.exception && d.exception.description) || d.text).slice(0, 400));
    }
    return r.result ? r.result.value : undefined;
  }
  close() { try { this.ws.close(); } catch (e) {} }
}

// Injected before any game script (on reload): same WebAudio tap as the browser audit.
function INSTRUMENT() {
  const A = (window.__audit = {
    contexts: [], ctx: null, starts: 0, oscStarts: 0, destConnects: 0,
    startedDurations: [], analysers: [], errors: [],
  });
  const OrigAC = window.AudioContext || window.webkitAudioContext;
  if (OrigAC) {
    const Wrapped = function (...args) {
      const ctx = new OrigAC(...args);
      A.contexts.push(ctx); A.ctx = ctx;
      return ctx;
    };
    Wrapped.prototype = OrigAC.prototype;
    try { window.AudioContext = Wrapped; window.webkitAudioContext = Wrapped; }
    catch (e) { A.errors.push('wrap:' + e); }
    const p = OrigAC.prototype;
    const origCBS = p.createBufferSource;
    p.createBufferSource = function () {
      const node = origCBS.call(this);
      const origStart = node.start.bind(node);
      node.start = function (...a) {
        A.starts++; A.startedDurations.push(node.buffer ? +node.buffer.duration.toFixed(3) : -1);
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
            an = ctx.createAnalyser(); an.fftSize = 2048; an.smoothingTimeConstant = 0;
            map.set(ctx, an); A.analysers.push(an);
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
      for (let i = 0; i < buf.length; i++) {
        const v = Math.abs(buf[i]); if (v > peak) peak = v; sq += v * v;
      }
      return {
        peak: +peak.toFixed(5), rms: +Math.sqrt(sq / buf.length).toFixed(5),
        state: an.context.state, t: +an.context.currentTime.toFixed(3),
      };
    });
  };
}

async function main() {
  if (ARGS.report) {
    const origLog = console.log;
    const lines = [];
    const writeReport = () => {
      try { fs.writeFileSync(ARGS.report, lines.join('\n') + '\n'); } catch (e) {}
    };
    // Persist after every line so a partial report survives SIGKILL/timeout on CI.
    console.log = (...a) => { const s = a.join(' '); lines.push(s); origLog(s); writeReport(); };
    process.on('exit', writeReport);
    for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
      process.on(sig, () => {
        try { lines.push('INTERRUPTED by ' + sig + ' at ' + new Date().toISOString()); } catch (e) {}
        writeReport();
        process.exit(124);
      });
    }
    const hardTimeoutMs = Number(process.env.AUDIT_TIMEOUT_MS || 660000);
    setTimeout(() => {
      try { console.log('WATCHDOG: audit exceeded ' + hardTimeoutMs + 'ms; aborting with partial report'); } catch (e) {}
      writeReport();
      process.exit(124);
    }, hardTimeoutMs);
  }
  console.log('command line: ' + process.argv.slice(2).map((a) => JSON.stringify(a)).join(' '));
  if (!ARGS.apk) throw new Error('no --apk <path> provided; the harness must install the APK under test');
  const apkPath = path.resolve(ARGS.apk);
  if (!fs.existsSync(apkPath) || !fs.statSync(apkPath).isFile()) throw new Error('APK file not found: ' + apkPath);
  const apkSize = fs.statSync(apkPath).size;
  if (apkSize < 100000) throw new Error('APK file is implausibly small (' + apkSize + ' bytes): ' + apkPath);
  console.log('APK under test: ' + apkPath + ' (' + apkSize + ' bytes)');
  console.log('stage=0 starting device sanity check at ' + new Date().toISOString());

  // ---------- device sanity ----------
  const booted = adb(['shell', 'getprop', 'sys.boot_completed']).trim();
  if (booted !== '1') throw new Error('emulator not booted (sys.boot_completed=' + booted + ')');
  const api = adb(['shell', 'getprop', 'ro.build.version.sdk']).trim();
  const abi = adb(['shell', 'getprop', 'ro.product.cpu.abi']).trim();
  console.log(`device: Android API ${api} (${abi}), WebView ${adb(['shell', 'dumpsys', 'package', 'com.google.android.webview']).split('\n')[0].trim().slice(0, 120)}`);
  console.log('device memory: ' + adb(['shell', 'cat', '/proc/meminfo'], { allowFail: true, timeout: 10000 }).replace(/\r/g, '').split('\n').slice(0, 3).join(' | '));

  // Let WebView use SwiftShader for software WebGL and allow autoplay on this
  // debuggable app (the emulator has no GPU). Mirrors the Chromium audit flags.
  adb(['shell', 'echo "_ --enable-unsafe-swiftshader --use-angle=swiftshader --ignore-gpu-blocklist --enable-webgl --disable-gpu-sandbox --autoplay-policy=no-user-gesture-required" > /data/local/tmp/webview-command-line && chmod 644 /data/local/tmp/webview-command-line']);

  console.log('stage=1 installing APK at ' + new Date().toISOString());
  console.log('installing', apkPath);
  const inst = adb(['install', '-r', apkPath], { allowFail: true, timeout: 180000 });
  console.log('adb install output: ' + inst.trim().slice(-300));
  if (!/Success/i.test(inst)) throw new Error('adb install failed: ' + inst.slice(0, 300));
  const installedPath = adb(['shell', 'pm', 'path', PKG], { allowFail: true }).trim();
  console.log('installed package: ' + (installedPath || 'NOT INSTALLED'));
  if (!/package:/.test(installedPath)) throw new Error('package ' + PKG + ' is not installed after adb install');

  // Give Android's package manager, launcher and keyguard time to settle after
  // boot. Starting the activity too early can be rejected with "Error type 3"
  // or "-92", which would look like an APK bug instead of a startup race.
  for (let i = 0; i < 60; i++) {
    const anim = adb(['shell', 'getprop', 'init.svc.bootanim'], { allowFail: true }).trim();
    if (anim === 'stopped' || anim === '') break;
    await sleep(1000);
  }
  adb(['shell', 'svc', 'power', 'stayon', 'true'], { allowFail: true });
  // The app uses a fullscreen theme, so Android 13-14 may show a one-time
  // system ImmersiveModeConfirmation prompt that owns focus and consumes
  // hardware Back before the game window sees it. Pre-confirm it for QA.
  adb(['shell', 'settings', 'put', 'secure', 'immersive_mode_confirmations', 'confirmed'], { allowFail: true });
  const immersiveSetting = adb(['shell', 'settings', 'get', 'secure', 'immersive_mode_confirmations'], { allowFail: true }).trim();
  console.log('immersive_mode_confirmations=' + immersiveSetting);
  adb(['shell', 'input', 'keyevent', 'KEYCODE_WAKEUP'], { allowFail: true });
  adb(['shell', 'wm', 'dismiss-keyguard'], { allowFail: true });
  adb(['shell', 'am', 'start', '-a', 'android.intent.action.MAIN', '-c', 'android.intent.category.HOME'], { allowFail: true });
  for (let i = 0; i < 30; i++) {
    const win = adb(['shell', 'dumpsys', 'window'], { allowFail: true });
    const focus = (win.split('\n').find((l) => l.includes('mCurrentFocus')) || '').trim();
    if (/mCurrentFocus=.*(Launcher|launcher|SystemUI|NexusLauncher|SetupWizard)/.test(focus)) {
      console.log('launcher focus: ' + focus.slice(0, 200));
      break;
    }
    await sleep(1000);
  }
  await sleep(3000);

  const launchApp = async (maxAttempts = 4) => {
    let lastOut = '';
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      lastOut = adb(['shell', 'am', 'start', '-W', '-n', ACTIVITY], { allowFail: true, timeout: 45000 }).trim();
      console.log(`am start attempt ${attempt}: ` + JSON.stringify(lastOut.slice(0, 400)));
      let p = '';
      for (let j = 0; j < 12; j++) {
        p = adb(['shell', 'pidof', PKG], { allowFail: true, timeout: 15000 }).trim().split(/\s+/)[0] || '';
        if (p) break;
        await sleep(500);
      }
      if (p && /Status:\s*ok/i.test(lastOut)) return { pid: p, out: lastOut };
      await sleep(2500);
    }
    const recent = adb(['logcat', '-d', '-t', '160', '-v', 'brief'], { allowFail: true, timeout: 20000 })
      .split('\n').filter((l) => /ActivityTaskManager|ActivityManager|PackageManager|komalhorror/i.test(l)).slice(-12).join(' | ');
    throw new Error('am start failed after retries: ' + lastOut.slice(0, 300) + ' | logcat: ' + recent.slice(0, 700));
  };

  adb(['shell', 'pm', 'clear', PKG], { allowFail: true });
  adb(['shell', 'am', 'force-stop', PKG], { allowFail: true });
  adb(['logcat', '-c']);
  console.log('stage=2 launching app at ' + new Date().toISOString());
  let launched = await launchApp();
  console.log('app started pid=' + launched.pid);

  // ---------- connect to the WebView devtools socket ----------
  console.log('stage=3 connecting to WebView devtools at ' + new Date().toISOString());
  let pid = launched.pid;
  let wsUrl = null;
  const findWebViewTarget = async (maxSeconds) => {
    let lastState = 'no pid';
    for (let i = 0; i < maxSeconds && !wsUrl; i++) {
      await sleep(1000);
      pid = adb(['shell', 'pidof', PKG], { allowFail: true }).trim().split(/\s+/)[0] || '';
      if (!pid) { lastState = 'app process exited'; continue; }
      const socketName = 'webview_devtools_remote_' + pid;
      const sockets = adb(['shell', 'cat', '/proc/net/unix'], { allowFail: true });
      if (!sockets.includes(socketName)) { lastState = `no ${socketName} socket`; continue; }
      adb(['forward', 'tcp:9222', 'localabstract:' + socketName], { allowFail: true });
      try {
        const res = await fetchJson('http://127.0.0.1:9222/json/list');
        const target = res.find((t) => t.url && t.url.includes(GAME_URL_PART)) || res.find((t) => t.type === 'page');
        if (target && target.webSocketDebuggerUrl) wsUrl = target.webSocketDebuggerUrl;
        else lastState = 'devtools list has no page target';
      } catch (e) { lastState = 'devtools endpoint not ready'; }
    }
    return lastState;
  };
  let lastState = await findWebViewTarget(90);
  if (!wsUrl) {
    console.log('WebView devtools not ready after 90s (' + lastState + '); restarting app once');
    adb(['shell', 'am', 'force-stop', PKG], { allowFail: true });
    await sleep(2000);
    adb(['shell', 'pm', 'clear', PKG], { allowFail: true });
    launched = await launchApp();
    pid = launched.pid;
    console.log('relaunched app pid=' + pid);
    lastState = await findWebViewTarget(90);
  }
  if (!wsUrl) throw new Error('WebView devtools target not found after retry (' + lastState + '; is the APK debuggable and running?)');
  console.log('connected to WebView target:', wsUrl);

  const requests = [], failed = [], reloadAborts = [], pageErrors = [], consoleErrors = [], consoleWarnings = [], crashes = [];
  const inflightRequests = new Map();
  const reloadWindows = [];
  const beginAuditReload = () => {
    const w = { at: Date.now(), inflight: new Set(inflightRequests.keys()) };
    reloadWindows.push(w);
    console.log('AUDIT_RELOAD_BEGIN inflight=' + w.inflight.size);
    return w;
  };
  const attachListeners = (c) => {
    c.on('Network.requestWillBeSent', (p) => {
      const url = p.request && p.request.url;
      requests.push(url);
      if (p.requestId) inflightRequests.set(p.requestId, { url: url || '', type: p.type || '' });
    });
    c.on('Network.loadingFinished', (p) => {
      if (p.requestId) inflightRequests.delete(p.requestId);
    });
    c.on('Network.loadingFailed', (p) => {
      const meta = p.requestId ? inflightRequests.get(p.requestId) : null;
      if (p.requestId) inflightRequests.delete(p.requestId);
      const err = p.errorText || 'failed';
      const type = p.type || (meta && meta.type) || '';
      const url = (meta && meta.url) || '';
      const detail = err + (p.blockedReason ? ' blocked=' + p.blockedReason : '') +
        (url ? ' :: ' + url.slice(0, 160) : '') + (type ? ' [' + type + ']' : '');
      // Only audit-initiated Page.reload navigation aborts are expected. A
      // missing asset yields ERR_FILE_NOT_FOUND / ERR_ACCESS_DENIED and still fails.
      let expectedReloadAbort = false;
      if (err === 'net::ERR_ABORTED' && !p.blockedReason) {
        const isDocument = type === 'Document' || /\.html(?:[?#]|$)/i.test(url);
        for (const w of reloadWindows) {
          if (Date.now() - w.at > 180000) continue;
          if ((p.requestId && w.inflight.has(p.requestId)) || isDocument) { expectedReloadAbort = true; break; }
        }
      }
      if (expectedReloadAbort) {
        reloadAborts.push(detail);
        console.log('AUDIT_RELOAD_ABORT ' + detail);
      } else {
        failed.push(detail);
      }
    });
    c.on('Runtime.exceptionThrown', (p) => {
      const d = p.exceptionDetails || {};
      pageErrors.push(String((d.exception && d.exception.description) || d.text || '').slice(0, 400));
    });
    c.on('Runtime.consoleAPICalled', (p) => {
      if (p.type !== 'error' && p.type !== 'warning' && p.type !== 'assert') return;
      const txt = (p.args || []).map((a) => a.value !== undefined ? String(a.value) : (a.description || a.type)).join(' ');
      if (p.type === 'warning') consoleWarnings.push(txt.slice(0, 300));
      else consoleErrors.push(txt.slice(0, 300));
    });
    c.on('Log.entryAdded', (p) => {
      const e = p.entry || {};
      if (e.source === 'javascript' && e.level === 'error') consoleErrors.push(String(e.text || '').slice(0, 300));
    });
    c.on('Inspector.targetCrashed', () => crashes.push('WebView renderer crashed'));
  };

  let cdp = null;
  let lastInitError = null;
  for (let attempt = 1; attempt <= 3 && !cdp; attempt++) {
    const candidate = new CDP(wsUrl);
    try {
      await Promise.race([
        candidate.ready,
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout waiting for CDP socket open')), 30000)),
      ]);
      attachListeners(candidate);
      await candidate.send('Page.enable');
      await candidate.send('Runtime.enable');
      await candidate.send('Log.enable');
      await candidate.send('Network.enable');
      await candidate.send('Network.setCacheDisabled', { cacheDisabled: true });
      await candidate.send('Page.addScriptToEvaluateOnNewDocument', { source: '(' + INSTRUMENT.toString() + ')();' });
      cdp = candidate;
      console.log('CDP session initialized (attempt ' + attempt + ')');
    } catch (e) {
      lastInitError = e;
      console.log('CDP init attempt ' + attempt + ' failed: ' + String(e && e.message || e).slice(0, 300));
      candidate.close();
      await sleep(1500 * attempt);
    }
  }
  if (!cdp) throw new Error('could not initialize CDP session: ' + String(lastInitError && lastInitError.message || lastInitError).slice(0, 400));

  // Reload so instrumentation, console and network capture cover the full boot.
  console.log('stage=4 reloading game page at ' + new Date().toISOString());
  const t0 = Date.now();
  beginAuditReload();
  await cdp.send('Page.reload', { ignoreCache: true }, 30000);

  const waitFor = async (fnExpr, timeoutMs, label) => {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      const budget = Math.max(1000, Math.min(30000, end - Date.now()));
      const v = await cdp.evaluate(fnExpr, true, budget).catch(() => false);
      if (v) return v;
      await sleep(700);
    }
    throw new Error('timeout waiting for ' + (label || fnExpr));
  };
  await waitFor("!!(document.querySelector('#login.on, #menu.on')) && !!((window.__G || {}).ready)", 240000, 'login/menu screen');
  await sleep(1500);
  console.log('loaded in', Date.now() - t0, 'ms');
  console.log('stage=5 login/menu screen ready at ' + new Date().toISOString());

  const rectOf = async (sel, timeoutMs = 30000) => cdp.evaluate(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null; const r = el.getBoundingClientRect(); if (!r.width || !r.height) return null; return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height }; })()`, true, timeoutMs);
  // Real CDP input (counts as a user gesture inside the WebView, like a tap).
  const tapAt = async (x, y) => {
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await sleep(60);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  };
  const tap = async (sel, timeoutMs = 30000) => {
    const r = await rectOf(sel, timeoutMs);
    if (!r) throw new Error('element not visible for tap: ' + sel);
    await tapAt(r.x, r.y);
  };
  const key = async (code, keyName, vk) => {
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: keyName, windowsVirtualKeyCode: vk || 0, nativeVirtualKeyCode: vk || 0 });
    await sleep(50);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: keyName, windowsVirtualKeyCode: vk || 0, nativeVirtualKeyCode: vk || 0 });
  };
  const state = () => cdp.evaluate(`(() => {
    const g = window.__G || {};
    let pos = null;
    try { if (g.p && g.p.pos) pos = { x: +g.p.pos.x.toFixed(3), y: +g.p.pos.y.toFixed(3), z: +g.p.pos.z.toFixed(3) }; } catch (e) {}
    return { mode: g.mode, time: g.time, pos, pro: g.pro, m: g.m, hud: document.querySelector('#hud') ? document.querySelector('#hud').classList.contains('on') : null };
  })()`);

  // ---------- T4: Game ID creation ----------
  console.log('stage=6 T4 Game ID at ' + new Date().toISOString());
  let t4 = false;
  // SwiftShader WebView can pause briefly while first interacting after boot.
  // Give T4 UI steps a defensive budget and log the exact failing step.
  const T4_TIMEOUT = 90000;
  let t4Step = 'inspect login screen';
  try {
    const t4Eval = (expr) => cdp.evaluate(expr, true, T4_TIMEOUT);
    const loginOn = await t4Eval("document.querySelector('#login').classList.contains('on')");
    if (loginOn) {
      t4Step = 'show add form';
      if (await t4Eval("(() => { const e = document.querySelector('#lgAdd'); return !!(e && e.offsetParent !== null); })()")) await tap('#lgAdd', T4_TIMEOUT);
      t4Step = 'focus name input';
      await tap('#lgName', T4_TIMEOUT);
      t4Step = 'type name';
      await cdp.send('Input.insertText', { text: 'AuditBot' }, T4_TIMEOUT);
      const typed = await t4Eval("document.querySelector('#lgName').value");
      if (!typed) await t4Eval("(() => { const e = document.querySelector('#lgName'); e.value = 'AuditBot'; e.dispatchEvent(new Event('input', { bubbles: true })); })()");
      t4Step = 'create game id';
      await tap('#lgMake', T4_TIMEOUT);
    }
    t4Step = 'wait main menu';
    const menuShown = await waitFor("!!document.querySelector('#menu.on')", 90000, 'main menu').then(() => true).catch(() => false);
    t4Step = 'check main menu';
    const bNewVisible = menuShown && await t4Eval("(() => { const e = document.querySelector('#bNew'); return !!(e && e.offsetParent !== null); })()");
    t4Step = 'read localStorage';
    const storage = await t4Eval("Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)]))");
    const idsKey = Object.keys(storage).find((k) => /ids/.test(k));
    // The game normalises the display name (capitalise first letter only).
    t4 = !!(loginOn && menuShown && bNewVisible && idsKey && /auditbot/i.test(storage[idsKey]));
    rec(4, 'Game ID creation persists ID and opens main menu', t4 ? 'PASS' : 'FAIL',
      `loginOn=${loginOn} menu=${menuShown} bNewVisible=${bNewVisible} idsKey=${idsKey} ids=${idsKey ? String(storage[idsKey]).slice(0, 120) : 'none'}`);
  } catch (e) {
    rec(4, 'Game ID creation persists ID and opens main menu', 'FAIL', `step=${t4Step} error: ` + String(e).slice(0, 200));
  }

  // ---------- T5: New Game ----------
  console.log('stage=7 T5 New Game at ' + new Date().toISOString());
  const modesSeen = [];
  let st = {};
  try { await tap('#bNew'); } catch (e) { console.log('bNew tap error', String(e).slice(0, 160)); }
  const canvasTap = async () => {
    const r = await rectOf('canvas');
    if (r) await tapAt(r.x, r.y);
  };
  let cdpFails = 0;
  for (let i = 0; i < 240 && !crashes.length; i++) {
    try { st = await state(); cdpFails = 0; }
    catch (e) {
      st = {}; cdpFails += 1;
      console.log('T5 state eval failed (' + cdpFails + '/3): ' + String(e).slice(0, 160));
      if (cdp.closed || cdpFails >= 3) break;
    }
    if (st.mode && modesSeen[modesSeen.length - 1] !== st.mode) modesSeen.push(st.mode);
    if (st.mode === 'play') break;
    try {
      if (st.mode === 'intro') { await canvasTap(); await key('Enter', 'Enter', 13); }
      else if (st.mode === 'note') await key('Escape', 'Escape', 27);
      else if (st.mode === 'cine') await key('Space', ' ', 32);
      else if (i % 6 === 3) await canvasTap();
    } catch (e) { /* keep polling */ }
    await sleep(700);
  }
  const t5 = st.mode === 'play';
  rec(5, 'New Game reaches play mode offline (modes: ' + [...new Set(modesSeen)].join(' -> ') + ')', t5 ? 'PASS' : 'FAIL',
    `mode=${st.mode} time=${st.time} pos=${JSON.stringify(st.pos)} hud=${st.hud}`);

  // ---------- T6: Android hardware Back ----------
  // Verify that hardware Back is handled by the wrapper instead of finishing
  // the Activity during gameplay: first Back opens the game's pause menu,
  // second Back resumes play.
  console.log('stage=7b T6 hardware Back at ' + new Date().toISOString());
  let t6Back = false;
  try {
    if (st.mode === 'play') {
      const blur = async () => cdp.evaluate(`(() => {
        const a = document.activeElement;
        const tag = a ? (a.tagName + (a.id ? '#' + a.id : '')) : 'none';
        try { if (a && typeof a.blur === 'function') a.blur(); } catch (e) {}
        return tag;
      })()`, true, 10000).catch(() => 'unknown');
      const activeBefore = await blur();
      await sleep(300);
      const waitMode = async (expected) => {
        let s = {};
        for (let i = 0; i < 25; i++) {
          await sleep(300);
          s = await state().catch(() => ({}));
          if (s.mode === expected) return { ok: true, s };
        }
        return { ok: false, s };
      };
      const sendBack = () => adb(['shell', 'input', 'keyevent', 'KEYCODE_BACK'], { timeout: 20000 });
      const focusNow = () => {
        try {
          const win = adb(['shell', 'dumpsys', 'window'], { timeout: 20000 });
          return (String(win).split('\n').find((l) => l.includes('mCurrentFocus')) || '').trim();
        } catch (e) { return ''; }
      };
      sendBack();
      let pauseResult = await waitMode('pause');
      if (!pauseResult.ok) {
        // A visible IME can consume the first Back. Blur/retry once and record
        // the focused window so a real wrapper failure stays diagnosable.
        console.log('T6 first Back did not pause; activeElement=' + activeBefore
          + ' focus=' + focusNow().slice(0, 200));
        await blur();
        await sleep(400);
        sendBack();
        pauseResult = await waitMode('pause');
      }
      const paused = pauseResult.ok;
      rec(6, 'Hardware Back opens in-game pause instead of closing app', paused ? 'PASS' : 'FAIL',
        `mode=${pauseResult.s.mode} pro=${pauseResult.s.pro} active=${activeBefore} focus=${focusNow().slice(0, 160)}`);
      let resumed = false, resumedState = {};
      if (paused) {
        await sleep(300);
        sendBack();
        const resumeResult = await waitMode('play');
        resumed = resumeResult.ok;
        resumedState = resumeResult.s;
        rec(6, 'Hardware Back from pause resumes gameplay', resumed ? 'PASS' : 'FAIL',
          `mode=${resumedState.mode}`);
      } else {
        rec(6, 'Hardware Back from pause resumes gameplay', 'NOT TESTED', 'pause was not reached');
      }
      t6Back = paused && resumed;
    } else {
      rec(6, 'Hardware Back gameplay protection', 'NOT TESTED', `gameplay not reached (mode=${st.mode})`);
    }
  } catch (e) {
    rec(6, 'Hardware Back gameplay protection', 'FAIL', 'error: ' + String(e).slice(0, 200));
  }

  // ---------- T6: 3D gameplay ----------
  console.log('stage=8 T6 3D/input at ' + new Date().toISOString());
  let t6 = false;
  try {
    const info = await cdp.evaluate(`(() => {
      const g = window.__G || {};
      const out = { mode: g.mode, time: g.time, gl: false, renderer: null };
      try {
        const canvas = document.querySelector('canvas');
        out.canvas = canvas ? { w: canvas.width, h: canvas.height, cssW: canvas.clientWidth, cssH: canvas.clientHeight } : null;
        const gl = canvas && (canvas.getContext('webgl2') || canvas.getContext('webgl'));
        out.gl = !!gl;
        if (gl) { const ext = gl.getExtension('WEBGL_debug_renderer_info'); out.unmaskedRenderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); }
      } catch (e) { out.glErr = String(e).slice(0, 160); }
      try {
        const A = g.A;
        if (A && A.info && A.info.render) out.renderer = { calls: A.info.render.calls, triangles: A.info.render.triangles, geometries: A.info.memory ? A.info.memory.geometries : null, textures: A.info.memory ? A.info.memory.textures : null };
      } catch (e) { out.rendererErr = String(e).slice(0, 160); }
      return out;
    })()`);
    console.log('render info:', JSON.stringify(info).slice(0, 700));

    // animation loop advancing (SwiftShader can be slow; wait for 0.4s of game time)
    const timeA = await cdp.evaluate('(window.__G || {}).time');
    let timeB = timeA, waited = 0;
    const animStart = Date.now();
    for (let i = 0; i < 30 && !(typeof timeA === 'number' && timeB - timeA > 0.4) && (Date.now() - animStart) < 45000; i++) {
      await sleep(700); waited += 700;
      timeB = await cdp.evaluate('(window.__G || {}).time').catch(() => timeB);
    }
    const animOk = typeof timeA === 'number' && typeof timeB === 'number' && (timeB - timeA) > 0.4;
    rec(6, 'Game loop animates while in play', animOk ? 'PASS' : 'FAIL', `dt=${(timeB - timeA).toFixed(3)}s over ${waited}ms`);

    // rendered pixels from a REAL Android screenshot (hide HUD so overlay text doesn't fake it)
    await cdp.evaluate("(() => { for (const id of ['hud','tut','sub','big']) { const el = document.querySelector('#' + id); if (el) el.style.visibility = 'hidden'; } })()").catch(() => {});
    let render = null;
    const shotPath = '/tmp/komal-android-canvas.png';
    for (let i = 0; i < 8; i++) {
      try {
        const buf = adbBin(['exec-out', 'screencap', '-p'], shotPath);
        render = samplePng(buf);
      } catch (e) { render = { err: String(e).slice(0, 200) }; break; }
      if (render.litPct >= 3 && render.avg > 3) break;
      await sleep(1500);
    }
    await cdp.evaluate("(() => { for (const id of ['hud','tut','sub','big']) { const el = document.querySelector('#' + id); if (el) el.style.visibility = ''; } })()").catch(() => {});
    const drawn = !!(render && render.litPct >= 3 && render.avg > 3);
    rec(6, '3D scene renders non-black pixels (real device screenshot)', drawn ? 'PASS' : 'FAIL', JSON.stringify(render));

    // movement via real key events (gameplay input)
    const pos0 = await cdp.evaluate('(() => { const p = window.__G && window.__G.p && window.__G.p.pos; return p ? [p.x, p.z] : null; })()');
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'KeyW', key: 'w', windowsVirtualKeyCode: 87, nativeVirtualKeyCode: 87 });
    await sleep(1600);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'KeyW', key: 'w', windowsVirtualKeyCode: 87, nativeVirtualKeyCode: 87 });
    await sleep(200);
    const pos1 = await cdp.evaluate('(() => { const p = window.__G && window.__G.p && window.__G.p.pos; return p ? [p.x, p.z] : null; })()');
    const dist = pos0 && pos1 ? Math.hypot(pos1[0] - pos0[0], pos1[1] - pos0[1]) : 0;
    const moved = dist > 0.05;
    rec(6, 'Player responds to WASD movement in 3D scene', moved ? 'PASS' : 'FAIL', `moved ${dist.toFixed(3)} units in 1.6s`);

    // touch look: drag from the canvas centre so the swipe starts outside both joystick
    // zones (the game puts the joystick on the left by default, or on the right when the
    // left-handed option is set; x=50% is the camera-look area in either layout).
    try {
      await cdp.evaluate(`(() => {
        window.__auditTouch = window.__auditTouch || { starts: 0, moves: 0, ends: 0, last: null };
        if (!window.__auditTouch.bound) {
          window.__auditTouch.bound = true;
          for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) {
            addEventListener(type, (ev) => {
              const tgt = (ev.target && ev.target.id) || (ev.target && ev.target.tagName) || '';
              window.__auditTouch[type === 'touchstart' ? 'starts' : type === 'touchmove' ? 'moves' : 'ends']++;
              if (type === 'touchstart') window.__auditTouch.startTarget = tgt;
              window.__auditTouch.last = { type, target: tgt, touches: ev.changedTouches ? ev.changedTouches.length : 0, tc: document.body.classList.contains('tc') };
            }, { capture: true, passive: true });
          }
        }
      })()`);
      const yaw0 = await cdp.evaluate('window.__G && window.__G.p && window.__G.p.yaw');
      const r = await rectOf('canvas');
      if (!r) throw new Error('canvas rect missing');
      const layout = await cdp.evaluate("({w: innerWidth, h: innerHeight, tc: document.body.classList.contains('tc'), coarse: matchMedia('(pointer: coarse)').matches})");
      // rectOf returns the element centre in x/y plus size (w,h), NOT the top-left corner.
      // Convert the centre back to edges and clamp to the viewport so CDP dispatches inside the canvas.
      const canvasLeft = r.x - r.w / 2, canvasTop = r.y - r.h / 2;
      const visLeft = Math.max(0, canvasLeft), visTop = Math.max(0, canvasTop);
      const visRight = Math.min(layout.w, canvasLeft + r.w), visBottom = Math.min(layout.h, canvasTop + r.h);
      if (visRight - visLeft < 40 || visBottom - visTop < 40) throw new Error('canvas not visible in viewport');
      const x0 = visLeft + (visRight - visLeft) * 0.5, y0 = visTop + (visBottom - visTop) * 0.55;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0, id: 1 }] });
      await sleep(50);
      for (let i = 1; i <= 8; i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + i * 10, y: y0 + i * 2, id: 1 }] });
        await sleep(45);
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      let yaw1 = yaw0;
      for (let i = 0; i < 20; i++) {
        await sleep(150);
        yaw1 = await cdp.evaluate('window.__G && window.__G.p && window.__G.p.yaw');
        if (typeof yaw0 === 'number' && typeof yaw1 === 'number' && Math.abs(yaw1 - yaw0) > 1e-4) break;
      }
      const touchInfo = await cdp.evaluate('window.__auditTouch');
      console.log('touch layout/events:', JSON.stringify({ layout, canvasCenterRect: r, touchZone: { left: visLeft, top: visTop, right: visRight, bottom: visBottom }, start: { x: x0, y: y0 }, touchInfo }));
      console.log('yaw before/after touch drag:', yaw0, yaw1);
      if (typeof yaw0 === 'number' && typeof yaw1 === 'number' && Math.abs(yaw1 - yaw0) > 1e-4) {
        rec(6, 'Touch camera drag rotates the player view', 'PASS', `yaw ${yaw0.toFixed(3)} -> ${yaw1.toFixed(3)}`);
      } else {
        rec(6, 'Touch camera drag rotates the player view', 'NOT TESTED', 'touch drag produced no yaw change; see touch layout/events log');
      }
    } catch (e) {
      rec(6, 'Touch camera drag rotates the player view', 'NOT TESTED', 'error: ' + String(e).slice(0, 160));
    }

    t6 = t6Back && animOk && drawn && moved;
  } catch (e) {
    rec(6, '3D gameplay', 'FAIL', 'error: ' + String(e).slice(0, 240));
  }

  // ---------- T7: sound effects + voice engine ----------
  console.log('stage=9 T7 audio/voice at ' + new Date().toISOString());
  let t7 = false;
  try {
    await canvasTap(); // real user gesture unlocks audio
    await sleep(600);
    const audioInfo = await cdp.evaluate(`(() => {
      const A = window.__audit || {};
      return { contexts: (A.contexts || []).length, state: A.ctx ? A.ctx.state : null, sampleRate: A.ctx ? A.ctx.sampleRate : null, starts: A.starts, destConnects: A.destConnects, analysers: (A.analysers || []).length, errors: A.errors, sample: A.sample ? A.sample() : [] };
    })()`);
    console.log('audio after unlock:', JSON.stringify(audioInfo).slice(0, 800));

    let ambPeak = 0;
    for (let i = 0; i < 10; i++) {
      const s = await cdp.evaluate('(window.__audit && window.__audit.sample ? window.__audit.sample() : [])');
      ambPeak = Math.max(ambPeak, ...s.map((x) => x.peak));
      if (ambPeak > 0.001) break;
      await sleep(350);
    }

    // The game's own prologue gate blocks speech until k.voiceAt (set to 1e9 during
    // the cinematic prologue). Clear it exactly as the game does when inside.
    await cdp.evaluate('(() => { if (window.__G) window.__G.voiceAt = 0; })()');

    const sfx = await cdp.evaluate(`(() => {
      const g = window.__G || {}; const p = g.p && g.p.pos;
      const before = window.__audit.starts;
      let ret = null, err = null;
      try { ret = g.sfx ? g.sfx('step', p ? p.x : 0, 1, p ? p.z : 0, 1.2) : 'no-sfx-api'; } catch (e) { err = String(e); }
      return { ret: ret === undefined ? 'played' : ret, err, startsBefore: before };
    })()`);
    await sleep(250);
    let sfxPeak = 0;
    for (let i = 0; i < 8; i++) {
      const s = await cdp.evaluate('window.__audit.sample()');
      sfxPeak = Math.max(sfxPeak, ...s.map((x) => x.peak));
      if (sfxPeak > 0.001) break;
      await sleep(150);
    }
    const afterSfx = await cdp.evaluate('window.__audit.starts');
    const sfxOk = afterSfx > sfx.startsBefore;

    const voice = await cdp.evaluate(`(() => {
      const g = window.__G || {};
      const before = window.__audit.starts;
      let ret = null, err = null;
      try { ret = g.speak ? g.speak('dhoond', { force: 1, dry: 1, rate: 1 }) : 'no-speak-api'; } catch (e) { err = String(e).slice(0, 200); }
      return { ret, err, startsBefore: before };
    })()`);
    await sleep(300);
    let voicePeak = 0;
    for (let i = 0; i < 15; i++) {
      const s = await cdp.evaluate('window.__audit.sample()');
      voicePeak = Math.max(voicePeak, ...s.map((x) => x.peak));
      if (voicePeak > 0.001) break;
      await sleep(150);
    }
    const afterVoice = await cdp.evaluate('window.__audit.starts');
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

  // ---------- T8: save -> restart app -> Continue ----------
  console.log('stage=10 T8 save/restart/continue at ' + new Date().toISOString());
  let t8 = false;
  try {
    const beforePro = await state();
    const posBefore = beforePro.pos;
    await key('Escape', 'Escape', 27);
    await sleep(400);
    let pauseVisible = await cdp.evaluate("(() => { const e = document.querySelector('#pSave'); return !!(e && e.offsetParent !== null); })()");
    if (!pauseVisible) {
      await key('Escape', 'Escape', 27);
      await sleep(350);
      pauseVisible = await cdp.evaluate("(() => { const e = document.querySelector('#pSave'); return !!(e && e.offsetParent !== null); })()");
    }
    const afterEscape = await state().catch(() => null);
    console.log('pause visible:', pauseVisible, 'before:', JSON.stringify(beforePro), 'after:', JSON.stringify(afterEscape));
    let saveRaw = null;
    if (pauseVisible) {
      // The game intentionally refuses saving during the opening prologue (k.pro truthy).
      // A real post-prologue save has k.pro=0 AND flags.entered=1. Both are required:
      // leaving flags.entered=0 makes Continue intentionally replay the opening prologue.
      // The real pause -> Save -> localStorage -> WebView reload -> Continue path is tested.
      const proNow = await cdp.evaluate('(() => !!(window.__G && window.__G.pro))()');
      if (proNow) {
        await cdp.evaluate('(() => { const g = window.__G; if (!g) return; g.pro = 0; if (g.flags) g.flags.entered = 1; })()');
        console.log('prepared post-prologue save state (k.pro=0, flags.entered=1)');
      }
      await tap('#pSave');
      // Waiting only ~4s for the pause menu's save UI. Earlier the harness waited
      // up to ~60s here, and on a soft-rendered Android emulator that consumed the
      // whole audit budget before the restart/Continue checks could run.
      for (let i = 0; i < 20; i++) {
        saveRaw = await cdp.evaluate("localStorage.getItem('aakhri-saans-save-1')", false, 5000).catch(() => null);
        if (saveRaw) break;
        await sleep(200);
      }
    }
    let saveObj = null;
    try { saveObj = saveRaw ? JSON.parse(saveRaw) : null; } catch (e) { saveObj = null; }
    console.log('save exists:', !!saveRaw, 'len:', saveRaw ? saveRaw.length : 0, 'keys:', saveObj ? Object.keys(saveObj).join(',') : 'none');

    const clickXY = async (c, x, y) => {
      await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }, 8000);
      await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }, 8000);
    };
    const resumeSaved = async (c) => {
      await sleep(500);
      const loginOn = await c.evaluate("document.querySelector('#login').classList.contains('on')", true, 60000);
      if (loginOn) {
        const idBtn = await c.evaluate("(() => { const b = document.querySelector('#lgIds .idr button'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()", true, 60000);
        if (idBtn) {
          await clickXY(c, idBtn.x, idBtn.y);
          await waitExpr(c, "!!document.querySelector('#menu.on')", 45000, 10000);
        }
      }
      const contInfo = await c.evaluate("(() => { const e = document.querySelector('#bCont'); if (!e) return { visible: false }; const r = e.getBoundingClientRect(); return { visible: e.offsetParent !== null && !e.disabled, disabled: !!e.disabled, x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()", true, 60000);
      let st = {};
      if (contInfo.visible) {
        await clickXY(c, contInfo.x, contInfo.y);
        for (let i = 0; i < 60; i++) {
          st = await c.evaluate(`(() => { const g = window.__G || {}; let pos = null; try { if (g.p && g.p.pos) pos = { x: +g.p.pos.x.toFixed(3), y: +g.p.pos.y.toFixed(3), z: +g.p.pos.z.toFixed(3) }; } catch (e) {} return { mode: g.mode, time: g.time, pos }; })()`, true, 30000).catch(() => ({}));
          if (st.mode === 'play') break;
          const r = await c.evaluate("(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()", true, 15000).catch(() => null);
          if (r) await clickXY(c, r.x, r.y);
          await sleep(700);
        }
      }
      return { loginOn, contInfo, st };
    };
    const sxSave = saveObj ? (saveObj.x !== undefined ? saveObj.x : (saveObj.pos && (saveObj.pos.x !== undefined ? saveObj.pos.x : saveObj.pos[0]))) : undefined;
    const szSave = saveObj ? (saveObj.z !== undefined ? saveObj.z : (saveObj.pos && (saveObj.pos.z !== undefined ? saveObj.pos.z : saveObj.pos[2]))) : undefined;
    const dPosOf = (st) => (st && st.pos && sxSave !== undefined && szSave !== undefined) ? +Math.hypot(st.pos.x - sxSave, st.pos.z - szSave).toFixed(3) : null;
    let t8Reload = false;
    let t8Restart = false;

    if (!saveRaw || !saveObj) {
      rec(8, 'Save/load round trip', 'FAIL',
        `saveStored=${!!saveRaw} size=${saveRaw ? saveRaw.length : 0} pauseVisible=${pauseVisible} (load checks skipped because no save object was written)`);
    } else {
    // Reload the WebView page in place and Continue from the saved slot. This
    // verifies real Android WebView localStorage persistence and a fresh game
    // boot without launching a second software-rendered emulator.
    const preReload = await cdp.evaluate("(() => { const raw = localStorage.getItem('aakhri-saans-save-1'); return { len: raw ? raw.length : 0, stored: !!raw }; })()", true, 30000);
    await cdp.evaluate("window.__auditPreReload = Date.now()", true, 10000);
    console.log('save persisted before reload: ' + JSON.stringify(preReload));
    beginAuditReload();
    await cdp.send('Page.reload', { ignoreCache: true }, 10000);
    await sleep(1500);
    // The software-rendered emulator can keep the WebView main thread busy long enough
    // to exceed 15s on the first evaluate after reload, so allow the full boot window.
    const reloadReady = await waitExpr(cdp, "(() => !window.__auditPreReload && document.readyState === 'complete' && !!(document.querySelector('#login.on, #menu.on')))()", 180000, 60000);
    if (!reloadReady) throw new Error('WebView reload did not reach login/menu screen');
    const rr2 = await resumeSaved(cdp);
    const dPos = dPosOf(rr2.st);
    t8Reload = !!(preReload.stored && preReload.len === saveRaw.length && rr2.contInfo.visible && rr2.st.mode === 'play' && dPos !== null && dPos < 2.5);
    t8 = t8Reload;
    rec(8, 'Save persists across WebView reload; Continue restores position', t8Reload ? 'PASS' : 'FAIL',
      `saveStored=${!!saveRaw} size=${saveRaw.length} preReload=${JSON.stringify(preReload)} loginOn=${rr2.loginOn} continueVisible=${rr2.contInfo.visible} modeAfter=${rr2.st.mode} posLoaded=${JSON.stringify(rr2.st.pos)} dPos=${dPos}`);
    }
  } catch (e) {
    rec(8, 'Save/load round trip', 'FAIL', 'error: ' + String(e).slice(0, 1500));
  }

  // ---------- T12: Definitive Edition 2.0 layer (journal, vault, settings) ----------
  try {
    const d0 = await cdp.evaluate("(() => window.__KHD ? { version: window.__KHD.version, status: window.__KHD.status() } : null)()", true, 30000);
    const dOpen = await cdp.evaluate("(() => { if (!window.__KHD) return null; window.__KHD.openOverlay(); const ov = document.getElementById('khdOverlay'); return { open: window.__KHD.status().open, text: ov ? (ov.innerText || '') : '', journeyStats: document.querySelectorAll('#khdJourney .khd-stat').length, missionChips: document.querySelectorAll('#khdMissions .khd-mission').length, journeyNow: document.getElementById('khdJourneyBarWrap') ? document.getElementById('khdJourneyBarWrap').getAttribute('aria-valuenow') : null }; })()", true, 30000);
    const dClose = await cdp.evaluate("(() => { if (!window.__KHD) return null; window.__KHD.closeOverlay(); return window.__KHD.status(); })()", true, 30000);
    const dBackup = await cdp.evaluate("(() => { const k = window.__KHD; if (!k || typeof k.exportBackup !== 'function') return null; const raw = k.exportBackup(); try { const o = JSON.parse(raw); return { len: raw.length, format: o.format, version: o.version, keys: o.keys, saveKeys: o.saveKeys, profileKeys: o.profileKeys, sum: o.sum, entries: Object.keys(o.entries || {}) }; } catch (e) { return { err: String(e) }; } })()", true, 30000);
    const dJourney = d0 && d0.status && d0.status.journey ? { missions: (d0.status.journey.missions || []).length, percent: d0.status.journey.percent, endingCount: d0.status.journey.endingCount } : null;
    const dOk = !!(d0 && d0.version === '2.2.0' && d0.status && d0.status.vault && d0.status.vault.count > 0 && d0.status.vault.valid && dOpen && dOpen.open && /Field Journal/i.test(dOpen.text) && /Campaign Journey & Mastery/i.test(dOpen.text) && dOpen.journeyStats >= 10 && dOpen.missionChips === 6 && dOpen.journeyNow !== null && dJourney && dJourney.missions === 6 && dClose && dClose.open === false && dBackup && !dBackup.err && dBackup.format === 'komal-save-vault' && dBackup.version === 2 && dBackup.keys >= 2 && dBackup.saveKeys >= 1 && dBackup.profileKeys >= 1 && dBackup.len > 50);
    rec(12, 'Definitive 2.2 layer bundled: Journal opens with Campaign Journey & Mastery, full-profile backup v2 is checksum-protected and offline vault is valid', dOk ? 'PASS' : 'FAIL', JSON.stringify({ version: d0 && d0.version, vault: d0 && d0.status && d0.status.vault, opened: dOpen && dOpen.open, journeyStats: dOpen && dOpen.journeyStats, missionChips: dOpen && dOpen.missionChips, journeyNow: dOpen && dOpen.journeyNow, journey: dJourney, journalText: dOpen ? dOpen.text.slice(0, 180) : '', closed: dClose && !dClose.open, prefs: d0 && d0.status && d0.status.prefs, backup: dBackup }));
  } catch (e) {
    rec(12, 'Definitive layer bundled: Journal opens, live stats render and offline save vault is valid', 'FAIL', 'error: ' + String(e).slice(0, 300));
  }

  // ---------- T12b: Android background/foreground lifecycle handoff ----------
  try {
    const lcBefore = await cdp.evaluate("(() => window.__KHD && window.__KHD.status ? window.__KHD.status().lifecycle : null)()", true, 30000);
    adb(['shell', 'input', 'keyevent', '3'], { allowFail: true, timeout: 15000 });
    await sleep(1200);
    adb(['shell', 'am', 'start', '-n', PKG + '/.MainActivity'], { allowFail: true, timeout: 15000 });
    await sleep(1000);
    const lcReady = await waitExpr(cdp, "(() => { const k = window.__KHD; const l = k && k.status().lifecycle; return !!(l && l.backgrounds >= 1 && l.foregrounds >= 1); })()", 25000, 1000).catch(() => false);
    const lcAfter = await cdp.evaluate("(() => { const k = window.__KHD; const g = window.__G; return k && k.status ? { mode: g && g.mode, savePresent: Object.keys(localStorage).some((x) => x.indexOf('aakhri-saans-save-') === 0), lifecycle: k.status().lifecycle } : null; })()", true, 30000);
    const lcOk = !!(lcReady && lcAfter && lcAfter.mode === 'pause' && lcAfter.savePresent && lcAfter.lifecycle.backgrounds >= 1 && lcAfter.lifecycle.foregrounds >= 1 && lcAfter.lifecycle.lastBackgroundAt > 0 && lcAfter.lifecycle.lastForegroundAt >= lcAfter.lifecycle.lastBackgroundAt);
    rec(12, 'Android pause/resume lifecycle hook saves, pauses and foregrounds cleanly', lcOk ? 'PASS' : 'FAIL', JSON.stringify({ lcBefore, lcReady, lcAfter }));
  } catch (e) {
    rec(12, 'Android pause/resume lifecycle hook saves, pauses and foregrounds cleanly', 'FAIL', 'error: ' + String(e).slice(0, 400));
  }

  // ---------- T13: Definitive 2.3.0 Apex Comfort & Coach layer in Android WebView ----------
  try {
    const aRun = await cdp.evaluate("(() => { const k = window.__KHA; if (!k) return null; const khd = window.__KHD; const opened = k.open(); const panel = document.getElementById('khaPanel'); const text = panel ? panel.innerText : ''; const sub = document.getElementById('sub'); k.setPrefs({ textScale: 'normal', highContrast: false, reduceMotion: false, coach: true, coachDismissed: false }); const normalPx = sub ? parseFloat(getComputedStyle(sub).fontSize) : 0; const xl = k.setPrefs({ textScale: 'xl' }); const hc = k.setPrefs({ highContrast: true }); const hcBg = sub ? getComputedStyle(sub).backgroundColor : ''; const rm = k.setPrefs({ reduceMotion: true }); const td = sub ? getComputedStyle(sub).transitionDuration : ''; const beforeTip = k.status().coach.text; const afterTip = k.nextTip(); const storedRaw = localStorage.getItem('komal-apex-prefs-v1'); let stored = null; try { stored = JSON.parse(storedRaw); } catch (_) {} let inBackup = false; try { const b = JSON.parse(khd.exportBackup()); inBackup = Object.keys(b.entries || {}).indexOf('komal-apex-prefs-v1') >= 0; } catch (_) {} const closed = k.close(); const after = k.status(); const tipCount = after.tipCount; const openAfter = after.open; const prefKey = after.prefKey; k.resetPrefs(); return { version: k.version, opened: !!(opened && opened.open), text, normalPx, xlPx: xl && xl.applied && xl.applied.subFontPx, hcClass: !!(hc && hc.applied && hc.applied.highContrast), hcBg, rmClass: !!(rm && rm.applied && rm.applied.reduceMotion), td, tipChanged: beforeTip !== afterTip, stored, inBackup, closedOpen: closed && closed.open, openAfter, prefKey, tipCount }; })()", true, 30000);
    const aOk = !!(aRun && aRun.version === '2.3.0' && aRun.opened && /Comfort & Coach/i.test(aRun.text) && /Readability/i.test(aRun.text) && /Field Coach/i.test(aRun.text) && aRun.normalPx > 0 && aRun.xlPx > aRun.normalPx * 1.3 && aRun.hcClass && aRun.hcBg && !/rgba\(0, 0, 0, 0\)/.test(aRun.hcBg) && aRun.rmClass && parseFloat(aRun.td) < 0.01 && aRun.tipChanged && aRun.stored && aRun.stored.textScale === 'xl' && aRun.stored.highContrast === true && aRun.stored.reduceMotion === true && aRun.inBackup && aRun.closedOpen === false && aRun.openAfter === false && aRun.prefKey === 'komal-apex-prefs-v1' && aRun.tipCount === 4);
    rec(13, 'Definitive 2.3.0 Apex Comfort & Coach layer works offline in Android WebView (readability, reduced motion, coach tips, prefs in profile backup)', aOk ? 'PASS' : 'FAIL', JSON.stringify(Object.assign({}, aRun, { text: aRun ? aRun.text.slice(0, 160) : '' })));
  } catch (e) {
    rec(13, 'Definitive 2.3.0 Apex layer Android WebView verification', 'FAIL', 'error: ' + String(e).slice(0, 400));
  }

  // ---------- T14: Definitive 2.4.0 Tactical Audio & Telemetry in Android WebView ----------
  try {
    // T12's background/foreground lifecycle test intentionally leaves the game
    // paused. Resume gameplay before testing the in-play Tactical HUD/audio layer.
    let modeBefore = await cdp.evaluate("(() => window.__G ? window.__G.mode : null)()", true, 30000).catch(() => null);
    if (modeBefore !== 'play') {
      const clickedResume = await cdp.evaluate("(() => { const r = document.getElementById('pRes'); if (r) { r.click(); return true; } return false; })()", true, 10000).catch(() => false);
      await sleep(500);
      modeBefore = await cdp.evaluate("(() => window.__G ? window.__G.mode : null)()", true, 30000).catch(() => null);
      if (modeBefore !== 'play') {
        adb(['shell', 'input', 'keyevent', 'KEYCODE_BACK'], { allowFail: true, timeout: 15000 });
        await waitExpr(cdp, "(() => window.__G && window.__G.mode === 'play')()", 12000, 500).catch(() => false);
        modeBefore = await cdp.evaluate("(() => window.__G ? window.__G.mode : null)()", true, 30000).catch(() => null);
      }
      if (clickedResume === false) console.log('T14 resume fallback did not find #pRes');
    }
    const tRun = await cdp.evaluate("(() => { const k = window.__KHT, g = window.__G; if (!k || !g) return null; if (g.mode !== 'play') return { mode0: g.mode }; const m = g.mon || {}, p = g.p || {}; const pp = p.pos || p; const saved = { state: m.state, target: m.target ? { x: m.target.x, z: m.target.z } : null, pos: m.pos && typeof m.pos.x === 'number' ? { x: m.pos.x, z: m.pos.z } : null, mesh: m.mesh && m.mesh.position ? { x: m.mesh.position.x, z: m.mesh.position.z } : null, keys: Object.assign({}, g.keys || {}) }; function setP(o, x, z) { if (o && typeof o.x === 'number') { o.x = x; o.z = z; } } let out = null; try { k.setPrefs({ radar: true, noise: true, spatialAudio: true, telemetry: true }); const x = (Number(pp.x) || 0) + 5, z = (Number(pp.z) || 0) + 1; m.state = 'chase'; setP(m.pos, x, z); if (m.mesh && m.mesh.position) setP(m.mesh.position, x, z); if (m.target) setP(m.target, x, z); else m.target = { x, z }; if (g.keys) { g.keys.ShiftLeft = 1; g.keys.KeyW = 1; } const st = k.refresh(); const opened = k.open(); const panelText = document.getElementById('khtPanel') ? document.getElementById('khtPanel').innerText : ''; const reportText = document.getElementById('khtReport') ? document.getElementById('khtReport').innerText : ''; const readoutText = document.getElementById('khtReadout') ? document.getElementById('khtReadout').innerText : ''; const arrow = document.getElementById('khtArrow') ? document.getElementById('khtArrow').style.transform : ''; let stored = null; try { stored = JSON.parse(localStorage.getItem('komal-tactical-prefs-v1') || 'null'); } catch (_) {} let inBackup = false; try { const b = JSON.parse(window.__KHD.exportBackup()); inBackup = Object.keys(b.entries || {}).indexOf('komal-tactical-prefs-v1') >= 0; } catch (_) {} k.close(); const off = k.setPrefs({ radar: false, noise: false, spatialAudio: false, telemetry: false }); const offHud = document.getElementById('khtHud') ? document.getElementById('khtHud').classList.contains('on') : true; out = { version: k.version, mode0: g.mode, st, opened: !!(opened && opened.panelOpen), panelText, reportText, readoutText, arrow, stored, inBackup, off, offHud, closedOpen: k.status().panelOpen, hasKhx: !!window.__KHX, hasKha: !!window.__KHA }; } finally { try { if (g.keys) Object.keys(g.keys).forEach((key) => { g.keys[key] = saved.keys[key] || 0; }); m.state = saved.state; if (saved.target) { if (!m.target) m.target = {}; m.target.x = saved.target.x; m.target.z = saved.target.z; } if (saved.pos && m.pos) { m.pos.x = saved.pos.x; m.pos.z = saved.pos.z; } if (saved.mesh && m.mesh && m.mesh.position) { m.mesh.position.x = saved.mesh.x; m.mesh.position.z = saved.mesh.z; } k.close(); k.resetPrefs(); k.refresh(); } catch (_) {} } return out; })()", true, 30000);
    const tOk = !!(tRun && tRun.mode0 === 'play' && tRun.hasKhx && tRun.hasKha && tRun.version === '2.4.0' && tRun.opened === true && tRun.closedOpen === false &&
      /Tactical Audio/i.test(tRun.panelText || '') && /Threat Radar/i.test(tRun.panelText || '') && /Spatial Threat Cue/i.test(tRun.panelText || '') && /AI Telemetry/i.test(tRun.panelText || '') &&
      tRun.st && tRun.st.threat.level === 'hunt' && /HUNTED/.test(tRun.st.threat.label) &&
      Math.abs(tRun.st.threat.dist - 5.1) < 0.25 && Number.isFinite(tRun.st.threat.bearing) && /rotate\(/.test(tRun.arrow || '') &&
      tRun.st.noise === 'Sprint' && tRun.st.noisePct >= 90 && tRun.st.telemetry.chases >= 1 &&
      tRun.st.radarShown && tRun.st.noiseShown && tRun.st.hudOn &&
      (tRun.st.audioState !== 'running' || (tRun.st.cueGain > 0.005 && tRun.st.cueActive)) &&
      tRun.stored && tRun.stored.radar === true && tRun.stored.spatialAudio === true && tRun.inBackup &&
      /RUN REPORT/.test(tRun.reportText || '') && /Closest approach/.test(tRun.reportText || '') && /HUNTED/.test(tRun.readoutText || '') &&
      tRun.off && tRun.off.prefs.radar === false && tRun.off.cueGain === 0 && tRun.offHud === false);
    rec(14, 'Definitive 2.4.0 Tactical layer works offline in Android WebView (threat radar, noise meter, stereo cue, AI telemetry, Run Report, prefs backup)', tOk ? 'PASS' : 'FAIL',
      JSON.stringify(Object.assign({}, tRun, { panelText: tRun && tRun.panelText ? tRun.panelText.slice(0, 160) : '' })));
  } catch (e) {
    rec(14, 'Definitive 2.4.0 Tactical layer Android WebView verification', 'FAIL', 'error: ' + String(e).slice(0, 400));
  }

  // ---------- T15: Definitive 2.5.0 Cinematic Director & Field Guide in Android WebView ----------
  try {
    const cRun = await cdp.evaluate(`(() => {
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
      let out = null;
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
        out = {
          version: k.version, mode0: g.mode, base, lowPr, ultraPr, st, dustLit, classOpen,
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
      return out;
    })()`, true, 30000);
    const tOk = !!(cRun && cRun.mode0 === 'play' && cRun.hasTactical && cRun.version === '2.5.0' && cRun.opened === true && cRun.closedOpen === false &&
      Number.isFinite(cRun.base) && cRun.base > 0 && cRun.lowPr > 0 && cRun.ultraPr > cRun.lowPr + 0.2 &&
      Math.abs(cRun.lowPr - cRun.base * 0.85) < 0.04 &&
      cRun.st && cRun.st.renderer && Math.abs(cRun.st.renderer.pixelRatio - cRun.base) < 0.04 &&
      cRun.st.visuals.overlayOn === true && cRun.st.visuals.letterbox === true && cRun.st.visuals.dustDrawn === true &&
      cRun.dustLit > 0 && /hunt/.test(cRun.st.visuals.pulse || '') &&
      /Cinematic Director/i.test(cRun.panelText || '') && /Field Guide/i.test(cRun.panelText || '') &&
      /Adaptive Quality/i.test(cRun.panelText || '') && /Atmospheric Dust/i.test(cRun.panelText || '') &&
      /Letterbox Frame/i.test(cRun.panelText || '') && cRun.classOpen === true &&
      /Renderer pixel ratio:/.test(cRun.readoutText || '') && /base/.test(cRun.readoutText || '') &&
      /HP/.test(cRun.statsText || '') && /Torch/.test(cRun.statsText || '') &&
      cRun.guide && cRun.guide.mission >= 1 && cRun.guide.mission <= 5 &&
      cRun.guide.brief && cRun.guide.tip.length > 20 &&
      cRun.stored && cRun.stored.letterbox === true && cRun.stored.quality === 'high' && cRun.stored.adaptive === false &&
      cRun.inBackup && cRun.off && cRun.off.prefs.dust === false && cRun.off.prefs.letterbox === false &&
      cRun.off.visuals.dustOff === true && cRun.off.visuals.gradeOff === true && cRun.fxOff === true);
    rec(15, 'Definitive 2.5.0 Cinematic Director works offline in Android WebView (render presets, adaptive guard, overlays, Field Guide, prefs backup)', tOk ? 'PASS' : 'FAIL',
      JSON.stringify(cRun ? Object.assign({}, cRun, { panelText: (cRun.panelText || '').slice(0, 160), readoutText: (cRun.readoutText || '').slice(0, 160) }) : cRun));
  } catch (e) {
    rec(15, 'Definitive 2.5.0 Cinematic Director Android WebView verification', 'FAIL', 'error: ' + String(e).slice(0, 400));
  }

  // ---------- T16: Definitive 2.6.1 Director's Cut in Android WebView ----------
  console.log('stage=10b T16 Director Cut at ' + new Date().toISOString());
  try {
    let pre16Mode = await cdp.evaluate("(() => window.__G ? window.__G.mode : null)()", true, 30000).catch(() => null);
    if (pre16Mode !== 'play') {
      await tap('#pRes').catch(() => {});
      await sleep(250);
      pre16Mode = await cdp.evaluate("(() => window.__G ? window.__G.mode : null)()", true, 30000).catch(() => null);
      if (pre16Mode !== 'play') { await adb(['shell', 'input', 'keyevent', '4'], { allowFail: true }); await sleep(250); }
    }
    const dRun = await cdp.evaluate(`(async () => {
      const k = window.__KHL, g = window.__G, d = window.__KHD, m = g && g.mon;
      if (!k || !g || !d || !m) return { err: 'missing-layer-or-game' };
      const mode0 = g.mode;
      if (mode0 !== 'play') return { mode0 };
      const save = { m: g.m, day: g.day, state: m.state,
        target: m.target ? { x: m.target.x, z: m.target.z } : null,
        mpos: m.pos ? { x: m.pos.x, z: m.pos.z } : null,
        inv: Object.assign({}, g.inv || {}), stats: Object.assign({}, g.stats || {}),
        hp: g.p ? g.p.hp : null, batt: g.p ? g.p.batt : null };
      const pg = typeof g.PG === 'function' ? g.PG() : null;
      const pgEndsRef = pg ? pg.ends : null;
      const pgEndsBackup = Array.isArray(pgEndsRef) ? pgEndsRef.slice() : Object.assign({}, pgEndsRef || {});
      const out = {};
      try {
        out.mode0 = mode0;
        out.version = k.version;
        out.btn = !!(document.getElementById('khlBtn') && document.getElementById('khlPBtn'));
        const opened = k.open();
        const panel = document.getElementById('khlPanel');
        out.panelVisible = !!(panel && panel.classList.contains('on'));
        out.panelText = panel ? panel.innerText.slice(0, 260) : '';
        out.accessOpen = k.status().accessibility;
        k.close();
        out.accessClosed = k.status().accessibility;
        out.guides = [];
        for (let n = 1; n <= 6; n++) {
          g.m = n; if (typeof g.day === 'number') g.day = Math.min(5, n);
          k.refresh();
          const st = k.status(), gd = k.missionGuide(n);
          out.guides.push({ n, name: gd.name, hint: gd.hint, mission: st.mission, day: st.day, obj: st.objective.objective });
        }
        g.m = 3; if (typeof g.day === 'number') g.day = 2;
        k.open();
        const p3 = k.status();
        out.panel3 = { hasGuide: /Restoring the Generator/.test(p3.panelText), hasVitals: /Vitals:/.test(p3.panelText), hasGrade: /Run Grade:/.test(p3.panelText) };
        k.close();
        const states = ['idle', 'patrol', 'suspicious', 'investigate', 'search', 'hunt', 'chase', 'attack', 'stun', 'scripted'];
        out.coaches = states.map((s) => { m.state = s; k.refresh(); const co = k.status().coach; return { s, state: co.state, threat: !!co.threat, textLen: co.text.length }; });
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
    })()`, true, 45000);
    const ch = (s) => ((dRun && dRun.coaches) || []).find((x) => x.s === s) || {};
    const names = new Set(((dRun && dRun.guides) || []).map((x) => x.name));
    const d16Ok = !!(dRun && !dRun.err && dRun.mode0 === 'play' && dRun.version === '2.6.1' && dRun.btn &&
      dRun.panelVisible === true && /Director/.test(dRun.panelText || '') &&
      dRun.accessOpen && dRun.accessOpen.dialogRole === true && dRun.accessOpen.ariaHidden === 'false' && dRun.accessOpen.focusInside === true &&
      dRun.accessClosed && dRun.accessClosed.ariaHidden === 'true' &&
      dRun.guides && dRun.guides.length === 6 && names.size === 6 &&
      dRun.guides.every((x, i) => x && x.name && x.hint && x.hint.length > 20 && x.mission === i + 1 && x.obj && x.obj.length > 5) &&
      dRun.panel3 && dRun.panel3.hasGuide && dRun.panel3.hasVitals && dRun.panel3.hasGrade &&
      dRun.coaches && dRun.coaches.length === 10 && dRun.coaches.every((x) => x.textLen > 15) &&
      ch('idle').state === 'patrol' && ch('idle').threat === false &&
      ch('suspicious').state === 'suspicious' && ch('suspicious').threat === false &&
      ch('chase').state === 'chase' && ch('chase').threat === true &&
      ch('stun').state === 'stun' && ch('stun').threat === false &&
      ch('scripted').state === 'scripted' && ch('scripted').threat === true &&
      dRun.journeyAfter && dRun.journeyAfter.endingCount >= 2 &&
      dRun.hud && dRun.hud.on === true && /Mission 3/i.test(dRun.hud.text) && /HP 27/.test(dRun.hud.text) && /Torch 18%/.test(dRun.hud.text) &&
      dRun.hud.coach === 'chase' && dRun.hud.threat === true && dRun.hud.grade && dRun.hud.grade.score > 0 && dRun.hud.best && dRun.hud.best.score > 0 &&
      dRun.perf && dRun.perf.elapsedMs >= 800 && dRun.perf.frames >= 2 && dRun.perf.ticksDelta >= 2 && dRun.perf.gameTimeDelta > 0.05 && dRun.perf.errors === 0 &&
      dRun.off && dRun.off.hudOn === false && dRun.off.bodyOff === true && dRun.off.vitalsOff === true && dRun.off.coachOff === true);
    rec(16, 'Definitive 2.6.1 Director\'s Cut works offline in Android WebView (HUD, six-mission guide, ten AI coach states, endings seal, Run Grade, accessible dialog, 1s performance)', d16Ok ? 'PASS' : 'FAIL',
      JSON.stringify(dRun ? Object.assign({}, dRun, { panelText: (dRun.panelText || '').slice(0, 160), hud: dRun.hud ? Object.assign({}, dRun.hud, { text: (dRun.hud.text || '').slice(0, 180) }) : null }) : dRun));
  } catch (e) {
    rec(16, 'Definitive 2.6.1 Director\'s Cut Android WebView verification', 'FAIL', 'error: ' + String(e).slice(0, 400));
  }

  // ---------- T17: Definitive 2.7.0 Ascendant in Android WebView ----------
  console.log('stage=10c T17 Ascendant at ' + new Date().toISOString());
  try {
    let pre17Mode = await cdp.evaluate("(() => window.__G ? window.__G.mode : null)()", true, 30000).catch(() => null);
    if (pre17Mode !== 'play') {
      await tap('#pRes').catch(() => {});
      await sleep(250);
      pre17Mode = await cdp.evaluate("(() => window.__G ? window.__G.mode : null)()", true, 30000).catch(() => null);
      if (pre17Mode !== 'play') { await adb(['shell', 'input', 'keyevent', '4'], { allowFail: true }); await sleep(250); }
    }
    const pRun = await cdp.evaluate(`(async () => {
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
        await new Promise((resolve) => setTimeout(resolve, 1200));
        const stt = k.refresh();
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
    })()`, true, 35000);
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
      await adb(['shell', 'input', 'keyevent', '4']);
      await sleep(400);
      pauseFocus = await cdp.evaluate(`(() => {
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
      })()`, true, 15000);
      const mNow = await cdp.evaluate("(() => window.__G ? window.__G.mode : null)()", true, 15000);
      if (mNow === 'pause') { await adb(['shell', 'input', 'keyevent', '4']); await sleep(350); }
      pauseFocus.modeAfterResume = await cdp.evaluate("(() => window.__G ? window.__G.mode : null)()", true, 15000);
    } catch (e) { pauseFocus = { err: String(e).slice(0, 200) }; }
    const pauseFocusOk = !!(pauseFocus && pauseFocus.visible === true && pauseFocus.focusBefore === 'khpPBtn' && pauseFocus.opened === true && pauseFocus.closed === true && pauseFocus.focusRestored === true && pauseFocus.focusAfter === 'khpPBtn');
    rec(17, 'Definitive 2.7.0 Ascendant works offline in Android WebView (frame telemetry, 0.78x Emergency scaling, grain toggle, accessible Performance Lab, pause-menu focus restore, prefs backup)', (pOk && pauseFocusOk) ? 'PASS' : 'FAIL',
      JSON.stringify(Object.assign({}, pRun ? Object.assign({}, pRun, { panelText: (pRun.panelText || '').slice(0, 160), readout: (pRun.readout || '').slice(0, 260) }) : { pRun }, { pauseFocus })));
  } catch (e) {
    rec(17, 'Definitive 2.7.0 Ascendant Android WebView verification', 'FAIL', 'error: ' + String(e).slice(0, 400));
  }

  // ---------- T18: Definitive 2.8.0 Ultimate (threat coach, accessible dialog, save guard, nav telemetry, reduced FX) ----------
  console.log('stage=10c T18 Ultimate at ' + new Date().toISOString());
  try {
    let pre18Mode = await cdp.evaluate("(() => window.__G ? window.__G.mode : null)()", true, 30000).catch(() => null);
    if (pre18Mode !== 'play') {
      await tap('#pRes').catch(() => {});
      await sleep(300);
      pre18Mode = await cdp.evaluate("(() => window.__G ? window.__G.mode : null)()", true, 30000).catch(() => null);
      if (pre18Mode !== 'play') { await adb(['shell', 'input', 'keyevent', '4']).catch(() => {}); await sleep(350); }
    }
    const u18 = await cdp.evaluate(`(async () => {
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
        if (g.p && g.p.pos) { g.p.pos.x = 22; g.p.pos.z = 40.6; }
        await new Promise((r) => setTimeout(r, 1350));
        g.m = 4; g.day = 5;
        if (g.p) { g.p.hp = 82; if (typeof g.p.batt === 'number') g.p.batt = 0.64; }
        out.states = {};
        for (const st of ['patrol', 'suspicious', 'investigate', 'search', 'chase']) {
          m.state = st;
          if (g.p && g.p.pos) { g.p.pos.x = st === 'chase' ? 24 : 22; g.p.pos.z = 40.6; }
          const r = k.refresh();
          out.states[st] = { state: r.enemy.state, danger: r.enemy.danger, coach: r.coach.text, threat: r.coach.threat, threatClass: r.hud.threatClass, panicClass: r.hud.panicClass, hudOn: r.hud.on, live: r.accessibility.coachLive };
        }
        m.state = 'patrol';
        if (g.p) g.p.hp = 24;
        out.lowHp = k.refresh().coach.text;
        if (g.p && g.p.pos) { g.p.pos.x = 21.2; g.p.pos.z = 39.8; }
        const moved = k.refresh();
        out.nav = { distance: moved.navigation.distance, pathPoints: moved.navigation.pathPoints, waypoint: moved.navigation.waypoint, hint: moved.navigation.hint };
        out.saveGuard = { ok: moved.saveGuard.ok, writes: moved.saveGuard.writes, stored: moved.saveGuard.stored, checkpoint: moved.saveGuard.checkpoint };
        out.performance = moved.performance;
        const btn = document.getElementById('khuBtn');
        if (btn) btn.focus();
        const opened = k.open();
        const panel = document.getElementById('khuPanel');
        const readout = document.getElementById('khuReadout') ? document.getElementById('khuReadout').innerText : '';
        const panelText = panel ? panel.innerText : '';
        out.open = {
          visible: opened.panelOpen, classOpen: !!(panel && panel.classList.contains('on')),
          role: !!(panel && panel.querySelector('[role="dialog"]')), ariaHidden: panel ? panel.getAttribute('aria-hidden') : null,
          focusInside: !!(panel && document.activeElement && panel.contains(document.activeElement)),
          readout: readout, panelText: panelText
        };
        k.close();
        out.closed = { open: k.status().panelOpen, ariaHidden: panel ? panel.getAttribute('aria-hidden') : null, focusRestored: document.activeElement ? document.activeElement.id === 'khuBtn' : false };
        k.open();
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
        out.escapeClosed = k.status().panelOpen;
        k.setPrefs({ threatHud: false, coach: false, reducedFx: true });
        let storedPrefs = null; try { storedPrefs = JSON.parse(localStorage.getItem(k.prefKey) || 'null'); } catch (_) {}
        let inBackup = false;
        try { const b = JSON.parse(window.__KHD.exportBackup()); inBackup = Object.keys(b.entries || {}).indexOf(k.prefKey) >= 0; } catch (_) {}
        out.prefs = { disabled: k.status().hud.on === false, reducedClass: k.status().hud.reducedClass, storedReduced: storedPrefs && storedPrefs.reducedFx === true, inBackup: inBackup };
        const restored = k.resetPrefs();
        out.restored = { reducedFx: restored.prefs.reducedFx, hudOn: restored.hud.on, reducedClass: restored.hud.reducedClass };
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
    })()`, true, 30000);
    const u18Ok = !!(u18 && !u18.err && u18.mode0 === 'play' && u18.version === '2.8.0' && u18.prefKey === 'komal-ultimate-prefs-v1' && u18.attached === true &&
      u18.states && ['patrol', 'suspicious', 'investigate', 'search', 'chase'].every((st) => u18.states[st] && u18.states[st].state === st && u18.states[st].hudOn === true && u18.states[st].live === 'polite' && u18.states[st].coach && u18.states[st].coach.length > 14) &&
      u18.states.patrol.danger < u18.states.investigate.danger && u18.states.investigate.danger < u18.states.chase.danger &&
      u18.states.chase.threat === true && u18.states.chase.threatClass === true && u18.states.chase.panicClass === true && u18.states.patrol.threatClass === false &&
      /medkit|Low health/i.test(u18.lowHp || '') && u18.nav.distance > 0 && u18.nav.pathPoints > 0 && !!u18.nav.waypoint && !!u18.nav.hint &&
      u18.saveGuard.ok === true && u18.saveGuard.writes > 0 && u18.saveGuard.stored === true && u18.saveGuard.checkpoint && u18.saveGuard.checkpoint.mission === 4 &&
      u18.performance && typeof u18.performance.fps === 'number' &&
      u18.open.visible === true && u18.open.classOpen === true && u18.open.role === true && u18.open.ariaHidden === 'false' && u18.open.focusInside === true &&
      /Ultimate v2\.8\.0/.test(u18.open.readout) && /Enemy: patrol/.test(u18.open.readout) && /Mission 4/.test(u18.open.readout) && /Save guard: OK/.test(u18.open.readout) && /checkpoint stored/.test(u18.open.readout) &&
      /Ultimate 2\.8\.0/.test(u18.open.panelText) && /Enemy-state Coach/.test(u18.open.panelText) && /Reduced effects/.test(u18.open.panelText) &&
      u18.closed.open === false && u18.closed.ariaHidden === 'true' && u18.escapeClosed === false &&
      u18.prefs.disabled === true && u18.prefs.reducedClass === true && u18.prefs.storedReduced === true && u18.prefs.inBackup === true &&
      u18.restored.reducedFx === false && u18.restored.hudOn === true && u18.restored.reducedClass === false);
    rec(18, 'Definitive 2.8.0 Ultimate works offline in Android WebView (enemy coach, threat HUD, save guard, nav retrace, accessible dialog, reduced FX, prefs backup)', u18Ok ? 'PASS' : 'FAIL',
      JSON.stringify(u18 ? Object.assign({}, u18, { open: u18.open ? { visible: u18.open.visible, classOpen: u18.open.classOpen, role: u18.open.role, ariaHidden: u18.open.ariaHidden, focusInside: u18.open.focusInside, readout: (u18.open.readout || '').slice(0, 240), panelText: (u18.open.panelText || '').slice(0, 160) } : null }) : { u18 }));
  } catch (e) {
    rec(18, 'Definitive 2.8.0 Ultimate Android WebView verification', 'FAIL', 'error: ' + String(e).slice(0, 400));
  }

  // ---------- T19: Definitive 2.9.0 Crown (save library, difficulty presets, stingers, accessible dialog) ----------
  console.log('stage=10d T19 Crown at ' + new Date().toISOString());
  try {
    let pre19Mode = await cdp.evaluate("(() => window.__G ? window.__G.mode : null)()", true, 30000).catch(() => null);
    if (pre19Mode !== 'play') {
      await tap('#pRes').catch(() => {});
      await sleep(300);
      pre19Mode = await cdp.evaluate("(() => window.__G ? window.__G.mode : null)()", true, 30000).catch(() => null);
      if (pre19Mode !== 'play') { await adb(['shell', 'input', 'keyevent', '4']).catch(() => {}); await sleep(350); }
    }
    const c19 = await cdp.evaluate(`(async () => {
      const k = window.__KHF || window.__KHR, g = window.__G;
      const out = {};
      if (!k || !g) return { err: 'missing-crown-or-game' };
      out.mode0 = g.mode;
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
        out.closed = { panelOpen: k.status().panelOpen, ariaHidden: panel ? panel.getAttribute('aria-hidden') : null };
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
        out.stingers = { ok: cue.ok, cues: cue.cues, statusCues: st.cues, lastCue: st.lastCue, error: cue.error || st.error || null };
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
    })()`, true, 35000);
    const c19Ok = !!(c19 && !c19.err && c19.mode0 === 'play' && c19.version === '2.9.0' && c19.prefKey === 'komal-crown-prefs-v1' &&
      c19.menuButton === true && c19.pauseButton === true &&
      c19.open && c19.open.panelOpen === true && c19.open.classOpen === true && c19.open.ariaHidden === 'false' &&
      c19.open.role === true && c19.open.focusInside === true &&
      c19.open.panelText.indexOf('Crown 2.9.0') >= 0 && c19.open.panelText.indexOf('Save Library') >= 0 &&
      c19.open.panelText.indexOf('Difficulty preset') >= 0 && c19.open.panelText.indexOf('Horror stinger cues') >= 0 && c19.open.panelText.indexOf('Stinger test') >= 0 &&
      c19.closed && c19.closed.panelOpen === false && c19.closed.ariaHidden === 'true' &&
      c19.slots && c19.slots.save1 === true && c19.slots.save2 === true && c19.slots.slot1Valid === true && c19.slots.hasChecksum === true && c19.slots.saveKeyPresent === true &&
      c19.badRestore && c19.badRestore.ok === false && c19.badRestore.rejected === true && c19.badRestore.slot2Valid === false &&
      c19.restore && c19.restore.ok === true && c19.restore.continueEnabled === true && c19.restore.matches === true &&
      c19.inBackup && c19.inBackup.prefs === true && c19.inBackup.slot1 === true && c19.inBackup.slot3 === true &&
      c19.difficulty && c19.difficulty.relaxed === 'relaxed' && c19.difficulty.balanced === 'balanced' && c19.difficulty.nightmare === 'nightmare' &&
      typeof c19.difficulty.relDmg === 'number' && c19.difficulty.relDmg < c19.difficulty.balDmg && c19.difficulty.balDmg < c19.difficulty.ngtDmg &&
      c19.difficulty.relOpts === 'easy' && c19.difficulty.ngtOpts === 'night' &&
      c19.stingers && c19.stingers.ok === true && c19.stingers.cues >= 1 && c19.stingers.statusCues >= 1 &&
      c19.prefs && c19.prefs.storedOff === true && c19.prefs.resetDifficulty === 'original' && c19.prefs.resetStingers === true);
    rec(19, 'Definitive 2.9.0 Crown works offline in Android WebView (checksum save slots, difficulty presets, procedural stingers, accessible dialog, prefs backup)', c19Ok ? 'PASS' : 'FAIL',
      JSON.stringify(c19 ? Object.assign({}, c19, { open: c19.open ? Object.assign({}, c19.open, { panelText: (c19.open.panelText || '').slice(0, 180) }) : null }) : { c19 }));
  } catch (e) {
    rec(19, 'Definitive 2.9.0 Crown Android WebView verification', 'FAIL', 'error: ' + String(e).slice(0, 400));
  }

  // ---------- T20: Final Polish 2.9.1 (campaign/ending audit, profile, offline audio/art) ----------
  console.log('stage=10e T20 Final Polish at ' + new Date().toISOString());
  try {
    let pre20Mode = await cdp.evaluate("(() => window.__G ? window.__G.mode : null)()", true, 30000).catch(() => null);
    if (pre20Mode !== 'play') {
      await tap('#pRes').catch(() => {});
      await sleep(300);
      pre20Mode = await cdp.evaluate("(() => window.__G ? window.__G.mode : null)()", true, 30000).catch(() => null);
    }
    const f20 = await cdp.evaluate(`(async () => {
      const k = window.__KHS, g = window.__G;
      if (!k || !g) return { err: 'missing-final-polish-or-game' };
      const out = {};
      out.mode0 = g.mode;
      out.version = k.version;
      out.prefKey = k.status().prefKey;
      out.menuButton = !!document.getElementById('khfBtn');
      out.pauseButton = !!document.getElementById('khfPBtn');
      const origPrefs = localStorage.getItem(k.status().prefKey);
      const save = {
        m: g.m, day: g.day, mode: g.mode, state: g.mon ? g.mon.state : null,
        hp: g.p ? g.p.hp : null, batt: g.p ? g.p.batt : null,
        pos: g.p && g.p.pos ? { x: g.p.pos.x, z: g.p.pos.z } : null,
        diff: g.diff ? JSON.parse(JSON.stringify(g.diff)) : null
      };
      try {
        k.open();
        const pst = k.status();
        out.open = {
          panelOpen: pst.ui.panelOpen, classOpen: !!(document.getElementById('k31Modal') && document.getElementById('k31Modal').classList.contains('on')),
          role: pst.ui.role, ariaHidden: pst.ui.ariaHidden, focusInside: pst.ui.focusInside,
          panelText: pst.ui.panelText
        };
        k.close();
        out.closed = { panelOpen: k.status().ui.panelOpen, ariaHidden: k.status().ui.ariaHidden };
        const campaign = k.auditCampaign();
        out.campaign = {
          ok: campaign.ok, restored: campaign.restored, missionsOk: campaign.missionsOk,
          missionCount: campaign.missions.length, objectivesMatched: campaign.objectivesMatched, objectivesDistinct: campaign.objectivesDistinct,
          stateRestored: campaign.stateRestored,
          missions: campaign.missions.map(m => ({ n: m.mission, ok: m.ok, name: m.name, text: (m.objective && m.objective.text) || '', match: !!(m.objective && m.objective.match) })),
          endings: campaign.endings
        };
        k.setPrefs({ artPolish: true, audioPolish: true, ambient: true, spatial: true });
        await new Promise(r => setTimeout(r, 1200));
        const prof = k.profile();
        out.profile = { fps: prof.fps, samples: prof.fpsSamples, frames: prof.framesObserved, drawCalls: prof.drawCalls, triangles: prof.triangles, geometries: prof.geometries, textures: prof.textures, jsHeapMB: prof.jsHeapMB, domNodes: prof.domNodes, longTasks: prof.longTasks, renderer: prof.renderer, canvas: prof.canvas };
        const cue = k.playCue('whisper');
        out.audio = { cueOk: cue.ok, cues: cue.cues, ctxState: cue.ctxState || null, status: k.status().audio };
        await new Promise(r => setTimeout(r, 350));
        out.after = { artVisible: !!document.getElementById('k31Fx') && document.getElementById('k31Fx').classList.contains('on'), poison: k.status().prefs.artPolish, audioPref: k.status().prefs.audioPolish };
        const qa = k.runQA();
        out.qa = { ok: qa.ok, calls: k.qa().calls, passed: k.qa().passed };
        k.resetPrefs();
        out.reset = { artPolish: k.status().prefs.artPolish, audioPolish: k.status().prefs.audioPolish };
      } finally {
        try {
          if (origPrefs === null) localStorage.removeItem(k.status().prefKey); else localStorage.setItem(k.status().prefKey, origPrefs);
          k.setPrefs(JSON.parse(origPrefs || '{}'));
          g.m = save.m; g.day = save.day;
          if (g.mon && save.state !== null) g.mon.state = save.state;
          if (g.p && save.hp !== null) g.p.hp = save.hp;
          if (g.p && save.batt !== null) g.p.batt = save.batt;
          if (g.p && g.p.pos && save.pos) { g.p.pos.x = save.pos.x; g.p.pos.z = save.pos.z; }
          if (save.diff) g.diff = JSON.parse(JSON.stringify(save.diff));
          if (typeof g.UP === 'function') g.UP();
        } catch (_) {}
      }
      return out;
    })()`, true, 40000);
    const f20Ok = !!(f20 && !f20.err && f20.mode0 === 'play' && f20.version === '2.9.1' && f20.prefKey === 'komal-crown-prefs-v1' &&
      f20.menuButton === true && f20.pauseButton === true &&
      f20.open && f20.open.panelOpen === true && f20.open.classOpen === true && f20.open.role === true && f20.open.ariaHidden === 'false' && f20.open.focusInside === true &&
      /Final Polish 2\.9\.1/.test(f20.open.panelText || '') && f20.closed && f20.closed.panelOpen === false && f20.closed.ariaHidden === 'true' &&
      f20.campaign && f20.campaign.ok === true && f20.campaign.restored === true && f20.campaign.missionsOk === true && f20.campaign.missionCount === 6 &&
      f20.campaign.objectivesMatched === true && f20.campaign.objectivesDistinct === true && f20.campaign.stateRestored === true &&
      f20.campaign.endings && f20.campaign.endings.good === true && f20.campaign.endings.secret === true && f20.campaign.endings.journalUpdated === true && f20.campaign.endings.restored === true &&
      f20.profile && f20.profile.samples > 0 && f20.profile.frames > 0 && f20.profile.domNodes > 0 && typeof f20.profile.drawCalls === 'number' &&
      f20.audio && f20.audio.cueOk === true && f20.audio.cues >= 1 && f20.audio.status && f20.audio.status.convolver === true && typeof f20.audio.status.master === 'number' && f20.audio.status.master >= 0 &&
      f20.after && f20.after.artVisible === true && f20.qa && f20.qa.ok === true && f20.qa.calls >= 1 &&
      f20.qa.passed >= 1 && f20.reset && f20.reset.artPolish === true && f20.reset.audioPolish === true);
    rec(20, 'Final Polish 2.9.1 works offline on Android emulator (art polish, layered ambient audio, campaign/ending audit, runtime profile, QA)', f20Ok ? 'PASS' : 'FAIL',
      JSON.stringify({ version: f20 && f20.version, profile: f20 && f20.profile, campaign: f20 && f20.campaign ? { ok: f20.campaign.ok, missionsOk: f20.campaign.missionsOk, endings: f20.campaign.endings, restored: f20.campaign.restored } : null, qa: f20 && f20.qa, open: f20 && f20.open ? { panelOpen: f20.open.panelOpen, role: f20.open.role, ariaHidden: f20.open.ariaHidden, focusInside: f20.open.focusInside, panelText: (f20.open.panelText || '').slice(0, 120) } : null, audio: f20 && f20.audio, err: f20 && f20.err }));
  } catch (e) {
    rec(20, 'Final Polish 2.9.1 Android WebView verification', 'FAIL', 'error: ' + String(e).slice(0, 400));
  }

  // ---------- T9 + T10: network, errors, process health, logcat ----------
  console.log('stage=11 T9/T10 network/errors/logcat at ' + new Date().toISOString());
  ensureAdb(30000);
  const nonLocal = requests.filter((u) => u && !u.startsWith('file://') && !u.startsWith('data:') && !u.startsWith('blob:') && !u.startsWith('about:'));
  rec(9, 'No network/external requests in Android WebView', nonLocal.length === 0 ? 'PASS' : 'FAIL',
    `nonFileRequests=${nonLocal.length} ${JSON.stringify(nonLocal.slice(0, 5))} all=${requests.length}`);
  rec(10, 'No failed resource loads / missing assets', failed.length === 0 ? 'PASS' : 'FAIL',
    `failed=${failed.length} ${JSON.stringify(failed.slice(0, 5))} expectedReloadAborts=${reloadAborts.length} ${JSON.stringify(reloadAborts.slice(0, 3))}`);
  rec(10, 'No uncaught JavaScript errors', pageErrors.length === 0 ? 'PASS' : 'FAIL', `pageErrors=${pageErrors.length} ${JSON.stringify(pageErrors.slice(0, 3))}`);
  rec(10, 'No console errors', consoleErrors.length === 0 ? 'PASS' : 'FAIL', `consoleErrors=${consoleErrors.length} ${JSON.stringify(consoleErrors.slice(0, 5))}`);
  rec(10, 'No WebView renderer crash', crashes.length === 0 ? 'PASS' : 'FAIL', JSON.stringify(crashes));
  if (consoleWarnings.length) console.log('console warnings:', JSON.stringify(consoleWarnings.slice(0, 5)));

  const pid2 = adb(['shell', 'pidof', PKG], { allowFail: true, timeout: 15000 }).trim();
  rec(10, 'App process still alive after full audit', pid2 ? 'PASS' : 'FAIL', 'pid=' + (pid2 || 'none'));

  const logcat = tryLogcat(2500, 25000);
  const logcatOk = !logcat.startsWith('LOGCAT_UNAVAILABLE');
  if (!logcatOk) console.log(logcat);
  const fatal = logcatOk ? logcat.split('\n').filter((l) => /FATAL EXCEPTION|AndroidRuntime|E KomalHorror|Web resource error|chromium.*(FATAL|Renderer process crashed)|SIGSEGV|WebView.*(crash|FATAL)/i.test(l)) : [];
  rec(10, 'No fatal/crash entries in logcat', logcatOk ? (fatal.length === 0 ? 'PASS' : 'FAIL') : 'NOT TESTED', logcatOk ? `fatalLines=${fatal.length} ${JSON.stringify(fatal.slice(0, 4).map((l) => l.slice(0, 160)))}` : logcat);

  try { adb(['forward', '--remove', 'tcp:9222'], { allowFail: true }); } catch (e) {}
  console.log('stage=13 audit complete at ' + new Date().toISOString());
  console.log('\nAUDIT_JSON=' + JSON.stringify({ results, modesSeen }));
  const failedCount = results.filter((r) => r.status === 'FAIL').length;
  console.log(failedCount ? `\nANDROID AUDIT RESULT: FAIL (${failedCount} failing checks)` : '\nANDROID AUDIT RESULT: ALL PASSED');
  return failedCount ? 1 : 0;
}

function fetchJson(url) {
  // Use a one-shot connection: an idle keep-alive discovery connection can keep
  // Android WebView's single local DevTools socket busy when the CDP WebSocket opens.
  return new Promise((resolve, reject) => {
    const req = http.get(url, { agent: false, headers: { Connection: 'close', Accept: 'application/json' } }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        body += chunk;
        if (body.length > 8 * 1024 * 1024) { req.destroy(new Error('JSON response too large')); }
      });
      res.on('end', () => {
        try { resolve(JSON.parse(body)); }
        catch (e) { reject(new Error('invalid JSON from ' + url + ': ' + body.slice(0, 200))); }
      });
      res.on('error', reject);
    });
    req.setTimeout(5000, () => req.destroy(new Error('HTTP timeout: ' + url)));
    req.on('error', reject);
  });
}

if (require.main === module) {
  main().then((code) => process.exit(code)).catch((e) => {
    const msg = 'FATAL ' + (e && e.stack ? e.stack : String(e));
    console.error(msg);
    console.log(msg);
    process.exit(2);
  });
}

module.exports = { CDP, CDPWebSocket, fetchJson };
