# KOMAL HORROR 5.6 — Offline Android Game

KOMAL HORROR 5.6 is an offline single-file HTML/WebView 3D horror game wrapped in
an Android WebView app (`com.komalhorror.game`). The game contains three.js,
procedural graphics/audio, embedded fonts and the eSpeak NG voice engine inline,
plus the new **Granny-style Escape Layer** (sleep-first intro, clean HUD screen,
Komal-only voice/audio, carried-item chase, and car/door/helicopter/balloon
escapes) on top of the additive offline layers culminating in **Definitive Edition 2.9.1 "Final Polish"**
(procedural art polish, layered ambient audio with stereo cues, six-mission/ending audit,
runtime profiling and QA dialog) on top of **2.9.0 "Crown"**
(three-slot checksum-validated Save Library, difficulty presets, procedural
horror stinger cues and accessible Crown dialog), and the earlier
gamepad/journal/save-vault, comfort, tactical, cinematic, director, performance
and enemy-coach upgrades. The Android app declares **zero permissions** and
**no INTERNET permission**.

## Download the verified Android APK

[**Komal-Horror-5.6-debug.apk**](https://github.com/msarimkhan986-ctrl/pro/releases/download/komal-horror-5.6-apk/Komal-Horror-5.6-debug.apk) — 3,862,674 bytes

- Android app version: **5.6.6** (`versionCode 7`) — fresh rebuild on 2026-12-28 with the same bundled game (Granny-style Escape Layer + Komal hand-held bat)
- APK SHA-256: `baac260df2cc508d425a17cb6e0c51369fa3c0bbc8c8df01134f534539c0e867`
- Embedded `assets/Komal-5.6.html` SHA-256: `fa530068fd620e1809f545f5cd524506fcd9f1a8e19ac2cbf07afbf57c9786ae` (unchanged)
- CI run: [52325918455](https://github.com/msarimkhan986-ctrl/pro/actions/runs/52325918455) (commit `3ff9b33`) — `build-apk` **PASS**; `emulator-audit` **PASS** (`ANDROID AUDIT RESULT: ALL PASSED`).
- Granny-layer browser audit: **PASS** — `node tools/audit-granny.cjs` (offline: no external requests, no page errors; intro, clean-screen layer, Komal-only audio, carrying/chase and all escape routes checked).
- Earlier full browser audit: **AUDIT RESULT: ALL PASSED — 0 failing checks** (revision 36, `node tools/audit-browser.cjs` on Definitive Edition 2.9.1 HTML).
- Release page: [komal-horror-5.6-apk](https://github.com/msarimkhan986-ctrl/pro/releases/tag/komal-horror-5.6-apk)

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

## Private release signing (optional)

The build supports an optional private keystore without storing secrets in the
repository. Add these **GitHub repository secrets**:

- `KOMAL_RELEASE_KEYSTORE_BASE64`
- `KOMAL_RELEASE_KEYSTORE_PASSWORD`
- `KOMAL_RELEASE_KEY_ALIAS`
- `KOMAL_RELEASE_KEY_PASSWORD`

When present, the workflow decodes the keystore only on the runner and builds a
private-signed release APK. When absent, the delivered APK remains the
self-signed debug build for sideloading. No signing secrets are in the repo or APK.

## Documentation

- [PHASE31_FINAL_REPORT.md](PHASE31_FINAL_REPORT.md) — current **Definitive Edition 2.9.1 Final Polish** final delivery report: verified APK/CI evidence, browser ALL PASSED, 30/30 Android emulator results, release-signing support, hashes, preserved originals, honest rating and remaining limitations.
- [PHASE30_FINAL_REPORT.md](PHASE30_FINAL_REPORT.md) — previous 2.9.0 Crown report (historical; hashes and CI run are superseded by the Phase 31 report).
- [PHASE29_FINAL_REPORT.md](PHASE29_FINAL_REPORT.md) — previous 2.8.0 Ultimate report (historical).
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
- The delivered APK is **debug/self-signed**; the workflow is ready for private release signing once the author configures the four keystore GitHub secrets.
- Automated audits cover Game ID, New Game, core 3D gameplay/rendering, WASD, touch camera drag, hardware Back pause/resume, background/foreground save-pause lifecycle, audio/voice probes, save/load/Continue, offline operation, error checks and additive layers through 2.9.1 Final Polish (browser ALL PASSED; Android emulator 30 PASS / 0 FAIL).
- An exhaustive human playthrough of all missions, every puzzle/ending, all enemy AI states, every touch button individually, multiple Android screen sizes, long-run stability and real-device performance is **NOT TESTED**. No sustained FPS/battery benchmark was run; overall rating is provisional at 9/10 and does not claim 9.5/10.
- 2.9.1 adds procedural art/audio polish offline; assets remain based on the original game rather than AAA studio replacements.
- Full details, honest provisional ratings and remaining limitations are in [PHASE31_FINAL_REPORT.md](PHASE31_FINAL_REPORT.md).
