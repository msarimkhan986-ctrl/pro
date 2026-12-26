# KOMAL HORROR 5.6 — PHASE 31 FINAL VERIFICATION REPORT (2.9.1 "FINAL POLISH")

Date: 2026-12-26
Build: Definitive Edition 2.9.1 — "Final Polish" (additive layer on 2.9.0 "Crown")
Repository branch: `appjet`
Verified CI commit: `5bd2194a82b9d0f5fda98985e3f6a2b5c254416a`
Verified game source SHA-256: `15e52ed5a805e782f2037cfbf11ec88f8fbe61235ce22cafac1e2e2767776a7b`

## What was completed in this phase

- Added the additive **2.9.1 Final Polish** layer (`upgrade/komal-crown-3.1.js`, injected by `tools/apply-komal-crown-3.1.py`) above 2.9.0 Crown, without rewriting the original game or touching the original backup.
- 2.9.1 features:
  - **Procedural art polish**: film grade, vignette and focus dust (offline, no external assets or network).
  - **Layered ambient score**: offline reverb, wind and dread drone built on the existing game AudioContext.
  - **Ambient cue engine**: whisper, knock and metal cues with stereo panning around the player.
  - **Campaign/ending verification helpers**: six-mission snapshot with guide text and ending-seal audit, exposed through the QA/Performance dialog and `window.__KHS`.
  - **Observed runtime profile** (FPS, draw calls, triangles, geometries, textures, JS heap, DOM nodes, long tasks, renderer, canvas) plus an in-app accessible QA/Performance dialog.
- Added bounded browser coverage **T21** and Android emulator coverage **T20** for the 2.9.1 layer, including offline operation, campaign snapshot, endings, profile, audio cue and QA API.
- Added **private release signing support** without storing secrets in the repository:
  - `android-app/app/build.gradle` reads optional `signing.properties` or `KOMAL_RELEASE_STORE_FILE`, `KOMAL_RELEASE_STORE_PASSWORD`, `KOMAL_RELEASE_KEY_ALIAS`, `KOMAL_RELEASE_KEY_PASSWORD`.
  - The GitHub Actions workflow decodes an optional private keystore only on the runner, builds the release APK when configured, cleans ephemeral signing material, and otherwise falls back to the installable self-signed debug APK.
  - Required GitHub repository secrets for a private-signed release APK (names only; no values stored here): `KOMAL_RELEASE_KEYSTORE_BASE64`, `KOMAL_RELEASE_KEYSTORE_PASSWORD`, `KOMAL_RELEASE_KEY_ALIAS`, `KOMAL_RELEASE_KEY_PASSWORD`.
- Pinned the Android CI workflow to the 2.9.1 game hash and added game/upgrade path triggers; corrected the workflow comment typo.

## Browser verification

- Command: `node tools/audit-browser.cjs`
- Result: **AUDIT RESULT: ALL PASSED — 0 failing checks**, including **T20 Crown 2.9.0** and **T21 Final Polish 2.9.1**.
- T21 verified: version `2.9.1`, menu/pause launchers, accessible dialog focus/close, six-mission snapshot, ending audit (`good` + `secret` journey updated), audio polish running with cue + convolver + pan support, profile output, QA API call passed, and prefs reset.
- Offline/error checks: `nonFileRequests=0`, failed resources `0`, page errors `0`, console errors `0`, renderer crash none.
- Browser engine was headless software WebGL (SwiftShader); its low FPS/profile numbers are **not** real-device performance evidence.

## Native source review and dependency security

- Native source review (`run_tests`, preset `project`): PASSED — source patch whitespace/conflict check clean; no native compilation or deployment is performed by that preset. Linux-sandbox compilation is not claimed; actual Android build was performed in GitHub Actions CI below.
- Dependency security scan (`run_tests`, preset `security`, OSV-Scanner 2.7.0): **PASS** — 213 Maven packages checked, 0 findings, 0 high/critical, 0 unmatched; report generated at scan time. This covers known advisories for resolved dependencies and does not prove source/runtime/OS security.

## Android verification (real Android emulator CI)

- GitHub Actions run: **51982276902** — **SUCCESS**
  - `build-apk`: SUCCESS (17:25:27–17:27:04 UTC)
  - `emulator-audit`: SUCCESS (17:27:10–17:32:07 UTC)
- Release report `ANDROID_EMULATOR_AUDIT.txt` downloaded and checked: **30 PASS / 0 FAIL** (file size 48,073 bytes, SHA-256 `56699be711958f9de7785061823ac889efd0d7013f91e2fc8acc33916a56e186`).
- Device: Android API 34 (x86_64) emulator; WebView loaded the game offline from the installed fresh APK.
- `ANDROID_EMULATOR_PREFLIGHT.txt` confirms APK hash `ed83925284a4176281d868264a56c5178873c0f52c237cfe6c161b54de43cc0a`.

### Key Android PASS evidence

- **T4 Game ID:** random ID created and persisted; main menu opens.
- **T5 New Game:** offline transition `intro -> play`; HUD active.
- **T6 Gameplay:** hardware Back pause/resume, live game loop, non-black 3D render, WASD movement and touch camera drag.
- **T7 Audio:** AudioContext running offline; SFX, voice engine and ambient/gameplay audio produce audible signal.
- **T8 Save/Continue:** save persists across WebView reload; Continue restores position.
- **T9 Offline/network:** no network/external requests in Android WebView.
- **T10 Stability/assets:** no failed resource loads, no uncaught JS errors, no console errors, no WebView renderer crash, app process alive, no fatal/crash logcat entries.
- **T20 Final Polish 2.9.1:** works offline on Android emulator — version `2.9.1`, profile collected, six-mission campaign audit scored, endings audit (`good` + `secret` journey updated), accessible dialog focus/aria state, audio cue engine ready with convolver and pan support, QA call passed.
- Existing layers **T12 Definitive 2.2, T13 Apex, T14 Tactical, T15 Cinematic, T16 Director's Cut, T17 Ascendant, T18 Ultimate, T19 Crown** also recorded PASS in the same emulator run.

## Final APK artifact

- File: `Komal-Horror-5.6-debug.apk`
- Release: `komal-horror-5.6-apk`
- Direct download:
  `https://github.com/msarimkhan986-ctrl/pro/releases/download/komal-horror-5.6-apk/Komal-Horror-5.6-debug.apk`
- Size: **3,809,778 bytes**
- SHA-256: **ed83925284a4176281d868264a56c5178873c0f52c237cfe6c161b54de43cc0a** (downloaded and re-hashed locally; matches preflight and release digest)
- Embedded `assets/Komal-5.6.html` SHA-256: **15e52ed5a805e782f2037cfbf11ec88f8fbe61235ce22cafac1e2e2767776a7b** (working source and Android asset are byte-identical)
- Release asset updated: 2026-12-26T17:26:57Z
- Signing status: **debug/self-signed** because the optional private keystore secrets were not configured. The workflow is ready to build a private-signed release APK once those GitHub secrets are added.

## Preserved originals and source

- Original uploaded backup remains unchanged: `backups/komal-horror-5.6-source/Komal-5.6.html`
  - SHA-256 `3017b12e07364ec165a27526224970b17fe70cf789ea9c196f9a6cdd01d634de`
- Working and Android-embedded game are identical:
  - SHA-256 `15e52ed5a805e782f2037cfbf11ec88f8fbe61235ce22cafac1e2e2767776a7b`

## Honest rating

**9/10** verified for the browser + Android emulator build on tested workflows.

The requested **9.5/10** is **not** claimed because the available evidence still does not justify it. Remaining limits:

- **Physical Android device testing: NOT TESTED.** Runtime verification is on an Android API 34 x86_64 emulator only; no phone or device farm is available in this environment.
- **Exhaustive manual full-campaign/endings QA: NOT TESTED as human play.** Automated snapshots verify six mission guides, restore/transition helpers and the two ending seals, but do not replace a human complete playthrough of every puzzle, enemy state and ending.
- **Real-device performance profiling: NOT TESTED.** Profile values came from software/emulator renderers (browser SwiftShader and emulator GL translator), not a physical phone; no sustained FPS/memory/battery benchmark was run.
- **Private release signing: NOT CONFIGURED.** A debug/self-signed APK is delivered; private-signed release requires the author's keystore secrets listed above.
- **Art/audio polish:** 2.9.1 adds procedural polish and layered audio offline, but assets remain based on the original game rather than AAA studio replacements.

To reach an honest 9.5, the next external steps are: add the private keystore GitHub secrets, install and test the APK on a physical Android phone, run a manual full-campaign/endings/enemy-AI pass on that phone, and record real-device performance/battery measurements.

## Install (Android)

1. Open the direct APK link on the Android device and allow "Install unknown apps" for the browser/file manager if prompted.
2. Install `Komal-Horror-5.6-debug.apk`.
3. Launch **KOMAL HORROR 5.6**; the game runs offline with zero declared permissions and no INTERNET permission.
