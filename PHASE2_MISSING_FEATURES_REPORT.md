# KOMAL HORROR 5.6 — Phase 2 Inspection and Missing-Features Report

> **Historical pre-fix report (2026-12-24).** Issues B1–B3 listed below were fixed and re-verified; see [`PHASE6_FINAL_REPORT.md`](PHASE6_FINAL_REPORT.md) for the final PASS / FAIL / NOT TESTED status, verified APK link and hashes, and remaining limitations.

Date: 2026-12-24  
Repository: `msarimkhan986-ctrl/pro` (branch `appjet`)  
Inspected game file: `Komal-5.6.html`  
SHA-256: `3017b12e07364ec165a27526224970b17fe70cf789ea9c196f9a6cdd01d634de`  
Android wrapper: `android-app/` (package `com.komalhorror.game`, WebView asset is byte-identical to the verified game file)

This report was written **before any code changes**. The original game HTML and backups are not modified by the planned fixes.

---

## 1. Project and engine identification

| Item | Finding |
|---|---|
| Game type | Single-file browser/WebView 3D horror game (KOMAL HORROR 5.6) |
| Language | HTML + CSS + JavaScript (one inline `<script>`), plus an Android Java WebView host |
| 3D engine | three.js (embedded inline, MIT license) |
| Voice engine | eSpeak NG compiled to WebAssembly and embedded inline; all voice lines are pre-rendered into in-game buffers |
| Graphics / audio assets | Procedurally generated in code plus embedded fonts/textures/voice data (no external asset requests) |
| Game structure | Load screen → Game ID login → Main menu → 5-night campaign (5 missions/rituals) → 3 endings; separate pause/inventory/notes/map/settings/collection/achievements/statistics/credits/exit screens |
| Android host | Minimal `Activity` + `WebView`; loads `file:///android_asset/Komal-5.6.html`; no INTERNET permission; network loads blocked in WebView; localStorage enabled |
| APK pipeline | GitHub Actions workflow builds a debug-signed APK and runs an Android API 34 emulator audit; latest completed run 51427273093 passed all checks and published release `komal-horror-5.6-apk` |

Methods used: full read of the HTML markup and game JS, static analysis/pretty-print of the embedded game script, checksum comparison of all copies/backups, Playwright offline browser audit, existing Android emulator audit report, and GitHub release/build metadata.

---

## 2. Missing-features summary

### Features completely missing
| Feature | Priority | Notes |
|---|---|---|
| Gamepad/controller input | LOW | Keyboard/mouse and touch controls are implemented; no gamepad API bindings. Not required for the requested Android touch/offline experience. |
| Release signing configuration | HIGH (store release only) | No author keystore is available in the repository. The build produces a self-signed installable debug APK, which is the expected limitation until the author supplies a signing key. It does not affect side-load installation. |
| Online/cloud systems | None (by design) | Deliberately absent so the game is fully offline. Not a defect. |

### Missing missions, levels, enemy AI, graphics, or sound assets
**None found.** The game contains:
- 5 campaign nights/missions with objectives, item collection, locked areas, codes/puzzles, flashlight/battery, health/stamina/breath, hiding spots, CCTV viewing, and progression save data.
- Enemy AI with hearing/vision, search/chase/attack states and its rendered model/animation system.
- 3 endings (good, bad, secret), achievements, collection, statistics, endings tracking, hints, notes and inventory.
- All required 3D scenes, lighting, procedural textures/audio, embedded fonts, and 10 pre-rendered eSpeak voice lines. No missing local resource or 404/file load failure was observed.

### Partially implemented / broken / bugs
| # | Priority | Area | Finding | Evidence |
|---|---|---|---|---|
| B1 | HIGH | Android wrapper | Hardware **Back** does not pause the game or protect progress: `MainActivity.onBackPressed()` calls `webView.goBack()` (the single-page WebView cannot go back) and otherwise finishes the activity immediately. In gameplay, Back closes the app instead of opening the pause menu / allowing Save. | `android-app/app/src/main/java/com/komalhorror/game/MainActivity.java`, `onBackPressed()` |
| B2 | HIGH (QA tooling) | Local browser audit | `tools/audit-browser.cjs` produces false FAIL results and always exits 0, even when checks fail. Three root causes identified: (a) it expects `AuditBot` while the game intentionally title-cases Game IDs to `Auditbot`; (b) it holds `W` during the intended 3.6-second wake-up fade (`k.wk`) when player movement is deliberately locked; (c) it calls the voice API immediately after New Game while the intentional first-play 120-second ambient voice gate (`k.voiceAt`) suppresses non-story speech. | `tools/audit-browser.cjs` T4/T6/T7; `dE()` name normalization, `k.wk = 3.6`, `k.speak()` / `If()` |
| B3 | MEDIUM (QA coverage) | Browser/Android audits | Existing automated Android audit covers Game ID, New Game, 3D rendering, WASD, touch look, audio, voice, save/reload/Continue, offline, and error checks. It does **not** exercise every menu button, every mission/objective state change, touch joystick movement, ending screens, or hardware Back. | `tools/audit-android.cjs`, released `ANDROID_EMULATOR_AUDIT.txt` |
| B4 | LOW | Console warnings | WebView/browser console logs two non-fatal three.js warnings: `THREE.Material: parameter 'map' has value of undefined.` No functional failure, no console errors, no crash. | Prior emulator audit output |
| B5 | LOW | Platform coverage | No physical Android phone is attached in this environment; prior verification is on an Android API 34 x86_64 emulator via CI. Release APK is debug-signed, not Play-Store release-signed. | CI audit report / build configuration |
| B6 | LOW | Software renderer | Local headless SwiftShader renders slowly (the previous browser audit hit the 120-second shell deadline, while the Android emulator audit completed in ~2 minutes). This is a desktop test-environment performance artifact, not a game error; Android emulator gameplay passed. | Local audit run vs. CI emulator audit |

### Items explicitly checked and found OK
- Offline self-containment: no external URL/network request; embedded three.js, fonts, audio, voice engine and textures.
- Game ID creation/login, New Game and intro skip paths.
- 3D render non-black output, WASD movement, touch camera drag, on-screen mobile control markup (`#touch` / virtual stick).
- AudioContext running, sound effects produced, ambient audio present, eSpeak voice buffers render/play (verified on Android emulator; the local audit needs the test harness timing fix above to reproduce that).
- Save persistence across reload / Continue position restore, pause/Inventory/Map/Notes screens.
- No fatal JS/WebView errors, failed resource loads, or renderer crashes.

---

## 3. Planned Phase 3 fixes (minimal, preserving the original game)

1. **Android hardware Back protection (B1)**: update `MainActivity.onBackPressed()` to dispatch a synthetic `Escape` key event into the bundled game when in gameplay or an overlay so the game's own pause/close-menu logic runs; only exit the Activity from menu/other non-gameplay modes. This changes only the Java wrapper, not the verified game HTML hash.
2. **Local browser audit correctness (B2)**: fix Game ID expected casing, wait for the intended wake-up lock before testing movement, pass `story:true` for the direct voice-engine probe (documenting the intentional voice gate), raise/adjust timing so software rendering is not misreported as failure, and make the script return non-zero when checks fail.
3. **Regression verification (B3)**: rerun the offline browser audit after fixes; the Android workflow automatically rebuilds and runs its emulator audit on wrapper changes. Extend emulator automation only where practical without weakening existing assertions.
4. Keep `Komal-5.6.html`, `Komal-5.6.html` backups, and the backup directory untouched (verify SHA-256 before and after).

## 4. Phase 4/5 acceptance checks
- Local offline Playwright audit: ALL PASSED (non-zero exit on failure).
- GitHub Actions Android workflow: build APK and emulator audit PASS for the new wrapper commit.
- Release asset `Komal-Horror-5.6-debug.apk` exists and its release notes SHA-256 matches a fresh download.
- Embedded `assets/Komal-5.6.html` remains SHA-256 `3017b12e…d634de`.
- Report remaining limitations honestly (no physical device, debug-signed APK).
