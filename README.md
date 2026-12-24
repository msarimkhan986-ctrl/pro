# KOMAL HORROR 5.6 — Offline Android Game

KOMAL HORROR 5.6 is an offline single-file HTML/WebView 3D horror game wrapped in
an Android WebView app (`com.komalhorror.game`). The game contains three.js,
procedural graphics/audio, embedded fonts and the eSpeak NG voice engine inline,
plus the offline **Atmosphere+** upgrade layer (adaptive fog/vignette/grain,
procedural horror score, compass/danger-sense HUD, settings panel and AI fairness
guard). The Android app declares **zero permissions** and **no INTERNET permission**.

## Download the verified Android APK

[**Komal-Horror-5.6-debug.apk**](https://github.com/msarimkhan986-ctrl/pro/releases/download/komal-horror-5.6-apk/Komal-Horror-5.6-debug.apk) — 3,527,806 bytes

- APK SHA-256: `a4a65155f6a90b2e083aaaac0cf8ff59c658cb139b46d63a8743303a8a9e746c`
- Embedded `assets/Komal-5.6.html` SHA-256: `dad5a4b4ca723bda48158142b662d5d87949c0b7d33daa353b434f9811d65145`
- Verified CI run: [51627991433](https://github.com/msarimkhan986-ctrl/pro/actions/runs/51627991433) (commit `9d71c3f`) — `build-apk` PASS and `emulator-audit` PASS (20 checks PASS, 0 FAIL, 0 NOT TESTED).
- Release page: [komal-horror-5.6-apk](https://github.com/msarimkhan986-ctrl/pro/releases/tag/komal-horror-5.6-apk)
- Emulator audit: [ANDROID_EMULATOR_AUDIT.txt](https://github.com/msarimkhan986-ctrl/pro/releases/download/komal-horror-5.6-apk/ANDROID_EMULATOR_AUDIT.txt) — 8,264 bytes, SHA-256 `24e9c9f58de126cd9c9b602a3b9a65b9a511d24107dad32c435d1f37da754020` (`ANDROID AUDIT RESULT: ALL PASSED`)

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

- [PHASE17_FINAL_REPORT.md](PHASE17_FINAL_REPORT.md) — final master-upgrade report: verified APK and CI evidence, implemented features and fixes, explicit PASS / FAIL / NOT TESTED matrix, provisional ratings and remaining limitations.
- [PHASE6_FINAL_REPORT.md](PHASE6_FINAL_REPORT.md) — previous Phase 6 delivery report (historical; hashes and CI run are superseded by the final report).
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
- Automated tests cover Game ID, New Game, core 3D gameplay/rendering, WASD, touch camera drag, hardware Back pause/resume, audio/voice probes, save/load/Continue, offline operation, error checks, and the Atmosphere+ layer/HUD/panel/settings in desktop Chromium (20/20 PASS). The Android emulator audit passes 20/20 checks; an explicit Atmosphere+ panel/HUD check on Android is not separately covered.
- An exhaustive human playthrough of all five missions, every puzzle/ending, all enemy AI states, all touch buttons individually, multiple Android screen sizes, long-run stability and real-device performance is **NOT TESTED**. No sustained FPS/battery benchmark was run.
- Full details, honest provisional ratings and remaining cosmetic warnings are in [PHASE17_FINAL_REPORT.md](PHASE17_FINAL_REPORT.md).
