# KOMAL HORROR 5.6 — PHASE 25 FINAL REPORT

> Superseded by `PHASE26_FINAL_REPORT.md` — Definitive Edition 2.6.1 (CI run 51831643162).

**Definitive Edition 2.6.0 — Director's Cut**
Date: 2026-12-25 (UTC)

---

## 1. What changed in this pass

Added a new rollback-safe offline layer above Definitive 2.5.0 plus Android stability fixes:

- `upgrade/komal-directors.js` — Definitive Edition 2.6.0 "Director's Cut" (public API `window.__KHL`, prefs key `komal-directors-prefs-v1`).
  - Live **Objective & Vitals HUD**: mission/day objective, HP, torch battery, med/bat/fuse/key counts.
  - **Six-mission Field Brief** with context-aware guidance and safe hints.
  - **AI Coach**: plain-language next action for the live enemy state (dormant/patrol/search/suspicious/investigate/alert/chase/attack/stun and finale states).
  - **Session Run Grade** with best-grade memory.
  - Optional layer-aware panel controls; prefs included in the checksum-protected profile-backup allowlist.
- `tools/apply-komal-directors.py` — reproducible injector that embeds the layer into `Komal-5.6.html` and the Android asset; strip/re-apply safe.
- `Komal-5.6.html` and `android-app/app/src/main/assets/Komal-5.6.html` — both updated identically (+537 lines each).
- `tools/audit-browser.cjs` — added T16 Director's Cut browser coverage; fixed a case-sensitive HUD assertion (`Mission 3` renders uppercase via CSS, so the audit now uses `/Mission 3/i`).
- `tools/audit-android.cjs` — added T16 Director's Cut Android coverage and fixed the audit result to emit `out.mode0 = mode0` (the check required `mode0 === 'play'`; all functional checks were already passing).
- `android-app/app/src/main/java/com/komalhorror/game/MainActivity.java` — added `WebViewClient.onRenderProcessGone` recovery: removes/destroys the dead WebView, calls `recreate()` with an internal recovery extra, and reloads the bundled game fresh. Game ID, saves and options stay in localStorage. This prevents a low-memory WebView renderer crash from killing the whole app.
- `.github/workflows/build-android-apk.yml` — updated `GAME_SHA256` for the 2.6.0 game; added one clean retry of the on-Android audit only when a transient CDP socket close / WebView renderer crash (`code=1006`) occurs.
- No existing game files were replaced; the original backup remains untouched.

---

## 2. Verification evidence

### Browser audit — **ALL PASSED (T4–T16)**
- Check: `node --check upgrade/komal-directors.js && node --check tools/audit-browser.cjs && node tools/audit-browser.cjs`
- Result: **PASS** (`AUDIT RESULT: PASS`, T4–T16).
- Covers Game ID, New Game offline, 3D render/input, audio/voice probes, save/Continue, overlay/launcher, Apex 2.3.0, Tactical 2.4.0, Cinematic 2.5.0 and Director's Cut 2.6.0.
- Observed offline/error counters: no network requests, no page errors, no console errors, no failed resource loads.

### Android CI + emulator audit — **SUCCESS**
- Run: `51827555307` on commit `90df692457d178a5f112ba59c78ec9b43e3ab95e`
- URL: `https://github.com/msarimkhan986-ctrl/pro/actions/runs/51827555307`
- `build-apk`: **success**.
- `emulator-audit`: **success**.
- Build job verified original backup untouched, APK asset matches patched source, APK offline-safe with no `INTERNET` permission, signed, and embeds the exact game.
- Emulator audit report (`ANDROID_EMULATOR_AUDIT.txt`, 32,663 bytes, SHA-256 `5ad6131fedf08724d1374dd8cb08a13439d047458f795bac3707a1e81dadb05f`): **26 PASS / 0 FAIL**, `ANDROID AUDIT RESULT: ALL PASSED`.
  - Android API 34 (x86_64); install and cold launch passed.
  - Game ID, New Game offline, hardware Back pause/resume, 3D non-black render (85.2% lit pixels), WASD movement, touch camera drag, save/Continue, AudioContext/SFX/voice probes and lifecycle hook passed.
  - Director's Cut 2.6.0 T16 passed on Android: six-mission brief, all ten AI coach states, endings seal (`Good`, `Secret`), live HUD with HP 27 / Torch 18%, Run Grade 77 (B) and best 100 (S), switches off cleanly, and performance window observed 1358 ms / 5 rAF frames / 10 logic ticks / 0.417 s game time / 0 errors.
  - No network/external requests (21 requests, 0 non-file), 0 failed loads, 0 page errors, 0 console errors, 0 WebView renderer crashes, 0 fatal logcat entries, app process still alive after the full audit (`pid=3548`).
  - Renderer recovery path in `MainActivity` was present in the tested APK, but an actual forced renderer kill was not separately injected; the audit confirms stable normal operation with no renderer crash.
  - **Coverage limit:** the audit is automated on an API 34 emulator, not a manual end-to-end campaign playthrough or a physical phone.

### File integrity — **VERIFIED**
- Working game `Komal-5.6.html` == `android-app/app/src/main/assets/Komal-5.6.html`.
- Size: **3,654,757 bytes**.
- SHA-256: `ed77dcdb1c7a9ebe6df1a38b8f363af41aa33300ff77c4e9a216ab1160e93a7d`.
- Original backup `backups/komal-horror-5.6-source/Komal-5.6.html`: **3,469,427 bytes**, SHA-256 `3017b12e07364ec165a27526224970b17fe70cf789ea9c196f9a6cdd01d634de` (unchanged).
- Release APK: **3,681,414 bytes**, SHA-256 `57585afab7dc4ad4dcf195e845fb11db0259faaaa4c46155a6641b8e586204f6` (latest release asset for run 51827555307).

### Final APK download
`https://github.com/msarimkhan986-ctrl/pro/releases/download/komal-horror-5.6-apk/Komal-Horror-5.6-debug.apk`

Install: download on Android, allow install from this source/browser, open APK. This is a self-signed debug build. If installation conflicts with an older debug copy, export any in-game profile backup first, uninstall the old copy, then install this APK (uninstalling clears app-local data).

---

## 3. Honest ratings (current verified build)

| Category | Rating | Basis |
|---|---|---|
| Graphics | **8.1 / 10** | Quality presets, adaptive guard, dust/grade/pulse/letterbox and 3D rendering verified; art is still procedural, not AAA fidelity. |
| Gameplay | **8.9 / 10** | Game ID, New Game, controls, save/Continue, Journey, backup, telemetry, Field Guide, live Objective/Vitals HUD, Field Brief, AI Coach and Run Grade verified on browser and Android emulator; full campaign not manually played end-to-end. |
| Horror atmosphere | **8.6 / 10** | Adaptive fog/vignette/grain, danger pulse, letterbox, adaptive score and stereo threat cue verified, plus live context-aware coaching; human pacing not tested. |
| Enemy AI | **7.8 / 10** | AI state machine, fairness guard, telemetry and context-aware coach verified; every state not individually played in real time. |
| Sound | **8.6 / 10** | Offline WebAudio, SFX/ambient/voice probes and spatial cue pass; actual-device mix not auditioned. |
| Controls | **8.4 / 10** | WASD, touch look, hardware Back, gamepad settings and readability modes verified; emulator only, no physical phone. |
| Performance | **7.4 / 10** | Lightweight overlays and adaptive quality verified; emulator is software-rendered and no sustained physical-device profile exists. |
| Stability | **9.4 / 10** | Browser audit ALL PASSED and Android CI + emulator audit SUCCESS with 26 PASS / 0 FAIL; zero reported errors/crashes/failed loads; renderer-crash recovery added; short-duration runs only. |
| **Overall** | **8.9 / 10 (provisional)** | Verified offline horror build with live guidance and a clean Android build. **Not 9.5 yet:** the remaining items below are required for a truthful 9.5. |

---

## 4. Remaining work for a truthful 9.5/10
1. Physical-device testing on one mid-range and one low-end Android phone.
2. Manual full-campaign playthrough: all missions/stages, puzzles, keys/switches, checkpoints, failure/restart and every ending.
3. Exercise every enemy AI state and verify navigation/fairness in real play.
4. Real-device FPS, startup, memory and battery profiling.
5. Audition/polish the final audio mix and raise art/texture/model fidelity.
6. For Play Store distribution, provide the author's private keystore for a release-signed build.
