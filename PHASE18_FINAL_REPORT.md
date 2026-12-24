# KOMAL HORROR 5.6 — Definitive Edition 2.0 final delivery (Phase 18)

**Date:** 2026-12-24  
**Branch:** `appjet`  
**Final source commit:** `624492b` (`Edit tools/audit-android.cjs`, latest game source `1829787`)  
**Verified GitHub Actions run:** [51646907699](https://github.com/msarimkhan986-ctrl/pro/actions/runs/51646907699) (#98)  
**Final APK:** [Komal-Horror-5.6-debug.apk](https://github.com/msarimkhan986-ctrl/pro/releases/download/komal-horror-5.6-apk/Komal-Horror-5.6-debug.apk)  
**Release page:** [komal-horror-5.6-apk](https://github.com/msarimkhan986-ctrl/pro/releases/tag/komal-horror-5.6-apk)

---

## 1. Verified artifact hashes

| Item | Value |
|---|---|
| APK size | **3,560,298 bytes** (3.40 MB) |
| APK SHA-256 | `492376de83d04320070309d234379412fd9b6ef360931279d55033e1e3dd8a1f` |
| Embedded `assets/Komal-5.6.html` SHA-256 | `78ef65de1326569629780acd4380f4401a19d0062fc6ed5a989f0ca4a07a6a5b` |
| Working HTML SHA-256 | `78ef65de1326569629780acd4380f4401a19d0062fc6ed5a989f0ca4a07a6a5b` |
| Original verified backup SHA-256 | `3017b12e07364ec165a27526224970b17fe70cf789ea9c196f9a6cdd01d634de` (unchanged) |
| Emulator audit asset | 10,058 bytes; SHA-256 `51af8f08b62f3d076d628fa072d54544744d009843a6f5e3306d6ca0f4a1ddc1` |
| Emulator audit result | **`ANDROID AUDIT RESULT: ALL PASSED` — 21/21 PASS** |

The downloaded release APK, its extracted game HTML and its embedded game HTML were verified against the hashes above. Original backup remains byte-for-byte unchanged.

---

## 2. Added in Definitive Edition 2.0

The new offline layer is injected by `tools/apply-komal-definitive.py` from `upgrade/komal-definitive.js`:

- **Gamepad controller support** — standard controller mapping for movement, look, interact, pause and journal; sensitivity and toggle in settings. Polling runs on an independent 30 ms timer so release edges, pause/resume and right-stick look stay reliable even when software WebGL rendering frames are slow.
- **Field Journal overlay** — live run summary showing mission/day/mode and objective notes, accessible from menu/HUD and keyboard shortcut.
- **Offline Save Vault** — automatic export/backup of saves to local storage with integrity summary, visible save count and manual backup/import controls.
- **FPS / performance HUD option** — toggleable on-screen FPS readout; fixed its update path so the counter updates during play.
- **Settings expansion** — controller enabled, gamepad sensitivity and FPS toggle persisted offline.
- **Background/resume reliability** — Android `onPause` invokes the offline `__KHD.prepareBackground()` hook to flush the save and pause cleanly; `onResume` restores fullscreen/immersive state. Browser `visibilitychange`/`pagehide` paths use the same save-safe pause path.
- **Android audit coverage** — `T12` added to `tools/audit-android.cjs`, asserting the Definitive layer is bundled, Journal opens, live stats render and the offline save vault is valid; `T12b` verifies the background→foreground save/pause/resume lifecycle end-to-end on the emulator.
- **Browser audit coverage** — suite expanded to **23 checks** with deterministic controller test timing; all 23 pass.

These features are layered around the existing game without rebuilding the original art/level geometry, consistent with the prior report's scope.

---

## 3. Verification results (PASS / FAIL / NOT TESTED)

### Automated browser audit — **PASS (23/23, 0 FAIL, 0 NOT TESTED)**

Run `node tools/audit-browser.cjs` against the final HTML `78ef65de…a6a5b`:

- 0 network/external requests, 0 failed resource loads, 0 uncaught JS errors, 0 console errors.
- Game ID, New Game, 3D rendering, movement, touch look, audio/SFX/voice, save/Continue, Atmosphere+ and Definitive Journal/settings/vault checks pass.
- Only harmless three.js `THREE.Material map` warnings were observed.

### Android emulator audit — **PASS (21/21, 0 FAIL, 0 NOT TESTED)**

Latest release audit output (`ANDROID_EMULATOR_AUDIT.txt`) on Android API 34 x86_64 emulator:

| Task | Status | Evidence summary |
|---|---|---|
| T4 Game ID creation | **PASS** | ID persisted, main menu opens, `bNewVisible=true`. |
| T5 New Game | **PASS** | `mode=play`, HUD visible, offline (`intro -> play`). |
| T6 Hardware Back pause/resume | **PASS** | Pause opens, Back resumes play. |
| T6 Game loop | **PASS** | `dt=0.450s` over 700 ms. |
| T6 3D rendering | **PASS** | 720x1280 screenshot non-black, 85.5% lit pixels. |
| T6 WASD movement | **PASS** | Player moved 2.520 units in 1.6s. |
| T6 Touch camera drag | **PASS** | Yaw `0 -> -0.464`. |
| T7 AudioContext | **PASS** | Running at 48 kHz, 20 starts, destination connected. |
| T7 SFX signal | **PASS** | Peak 0.95932, starts 21->22, no errors. |
| T7 Voice engine | **PASS** | `speak('dhoond')` returned true, starts 22->23, peak 1. |
| T7 Ambient audio | **PASS** | Peak 1. |
| T8 Save + Continue across reload | **PASS** | Save persisted (1022 bytes), position restored exactly (`dPos=0`). |
| **T12 Definitive layer** | **PASS** | Journal opened/closed, live stats rendered, save vault valid (`count=1`, `valid=true`, `sum=e39d1f39`). |
| **T12b Android lifecycle** | **PASS** | Background saved+paused (`mode=pause`, save present) and foreground restored (`backgrounds=1`, `foregrounds=1`). |
| T9 Offline | **PASS** | `nonFileRequests=0`, all 20 requests file-based. |
| T10 Resource loads | **PASS** | `failed=0`. |
| T10 JavaScript errors | **PASS** | `pageErrors=0`. |
| T10 Console errors | **PASS** | `consoleErrors=0`. |
| T10 Renderer crash | **PASS** | No WebView renderer crash. |
| T10 Process alive | **PASS** | PID 3569 alive after audit. |
| T10 Fatal logcat | **PASS** | `fatalLines=0`. |

**Limitations of this verification:** the Android audit ran on an API 34 x86_64 emulator only. A physical phone, full manual playthrough of all five missions/puzzles/endings, every enemy AI state, multiple screen sizes, long-run stability and real-device FPS/battery profiling remain **NOT TESTED**. Those are not claimed complete.

---

## 4. Honest provisional ratings (not a 9.5/10 claim)

| Category | Rating | Basis / limitation |
|---|---|---|
| Graphics | **7.5 / 10** | 3D renderer and atmosphere layer verified non-black and non-trivial; original models/textures not rebuilt into higher-fidelity art. |
| Gameplay | **8.0 / 10** | Game ID, New Game, core loop, WASD/touch, save/Continue, gamepad mapping and journal verified; full mission playthrough not manually tested. |
| Horror atmosphere | **8.0 / 10** | Adaptive fog/vignette/grain, danger HUD and procedural score implemented and browser-verified; balance/pacing not human-tested. |
| Enemy AI | **7.5 / 10** | Existing AI plus fairness guard; every AI state not individually exercised. |
| Sound | **8.0 / 10** | Offline WebAudio, audible SFX/ambient/voice probes and adaptive score passed; human mix on real speakers not auditioned. |
| Controls | **8.0 / 10** | WASD, touch camera drag, hardware Back pause/resume, gamepad settings verified; every touch control/screen size not tested. |
| Performance | **7.0 / 10** | FPS HUD option + lightweight layers; no sustained real-device FPS/memory/battery profile exists. Emulator WebGL is not representative. |
| Stability | **8.5 / 10** | Browser 23/23 and Android 21/21 PASS with zero JS/console errors, failed loads, renderer crashes or fatal logcat; short-duration only. |
| **Overall** | **8.0 / 10 (provisional)** | A solid, offline, automated-audit-verified WebView horror build with Definitive 2.0 usability features. **Not 9.5/10**: that requires physical-device profiling, exhaustive manual mission/AI/ending QA and professional art/audio polish. |

---

## 5. Remaining work for a truthful 9.5/10

1. Physical Android device testing across at least one mid-range phone and one low-end phone.
2. Manual end-to-end playthrough of all five missions, puzzles, keys/switches, checkpoints, failures and every ending.
3. Exercise every enemy AI state and verify fairness/navigation in real play.
4. Real-device FPS, startup time, memory and battery profiling; optimize only where measured.
5. Audition final audio mix on phone speakers/headphones and polish art/texture/model fidelity if a higher visual score is required.
6. Debug-signed APK is suitable for sideloading; Play Store release needs the author's private keystore.

---

## 6. Reproducibility and source notes

- Build workflow: `.github/workflows/build-android-apk.yml` (builds APK, injects/verifies game asset, runs emulator audit, publishes release assets).
- Upgrade source: `upgrade/komal-upgrade.js` (Atmosphere+ v1.1.0), `upgrade/komal-definitive.js` (Definitive Edition 2.0).
- Injectors: `tools/apply-komal-upgrade.py`, `tools/apply-komal-definitive.py`.
- Audits: `node tools/audit-browser.cjs`; Android audit harness `tools/audit-android.cjs` driven by CI.
- Dependency security scan: **PASS** (OSV-Scanner 2.7.0, 213 resolved packages checked, 0 findings; dependency files unchanged by the lifecycle reliability and Android audit fixes).
- Every rebuild re-signs the APK with fresh signing timestamps, so the APK file SHA-256 changes per build; the embedded game hash and original backup hash are the stable content checks.
