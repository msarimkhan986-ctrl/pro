# KOMAL HORROR 5.6 — PHASE 29 FINAL VERIFICATION REPORT (9.5 TARGET)

Date: 2026-12-26
Build: Definitive Edition 2.8.0 — "Ultimate"
Repository branch: `appjet`
Verified source commit: `98e633c458015e75d01b4388c793c36215053758`

## What was completed in this phase

- Added the additive **2.8.0 Ultimate** layer (`upgrade/komal-ultimate.js`, injected by `tools/apply-komal-ultimate.py`) above all existing layers without rewriting the original game or modifying the original backup.
- Ultimate features:
  - Live enemy-state coach with danger/tension meter and accessible HUD.
  - Panic coaching for patrol, suspicion, investigation, search and chase states.
  - Navigation retrace with mission guidance, waypoint cue, path points and distance telemetry.
  - Non-invasive save-integrity guard with offline checkpoint snapshots.
  - Session scars counters (near-death, chases, searches).
  - Reduced-effects mode, vibration cues and an accessible Ultimate settings dialog.
  - Integration with Ascendant frame telemetry when the 2.7.0 layer is present.
- Extended `tools/audit-browser.cjs` and `tools/audit-android.cjs` with bounded checks for Ultimate 2.8.0.
- Fixed Android audit T18 version-regex escaping so the emulator report evaluates the actual `Ultimate v2.8.0` readout correctly.

## Browser verification

- Command: `node tools/audit-browser.cjs Komal-5.6.html`
- Result at revision 15: **ALL PASSED — 30 PASS / 0 FAIL**
- Covers offline loading, Game ID, New Game, 3D rendering, controls, audio/voice, save/reload/Continue, and additive layers through 2.7.0.
- Game source after that check: `Komal-5.6.html` and `android-app/app/src/main/assets/Komal-5.6.html` are byte-identical, SHA-256 `10b0a8d2c5eb1044942c2e8393f4edc7ab60257b643c38c804c2c4d07ec99021`.

## Android verification (real Android emulator CI)

- GitHub Actions run: **51959931877** — **SUCCESS**
  - `build-apk`: SUCCESS
  - `emulator-audit`: SUCCESS
- Release report `ANDROID_EMULATOR_AUDIT.txt` verified: **ANDROID AUDIT RESULT: ALL PASSED — 28 PASS / 0 FAIL**
- Report asset SHA-256: `94a1f1b80435635409e48601b7f83148bf980839862cbaa4be89b49651d97af0`

### Key Android PASS evidence

- **T4 Game ID:** random ID created and persisted; main menu opens.
- **T5 New Game:** offline transition `intro -> play`, HUD active.
- **T6 Gameplay:** hardware Back pause/resume, live game loop, non-black 3D render (`litPct=88`), WASD movement, touch camera drag (`yaw 0 -> -0.464`).
- **T7 Audio:** AudioContext running at 48 kHz offline; SFX and voice engine produce audible signal; ambient peak `0.81301`.
- **T8 Save/Continue:** save persists across WebView reload; Continue restores position with `dPos=0`.
- **T9 Offline/network:** `nonFileRequests=0`.
- **T10 Stability/assets:** `failed=0`, `pageErrors=0`, `consoleErrors=0`, no WebView renderer crash, app process alive, `fatalLines=0`.
- **T12 Definitive 2.2:** Journal opens with Campaign Journey & Mastery; checksum-protected backup v2 and offline vault valid; Android pause/resume lifecycle PASS.
- **T18 Ultimate 2.8.0:** version `2.8.0`, prefs key `komal-ultimate-prefs-v1`, enemy coach states populated (`patrol`, `suspicious`, `investigate`, `search`, `chase`), threat/panic classes active on chase, navigation distance/path/waypoint telemetry, save guard OK with checkpoint stored, accessible dialog open/close, reduced-effects prefs stored and restorable, prefs included in backup.
- Existing layers **T13 Apex, T14 Tactical, T15 Cinematic, T16 Director's Cut, T17 Ascendant** also recorded PASS in the same emulator run.

## Final APK artifact

- File: `Komal-Horror-5.6-debug.apk`
- Release: `komal-horror-5.6-apk`
- Direct download:
  `https://github.com/msarimkhan986-ctrl/pro/releases/download/komal-horror-5.6-apk/Komal-Horror-5.6-debug.apk`
- Size: **3,738,782 bytes**
- SHA-256: **77d0bca017eb26429ceef292ef4d36625f2c7741ecf12688b697db8953be05c4**
- Release asset updated: 2026-12-26T14:19:02Z

## Preserved originals and source

- Original uploaded backup remains unchanged: `backups/komal-horror-5.6-source/Komal-5.6.html`
  - SHA-256 `3017b12e07364ec165a27526224970b17fe70cf789ea9c196f9a6cdd01d634de`
- Working and Android-embedded game are identical:
  - SHA-256 `10b0a8d2c5eb1044942c2e8393f4edc7ab60257b643c38c804c2c4d07ec99021`

## Honest rating

**9/10** for the verified browser + Android emulator build on tested workflows.

The requested **9.5/10** is not claimed, because the evidence does not yet justify it. Remaining limits:

- Emulator test only; no physical Android device was available.
- Full campaign playthrough, every ending, and all enemy AI states across a long manual session are not exhaustively human-played.
- No real-device FPS/memory/battery profiling.
- Debug/self-signed APK; production Play Store release signing needs a private keystore.
- Art/audio assets are still based on the original game rather than AAA studio replacements.
- 9.5 would require physical-device QA, complete manual campaign/ending verification, real-device performance profiling, release signing, and further art/audio polish.

## Install (Android)

1. Open the direct APK link on the Android device and allow "Install unknown apps" for the browser/file manager if prompted.
2. Install `Komal-Horror-5.6-debug.apk`.
3. Launch **KOMAL HORROR 5.6**; the game runs offline with no INTERNET permission.
