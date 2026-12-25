# KOMAL HORROR 5.6 — Definitive Edition 2.4.0 Tactical Audio & Telemetry final delivery

**Date:** 2026-12-25  
**Branch:** `appjet`  
**Game version:** Definitive Edition **2.4.0** (Tactical Audio & Telemetry layer)  
**Verified source commit:** `854a11e943cc0158f11aac46dc09844eb5d1155b`  
**Verified GitHub Actions run:** [51791447207](https://github.com/msarimkhan986-ctrl/pro/actions/runs/51791447207) — `build-apk` **success**, `emulator-audit` **success**  
**Final APK:** [Komal-Horror-5.6-debug.apk](https://github.com/msarimkhan986-ctrl/pro/releases/download/komal-horror-5.6-apk/Komal-Horror-5.6-debug.apk) — **3,622,002 bytes**, SHA-256 `d1216113192815498149aea71b4e6d2e5c66a04d6592727841693012de5b7ebd`  
**Release page:** [komal-horror-5.6-apk](https://github.com/msarimkhan986-ctrl/pro/releases/tag/komal-horror-5.6-apk)  
**Embedded / working game:** SHA-256 `6c2e86cb30fa463e582c380728dd501b909487f4f8738350593e0627bc5c1228` (3,596,230 bytes; byte-identical Android asset and `Komal-5.6.html`, and byte-identical to the file extracted from the fresh APK)  
**Original source backup:** `backups/komal-horror-5.6-source/Komal-5.6.html` — SHA-256 `3017b12e07364ec165a27526224970b17fe70cf789ea9c196f9a6cdd01d634de`, **unchanged**

---

## 1. What changed in 2.4.0

- **New off-line Tactical Audio & Telemetry layer** (`upgrade/komal-tactical.js`, injected by `tools/apply-komal-tactical.py` as an idempotent marked block after the 2.3 Apex layer):
  - **Threat Radar:** live relative threat bearing/distance readout (e.g. `HUNTED · CHASE · 5m · bearing 75°`) and directional arrow.
  - **Noise Meter:** walk/sprint/crouch noise percentage so the player can manage detection risk.
  - **Spatial Threat Cue:** stereo WebAudio cue driven by threat bearing/distance when audio is running; silent and safe when muted/disabled.
  - **AI Telemetry:** live enemy state, transition count, chases and closest approach tracking for the Run Report.
  - **Run Report:** session summary (`AI transitions`, `chases`, `Closest approach`, recent states, spatial cue status, `Offline: yes · no network requests`).
  - **Controls:** every aid toggles off independently; HUD hides when all are off; preferences persist in `komal-tactical-prefs-v1` and are included in the 2.2 full-profile backup allowlist.
  - Public runtime API: `window.__KHT` with `version`, `status()`, `refresh()`, `open()`, `close()`, `setPrefs()`, `resetPrefs()`.
- **Previously delivered layers preserved:** 2.3 Apex Comfort & Coach (readability, high contrast, reduced motion, Field Coach), 2.2 Field Journal/Journey/Save Vault/full-profile backup v2/gamepad, atmosphere/compass/danger HUD, offline audio and voice.
- **Regression coverage extended:**
  - Browser audit: new **T14** validates version, panel, threat radar, noise meter, spatial cue, AI telemetry, Run Report, pref persistence, backup inclusion and off-state.
  - Android emulator audit: new **T14** validates the same layer inside Android WebView; T14 setup explicitly resumes gameplay after T12's intentional lifecycle pause (`#pRes` click, `KEYCODE_BACK` fallback).
  - CI `GAME_SHA256` pinned to `6c2e86cb…c1228`.

---

## 2. Verification results (PASS / FAIL / NOT TESTED)

### Offline browser audit — PASS (ALL PASSED, 0 failures)
`node tools/audit-browser.cjs` (exit 0):
- 0 external network requests, 0 failed resource loads, 0 uncaught JS errors, 0 console errors.
- Game ID, New Game, 3D render, movement, audio/SFX/voice, save/Continue, Atmosphere HUD, Definitive 2.2 layer, 2.3 Apex layer and **new 2.4.0 Tactical layer** all PASS.
- Native pointer-lock camera look remains **NOT TESTED** in headless Chromium; touch camera look is verified on Android emulator.

### Android emulator audit — PASS (23/23, ALL PASSED)
Android API 34 x86_64 emulator; fresh release audit [ANDROID_EMULATOR_AUDIT.txt](https://github.com/msarimkhan986-ctrl/pro/releases/download/komal-horror-5.6-apk/ANDROID_EMULATOR_AUDIT.txt) — **16,853 bytes**, SHA-256 `b207b047ef4ca464535916dd32b97b20dfd529d94d92890c6323a1b53e3df62c`, ending with `ANDROID AUDIT RESULT: ALL PASSED`.

| Task | Status | Evidence summary |
|---|---|---|
| T4 Game ID creation | **PASS** | ID persisted, main menu opened, `bNewVisible=true`. |
| T5 New Game | **PASS** | `mode=play`, HUD visible, offline intro → play. |
| T6 Hardware Back pause/resume | **PASS** | Back opens pause; Back resumes gameplay. |
| T6 Game loop | **PASS** | `dt=0.650s` over 1400 ms. |
| T6 3D rendering | **PASS** | 720×1280 emulator screenshot, avg 54, 85.3% lit pixels. |
| T6 WASD movement | **PASS** | Player moved 1.409 units in 1.6 s. |
| T6 Touch camera drag | **PASS** | Yaw `0.000 → -0.464`. |
| T7 AudioContext | **PASS** | Running at 48 kHz, 20 starts, destination connected. |
| T7 SFX signal | **PASS** | Starts 20→21, peak 1, no errors. |
| T7 Voice engine | **PASS** | `speak('dhoond') → true`, starts 21→22, peak 1, no errors. |
| T7 Ambient audio | **PASS** | Peak 0.99925. |
| T8 Save + Continue across reload | **PASS** | Save persisted (1,023 bytes); position restored (`dPos=0`). |
| T12 Definitive 2.2 layer | **PASS** | Version `2.2.0`, 12 journey stats, 6 mission chips, vault valid, backup v2 checksum-protected. |
| T12b Android lifecycle | **PASS** | Background saves+pauses; foreground restores cleanly. |
| T13 Definitive 2.3.0 Apex layer | **PASS** | Panel opens/closes, 20 px → 28 px scaling, high contrast, reduced motion, 4 tips cycle, prefs in profile backup. |
| T14 Definitive 2.4.0 Tactical layer | **PASS** | `mode0=play`; `HUNTED · CHASE` at 5.1 m / bearing 74.7°; `noise=Sprint 100%`; AI telemetry `chases=1`; audio running `cueGain=0.127`; prefs persisted and in backup; all-off state hides HUD and zeroes cue gain. |
| T9 Offline | **PASS** | `nonFileRequests=0`, all 21 requests file-based. |
| T10 Resource loads | **PASS** | `failed=0`. |
| T10 Uncaught JS errors | **PASS** | `pageErrors=0`. |
| T10 Console errors | **PASS** | `consoleErrors=0`. |
| T10 Renderer crash | **PASS** | No WebView renderer crash. |
| T10 Process alive | **PASS** | PID 3474 alive after audit. |
| T10 Fatal logcat | **PASS** | `fatalLines=0`. |

### APK integrity — PASS
Fresh release APK downloaded and verified:
- File size 3,622,002 bytes; SHA-256 `d1216113192815498149aea71b4e6d2e5c66a04d6592727841693012de5b7ebd`.
- Extracted `assets/Komal-5.6.html` SHA-256 `6c2e86cb…c1228` matches committed `Komal-5.6.html` and Android asset byte-for-byte.
- Original backup SHA-256 still `3017b12e…d634de` (unchanged).

### Dependency security scan — PASS
OSV-Scanner 2.7.0 on current revision: 213 resolved packages checked, **0 findings** (0 high/critical). Covers known dependency advisories only, not proof of complete source/runtime security.

### NOT TESTED (honest limitations)
- Physical Android phone/tablet; verification is on an API 34 x86_64 emulator only.
- Manual end-to-end playthrough of all five missions, every puzzle, checkpoint, failure/restart path and all endings.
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
| Gameplay | **8.4 / 10** | Game ID, New Game, controls, save/Continue, Journey, backup, Field Coach and tactical survival feedback verified; full campaign not manually played. |
| Horror atmosphere | **8.2 / 10** | Adaptive fog/vignette/grain, danger HUD, adaptive score and stereo threat cue verified; pacing not human-tested. |
| Enemy AI | **7.6 / 10** | Existing AI state machine plus fairness guard and new telemetry; every state not individually played. |
| Sound | **8.5 / 10** | Offline WebAudio, SFX/ambient/voice probes and spatial cue pass; real-device mix not auditioned. |
| Controls | **8.2 / 10** | WASD, touch look, hardware Back, gamepad settings, readability modes verified; all touch controls/screen sizes not tested. |
| Performance | **7.1 / 10** | Lightweight layers + FPS option; no sustained real-device profile. |
| Stability | **9.0 / 10** | Browser audit ALL PASSED and Android 23/23 PASS, zero errors/crashes/failed loads; short-duration runs only. |
| **Overall** | **8.4 / 10 (provisional)** | Strong, fully offline, audit-verified horror build with profile portability, comfort/coach controls and tactical audio/telemetry. **Not 9.5**: physical-device profiling, exhaustive manual mission/AI/ending QA and professional art/audio polish are still required. |

---

## 4. Remaining work for a truthful 9.5/10

1. Physical-device testing on at least one mid-range and one low-end Android phone.
2. Manual end-to-end playthrough of all five missions, puzzles, keys/switches, checkpoints, failure/restart and every ending.
3. Exercise every enemy AI state and verify fairness/navigation in real play.
4. Real-device FPS, startup, memory and battery profiling; optimize measured bottlenecks only.
5. Audition/polish the final audio mix and raise art/texture/model fidelity for a higher visual rating.
6. For Play Store distribution, supply the author's private keystore for a release-signed build.
