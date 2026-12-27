# KOMAL HORROR 5.6 — PHASE 31 FINAL VERIFICATION REPORT (2.9.1 "FINAL POLISH")

Date: 2026-12-26; fresh APK rebuild verified 2026-12-27
Build: Definitive Edition 2.9.1 — "Final Polish" (additive layer on 2.9.0 "Crown") · Android app 5.6.3 (`versionCode 4`)
Repository branch: `appjet`
Verified game CI commit: `9a56adf0b4d695dab2ce9669778e8da76da31664`; fresh APK rebuild commit: `03f32aeebe11a3f2c8f79acf123b9ffac675ff75`
Verified game source SHA-256: `b12b230fccef106568a6036d286e1302adf5eada82194deee81f0e53ce1edfaf`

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
- Pinned the Android CI workflow to the 2.9.1 game hash and added game/upgrade path triggers; corrected the workflow comment typo. Re-pinned the hash after the final hardening fixes to `b12b230fccef106568a6036d286e1302adf5eada82194deee81f0e53ce1edfaf`.
- **Follow-up hardening completed in this pass**:
  - Removed a dead duplicate mission-check block in `upgrade/komal-crown-3.1.js` that shadowed the intended objective checks.
  - Fixed an inverted boolean in the mission-brief keyword matcher and aligned the keyword table to the current mission guide hints, so each mission receives a matching fallback brief.
  - Strengthened `auditCampaign` to require all six missions to have distinct, matched objectives, exact full-state restoration, and ending restore/journal updates; `runQA` now requires observed live frames and DOM nodes.
  - Tightened browser T21 and Android T20 to assert objective match/distinctness and state restoration; browser T18 now polls up to 10s for real telemetry samples under slow software rendering without weakening assertions.

## Browser verification

- Command: `node tools/audit-browser.cjs`
- Result: **AUDIT RESULT: ALL PASSED — 0 failing checks** (revision 36), including **T20 Crown 2.9.0** and **T21 Final Polish 2.9.1**.
- T21 verified after hardening: version `2.9.1`, menu/pause launchers, accessible dialog focus/close, six-mission snapshot with all six objectives matched and distinct, ending audit (`good` + `secret` journey updated), exact full-state restoration, audio polish running with cue + convolver + pan support, profile output, QA API call passed with observed live frames and DOM nodes, and prefs reset.
- T18 verified real frame telemetry was observed (`frames` and `samples` both nonzero) after polling under SwiftShader.
- Offline/error checks: `nonFileRequests=0`, failed resources `0`, page errors `0`, console errors `0`, renderer crash none.
- Browser engine was headless software WebGL (SwiftShader); its low FPS/profile numbers are **not** real-device performance evidence.

## Native source review and dependency security

- Native source review (`run_tests`, preset `project`): PASSED — source patch whitespace/conflict check clean; no native compilation or deployment is performed by that preset. Linux-sandbox compilation is not claimed; actual Android build was performed in GitHub Actions CI below.
- Dependency security scan (`run_tests`, preset `security`, OSV-Scanner 2.7.0): **PASS** — 213 Maven packages checked, 0 findings, 0 high/critical, 0 unmatched; report generated at scan time. This covers known advisories for resolved dependencies and does not prove source/runtime/OS security.

## Android verification (real Android emulator CI)

- GitHub Actions run: **52117455427** — **SUCCESS** (fresh APK rebuild, 2026-12-27 13:43–13:51 UTC)
  - `build-apk`: SUCCESS
  - `emulator-audit`: SUCCESS
- Release report `ANDROID_EMULATOR_AUDIT.txt` downloaded and checked: **30 PASS / 0 FAIL — ALL PASSED** (file size 48,043 bytes, SHA-256 `332100aae8a626fd2be476403b05691e6d5750546455a6017cddddca1a0b0a31`).
- Device: Android API 34 (x86_64) emulator; WebView loaded the game offline from the installed fresh APK.
- `ANDROID_EMULATOR_PREFLIGHT.txt` confirms APK hash `36e32478aa31d8d1a36956529a8af86062d686e98ebd70789248a9a939af11c0`.

### Key Android PASS evidence

- **T4 Game ID:** random ID created and persisted; main menu opens.
- **T5 New Game:** offline transition `intro -> play`; HUD active.
- **T6 Gameplay:** hardware Back pause/resume, live game loop, non-black 3D render, WASD movement and touch camera drag.
- **T7 Audio:** AudioContext running offline; SFX, voice engine and ambient/gameplay audio produce audible signal.
- **T8 Save/Continue:** save persists across WebView reload; Continue restores position.
- **T9 Offline/network:** no network/external requests in Android WebView.
- **T10 Stability/assets:** no failed resource loads, no uncaught JS errors, no console errors, no WebView renderer crash, app process alive, no fatal/crash logcat entries.
- **T20 Final Polish 2.9.1:** works offline on Android emulator — version `2.9.1`, profile collected, six-mission campaign audit scored with matched/distinct objectives and full restore, endings audit (`good` + `secret` journey updated), accessible dialog focus/aria state, audio cue engine ready with convolver and pan support, QA call passed.
- Existing layers **T12 Definitive 2.2, T13 Apex, T14 Tactical, T15 Cinematic, T16 Director's Cut, T17 Ascendant, T18 Ultimate, T19 Crown** also recorded PASS in the same emulator run.

## Final APK artifact

- File: `Komal-Horror-5.6-debug.apk`
- Release: `komal-horror-5.6-apk`
- Direct download:
  `https://github.com/msarimkhan986-ctrl/pro/releases/download/komal-horror-5.6-apk/Komal-Horror-5.6-debug.apk`
- Android app version: **5.6.3** (`versionCode 4`)
- Size: **3,810,138 bytes**
- SHA-256: **36e32478aa31d8d1a36956529a8af86062d686e98ebd70789248a9a939af11c0** (downloaded and re-hashed locally; matches preflight and release digest)
- Embedded `assets/Komal-5.6.html` SHA-256: **b12b230fccef106568a6036d286e1302adf5eada82194deee81f0e53ce1edfaf** (working source and Android asset are byte-identical)
- Verified download: 2026-12-27T13:52Z from the GitHub release asset
- Signing status: **debug/self-signed** because the optional private keystore secrets were not configured. The workflow is ready to build a private-signed release APK once those GitHub secrets are added.

## Preserved originals and source

- Original uploaded backup remains unchanged: `backups/komal-horror-5.6-source/Komal-5.6.html`
  - SHA-256 `3017b12e07364ec165a27526224970b17fe70cf789ea9c196f9a6cdd01d634de`
- Working and Android-embedded game are identical:
  - SHA-256 `b12b230fccef106568a6036d286e1302adf5eada82194deee81f0e53ce1edfaf`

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
