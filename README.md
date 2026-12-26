# KOMAL HORROR 5.6 — Offline Android Game

KOMAL HORROR 5.6 is an offline single-file HTML/WebView 3D horror game wrapped in
an Android WebView app (`com.komalhorror.game`). The game contains three.js,
procedural graphics/audio, embedded fonts and the eSpeak NG voice engine inline,
plus the additive offline layers culminating in **Definitive Edition 2.9.0 "Crown"**
(three-slot checksum-validated Save Library, difficulty presets, procedural
horror stinger cues and an accessible Crown dialog), on top of the earlier
gamepad/journal/save-vault, comfort, tactical, cinematic, director, performance
and enemy-coach upgrades. The Android app declares **zero permissions** and
**no INTERNET permission**.

## Download the verified Android APK

[**Komal-Horror-5.6-debug.apk**](https://github.com/msarimkhan986-ctrl/pro/releases/download/komal-horror-5.6-apk/Komal-Horror-5.6-debug.apk) — 3,764,886 bytes

- APK SHA-256: `7c79202219b69700fb4fc3c2baa3bf3ec3ba8651fad94ee5d7abfae3256111aa`
- Embedded `assets/Komal-5.6.html` SHA-256: `7b2188bef8300f8be7b5f77e5cd49dccbe969eaa4f82fe113269f5808373c3fe`
- Verified CI run: [51966310452](https://github.com/msarimkhan986-ctrl/pro/actions/runs/51966310452) (commit `310f8aa`) — `build-apk` PASS and `emulator-audit` PASS (**29 PASS / 0 FAIL**).
- Browser audit: **AUDIT RESULT: ALL PASSED — 0 failing checks** (`node tools/audit-browser.cjs` on the final HTML `7b2188be…c3fe`), including T20 Crown.
- Release page: [komal-horror-5.6-apk](https://github.com/msarimkhan986-ctrl/pro/releases/tag/komal-horror-5.6-apk)
- Emulator audit: [ANDROID_EMULATOR_AUDIT.txt](https://github.com/msarimkhan986-ctrl/pro/releases/download/komal-horror-5.6-apk/ANDROID_EMULATOR_AUDIT.txt) — 45,633 bytes, SHA-256 `f9f7f941ac67638f54c3db85581e7ddd9df1dfa21544196a127725c14530045b` (`ANDROID AUDIT RESULT: ALL PASSED`, includes T19 Crown)

Install by downloading the APK on an Android 7.0+ phone, allowing the browser or
file manager to install unknown apps, tapping the file and installing. Or use:

```bash
adb install -r Komal-Horror-5.6-debug.apk
```

Verify the game file inside the APK:

```bash
sha256sum Komal-Horror-5.6-debug.apk
unzip -p Komal-Horror-5.6-debug.apk assets/Komal-5.6.html | sha256sum
```

## Documentation

- [PHASE30_FINAL_REPORT.md](PHASE30_FINAL_REPORT.md) — current **Definitive Edition 2.9.0 Crown** final delivery report: verified APK/CI evidence, browser + 29/29 Android emulator results, Crown features, preserved originals, honest provisional ratings and remaining limitations.
- [PHASE29_FINAL_REPORT.md](PHASE29_FINAL_REPORT.md) — previous 2.8.0 Ultimate report (historical; hashes and CI run are superseded by the Phase 30 report).
- [PHASE18_FINAL_REPORT.md](PHASE18_FINAL_REPORT.md) — earlier Definitive Edition 2.0 report (historical).
- [PHASE17_FINAL_REPORT.md](PHASE17_FINAL_REPORT.md) — earlier Atmosphere+ report (historical).
- [PHASE6_FINAL_REPORT.md](PHASE6_FINAL_REPORT.md) — earlier Phase 6 report (historical).
- [PHASE2_MISSING_FEATURES_REPORT.md](PHASE2_MISSING_FEATURES_REPORT.md) — pre-fix inspection and prioritized missing-features report (historical).
- [android-app/ANDROID_BUILD_AND_INSTALL.md](android-app/ANDROID_BUILD_AND_INSTALL.md) — Android Studio / Gradle / GitHub Actions build instructions, installation and on-device checklist, troubleshooting.

## Source and backups

- Working browser game: `Komal-5.6.html`
- Android wrapper project: `android-app/` (bundled game asset is synchronized with the working game)
- Verified original backup: `backups/komal-horror-5.6-source/Komal-5.6.html` — SHA-256 `3017b12e07364ec165a27526224970b17fe70cf789ea9c196f9a6cdd01d634de` (unchanged)
- Session upload backup: `backups/komal-horror-session-upload/` (unchanged)

## Honest limitations

- Android runtime was verified on an **Android API 34 x86_64 emulator only**; a physical Android phone has **NOT** been tested.
- The APK is **debug-signed** for sideload installation; Play Store release signing requires the author's private keystore.
- Automated audits cover Game ID, New Game, core 3D gameplay/rendering, WASD, touch camera drag, hardware Back pause/resume, background/foreground save-pause lifecycle, audio/voice probes, save/load/Continue, offline operation, error checks and additive layers through 2.9.0 Crown (browser audit ALL PASSED; Android emulator 29 PASS / 0 FAIL).
- An exhaustive human playthrough of all missions, every puzzle/ending, all enemy AI states, every touch button individually, multiple Android screen sizes, long-run stability and real-device performance is **NOT TESTED**. No sustained FPS/battery benchmark was run; overall rating is provisional at 9/10 and does not claim 9.5/10.
- Full details, honest provisional ratings and remaining limitations are in [PHASE30_FINAL_REPORT.md](PHASE30_FINAL_REPORT.md).
