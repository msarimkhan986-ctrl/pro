# KOMAL HORROR 5.6 — PHASE 30 FINAL VERIFICATION REPORT (9.5 TARGET)

Date: 2026-12-26
Build: Definitive Edition 2.9.0 — "Crown"
Repository branch: `appjet`
Verified CI commit: `310f8aaf7b0fe7b68659c9ffd0cc5dbd6afce017`

## What was completed in this phase

- Added the additive **2.9.0 Crown** layer (`upgrade/komal-crown.js`, injected by `tools/apply-komal-crown.py`) above all existing layers without rewriting the original game or touching the original backup.
- Crown features:
  - Three-slot **Save Library** with byte-preserving copies, checksum validation, restore-to-Continue and clear operations.
  - **Difficulty presets** (relaxed, balanced, hard, nightmare) mapped onto the game's own N1 difficulty profiles, including enemy damage scaling 0.75 / 1.0 / 1.3 / 1.6.
  - **Offline procedural horror stinger cues** using the game's existing AudioContext, including a dynamic chase cue and manual stinger test.
  - **Accessible Crown dialog** from both the main menu and pause menu.
  - Preferences stored in `komal-crown-prefs-v1`, slot copies in `komal-crown-slot-1..3`, and both included in the existing full-profile backup allowlist.
- Fixed the Crown injector allowlist writer so existing profile keys are normalized as valid comma-separated entries; this resolved the previous script parse error that had blocked the defining layer.
- Updated browser and Android audit checks for the actual `Stinger test` label and saved slot 3 before verifying backup inclusion.
- Added bounded Crown coverage in `tools/audit-browser.cjs` and `tools/audit-android.cjs`.

## Browser verification

- Command: `node tools/audit-browser.cjs`
- Result: **AUDIT RESULT: ALL PASSED — 0 failing checks**, including T20 Crown coverage.
- Covers offline loading, Game ID, New Game, 3D rendering, controls, audio/voice, save/reload/Continue, offline/error checks, and additive layers through 2.9.0 Crown.
- Game source after verification: `Komal-5.6.html` and `android-app/app/src/main/assets/Komal-5.6.html` are byte-identical, SHA-256 `7b2188bef8300f8be7b5f77e5cd49dccbe969eaa4f82fe113269f5808373c3fe`.

## Android verification (real Android emulator CI)

- GitHub Actions run: **51966310452** — **SUCCESS**
  - `build-apk`: SUCCESS
  - `emulator-audit`: SUCCESS
- Release report `ANDROID_EMULATOR_AUDIT.txt` verified: **ANDROID AUDIT RESULT: ALL PASSED — 29 PASS / 0 FAIL**
- Report asset SHA-256: `f9f7f941ac67638f54c3db85581e7ddd9df1dfa21544196a127725c14530045b` (45,633 bytes).
- Device: Android API 34 (x86_64), emulator; WebView loaded the game offline from the installed APK.

### Key Android PASS evidence

- **T4 Game ID:** random ID created and persisted; main menu opens.
- **T5 New Game:** offline transition `intro -> play`; HUD active.
- **T6 Gameplay:** hardware Back pause/resume, live game loop, non-black 3D render (`litPct=88.1`), WASD movement, touch camera drag (`yaw 0 -> -0.464`).
- **T7 Audio:** AudioContext running offline at 48 kHz; SFX and voice engine produce audible signal; ambient/gameplay audio present.
- **T8 Save/Continue:** save persists across WebView reload; Continue restores position (`dPos=0`).
- **T9 Offline/network:** `nonFileRequests=0`.
- **T10 Stability/assets:** `failed=0`, `pageErrors=0`, `consoleErrors=0`, no renderer crash, app process alive, `fatalLines=0`.
- **T19 Crown 2.9.0:** version `2.9.0`, prefs key `komal-crown-prefs-v1`, menu/pause buttons present, Save Library saves slots 1–3, checksum mismatch rejected, restore matches, prefs and slots present in backup, difficulty presets apply expected values, procedural stingers play with no error, settings persist and reset correctly.
- Existing layers **T12 Definitive 2.2, T13 Apex, T14 Tactical, T15 Cinematic, T16 Director's Cut, T17 Ascendant, T18 Ultimate** also recorded PASS in the same emulator run.

## Final APK artifact

- File: `Komal-Horror-5.6-debug.apk`
- Release: `komal-horror-5.6-apk`
- Direct download:
  `https://github.com/msarimkhan986-ctrl/pro/releases/download/komal-horror-5.6-apk/Komal-Horror-5.6-debug.apk`
- Size: **3,764,886 bytes**
- SHA-256: **7c79202219b69700fb4fc3c2baa3bf3ec3ba8651fad94ee5d7abfae3256111aa**
- Embedded `assets/Komal-5.6.html` SHA-256: **7b2188bef8300f8be7b5f77e5cd49dccbe969eaa4f82fe113269f5808373c3fe**
- Release asset updated: 2026-12-26T15:19:46Z

## Preserved originals and source

- Original uploaded backup remains unchanged: `backups/komal-horror-5.6-source/Komal-5.6.html`
  - SHA-256 `3017b12e07364ec165a27526224970b17fe70cf789ea9c196f9a6cdd01d634de`
- Working and Android-embedded game are identical:
  - SHA-256 `7b2188bef8300f8be7b5f77e5cd49dccbe969eaa4f82fe113269f5808373c3fe`

## Honest rating

**9/10** for the verified browser + Android emulator build on tested workflows.

The requested **9.5/10** is not claimed, because the evidence does not yet justify it. Remaining limits:

- Android runtime was verified on an **Android API 34 x86_64 emulator only**; a physical Android phone has **NOT** been tested.
- Full campaign playthrough, every ending, and all enemy AI states across a long manual session are not exhaustively human-played.
- No real-device FPS/memory/battery profiling.
- Debug/self-signed APK; production Play Store release signing needs the author's private keystore.
- Art/audio assets are still based on the original game rather than AAA studio replacements.
- 9.5 would require physical-device QA, complete manual campaign/ending verification, real-device performance profiling, release signing, and further art/audio polish.

## Install (Android)

1. Open the direct APK link on the Android device and allow "Install unknown apps" for the browser/file manager if prompted.
2. Install `Komal-Horror-5.6-debug.apk`.
3. Launch **KOMAL HORROR 5.6**; the game runs offline with no INTERNET permission.
