# KOMAL HORROR 5.6 — PHASE 25 FINAL REPORT

**Definitive Edition 2.6.0 — Director's Cut**
Date: 2026-12-25 (UTC)

---

## 1. What changed in this pass

Added a new rollback-safe offline layer above Definitive 2.5.0:

- `upgrade/komal-directors.js` — Definitive Edition 2.6.0 "Director's Cut" (public API `window.__KHL`, prefs key `komal-directors-prefs-v1`).
  - Live **Objective & Vitals HUD**: mission/day objective, HP, torch battery, med/bat/fuse/key counts.
  - **Six-mission Field Brief** with context-aware guidance and safe hints.
  - **AI Coach**: plain-language next action for the live enemy state (dormant/patrol/search/suspicious/investigate/alert/chase/attack/stun and finale states).
  - **Session Run Grade** with best-grade memory.
  - Optional layer-aware panel controls; prefs included in the checksum-protected profile-backup allowlist.
- `tools/apply-komal-directors.py` — reproducible injector that embeds the layer into `Komal-5.6.html` and the Android asset; strip/re-apply safe.
- `Komal-5.6.html` and `android-app/app/src/main/assets/Komal-5.6.html` — both updated identically (+537 lines each).
- `tools/audit-browser.cjs` — added T16 Director's Cut browser coverage; fixed a case-sensitive HUD assertion (`Mission 3` renders uppercase via CSS, so the audit now uses `/Mission 3/i`).
- `.github/workflows/build-android-apk.yml` — `GAME_SHA256` updated to the new working game hash so CI verifies the APK embeds the exact game.
- No existing game files were replaced; the original backup remains untouched.

---

## 2. Verification evidence

### Browser audit — **ALL PASSED (T4–T16)**
- Check: `node --check upgrade/komal-directors.js && node --check tools/audit-browser.cjs && node tools/audit-browser.cjs`
- Result: **PASS** (`AUDIT RESULT: PASS`, T4–T16).
- Covers Game ID, New Game offline, 3D render/input, audio/voice probes, save/Continue, overlay/launcher, Apex 2.3.0, Tactical 2.4.0, Cinematic 2.5.0 and new Director's Cut 2.6.0.
- Observed offline/error counters: no network requests, no page errors, no console errors, no failed resource loads.

### Android CI + emulator audit — **SUCCESS**
- Run: `51821491299` on commit `3e528ea96ac7b03ffc356519cbc616efbf6fb843`
- URL: `https://github.com/msarimkhan986-ctrl/pro/actions/runs/51821491299`
- `build-apk`: **success**, completed 2026-12-25T17:26:34Z.
- `emulator-audit`: **success**, completed 2026-12-25T17:31:18Z.
- Build job verified original backup untouched, APK asset matches patched source, APK offline-safe with no `INTERNET` permission, signed, and embeds the exact game.
- Emulator audit report (`ANDROID_EMULATOR_AUDIT.txt`, 23,888 bytes, SHA-256 `df73c1895d92e8ba8ad81faf9b0d1e5d5396b4280c1b035716bf01501ac95dd8`): **25 PASS / 0 FAIL**, `ANDROID AUDIT RESULT: ALL PASSED`.
  - Android API 34 (x86_64); install and cold launch passed.
  - Game ID, New Game offline, hardware Back pause/resume, 3D non-black render (85.2% lit pixels), WASD movement, touch camera drag, save/Continue, AudioContext/SFX/voice probes and lifecycle hook passed.
  - No network/external requests (21 requests, 0 non-file), 0 failed loads, 0 page errors, 0 console errors, 0 WebView renderer crashes, 0 fatal logcat entries.
  - **Coverage limit:** this emulator script exercises the existing 2.5.0 and earlier layers on Android; the new 2.6.0 Director's Cut panel is verified in the browser audit, while the APK is verified by checksum to bundle the exact 2.6.0 game file.

### File integrity — **VERIFIED**
- Working game `Komal-5.6.html` == `android-app/app/src/main/assets/Komal-5.6.html`.
- Size: **3,654,757 bytes**.
- SHA-256: `ed77dcdb1c7a9ebe6df1a38b8f363af41aa33300ff77c4e9a216ab1160e93a7d`.
- Original backup `backups/komal-horror-5.6-source/Komal-5.6.html`: **3,469,427 bytes**, SHA-256 `3017b12e07364ec165a27526224970b17fe70cf789ea9c196f9a6cdd01d634de` (unchanged).
- Release APK: **3,680,526 bytes**, SHA-256 `12d276276e2f34edf4c6a8642640727c3122a9921822bc58ef1fab6d1b3a38cd` (downloaded and hash-verified from release asset).

### Final APK download
`https://github.com/msarimkhan986-ctrl/pro/releases/download/komal-horror-5.6-apk/Komal-Horror-5.6-debug.apk`

Install: download on Android, allow install from this source/browser, open APK. This is a self-signed debug build. If installation conflicts with an older debug copy, export any in-game profile backup first, uninstall the old copy, then install this APK (uninstalling clears app-local data).

---

## 3. Honest ratings (current verified build)

| Category | Rating | Basis |
|---|---|---|
| Graphics | **8.1 / 10** | Quality presets, adaptive guard, dust/grade/pulse/letterbox and 3D rendering verified; art is still procedural, not AAA fidelity. |
| Gameplay | **8.9 / 10** | Game ID, New Game, controls, save/Continue, Journey, backup, telemetry, Field Guide, live Objective/Vitals HUD, Field Brief, AI Coach and Run Grade verified; full campaign not manually played end-to-end. |
| Horror atmosphere | **8.6 / 10** | Adaptive fog/vignette/grain, danger pulse, letterbox, adaptive score and stereo threat cue verified, plus live context-aware coaching; human pacing not tested. |
| Enemy AI | **7.8 / 10** | AI state machine, fairness guard, telemetry and context-aware coach verified; every state not individually played. |
| Sound | **8.6 / 10** | Offline WebAudio, SFX/ambient/voice probes and spatial cue pass; actual-device mix not auditioned. |
| Controls | **8.4 / 10** | WASD, touch look, hardware Back, gamepad settings and readability modes verified; emulator only, no physical phone. |
| Performance | **7.4 / 10** | Lightweight overlays and adaptive quality verified; no sustained physical-device profile. |
| Stability | **9.2 / 10** | Browser audit ALL PASSED and Android CI + emulator audit SUCCESS; zero reported errors/crashes/failed loads; short-duration runs only. |
| **Overall** | **8.8 / 10 (provisional)** | Verified offline horror build with useful live guidance and a clean Android build. **Not 9.5 yet:** the remaining items below are required for a truthful 9.5. |

---

## 4. Remaining work for a truthful 9.5/10
1. Physical-device testing on one mid-range and one low-end Android phone.
2. Manual full-campaign playthrough: all missions/stages, puzzles, keys/switches, checkpoints, failure/restart and every ending.
3. Exercise every enemy AI state and verify navigation/fairness in real play.
4. Add Director's Cut 2.6.0 coverage to the Android emulator audit and run it on-device.
5. Real-device FPS, startup, memory and battery profiling.
6. Audition/polish the final audio mix and raise art/texture/model fidelity.
7. For Play Store distribution, provide the author's private keystore for a release-signed build.
