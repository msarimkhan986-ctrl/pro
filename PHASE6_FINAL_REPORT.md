# KOMAL HORROR 5.6 — Phase 6 Final Audit, Fixes and Delivery Report

> **Historical report — superseded 2026-12-24 by [PHASE17_FINAL_REPORT.md](PHASE17_FINAL_REPORT.md).** The APK hashes and CI run below belong to the Phase 6 build; use [README.md](README.md) and the final report for the current verified APK.

Date: 2026-12-24  
Repository: `msarimkhan986-ctrl/pro` — branch `appjet`  
Final verified commit: `798088c9bfc30071c8daf5bf6a2cdd03bf16d44a` (short `798088c`)  
Final CI run: [51610567576](https://github.com/msarimkhan986-ctrl/pro/actions/runs/51610567576) — **success** (`build-apk` PASS, `emulator-audit` PASS)

---

## 1. Final deliverable — Android APK

**Direct download (no GitHub sign-in required):**

[**Komal-Horror-5.6-debug.apk**](https://github.com/msarimkhan986-ctrl/pro/releases/download/komal-horror-5.6-apk/Komal-Horror-5.6-debug.apk)

| Item | Verified value |
|---|---|
| Release tag / page | `komal-horror-5.6-apk` — [release page](https://github.com/msarimkhan986-ctrl/pro/releases/tag/komal-horror-5.6-apk) |
| APK size | 3,494,750 bytes (~3.49 MB) |
| APK SHA-256 | `1f3331ba8a8403fb0f96e7fc3663436e82da616a86a41ced301e1804cd2d9ec0` |
| Embedded `assets/Komal-5.6.html` SHA-256 | `c1f284089e6136be1b12f9debaf0cf126f9b5b7acf6e26572df09116247c01e2` |
| Package / version | `com.komalhorror.game`, versionName `5.6`, versionCode `1` |
| Minimum Android | Android 7.0 (API 24) |
| Permissions | **None** — no `INTERNET` permission |
| Signing | Debug-signed / self-signed, installable by sideload and `adb install` |
| Final emulator audit file | [ANDROID_EMULATOR_AUDIT.txt](https://github.com/msarimkhan986-ctrl/pro/releases/download/komal-horror-5.6-apk/ANDROID_EMULATOR_AUDIT.txt) |

A fresh download from the public URL was re-checked after the run: its APK SHA-256 matches the release notes, its embedded `assets/Komal-5.6.html` hashes to `c1f28408…c01e2`, and the expected `AndroidManifest.xml`, `classes.dex`, and game asset entries are present.

### Install on Android

1. Open the APK download link on the phone and download `Komal-Horror-5.6-debug.apk`.
2. Tap the downloaded file. If Android asks, allow **Install unknown apps** for the browser or file manager.
3. Tap **Install**, then open **Komal Horror 5.6**.
4. Turn on **Airplane mode** before the first launch to prove offline operation; the app declares no network permission anyway.

Via ADB:

```bash
adb install -r Komal-Horror-5.6-debug.apk
```

Verify the download yourself:

```bash
sha256sum Komal-Horror-5.6-debug.apk
# expected: 1f3331ba8a8403fb0f96e7fc3663436e82da616a86a41ced301e1804cd2d9ec0

unzip -p Komal-Horror-5.6-debug.apk assets/Komal-5.6.html | sha256sum
# expected: c1f284089e6136be1b12f9debaf0cf126f9b5b7acf6e26572df09116247c01e2
```

Build options and troubleshooting are in [`android-app/ANDROID_BUILD_AND_INSTALL.md`](android-app/ANDROID_BUILD_AND_INSTALL.md).

---

## 2. Final verification evidence

### GitHub Actions run 51610567576 (Android API 34 x86_64 emulator)

Both workflow jobs completed successfully:

- **build-apk: PASS** — Gradle build, asset SHA-256 check, zero-permission check via `aapt2`, `apksigner verify`, APK uploaded to the release.
- **emulator-audit: PASS — 20 checks PASS, 0 FAIL, 0 NOT TESTED** (`ANDROID EMULATOR AUDIT RESULT: ALL PASSED`).

Key observed results from the final audit report:

- APK installed successfully (`adb install ... Success`), cold launch `Status: ok`.
- Fullscreen system setting pre-confirmed for QA: `immersive_mode_confirmations=confirmed`.
- Game ID creation persisted and opened the main menu.
- New Game reached play mode offline: `intro -> play`, HUD visible.
- Hardware Back opened in-game pause (`mode=pause`) on the game window `com.komalhorror.game/.MainActivity`, and hardware Back from pause resumed gameplay (`mode=play`).
- 3D game loop animated; real emulator screenshot had 85.8% lit pixels (non-black 3D scene); ANGLE/SwiftShader WebGL renderer active.
- WASD movement moved the player 1.814 units; touch drag rotated camera yaw `0.000 -> -0.464`.
- AudioContext `state=running`, 48 kHz; sound effects and voice `speak('dhoond')` produced audible signal peaks; ambient/gameplay audio present.
- Save persisted across WebView reload (1,018-byte save, 20 keys including mission/progression fields), Continue restored the saved position.
- Network check: `nonFileRequests=0` of 20 requests — fully local in the Android WebView.
- Failed loads: 0; uncaught JS errors: 0; console errors: 0; WebView renderer crashes: 0; app process alive after full audit; fatal/crash logcat entries: 0.
- Non-fatal console warnings (unchanged, LOW): two `THREE.Material: parameter 'map' has value of undefined.` warnings. They do not produce errors or break rendering.

### Local offline browser audit

`node tools/audit-browser.cjs` passed after the Phase 3 harness/game fixes (revision 25, **ALL PASSED**, non-zero exit on failure). It covers Game ID, New Game, 3D loop/rendering, WASD movement, audio/SFX/eSpeak voice probes, save/load, offline network, and error checks when running the HTML file in headless Chromium.

---

## 3. Phase 2 issues and Phase 3 fixes

| ID | Priority | Area | Phase 2 finding | Final status |
|---|---|---|---|---|
| B1 | HIGH | Android wrapper | Hardware Back closed the app during gameplay instead of pausing or protecting progress. | **FIXED** — predictive Back (`OnBackInvokedDispatcher`, Android 13+) plus `dispatchKeyEvent`/`onBackPressed`/`onKeyDown` fallbacks, 150 ms duplicate-press guard, soft-keyboard dismissal, and JS routing of Escape/Enter into the game's own overlay/pause logic. Manifest supports predictive Back (`enableOnBackInvokedCallback="true"`). Back exits only from login/menu/dead/end states. Verified PASS on emulator: pause + resume. |
| B1 (related) | MEDIUM | Game input / keyboard | Game ID creation and Enter left the Android keyboard focused, covering the menu; New Game startup flow needed the key handler exposed for reliable Android Back injection. | **FIXED** — Game ID creation/Enter now blur the input; `window.__komalKey` exposes the game keydown handler; removed stale startup/entered auto-skip side effect in `ss()`. Root `Komal-5.6.html` and Android asset copy are synchronized. |
| B2 | HIGH (QA) | Browser audit | Audit expected wrong Game ID casing, tested movement during the intentional wake-up lock, and probed voice during the intentional voice gate; it also exited 0 on failures. | **FIXED** — expected `Auditbot` casing, waits for wake-up lock, uses `story:true` for the voice-engine probe, correct SwiftShader timings, and returns non-zero on failures. Latest browser audit ALL PASSED. |
| B3 | MEDIUM (QA) | Emulator audit coverage | Audit did not exercise hardware Back or protect against Android's one-time fullscreen confirmation overlay stealing focus during the Back test. | **FIXED/EXTENDED** — emulator audit now verifies hardware Back pause + resume and the workflow pre-confirms `immersive_mode_confirmations=confirmed`. Final run has 20 checks PASS. |
| B4 | LOW | Console warnings | Two three.js `Material map undefined` warnings. | **OPEN (cosmetic, non-blocking)** — warnings remain; 0 console errors and rendering PASS. |
| B5 | LOW | Device coverage / signing | No physical Android phone; APK debug-signed. | **LIMITATION** — physical-device testing NOT TESTED; debug-signed APK installs by sideload, but Play Store release signing needs the author's private keystore. |
| — | LOW | Gamepad input | No gamepad/controller API bindings. | **NOT REQUIRED for touch/offline Android** — keyboard/mouse and touch controls are present; gamepad remains unimplemented. |

### Missing game content check

No missing missions, levels, enemy AI, graphics, or sound assets were found in the Phase 2 inspection: the game already contains the 5-night campaign, objectives, items, locked areas, codes/puzzles, flashlight/battery, health/stamina/breath, hiding spots, CCTV viewing, enemy AI states/models/animations, 3 endings, achievements, collection, statistics, hints, notes, inventory, embedded three.js, procedural textures/audio, embedded fonts, and 10 pre-rendered eSpeak voice lines. No whole-game rewrite was performed; existing working features were preserved.

---

## 4. Final testing report — explicit PASS / FAIL / NOT TESTED

### Requested Android/game audit checklist

| # | Requirement | Status | Evidence / reason |
|---|---|---|---|
| 1 | Build a fully working installable Android APK from the verified source | **PASS** | CI run 51610567576 build-apk PASS; APK 3,494,750 bytes; release asset and SHA-256 verified. |
| 2 | APK installs successfully on Android | **PASS** (emulator) | `adb install` returned `Success` on Android API 34 x86_64 emulator. Physical phone installation **NOT TESTED**. |
| 3 | Test on an Android device or emulator | **PASS** (emulator) | Full emulator audit 20/20 PASS. Physical Android device **NOT TESTED** (none attached/available). |
| 4 | Game ID creation works correctly | **PASS** | Browser and emulator: ID `Auditbot` created, persisted in `aakhri-saans-ids`, menu opened with New Game visible. |
| 5 | New Game starts without errors | **PASS** | Emulator: modes `intro -> play`, HUD true, no JS/console/load errors. |
| 6 | Complete 3D gameplay works properly | **PASS (core runtime) / NOT TESTED (full campaign)** | Game loop, WebGL 3D non-black scene, WASD movement, touch camera, Back pause/resume all PASS. Full 5-mission mission-by-mission completion, all puzzles/endings, and enemy AI behavior states **NOT TESTED** by automated end-to-end playthrough; they are present in inspected source. |
| 7 | Sound effects and eSpeak NG voice engine offline | **PASS (engine probes) / NOT TESTED (every individual line by ear)** | Offline AudioContext running, SFX audible-signal probe, `speak()` audible-signal probe, ambient audio present in browser and emulator. Exhaustive human listening of every SFX and all 10 voice lines individually **NOT TESTED**. |
| 8 | Game saves and loads correctly | **PASS** | Save (1,018 bytes) stored, WebView reload, Continue visible, mode restored to `play`, position restored (delta 0). Mid-mission save points across all five missions **NOT TESTED** individually. |
| 9 | No unwanted internet/external server dependencies | **PASS** | Android WebView requests: 0 non-file requests (20 total all local); manifest declares no permissions including no INTERNET; browser offline context PASS. |
| 10 | No crashes, JavaScript/WebView errors, or missing assets | **PASS** | 0 failed resource loads, 0 uncaught JS errors, 0 console errors, 0 renderer crashes, process alive after audit, 0 fatal logcat lines. Two non-fatal three.js Material warnings remain (cosmetic). |
| 11 | Fix all problems discovered | **PASS** for reproducible defects found | B1 hardware Back, Game ID keyboard/startup issue, B2 browser audit, B3 Back/overlay QA protection fixed and verified. Remaining: B4 cosmetic warnings; B5 release-signing/physical-device limitations; gamepad not required. |
| 12 | Original game source and backup files remain unchanged | **PASS** | Original backups unchanged: `backups/komal-horror-5.6-source/Komal-5.6.html` and root `Komal.html` SHA-256 `3017b12e07364ec165a27526224970b17fe70cf789ea9c196f9a6cdd01d634de`; session upload backup SHA-256 `0740bad784ebb5b35b5c137994b4b144d2073f89195d7ab0debec2ec17488420`. Working `Komal-5.6.html` and Android asset copy were intentionally patched to `c1f284089e6136be1b12f9debaf0cf126f9b5b7acf6e26572df09116247c01e2`. |
| 13 | Run final offline verification again after fixes | **PASS** | Final CI run 51610567576 (commit `798088c`) passed build-apk and emulator-audit ALL PASSED; local browser audit passed after fixes. |
| 14 | Provide exact APK download link and installation instructions | **PASS** | Direct link and instructions in sections 1 and above; verified public asset. |

### Phase 4 gameplay checks

| Area | Status | Notes |
|---|---|---|
| Main menu | **PASS** | Game ID login reaches menu; New Game visible and clickable. |
| New Game and Continue | **PASS** | New Game intro -> play; Continue after reload restores save. |
| All gameplay controls | **PASS (tested subset) / NOT TESTED (others)** | WASD, touch camera drag, hardware Back PASS. On-screen joystick movement, touch action buttons, Run/Crouch/Breath/Throw/Light toggles **NOT TESTED** individually in emulator automation. |
| All missions and levels | **NOT TESTED** | Source inspection confirms 5 nights/missions/objectives present; automated playthrough through every mission/ritual is not implemented. |
| Enemy behavior | **NOT TESTED (runtime)** | Hearing/vision/search/chase/attack code and model/animation system present in inspected source; no automated AI behavior assertion in final run. |
| Inventory and puzzles | **NOT TESTED (full flow)** | Inventory/notes/map/pause screens and save fields present; full puzzle and inventory use playthrough not automated. |
| Save and load | **PASS** | Reload + Continue restore verified. |
| Pause and restart | **PASS** (pause/resume + reload restart) | Hardware Back pauses/resumes; reload/Continue works. Full cold app process kill/relaunch additional check **NOT TESTED** separately. |
| Sound and graphics | **PASS** (probes/render checks) | Audio/SFX/voice probes and non-black 3D screenshot PASS; subjective polish/performance NOT TESTED. |
| Mobile touchscreen controls | **PASS (camera drag) / NOT TESTED (joystick/buttons)** | Touch camera drag rotates yaw; joystick/touch action buttons not individually asserted. |
| Offline functionality | **PASS** | Zero network requests; no INTERNET permission; offline browser audit PASS. |
| Android compatibility | **PASS (API 34 emulator) / NOT TESTED (other devices)** | Android 7–12/13/14 physical devices and other WebView versions not tested; emulator used API 34 x86_64. |
| Fix every reproducible error found | **PASS** | Reproducible defects fixed and re-verified; no failing check remains in final audit. |

---

## 5. Remaining limitations (honest disclosure)

1. **No physical Android phone was available.** All Android runtime evidence is from a CI Android API 34 x86_64 emulator with SwiftShader/ANGLE software WebGL. Installation/launch/gameplay on a real phone is **NOT TESTED**.
2. **Debug-signed APK only.** The APK installs by sideload/ADB. A Play Store or author-key release signing configuration requires the author's private keystore, which is not in this repository.
3. **Not an exhaustive human playthrough.** Automated tests verify Game ID, New Game, core 3D loop, controls subset, Back pause/resume, audio/voice probes, save/load, offline, and error-free runtime. They do **NOT** complete all five missions, all puzzles, enemy AI states, all endings, or every touch button individually.
4. **Two cosmetic three.js console warnings** (`Material: parameter 'map' has value of undefined`) remain; there are 0 console errors and rendering passes.
5. **Performance was not benchmarked on real hardware.** The emulator uses software rendering; its timing is not a real-device performance measurement.
6. **Gamepad/controller input is not implemented** (LOW; not required for the requested Android touch/offline game).
7. **No physical-device / other Android-version matrix** beyond API 34 emulator.

---

## 6. Files changed in Phase 3 and their roles

- `Komal-5.6.html` and `android-app/app/src/main/assets/Komal-5.6.html` — synchronized small fixes: Game ID input blur after creation/Enter, New Game startup flow cleanup, and globally exposed `window.__komalKey` keydown handler. SHA-256 `c1f28408…c01e2`.
- `android-app/app/src/main/java/com/komalhorror/game/MainActivity.java` — Back routing (predictive + legacy fallbacks), debounce, IME hide, JS Escape/Enter injection, safe exit only outside gameplay; existing WebView offline/security/console/audio settings preserved.
- `android-app/app/src/main/AndroidManifest.xml` — `enableOnBackInvokedCallback="true"`; still zero permissions.
- `.github/workflows/build-android-apk.yml` — pre-confirm `immersive_mode_confirmations=confirmed` for emulator QA, keep build/asset/signature/release checks, publish APK + emulator report assets.
- `tools/audit-browser.cjs` — corrected audit expectations/timing, story voice probe, and real failure exit code.
- `tools/audit-android.cjs` — Back pause/resume coverage and emulator fullscreen-confirmation setup, plus test reporting/logging.
- `README.md`, `android-app/ANDROID_BUILD_AND_INSTALL.md`, `PHASE2_MISSING_FEATURES_REPORT.md`, and this `PHASE6_FINAL_REPORT.md` — delivery documentation and historical report pointer.

Original protected backups remain untouched; see section 4 item 12 and install guide section 7.
