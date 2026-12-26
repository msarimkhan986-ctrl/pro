# KOMAL HORROR 5.6 — PHASE 27 FINAL VERIFICATION REPORT (9/10 TARGET)

Date: 2026-12-26
Build: Definitive Edition 2.7.0 — "Ascendant"
Repository branch: `appjet`
Verified source commit: `6b1e8aac3a8fdeb884857529deda455b3088adb8`

## What was completed in this phase

- Added the additive **2.7.0 Ascendant** layer (`upgrade/komal-ascendant.js`, injected by `tools/apply-komal-ascendant.py`) without replacing the original game or touching the original backup.
- Performance Lab features: adaptive resolution governor, 0.68x Emergency performance scaling, quality levels, film-grain toggle, reversible offline preferences, accessible modal dialog, pause-menu focus restoration, and profile-backup persistence.
- Extended `tools/audit-browser.cjs` and `tools/audit-android.cjs` with bounded checks for 2.7.0.
- Hardened Android audit reload handling: audit-initiated `Page.reload` requests can be distinguished as expected in-flight document aborts without hiding real missing-resource failures.

## Browser verification

- Command: `node tools/audit-browser.cjs Komal-5.6.html`
- Result at revision 15: **ALL PASSED — 30 PASS / 0 FAIL**
- Covers offline loading, Game ID, New Game, 3D rendering, controls, audio/voice, save/reload/Continue, and layers 2.2–2.7.

## Android verification (real Android emulator CI)

- GitHub Actions run: **51951134374** — **SUCCESS**
  - `build-apk`: SUCCESS
  - `emulator-audit`: SUCCESS
- Android report `ANDROID_EMULATOR_AUDIT.txt` from the release was inspected; **27 PASS entries / 0 FAIL** in the final report summary.
- Key PASS evidence:
  - **T17 2.7.0 Ascendant in Android WebView: PASS** — version `2.7.0`, prefs key `komal-ascendant-prefs-v1`, base resolution scale back to 1.00 after reversible test, Emergency mode scale 0.68 / level 2 / buffer 155×246, film grain off + class off, settings restored, prefs included in backup, pause-menu focus restored (`focusRestored: true`), telemetry readout populated.
  - **T16 2.6.1 Director's Cut: PASS**
  - **T15 2.6.0 Cinematic: PASS**
  - **T14 Tactical 2.4.0: PASS**
  - **T13 Apex 2.3.0: PASS**
  - **T12 Definitive 2.2: PASS**
  - **T9 Offline/network:** `nonFileRequests=0`
  - **T10 Failed resource loads / missing assets:** `failed=0`
  - **T10 JavaScript page errors:** `pageErrors=0`
  - **T10 Console errors:** `consoleErrors=0`
  - **T10 WebView renderer crash:** none
  - **T10 App process alive after audit:** `pid=3429`
  - **T10 Fatal/crash logcat entries:** `fatalLines=0`
  - Gameplay, audio, save/Continue, touch controls, hardware Back, pause/resume lifecycle and offline vault checks were also recorded PASS in the final report.

## Final APK artifact

- File: `Komal-Horror-5.6-debug.apk`
- Release: `komal-horror-5.6-apk`
- Direct download:
  `https://github.com/msarimkhan986-ctrl/pro/releases/download/komal-horror-5.6-apk/Komal-Horror-5.6-debug.apk`
- Size: **3,709,146 bytes**
- SHA-256: **9fcae35914ffec241db684d4dc818abba5b69de3f87b98e60bf31aa486d5d505**
- Release asset updated: 2026-12-26T13:06:01Z

## Honest rating

**9/10** for the verified browser + Android emulator build on the tested workflows.

This is not claimed as 9.5/10 AAA perfection. Remaining limits are:

- Emulator test only; no physical Android device was available.
- Full campaign, all AI states across every ending, and long-session manual QA are not exhaustively human-played.
- No real-device FPS/memory/battery profiling.
- Debug/self-signed APK; production Play Store release signing requires a private keystore.
- 2.7.0 improves performance controls and stability; it does not replace art/audio assets with AAA studio assets.

## Install (Android)

1. Open the direct APK link on the Android device and allow "Install unknown apps" for the browser/file manager if prompted.
2. Install `Komal-Horror-5.6-debug.apk`.
3. Launch **KOMAL HORROR 5.6**; the game runs offline with no INTERNET permission.
