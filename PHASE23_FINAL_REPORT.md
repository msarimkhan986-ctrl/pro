# KOMAL HORROR 5.6 — PHASE 23 FINAL REPORT

**Definitive Edition 2.5.0 — Cinematic Director & Field Guide**
Date: 2026-12-25 (UTC)

---

## 1. What changed in this pass

### New 2.5.0 Cinematic Director & Field Guide layer (`upgrade/komal-cinematic.js`)
- Render quality presets: **Low / Balanced / High / Ultra** controlling renderer pixel ratio (`low ≈ 0.62× base`, `ultra ≈ 1.2× base`).
- Adaptive quality guard that steps resolution down/up from measured frame rate, with live status readout.
- Optional atmospheric overlays: dust motes, film grade, danger pulse (`watch`/`hunt`), cinematic letterbox.
- Live **Field Guide** panel: current mission brief, objective, HP/stamina/battery/threat/torch stats and contextual horror tip.
- Preferences persisted in `komal-cinematic-prefs-v1` and included in the checksum-protected profile backup.
- Panel opens from pause menu, closes with Escape, and all effects are fully switchable off.

### Audit fixes after the first 2.5.0 test run
- Overlay `#khcFx` state now clears completely when every visual effect is disabled (fixes stale `on`/`letterbox` class bug).
- Visual overlay refresh now runs from prefs/UI/open/close paths, so toggling off immediately restores clean screen state.
- Performance hardening:
  - Replaced large animated `box-shadow` danger pulse with a lightweight radial-gradient opacity pulse.
  - Dust canvas buffer capped (max ~900 px logical width, DPR ≤ 1).
  - Dust particle count reduced (26/44/64/92 for low→ultra) and redraw throttled to ~110 ms.
  - Forced synchronous dust redraw on refresh so deterministic state checks can inspect real particles.
- Browser audit now prints concise `FAIL_CHECK` diagnostics for any future failure.

### Rebuild and artifacts
- `upgrade/komal-cinematic.js` reinjected into both `Komal-5.6.html` and `android-app/app/src/main/assets/Komal-5.6.html` (3,630,654 bytes each).
- Working game SHA-256: `ad874e33b9c3afa067732cd60644df03c22272e3a0c0c864d0f4c96c58c5593a`.
- Original backup `backups/komal-horror-5.6-source/Komal-5.6.html` untouched: `3017b12e07364ec165a27526224970b17fe70cf789ea9c196f9a6cdd01d634de`.
- Workflow hash guards corrected: `BACKUP_GAME_SHA256` = original backup hash, `GAME_SHA256` = current working game hash.

---

## 2. Verification results

### Browser audit (offline local Chromium, revision 11) — **ALL PASSED**
Command: `node --check tools/audit-browser.cjs && node --check tools/audit-android.cjs && node tools/audit-browser.cjs`
- T4 Game ID creation — PASS
- T5 New Game reaches play mode offline — PASS (`mode=play`, HUD visible)
- T6 game loop, non-black 3D render, WASD movement, mouse look — PASS
- T7 offline AudioContext, audible SFX, eSpeak voice, ambient audio — PASS
- T8 save → page reload → Continue restores position/mission — PASS
- T9 zero network/external requests (`nonFileRequests=0`) — PASS
- T10 zero failed resources, uncaught JS errors, console errors, renderer crash — PASS
- T11 Atmosphere+ layer + compass/danger HUD + panel round-trip — PASS
- T12 Definitive 2.2 Journal, Campaign Journey, backup v2 checksum — PASS
- T13 Apex Comfort & Coach layer — PASS
- T14 Tactical Audio & Telemetry layer — PASS (`HUNTED · CHASE`, noise 100%, cue gain 0.127)
- T15 Cinematic Director & Field Guide layer — PASS:
  - base pixel ratio 1, low 0.62, ultra 1.2
  - dust particles drawn (`dustLit=13`), pulse `hunt`, letterbox active
  - all-off state: `overlayOn=false`, `letterbox=false`, `dustOff=true`, `gradeOff=true`, `fxOff=true`
  - prefs persisted and present in backup

### Android CI + emulator audit — **SUCCESS**
GitHub Actions run: `51800559041` on commit `65a8cf826` (branch `appjet`)
- `build-apk` job — **success** (19/19 steps)
- `emulator-audit` job — **success**
- Android audit result: **ANDROID AUDIT RESULT: ALL PASSED — 25/25 checks PASS, 0 FAIL**
- Device: Android API 34 x86_64 emulator, real Android System WebView over CDP

| Task | Status | Evidence summary |
|---|---|---|
| T4 Game ID creation | **PASS** | ID persisted, main menu opened, `bNewVisible=true`. |
| T5 New Game | **PASS** | `mode=play`, HUD visible, offline intro → play. |
| T6 Hardware Back pause/resume | **PASS** | Back opens pause; Back resumes gameplay. |
| T6 Game loop | **PASS** | `dt=0.817s` over 1400 ms. |
| T6 3D rendering | **PASS** | 720×1280 real emulator screenshot, avg 46, 85.3% lit pixels. |
| T6 WASD movement | **PASS** | Player moved 2.444 units in 1.6 s. |
| T6 Touch camera drag | **PASS** | Yaw `0.000 → -0.464`. |
| T7 AudioContext | **PASS** | Running at 48 kHz, 21 starts, destination connected. |
| T7 SFX signal | **PASS** | Starts 21→22, peak 0.937, no errors. |
| T7 Voice engine | **PASS** | `speak('dhoond') → true`, starts 22→23, peak 1, no errors. |
| T7 Ambient audio | **PASS** | Peak 0.99445. |
| T8 Save + Continue across reload | **PASS** | Save persisted (1,022 bytes); position restored (`dPos=0`). |
| T12 Definitive 2.2 layer | **PASS** | Journal, journey stats, mission chips, vault and backup v2 checksum valid. |
| T12b Android lifecycle | **PASS** | Background saves+pauses; foreground restores cleanly. |
| T13 Definitive 2.3.0 Apex layer | **PASS** | Readability/high-contrast/reduced motion/coach prefs persist in backup. |
| T14 Definitive 2.4.0 Tactical layer | **PASS** | Threat radar, noise meter, stereo cue, AI telemetry and Run Report verified offline. |
| T15 Definitive 2.5.0 Cinematic layer | **PASS** | `base=1`, `lowPr=0.62`, `ultraPr=1.2`, dust lit 16, pulse `hunt`, `fxOff=true`, prefs in backup; emulator readout 15 fps at High on 324×514 canvas. |
| T9 Offline | **PASS** | `nonFileRequests=0`, all 21 requests local file-based. |
| T10 Resource loads | **PASS** | `failed=0`. |
| T10 Uncaught JS errors | **PASS** | `pageErrors=0`. |
| T10 Console errors | **PASS** | `consoleErrors=0` (non-fatal Three.js `map` warnings only). |
| T10 WebView renderer crash | **PASS** | None. |
| T10 Process alive | **PASS** | PID 3623 alive after full audit. |
| T10 Fatal logcat | **PASS** | `fatalLines=0`. |

### APK integrity — **PASS**
Fresh release asset downloaded and verified:
- URL: https://github.com/msarimkhan986-ctrl/pro/releases/download/komal-horror-5.6-apk/Komal-Horror-5.6-debug.apk
- Size: **3,656,426 bytes**
- APK SHA-256: `87ac1c646379f3b8085d36bee1263fc91bcbe72d2f1f9aff554f15e1e165876d`
- Embedded `assets/Komal-5.6.html`: 3,630,654 bytes, SHA-256 `ad874e33b9c3afa067732cd60644df03c22272e3a0c0c864d0f4c96c58c5593a` — matches committed working game byte-for-byte.
- Original backup remains unchanged: `3017b12e07364ec165a27526224970b17fe70cf789ea9c196f9a6cdd01d634de`.
- Emulator audit report asset: 23,874 bytes, SHA-256 `9006511087c4cadf87d03a9aa6e3a10109689065d4e668aa96e4fa50215635e1`
  https://github.com/msarimkhan986-ctrl/pro/releases/download/komal-horror-5.6-apk/ANDROID_EMULATOR_AUDIT.txt

### Dependency security scan — **PASS**
OSV-Scanner 2.7.0 on revision 11: 213 resolved Maven packages checked, **0 findings** (0 high/critical). This covers known dependency advisories only; it is not proof of complete source/runtime security.

### Install instructions (Android)
1. Download `Komal-Horror-5.6-debug.apk` from the release link above on your Android phone.
2. Allow "Install unknown apps" for your browser/file manager if prompted.
3. Open the APK and install (self-signed debug build).
4. Launch **Komal Horror 5.6**; create/enter a Game ID, press **New Game**.
5. Game runs fully offline from bundled assets; no internet permission or server needed.

---

## 3. NOT TESTED (honest limitations)
- Physical Android phone/tablet; verification is on an API 34 x86_64 emulator only.
- Manual end-to-end playthrough of all five missions, every puzzle, checkpoint, failure/restart path and all endings.
- Individual exercise of every enemy AI state in live long-session gameplay.
- Multiple real-device screen sizes/resolutions, long-run stability, battery and sustained FPS profiling.
- Human audio-mix audition on phone speakers/headphones.
- Play Store release signing (self-signed debug APK for sideloading; no author keystore available).
- Headless software-WebGL FPS (0.4 fps in the sandbox) is not representative of phone hardware; emulator readout was 15 fps at High.

---

## 4. Honest ratings (current verified build)

| Category | Rating | Basis |
|---|---|---|
| Graphics | **8.1 / 10** | Quality presets, adaptive guard, dust/grade/pulse/letterbox and 3D rendering verified non-black/atmospheric; procedural art still not AAA fidelity. |
| Gameplay | **8.7 / 10** | Game ID, New Game, controls, save/Continue, Journey, backup, coach, tactical telemetry and Field Guide verified; full campaign not manually played. |
| Horror atmosphere | **8.5 / 10** | Adaptive fog/vignette/grain, dynamic danger pulse, letterbox, adaptive score and stereo threat cue verified; human pacing not tested. |
| Enemy AI | **7.8 / 10** | AI state machine + fairness guard and telemetry verified; every state not individually played. |
| Sound | **8.6 / 10** | Offline WebAudio, SFX/ambient/voice probes and spatial cue pass; real-device mix not auditioned. |
| Controls | **8.3 / 10** | WASD, touch look, hardware Back, gamepad settings, readability modes verified; all touch buttons/screen sizes not tested. |
| Performance | **7.4 / 10** | Lightweight dust/pulse fixes and adaptive quality verified; no sustained physical-device profile. |
| Stability | **9.2 / 10** | Browser audit ALL PASSED and Android **25/25 PASS**, zero errors/crashes/failed loads; short-duration runs only. |
| **Overall** | **8.7 / 10 (provisional)** | Fully offline, audit-verified horror build with strong visual tuning and live field guidance. **Not 9.5**: physical-device profiling, exhaustive manual mission/AI/ending QA and professional art/audio polish are still required. |

---

## 5. Remaining work for a truthful 9.5/10
1. Physical-device testing on at least one mid-range and one low-end Android phone.
2. Manual end-to-end playthrough of all five missions, puzzles, keys/switches, checkpoints, failure/restart and every ending.
3. Exercise every enemy AI state and verify fairness/navigation in real play.
4. Real-device FPS, startup, memory and battery profiling; optimize measured bottlenecks only.
5. Audition/polish the final audio mix and raise art/texture/model fidelity for a higher visual rating.
6. For Play Store distribution, supply the author's private keystore for a release-signed build.
