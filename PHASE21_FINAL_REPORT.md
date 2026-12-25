# KOMAL HORROR 5.6 — Definitive Edition 2.3.0 Apex final delivery

**Date:** 2026-12-25  
**Branch:** `appjet`  
**Game version:** Definitive Edition **2.3.0** (Apex Comfort & Coach layer)  
**Verified source commit:** `3ccc45cf48123af7b78a8f86db8956b134b865f9`  
**Verified GitHub Actions run:** [51785989023 (#105)](https://github.com/msarimkhan986-ctrl/pro/actions/runs/51785989023) — `build-apk` **success**, `emulator-audit` **success**  
**Final APK:** [Komal-Horror-5.6-debug.apk](https://github.com/msarimkhan986-ctrl/pro/releases/download/komal-horror-5.6-apk/Komal-Horror-5.6-debug.apk) — **3,595,610 bytes**, SHA-256 `af2ac523e78b43e2ec7f2bf86d45cd653e4d6a81ecd2d1820658ea30d38404ae`  
**Release page:** [komal-horror-5.6-apk](https://github.com/msarimkhan986-ctrl/pro/releases/tag/komal-horror-5.6-apk)  
**Embedded / working game:** SHA-256 `c1a8c6d51dfc722b2d073f4af346dd96dee982d1047cd498fdd6639028e5605d` (3,569,839 bytes; byte-identical Android asset and `Komal-5.6.html`)  
**Original source backup:** `backups/komal-horror-5.6-source/Komal-5.6.html` — SHA-256 `3017b12e07364ec165a27526224970b17fe70cf789ea9c196f9a6cdd01d634de`, **unchanged**

---

## 1. What changed in 2.3.0

- **New Apex Comfort & Coach layer** (`upgrade/komal-apex.js`, injected by `tools/apply-komal-apex.py` as an idempotent marked block after the 2.2 layer):
  - **Readability:** live text size Normal / Large / XL for subtitles, tutorial and big titles (verified 20 px → 28 px for XL).
  - **High contrast:** optional high-contrast subtitle backing (`rgba(0,0,0,0.86)`).
  - **Reduced motion:** disables UI transitions (verified computed transition duration `0.0001s`).
  - **Live Field Coach:** 4 contextual offline tips for stealth/listening, noise while sprinting, stamina and interactions; shown only during play, non-blocking (`pointer-events:none`) and dismissible.
  - **Comfort & Coach panel** accessible from in-game pause; prefs persist in `komal-apex-prefs-v1` and are included in the 2.2 full-profile backup allowlist.
  - Public runtime API: `window.__KHA` with `version`, `status()`, `open()`, `close()`, `setPrefs()`, `nextTip()`, `resetPrefs()`.
- **Definitive 2.2 layer preserved:** gamepad, Field Journal, Campaign Journey & Mastery, Save Vault, checksum-protected full-profile backup v2.
- **Regression coverage extended:**
  - Browser audit: new **T13** verifies text scaling, high contrast, reduced motion, 4 coach tips, persisted prefs, profile-backup inclusion, overlay close and pause launcher.
  - Android emulator audit: new **T13** verifies the same Apex layer offline inside Android WebView.
  - CI `GAME_SHA256` pinned to `c1a8c6d5…5605d`.

---

## 2. Verification results (PASS / FAIL / NOT TESTED)

### Offline browser audit — PASS (25/25, ALL PASSED)
`node tools/audit-browser.cjs` (exit 0):
- 0 external network requests, 0 failed resource loads, 0 uncaught JS errors, 0 console errors.
- Game ID, New Game, 3D render, WASD movement, audio/SFX/voice, save/Continue, Atmosphere+ compass/danger HUD, Definitive 2.2 Field Journal/Journey/backup v2, gamepad, lifecycle and **new 2.3.0 Apex layer** all PASS.
- Native pointer-lock camera look remains **NOT TESTED** in headless Chromium (no yaw change); touch camera look is verified on Android emulator.

### Android emulator audit — PASS (23/23, ALL PASSED)
Android API 34 x86_64 emulator; release audit [ANDROID_EMULATOR_AUDIT.txt](https://github.com/msarimkhan986-ctrl/pro/releases/download/komal-horror-5.6-apk/ANDROID_EMULATOR_AUDIT.txt) — **12,442 bytes**, SHA-256 `8df6e80bef3bd9321ebd14e60a0382545943d50ac29cc3f14986c673ddc86a1a`.

| Task | Status | Evidence summary |
|---|---|---|
| T4 Game ID creation | **PASS** | ID persisted, main menu opened, `bNewVisible=true`. |
| T5 New Game | **PASS** | `mode=play`, HUD visible, offline intro → play. |
| T6 Hardware Back pause/resume | **PASS** | Back opens pause; Back resumes gameplay. |
| T6 Game loop | **PASS** | `dt=0.450s` over 700 ms. |
| T6 3D rendering | **PASS** | 720×1280 emulator screenshot, avg 55, 85.5% lit pixels. |
| T6 WASD movement | **PASS** | Player moved 1.430 units in 1.6 s. |
| T6 Touch camera drag | **PASS** | Yaw `0.000 → -0.464`. |
| T7 AudioContext | **PASS** | Running at 48 kHz, 20 starts, destination connected. |
| T7 SFX signal | **PASS** | Starts 20→21, peak 1, no errors. |
| T7 Voice engine | **PASS** | `speak('dhoond') → true`, starts 21→22, peak 0.81318, no errors. |
| T7 Ambient audio | **PASS** | Peak 0.9744. |
| T8 Save + Continue across reload | **PASS** | Save persisted (1,023 bytes); position restored (`dPos=0`). |
| T12 Definitive 2.2 + Journey + backup v2 | **PASS** | Version `2.2.0`, 12 journey stats, 6 mission chips, vault valid, backup v2 checksum-protected. |
| T12b Android lifecycle | **PASS** | Background saves+pauses; foreground restores cleanly. |
| T13 Definitive 2.3.0 Apex Comfort & Coach | **PASS** | Version `2.3.0`, panel opens/closes, 20 px → 28 px scaling, high contrast, reduced motion, 4 tips cycle, prefs in profile backup. |
| T9 Offline | **PASS** | `nonFileRequests=0`, all 20 requests file-based. |
| T10 Resource loads | **PASS** | `failed=0`. |
| T10 Uncaught JS errors | **PASS** | `pageErrors=0`. |
| T10 Console errors | **PASS** | `consoleErrors=0`. |
| T10 Renderer crash | **PASS** | No WebView renderer crash. |
| T10 Process alive | **PASS** | PID 3590 alive after audit. |
| T10 Fatal logcat | **PASS** | `fatalLines=0`. |

### APK integrity — PASS
Release APK downloaded fresh from GitHub Releases and verified:
- File size 3,595,610 bytes; SHA-256 `af2ac523…04ae`.
- Extracted `assets/Komal-5.6.html` SHA-256 `c1a8c6d5…5605d` matches committed `Komal-5.6.html` byte-for-byte.
- Original backup SHA-256 still `3017b12e…d634de` (unchanged).

### Dependency security scan — PASS
OSV-Scanner 2.7.0: 213 resolved packages checked, **0 findings** (0 high/critical; dependency files unchanged so cached result reused). Covers known dependency advisories only, not proof of complete source/runtime security.

### NOT TESTED (honest limitations)
- Physical Android phone/tablet; verification is on an API 34 x86_64 emulator only.
- Manual end-to-end playthrough of all five missions, every puzzle, checkpoint, failure/restart path and all three endings.
- Individual exercise of every enemy AI state in live gameplay.
- Multiple screen sizes/resolutions, long-run stability, battery and FPS profiling on real hardware.
- Human audio-mix audition on phone speakers/headphones.
- Native mouse pointer-lock look in headless browser (touch look verified on emulator).
- Play Store release signing (self-signed debug APK for sideloading; no author keystore available).

---

## 3. Honest ratings (not a 9.5/10 claim)

| Category | Rating | Basis |
|---|---|---|
| Graphics | **7.5 / 10** | 3D rendering verified non-black/atmospheric; procedural assets are not AAA fidelity. |
| Gameplay | **8.3 / 10** | Game ID, New Game, controls, save/Continue, Journey, backup v2 and Field Coach verified; full campaign not manually played. |
| Horror atmosphere | **8.0 / 10** | Adaptive fog/vignette/grain, danger HUD and adaptive score verified; pacing not human-tested. |
| Enemy AI | **7.5 / 10** | Existing AI + fairness guard; every state not individually exercised. |
| Sound | **8.0 / 10** | Offline WebAudio, SFX/ambient/voice probes pass; real-device mix not auditioned. |
| Controls | **8.2 / 10** | WASD, touch look, hardware Back, gamepad settings and readability modes verified; all touch controls/screen sizes not tested. |
| Performance | **7.0 / 10** | Lightweight layers + FPS option; no sustained real-device profile. |
| Stability | **8.9 / 10** | Browser 25/25 and Android 23/23 PASS, zero errors/crashes/failed loads; short-duration runs only. |
| **Overall** | **8.3 / 10 (provisional)** | Strong, offline, audit-verified horror build with complete profile portability and new comfort/coach layer. **Not 9.5**: physical-device profiling, exhaustive manual mission/AI/ending QA and professional art/audio polish are still required. |

---

## 4. Remaining work for a truthful 9.5/10

1. Physical-device testing on at least one mid-range and one low-end Android phone.
2. Manual end-to-end playthrough of all five missions, puzzles, keys/switches, checkpoints, failure/restart and every ending.
3. Exercise every enemy AI state and verify fairness/navigation in real play.
4. Real-device FPS, startup, memory and battery profiling; optimize measured bottlenecks only.
5. Audition/polish the final audio mix and raise art/texture/model fidelity for a higher visual rating.
6. For Play Store distribution, supply the author's private keystore for a release-signed build.
