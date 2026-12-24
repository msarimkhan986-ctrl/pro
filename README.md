# KOMAL HORROR 5.6 — Offline Android Game

KOMAL HORROR 5.6 is an offline single-file HTML/WebView 3D horror game wrapped in
an Android WebView app (`com.komalhorror.game`). The game contains three.js,
procedural graphics/audio, embedded fonts and the eSpeak NG voice engine inline,
plus the offline **Atmosphere+** upgrade layer (adaptive fog/vignette/grain,
procedural horror score, compass/danger-sense HUD, settings panel and AI fairness
guard) and the **Definitive Edition 2.0** layer (gamepad controls, Field Journal,
offline Save Vault, settings persistence and FPS HUD). The Android app declares
**zero permissions** and **no INTERNET permission**.

## Download the verified Android APK

[**Komal-Horror-5.6-debug.apk**](https://github.com/msarimkhan986-ctrl/pro/releases/download/komal-horror-5.6-apk/Komal-Horror-5.6-debug.apk) — 3,560,298 bytes

- APK SHA-256: `492376de83d04320070309d234379412fd9b6ef360931279d55033e1e3dd8a1f`
- Embedded `assets/Komal-5.6.html` SHA-256: `78ef65de1326569629780acd4380f4401a19d0062fc6ed5a989f0ca4a07a6a5b`
- Verified CI run: [51646907699](https://github.com/msarimkhan986-ctrl/pro/actions/runs/51646907699) (commit `624492b`) — `build-apk` PASS and `emulator-audit` PASS (**21/21 PASS, 0 FAIL, 0 NOT TESTED**).
- Browser audit: **23/23 PASS** (`node tools/audit-browser.cjs` on the final HTML `78ef65de…a6a5b`).
- Release page: [komal-horror-5.6-apk](https://github.com/msarimkhan986-ctrl/pro/releases/tag/komal-horror-5.6-apk)
- Emulator audit: [ANDROID_EMULATOR_AUDIT.txt](https://github.com/msarimkhan986-ctrl/pro/releases/download/komal-horror-5.6-apk/ANDROID_EMULATOR_AUDIT.txt) — 10,058 bytes, SHA-256 `51af8f08b62f3d076d628fa072d54544744d009843a6f5e3306d6ca0f4a1ddc1` (`ANDROID AUDIT RESULT: ALL PASSED`, includes T12 Definitive layer and T12b background/resume lifecycle)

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

- [PHASE18_FINAL_REPORT.md](PHASE18_FINAL_REPORT.md) — current Definitive Edition 2.0 final delivery report: verified APK/CI evidence, 23/23 browser + 21/21 Android results, implemented features, provisional ratings and remaining limitations.
- [PHASE17_FINAL_REPORT.md](PHASE17_FINAL_REPORT.md) — previous Atmosphere+ delivery report (historical; hashes and CI run are superseded by the Phase 18 report).
- [PHASE6_FINAL_REPORT.md](PHASE6_FINAL_REPORT.md) — earlier Phase 6 delivery report (historical).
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
- Automated tests cover Game ID, New Game, core 3D gameplay/rendering, WASD, touch camera drag, hardware Back pause/resume, background/foreground save-pause lifecycle, audio/voice probes, save/load/Continue, offline operation, error checks, Atmosphere+ layer and Definitive 2.0 gamepad/journal/save-vault (23/23 browser; 21/21 Android emulator, including T12).
- An exhaustive human playthrough of all five missions, every puzzle/ending, all enemy AI states, all touch buttons individually, multiple Android screen sizes, long-run stability and real-device performance is **NOT TESTED**. No sustained FPS/battery benchmark was run; overall rating is provisional and not 9.5/10.
- Full details, honest provisional ratings and remaining limitations are in [PHASE18_FINAL_REPORT.md](PHASE18_FINAL_REPORT.md).
