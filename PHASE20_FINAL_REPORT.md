# KOMAL HORROR 5.6 — Definitive Edition 2.2.0 final delivery

**Date:** 2026-12-25  
**Branch:** `appjet`  
**Game version:** Definitive Edition **2.2.0**  
**Verified source commits:** `8c187d2` (game, audits, reports) + `a2e4f49` (pinned SHA in CI workflow)  
**Verified GitHub Actions run:** [51776867766 (#103)](https://github.com/msarimkhan986-ctrl/pro/actions/runs/51776867766) — `build-apk` **success**, `emulator-audit` **success**  
**Final APK:** [Komal-Horror-5.6-debug.apk](https://github.com/msarimkhan986-ctrl/pro/releases/download/komal-horror-5.6-apk/Komal-Horror-5.6-debug.apk) — **3,575,006 bytes**, SHA-256 `b7deea0e1288c6413cc1859117fded5970197d1072986d2dddbf8fa121c69830`  
**Release page:** [komal-horror-5.6-apk](https://github.com/msarimkhan986-ctrl/pro/releases/tag/komal-horror-5.6-apk)  
**Embedded / working game:** SHA-256 `e5e1cb31e28b17439a3029f37d99612309aa81c3f357a5ee91fb87da4b84e34b` (byte-identical Android asset and `Komal-5.6.html`)  
**Original source backup:** `backups/komal-horror-5.6-source/Komal-5.6.html` — SHA-256 `3017b12e07364ec165a27526224970b17fe70cf789ea9c196f9a6cdd01d634de`, **unchanged**

---

## 1. What changed in 2.2.0

- **Full-profile portable backup v2** in the Field Journal (**Export Backup** / **Import Backup**):
  - `format: komal-save-vault`, `version: 2`, with allowlisted profile keys: saves, Game IDs, options, campaign progress, endings and upgrade preferences.
  - Bounded payload limits (96 keys / 1.2 MB) and FNV checksum over every exported entry.
  - Import verifies checksum and structure **before** writing; tampered backups are rejected (`Import rejected (checksum)`) without touching existing data.
  - Transactional restore with snapshot rollback; v1 backups remain readable.
  - Offline Save Vault snapshots remain save-only and checksum-valid.
- **Campaign Journey & Mastery panel** in the Field Journal:
  - 12 live campaign statistics, mission progress bar, and 6 mission mastery chips read from the existing campaign progress model.
  - API additions on `window.__KHD`: `journey()`; status metadata exposes version, journey and backup details.
- **Regression coverage extended**
  - Browser audit: 24/24 checks, including v2 export (2 save keys + 7 profile keys), full-profile restore, and tamper rejection with save+profile preserved.
  - Android emulator audit: T12 requires version `2.2.0`, Journey panel (12 stats / 6 mission chips) and checksum-protected backup v2 metadata.
  - CI `GAME_SHA256` pinned to the final verified game hash.

---

## 2. Verification results (PASS / FAIL / NOT TESTED)

### Offline browser audit — PASS (24/24)
`node tools/audit-browser.cjs`:
- 0 external network requests, 0 failed resource loads, 0 uncaught JS errors, 0 console errors.
- Game ID, New Game, 3D render, movement, touch look, audio/SFX/voice, save/Continue, Journal, settings, Save Vault, full-profile backup v2 export/import/tamper protection and Campaign Journey panel all PASS.
- Only harmless `THREE.Material: parameter 'map' has value of undefined` warnings were observed.

### Android emulator audit — PASS (22/22, ALL PASSED)
Android API 34 x86_64 emulator; release audit [ANDROID_EMULATOR_AUDIT.txt](https://github.com/msarimkhan986-ctrl/pro/releases/download/komal-horror-5.6-apk/ANDROID_EMULATOR_AUDIT.txt) — 10,946 bytes, SHA-256 `4c314942ecd5d25cd59aa02e652749e655d87740d4eaff7dc4e7e589607c035a`.

| Task | Status | Evidence summary |
|---|---|---|
| T4 Game ID creation | **PASS** | ID persisted, main menu opened, `bNewVisible=true`. |
| T5 New Game | **PASS** | `mode=play`, HUD visible, offline intro → play. |
| T6 Hardware Back pause/resume | **PASS** | Back opens pause; Back resumes gameplay. |
| T6 Game loop | **PASS** | `dt=0.417s` over 700 ms. |
| T6 3D rendering | **PASS** | 720×1280 real-device screenshot, avg 62, 85.4% lit pixels. |
| T6 WASD movement | **PASS** | Player moved 2.333 units in 1.6s. |
| T6 Touch camera drag | **PASS** | Yaw `0.000 → -0.464`. |
| T7 AudioContext | **PASS** | Running at 48 kHz, destination connected. |
| T7 SFX signal | **PASS** | Starts 22→24, peak 0.96005, no errors. |
| T7 Voice engine | **PASS** | `speak('dhoond') → true`, peak 0.83362, no errors. |
| T7 Ambient audio | **PASS** | Peak 1. |
| T8 Save + Continue across reload | **PASS** | Save persisted (1022 bytes); position restored (`dPos=0`). |
| T12 Definitive 2.2 + Journey + backup v2 | **PASS** | Version `2.2.0`, 12 journey stats, 6 mission chips, vault valid, backup v2 checksum-protected. |
| T12b Android lifecycle | **PASS** | Background saves+pauses; foreground restores cleanly. |
| T9 Offline | **PASS** | `nonFileRequests=0`, all 21 requests file-based. |
| T10 Resource loads | **PASS** | `failed=0`. |
| T10 Uncaught JS errors | **PASS** | `pageErrors=0`. |
| T10 Console errors | **PASS** | `consoleErrors=0`. |
| T10 Renderer crash | **PASS** | No WebView renderer crash. |
| T10 Process alive | **PASS** | PID 3485 alive after audit. |
| T10 Fatal logcat | **PASS** | `fatalLines=0`. |

### APK integrity — PASS
Release APK downloaded fresh and verified:
- File SHA-256 matches release digest `b7de…9830`.
- Extracted `assets/Komal-5.6.html` SHA-256 matches `e5e1cb31…e34b` and contains version `2.2.0`.
- CI verified the original backup hash remains unchanged.

### Dependency security scan — PASS
OSV-Scanner 2.7.0: 213 resolved packages checked, **0 findings** (0 high/critical). Covers known dependency advisories only; not proof of complete source/runtime security.

### NOT TESTED (honest limitations)
- Physical Android phone/tablet; verification is on an API 34 x86_64 emulator only.
- Manual end-to-end playthrough of all five missions, every puzzle, checkpoint, failure/restart path and all three endings.
- Individual exercise of every enemy AI state in live gameplay.
- Multiple screen sizes/resolutions, long-run stability, battery and FPS profiling on real hardware.
- Human audio-mix audition on phone speakers/headphones.
- Play Store release signing (self-signed debug APK for sideloading; no author keystore available).

---

## 3. Honest ratings (not a 9.5/10 claim)

| Category | Rating | Basis |
|---|---|---|
| Graphics | **7.5 / 10** | 3D rendering verified non-black/atmospheric; procedural assets are not AAA fidelity. |
| Gameplay | **8.2 / 10** | Game ID, New Game, controls, save/Continue, Journal, full-profile backup v2 and Journey panel verified; full campaign not manually played. |
| Horror atmosphere | **8.0 / 10** | Adaptive fog/vignette/grain, danger HUD and adaptive score verified; pacing not human-tested. |
| Enemy AI | **7.5 / 10** | Existing AI + fairness guard; every state not individually exercised. |
| Sound | **8.0 / 10** | Offline WebAudio, SFX/ambient/voice probes pass; real-device mix not auditioned. |
| Controls | **8.0 / 10** | WASD, touch look, hardware Back and gamepad settings verified; all touch controls/screen sizes not tested. |
| Performance | **7.0 / 10** | Lightweight layers + FPS option; no sustained real-device profile. |
| Stability | **8.8 / 10** | Browser 24/24 and Android 22/22 PASS, zero errors/crashes/failed loads; short-duration runs only. |
| **Overall** | **8.2 / 10 (provisional)** | Strong, offline, audit-verified horror build with complete profile portability. **Not 9.5**: physical-device profiling, exhaustive manual mission/AI/ending QA and professional art/audio polish are still required. |

---

## 4. Remaining work for a truthful 9.5/10

1. Physical-device testing on at least one mid-range and one low-end Android phone.
2. Manual end-to-end playthrough of all five missions, puzzles, keys/switches, checkpoints, failure/restart and every ending.
3. Exercise every enemy AI state and verify fairness/navigation in real play.
4. Real-device FPS, startup, memory and battery profiling; optimize measured bottlenecks only.
5. Audition/polish the final audio mix and raise art/texture/model fidelity for a higher visual rating.
6. For Play Store distribution, supply the author's private keystore for a release-signed build.
