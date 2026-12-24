# KOMAL HORROR 5.6 — Definitive Edition 2.1.0 final delivery

**Date:** 2026-12-24  
**Branch:** `appjet`  
**Game version:** Definitive Edition **2.1.0**  
**Verified build commit:** `1f22d0a`  
**Verified GitHub Actions run:** [51649751771 (#100)](https://github.com/msarimkhan986-ctrl/pro/actions/runs/51649751771) — `build-apk` **success**, `emulator-audit` **success**  
**Final APK:** [Komal-Horror-5.6-debug.apk](https://github.com/msarimkhan986-ctrl/pro/releases/download/komal-horror-5.6-apk/Komal-Horror-5.6-debug.apk)  
**Release page:** [komal-horror-5.6-apk](https://github.com/msarimkhan986-ctrl/pro/releases/tag/komal-horror-5.6-apk)

---

## 1. What changed in 2.1.0

Added during this delivery cycle and bundled into both the playable HTML and the Android APK:

- **Portable offline save backup (checksum-protected)**
  - New Save Vault controls in the Field Journal: **Export Backup** and **Import Backup**.
  - Export produces JSON tagged `format: komal-save-vault`, `version: 1`, with all profile saves, key count and checksum.
  - Import verifies the checksum before changing anything; a tampered backup is rejected with `Import rejected (checksum)` and existing saves remain untouched.
  - Before a valid import, the current save is snapshotted; if the restore path fails, the previous save is rolled back.
  - API exposed on `window.__KHD`: `exportBackup`, `parseBackup`, `importBackup`.
- **Regression coverage extended**
  - Browser audit now exercises UI export, tamper rejection, and exact restore via the Backup text area.
  - Android emulator audit T12 requires version `2.1.0` plus valid portable backup metadata (`format`, `version`, keys, checksum, entries).
  - Build workflow `GAME_SHA256` pinned to the final verified game hash.

---

## 2. Final artifacts and checksums

| Artifact | Verification |
|---|---|
| Release APK `Komal-Horror-5.6-debug.apk` | **3,565,606 bytes**, SHA-256 `31e20b10bf85b3ca14895a99947e1aadac3679274f5888f992c347db9904416f` |
| Embedded APK asset `assets/Komal-5.6.html` | SHA-256 `73b52a98f9cf90f914c417e1ef58651ecb9bf514b0c887c04255cf22a9430092`, contains version `2.1.0` and `exportBackup` |
| Working `Komal-5.6.html` and Android asset | SHA-256 `73b52a98f9cf90f914c417e1ef58651ecb9bf514b0c887c04255cf22a9430092` (byte-identical copies) |
| Original source backup `backups/komal-horror-5.6-source/Komal-5.6.html` | SHA-256 `3017b12e07364ec165a27526224970b17fe70cf789ea9c196f9a6cdd01d634de` — **unchanged** |
| `ANDROID_EMULATOR_AUDIT.txt` | 10,416 bytes, SHA-256 `28bf7ddc48e993b26801893d6b1a4832b6da35883cdae45ada4f0af7600f38a3` |

Downloaded the release APK fresh and independently confirmed its SHA-256, extracted `assets/Komal-5.6.html`, confirmed the embedded game hash/version, and confirmed the APK contains the new portable-backup code.

---

## 3. Verification results (PASS / FAIL / NOT TESTED)

### Automated offline browser audit — **PASS (24/24, 0 FAIL, 0 NOT TESTED)**

Run `node tools/audit-browser.cjs`:

- 0 external network requests, 0 failed resource loads, 0 uncaught JS errors, 0 console errors.
- Game ID creation, New Game, 3D render output, movement, touch look, audio/SFX/voice, save/Continue, Journal, settings, Save Vault, portable backup export/import integrity all pass.
- Only harmless three.js material warnings were observed.

### Android emulator audit — **PASS (22/22, 0 FAIL, ALL PASSED)**

Android API 34 x86_64 emulator, release asset `ANDROID_EMULATOR_AUDIT.txt`:

| Task | Status | Evidence summary |
|---|---|---|
| T4 Game ID creation | **PASS** | Persisted ID, main menu opened, `bNewVisible=true`. |
| T5 New Game | **PASS** | `mode=play`, HUD visible, offline intro → play. |
| T6 Hardware Back pause/resume | **PASS** | Back opens pause instead of exiting; Back resumes gameplay. |
| T6 Game loop | **PASS** | `dt=0.833s` over 1400 ms. |
| T6 3D rendering | **PASS** | 720×1280 real-device screenshot, avg `61`, 85.5% lit pixels. |
| T6 WASD movement | **PASS** | Player moved 2.214 units in 1.6s. |
| T6 Touch camera drag | **PASS** | Yaw `0.000 → -0.464`. |
| T7 AudioContext | **PASS** | Running at 48 kHz, destination connected. |
| T7 SFX signal | **PASS** | Starts 22→23, peak 0.92054, no errors. |
| T7 Voice engine | **PASS** | `speak('dhoond') → true`, starts 23→25, peak 1. |
| T7 Ambient audio | **PASS** | Peak 0.98108. |
| T8 Save + Continue across reload | **PASS** | Save persisted (1020 bytes), position restored exactly (`dPos=0`). |
| T12 Definitive layer + portable backup | **PASS** | Version `2.1.0`, vault valid, backup format/version/keys/checksum/entries valid. |
| T12b Android lifecycle | **PASS** | Background saves+pauses; foreground restores cleanly. |
| T9 Offline | **PASS** | `nonFileRequests=0`, all 20 requests file-based. |
| T10 Failed resource loads | **PASS** | `failed=0`. |
| T10 Uncaught JS errors | **PASS** | `pageErrors=0`. |
| T10 Console errors | **PASS** | `consoleErrors=0`. |
| T10 Renderer crash | **PASS** | No WebView renderer crash. |
| T10 Process alive | **PASS** | PID 3535 alive after audit. |
| T10 Fatal logcat | **PASS** | `fatalLines=0`. |

### Dependency security scan — **PASS**

OSV-Scanner 2.7.0: 213 resolved packages checked, **0 findings** (0 high/critical). This covers known dependency advisories only, not proof of complete source/runtime security.

### NOT TESTED (honest limitations)

- Physical Android phone/tablet. Verification is on an Android API 34 x86_64 emulator only.
- Manual end-to-end playthrough of all five missions, every puzzle, checkpoint, failure/restart path and all three endings.
- Individual exercise of every enemy AI state in real gameplay.
- Multiple screen sizes/resolutions and long-run stability/battery/FPS profiling on real hardware.
- Human audio-mix audition on phone speakers/headphones.
- Play Store release signing: APK is self-signed debug build for sideloading; no author keystore is available.

---

## 4. Honest ratings (not a 9.5/10 claim)

| Category | Rating | Basis |
|---|---|---|
| Graphics | **7.5 / 10** | 3D render verified non-black and atmospheric; original procedural assets not upgraded to AAA fidelity. |
| Gameplay | **8.0 / 10** | Game ID, New Game, controls, save/Continue, Journal, portable backup verified; full campaign not manually played. |
| Horror atmosphere | **8.0 / 10** | Adaptive fog/vignette/grain, danger HUD, adaptive score verified; pacing not human-tested. |
| Enemy AI | **7.5 / 10** | Existing AI + fairness guard; every state not individually exercised. |
| Sound | **8.0 / 10** | Offline WebAudio, SFX/ambient/voice probes pass; real-device mix not auditioned. |
| Controls | **8.0 / 10** | WASD, touch look, hardware Back, gamepad settings verified; all touch controls/screen sizes not tested. |
| Performance | **7.0 / 10** | FPS option + lightweight layers; no sustained real-device profile. |
| Stability | **8.7 / 10** | Browser 24/24 and Android 22/22 PASS, zero errors/crashes/failed loads; short-duration runs only. |
| **Overall** | **8.1 / 10 (provisional)** | Solid, offline, audit-verified horror build with improved save protection. **Not 9.5**: physical-device profiling, exhaustive manual mission/AI/ending QA and professional art/audio polish are still required. |

---

## 5. Remaining work for a truthful 9.5/10

1. Physical-device testing on at least one mid-range and one low-end Android phone.
2. Manual end-to-end playthrough of all five missions, puzzles, keys/switches, checkpoints, failure/restart and every ending.
3. Exercise every enemy AI state and verify fairness/navigation during real play.
4. Real-device FPS, startup, memory and battery profiling; optimize only measured bottlenecks.
5. Audition and polish final audio mix; raise art/texture/model fidelity if a higher visual rating is required.
6. For Play Store distribution, supply the author's private keystore for a release-signed build.

---

## 6. Reproducibility

- Build workflow: `.github/workflows/build-android-apk.yml` (builds APK, verifies bundled game hash, runs emulator audit, publishes release assets).
- Upgrade source: `upgrade/komal-upgrade.js` (Atmosphere+), `upgrade/komal-definitive.js` (Definitive Edition 2.1.0).
- Injectors: `tools/apply-komal-upgrade.py`, `tools/apply-komal-definitive.py`.
- Audits: `node tools/audit-browser.cjs`; Android harness `tools/audit-android.cjs` via CI.
- Every rebuild re-signs the debug APK with fresh timestamps, so the APK file hash changes per build; the embedded game hash and original backup hash are the stable content checks.
