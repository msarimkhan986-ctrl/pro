# KOMAL HORROR 5.6 — Offline Android Game

KOMAL HORROR 5.6 is an offline single-file HTML/WebView 3D horror game wrapped in
an Android WebView app (`com.komalhorror.game`). The game contains three.js,
procedural graphics/audio, embedded fonts and the eSpeak NG voice engine inline;
the Android app declares **zero permissions** and **no INTERNET permission**.

## Download the verified Android APK

[**Komal-Horror-5.6-debug.apk**](https://github.com/msarimkhan986-ctrl/pro/releases/download/komal-horror-5.6-apk/Komal-Horror-5.6-debug.apk) — 3,494,750 bytes

- APK SHA-256: `1f3331ba8a8403fb0f96e7fc3663436e82da616a86a41ced301e1804cd2d9ec0`
- Embedded `assets/Komal-5.6.html` SHA-256: `c1f284089e6136be1b12f9debaf0cf126f9b5b7acf6e26572df09116247c01e2`
- Verified CI run: [51610567576](https://github.com/msarimkhan986-ctrl/pro/actions/runs/51610567576) (commit `798088c`) — `build-apk` PASS and `emulator-audit` PASS (20 checks PASS, 0 FAIL, 0 NOT TESTED).
- Release page: [komal-horror-5.6-apk](https://github.com/msarimkhan986-ctrl/pro/releases/tag/komal-horror-5.6-apk)
- Emulator audit: [ANDROID_EMULATOR_AUDIT.txt](https://github.com/msarimkhan986-ctrl/pro/releases/download/komal-horror-5.6-apk/ANDROID_EMULATOR_AUDIT.txt)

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

- [PHASE6_FINAL_REPORT.md](PHASE6_FINAL_REPORT.md) — complete Phase 6 delivery report: verified APK and CI evidence, fixed issues, explicit PASS / FAIL / NOT TESTED matrix, and remaining limitations.
- [PHASE2_MISSING_FEATURES_REPORT.md](PHASE2_MISSING_FEATURES_REPORT.md) — pre-fix inspection and prioritized missing-features report (historical; issues B1–B3 were fixed and re-verified).
- [android-app/ANDROID_BUILD_AND_INSTALL.md](android-app/ANDROID_BUILD_AND_INSTALL.md) — Android Studio / Gradle / GitHub Actions build instructions, installation and on-device checklist, troubleshooting.

## Source and backups

- Working browser game: `Komal-5.6.html`
- Android wrapper project: `android-app/` (bundled game asset is synchronized with the working game)
- Verified original backup: `backups/komal-horror-5.6-source/Komal-5.6.html` — SHA-256 `3017b12e07364ec165a27526224970b17fe70cf789ea9c196f9a6cdd01d634de` (unchanged)
- Session upload backup: `backups/komal-horror-session-upload/` (unchanged)

## Honest limitations

- Android runtime was verified on an **Android API 34 x86_64 emulator only**; a physical Android phone has **NOT** been tested.
- The APK is **debug-signed** for sideload installation; Play Store release signing requires the author's private keystore.
- Automated tests cover Game ID, New Game, core 3D gameplay/rendering, WASD, touch camera drag, hardware Back pause/resume, audio/voice probes, save/load, offline operation, and error checks. An exhaustive human playthrough of all five missions, every puzzle/ending, enemy AI states, and every touch button individually is **NOT TESTED**.
- Full details and remaining cosmetic warnings are in [PHASE6_FINAL_REPORT.md](PHASE6_FINAL_REPORT.md).
