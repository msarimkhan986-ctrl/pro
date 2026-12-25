# KOMAL HORROR 5.6 — PHASE 24 FINAL REPORT

**Definitive Edition 2.5.0 — Cinematic Director & Field Guide**
Date: 2026-12-25 (UTC)

---

## 1. What changed in this pass

This pass fixed the last remaining browser-audit race in the Definitive layer and rebuilt the Android APK from the corrected game source.

### Jurnal / launcher visibility race fix (`upgrade/komal-definitive.js`)
- `openOverlay()` and `closeOverlay()` now call `renderLauncher()` synchronously instead of waiting for the 250 ms periodic tick.
- When the Definitive journal/launcher overlay opens, the launcher is hidden immediately; when it closes, the launcher is restored immediately.
- This fixes the intermittent T12 audit failure where the journal was open while `launcherHidden` was still reported `false`.
- Change was reinjected into both `Komal-5.6.html` and `android-app/app/src/main/assets/Komal-5.6.html` using `tools/apply-komal-definitive.py`.

### Rebuilt artifacts
- Working game: `Komal-5.6.html` and Android `assets/Komal-5.6.html` are identical **3,630,698 bytes**, SHA-256 `2439f436ce391326281da7dadbd6c96116a4b57cc5ee5eced5ca8008999ca`.
- Original backup remains untouched: `backups/komal-horror-5.6-source/Komal-5.6.html`, 3,469,427 bytes, SHA-256 `3017b12e07364ec165a27526224970b17fe70cf789ea9c196f9a6cdd01d634de`.
- Workflow guards updated: `GAME_SHA256` = current working game hash; `BACKUP_GAME_SHA256` = original backup hash.

---

## 2. Verification results

### Browser audit — **ALL PASSED** (latest patched revision)
Command: `node --check tools/audit-browser.cjs && node --check tools/audit-android.cjs && node tools/audit-browser.cjs`
- T4 Game ID creation — PASS
- T5 New Game offline → play mode — PASS
- T6 3D render, game loop, WASD movement, mouse look — PASS
- T7 offline AudioContext, SFX, voice engine, ambient audio — PASS
- T8 save → reload → Continue restoration — PASS
- T9 zero network/external requests — PASS (`nonFileRequests=0`)
- T10 zero failed resources, uncaught JS errors, console errors, renderer crashes — PASS
- T11 Atmosphere+ layer and HUD round-trip — PASS
- T12 Definitive journal/launcher + backup v2 checksum — PASS (launcher visibility race fixed)
- T13 Apex Comfort & Coach — PASS
- T14 Tactical Audio & Telemetry — PASS
- T15 Cinematic Director & Field Guide — PASS
- Result: **AUDIT RESULT: ALL PASSED**

### Android CI + emulator audit — **SUCCESS**
GitHub Actions run: `51802115481` on commit `973f290ecad86a97d72860348670f63fd91b38b2` (branch `appjet`)
- `build-apk` job — **success**, 19/19 steps
- `emulator-audit` job — **success**, 12/12 steps
- The emulator job includes `Boot emulator, install APK and run full on-Android audit` and completed successfully.
- Build job verified the original backup is untouched, the APK asset matches the patched source, the APK is offline-safe with no `INTERNET` permission, is signed, and embeds the exact game.
- APK was uploaded and published to the public GitHub Release asset.

### APK integrity — **VERIFIED**
Fresh release asset downloaded after CI completed:
- URL: https://github.com/msarimkhan986-ctrl/pro/releases/download/komal-horror-5.6-apk/Komal-Horror-5.6-debug.apk
- Size: **3,656,470 bytes**
- APK SHA-256: `e7be4ec6da54b46ae9863169daa017dc6c3e23e021049a14b1ac9ee448a4816a`
- Embedded `assets/Komal-5.6.html` verified by CI against the current game SHA-256 `2439f436ce391326281da7dadbd6c96116a4b57cc5ee5eced5ca8008999ca`.

### Dependency security scan — **PASS (advisory coverage only)**
- OSV-Scanner 2.7.0 check: 213 resolved Maven packages, **0 findings** (0 high/critical).
- Dependency files were unchanged after that scan. This covers known dependency advisories only; it is not proof of complete source/runtime security.

### Install instructions (Android)
1. Download `Komal-Horror-5.6-debug.apk` from the release link above on your Android phone.
2. Allow "Install unknown apps" for your browser/file manager if prompted.
3. Open the APK and install it (self-signed debug build).
4. Launch **Komal Horror 5.6**; create/enter a Game ID, then press **New Game**.
5. The game runs offline from bundled assets; no internet permission or external server is required.

---

## 3. NOT TESTED (honest limitations)
- Physical Android phone/tablet: verification is on an API 34 x86_64 emulator only.
- Manual end-to-end playthrough of all five missions, every puzzle, checkpoint, failure/restart path and every ending.
- Individual exercise of every enemy AI state in live long-session gameplay.
- Multiple real-device screen sizes/resolutions, long-run stability, battery and sustained FPS profiling.
- Human audio-mix audition on phone speakers/headphones.
- Play Store release signing: self-signed debug APK for sideloading; no author keystore is available.

---

## 4. Honest ratings (current verified build)

| Category | Rating | Basis |
|---|---|---|
| Graphics | **8.1 / 10** | Quality presets, adaptive guard, dust/grade/pulse/letterbox and 3D rendering verified; procedural art is not AAA fidelity. |
| Gameplay | **8.7 / 10** | Game ID, New Game, controls, save/Continue, Journey, backup, coach, tactical telemetry and Field Guide verified; full campaign not manually played. |
| Horror atmosphere | **8.5 / 10** | Adaptive fog/vignette/grain, danger pulse, letterbox, adaptive score and stereo threat cue verified; human pacing not tested. |
| Enemy AI | **7.8 / 10** | AI state machine, fairness guard and telemetry verified; every state not individually played. |
| Sound | **8.6 / 10** | Offline WebAudio, SFX/ambient/voice probes and spatial cue pass; real-device mix not auditioned. |
| Controls | **8.4 / 10** | WASD, touch look, hardware Back, gamepad settings, readability modes verified; T12 overlay/launcher interaction race fixed. |
| Performance | **7.4 / 10** | Lightweight dust/pulse fixes and adaptive quality verified; no sustained physical-device profile. |
| Stability | **9.2 / 10** | Browser audit ALL PASSED and fresh Android CI + emulator audit SUCCESS; zero reported errors/crashes/failed loads; short-duration runs only. |
| **Overall** | **8.7 / 10 (provisional)** | Fully offline, audit-verified horror build with live field guidance and fixed overlay race. **Not 9.5**: physical-device profiling, exhaustive manual mission/AI/ending QA and professional art/audio polish are still required. |

---

## 5. Remaining work for a truthful 9.5/10
1. Physical-device testing on at least one mid-range and one low-end Android phone.
2. Manual end-to-end playthrough of all five missions, puzzles, keys/switches, checkpoints, failure/restart and every ending.
3. Exercise every enemy AI state and verify fairness/navigation in real play.
4. Real-device FPS, startup, memory and battery profiling; optimize measured bottlenecks only.
5. Audition/polish the final audio mix and raise art/texture/model fidelity for a higher visual rating.
6. For Play Store distribution, supply the author's private keystore for a release-signed build.
