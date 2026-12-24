# KOMAL HORROR 5.6 — Phase 17 Final Master-Upgrade Report

Date: 2026-12-24  
Repository: `msarimkhan986-ctrl/pro` — branch `appjet`

**Verified source/build commit under test:** `9d71c3fa927ecdad13b5c2ebdd3c33fe0b7f8152` (short `9d71c3f`)  
**Final CI run:** [51627991433](https://github.com/msarimkhan986-ctrl/pro/actions/runs/51627991433) — **success**  
- `build-apk`: PASS (completed 2026-12-24 16:49:05 UTC)
- `emulator-audit`: PASS (completed 2026-12-24 16:52:46 UTC)

This report and the README/build-guide updates are documentation-only edits committed after the
verified build. They do not change `Komal-5.6.html`, the embedded Android asset, or the APK.

---

## 1. Final deliverable — Android APK

**Direct download (no GitHub sign-in needed):**

[**Komal-Horror-5.6-debug.apk**](https://github.com/msarimkhan986-ctrl/pro/releases/download/komal-horror-5.6-apk/Komal-Horror-5.6-debug.apk)

| Item | Verified value |
|---|---|
| APK size | 3,527,806 bytes (~3.53 MB) |
| APK SHA-256 | `a4a65155f6a90b2e083aaaac0cf8ff59c658cb139b46d63a8743303a8a9e746c` |
| Embedded `assets/Komal-5.6.html` SHA-256 | `dad5a4b4ca723bda48158142b662d5d87949c0b7d33daa353b434f9811d65145` |
| Original verified backup SHA-256 | `3017b12e07364ec165a27526224970b17fe70cf789ea9c196f9a6cdd01d634de` (unchanged) |
| Emulator audit report | [ANDROID_EMULATOR_AUDIT.txt](https://github.com/msarimkhan986-ctrl/pro/releases/download/komal-horror-5.6-apk/ANDROID_EMULATOR_AUDIT.txt) — 8,264 bytes, SHA-256 `24e9c9f58de126cd9c9b602a3b9a65b9a511d24107dad32c435d1f37da754020` |
| Audit result | **ANDROID AUDIT RESULT: ALL PASSED** — 20 checks PASS, 0 FAIL, 0 NOT TESTED |
| Release page | [komal-horror-5.6-apk](https://github.com/msarimkhan986-ctrl/pro/releases/tag/komal-horror-5.6-apk) |

The release API reports the same APK size and digest (`sha256:a4a65155…9e746c`). The GitHub Actions
`build-apk` job verified that the embedded HTML hash matched the patched source, built the APK, and
checked zero permissions / no INTERNET, `apksigner verify`, and APK asset publishing.

Install on an Android 7.0+ phone by downloading the APK, allowing the browser/file manager to install
unknown apps, and tapping the file. Or use:

```bash
adb install -r Komal-Horror-5.6-debug.apk
```

Full build/install instructions are in
[android-app/ANDROID_BUILD_AND_INSTALL.md](android-app/ANDROID_BUILD_AND_INSTALL.md).

---

## 2. What was implemented in this master-upgrade pass

The original single-file game — three.js 3D gameplay, missions, puzzles, voice engine, audio and
scene content — was preserved. The upgrade is a rollback-safe, offline, dependency-free layer
(`upgrade/komal-upgrade.js` v1.1.0) injected into the working `Komal-5.6.html` and the Android asset
by `tools/apply-komal-upgrade.py`, plus an expanded offline audit.

### Graphics and presentation

- Dynamic fog density and a subtle fear-driven fog tint, with original game changes tracked so the
  layer restores/adapts from the current scene state rather than freezing one value.
- Adaptive vignette and danger haze driven by enemy awareness/fear.
- Restrained procedural film grain on a low-cost 160×90 canvas, throttled to roughly 150 ms.
- Tone-mapping exposure adjusted subtly with tension.
- Touch-device and `prefers-reduced-motion` safeguards reduce visual cost.
- All effects can be disabled from the Atmosphere+ panel; the original 3D renderer and assets are
  not replaced. No new external textures, models, fonts or network assets were added.

### Horror atmosphere, sound and audio behavior

- Procedural adaptive horror score synthesized entirely in the existing offline WebAudio graph:
  low drone oscillators, filtered noise wind bed, and a fear-scaled heartbeat.
- Three intensity profiles: **Calm**, **Balanced**, **Intense**.
- Respects the game's master volume, quiet mode, pause/menu state, hidden tab, and audio-context
  suspension; the context resumes after a user gesture or visibility return.
- Sound can be toggled independently of visuals and HUD from the panel.
- The existing inline sound effects and eSpeak NG voice engine remain intact and offline.

### HUD, UI and settings

- New **Atmosphere+** settings panel reachable from the main menu and the pause menu.
- Toggles for cinematic atmosphere, adaptive horror score, compass/danger-sense HUD, plus the
  intensity selector and reset-defaults button.
- Settings persist in `localStorage` under `komal-upgrade-prefs-v1`.
- Compass heading tape and a danger-sense indicator with states: Quiet, Uneasy, Something is near,
  She is close.
- Panel closes with Escape/Android Back first, returns to the underlying pause state, and traps
  input safely so gameplay keys/touch state do not stick.

### Player controls and lifecycle safety

- Clears held keyboard/touch movement state and recenters the virtual joystick when the panel opens,
  the window loses focus, the page hides, or the game restarts.
- Integrates the Atmosphere+ panel with the existing `window.__komalKey` Back/Escape path.
- Existing WASD movement, mouse look, touch camera drag, and Android hardware Back pause/resume
  behavior are preserved.

### Enemy AI fairness guard

- Patrol selection now avoids re-picking essentially the same destination when it can.
- After a stun/stone, the enemy receives a short grace window (about 1.8 s) and is routed to
  `search` instead of immediately re-locking into chase/alert/attack.
- State transitions are logged in memory for diagnostics (`window.__KHX.status()`).
- This is a fairness safeguard around the existing enemy state machine, not a replacement AI or
  pathfinding system. All AI states were not individually gameplay-tested.

### Performance, offline safety and Android packaging

- Atmosphere+ update runs at 20 Hz rather than per rendered frame; grain resolution and update rate
  are deliberately small.
- No new dependencies or network calls; zero Android permissions and no `INTERNET` permission remain.
- Remote URL navigation remains blocked in `MainActivity`.
- A pre-upgrade rollback copy is kept at
  `backups/komal-horror-5.6-pre-upgrade/Komal-5.6.html`; the original verified backup remains
  untouched.

---

## 3. Bugs fixed and safeguards retained

From the earlier Phase 6 fix pass (retained in this build):

- **Hardware Back closed the app during gameplay** — MainActivity routes Back via
  `OnBackInvokedDispatcher` plus `dispatchKeyEvent`/`onBackPressed`/`onKeyDown` into the game's
  pause/resume path; the manifest enables the modern callback; JS key injection uses
  `window.__komalKey`.
- **Game ID input focus/startup quirk** — input is blurred after creation/Enter so the game flow is
  not blocked.
- **Touch audit coordinate bug** — CDP touch drags use element-centre coordinates clamped to the
  viewport, fixing false yaw failures.
- **Android 13–14 first-run fullscreen confirmation overlay stealing Back during QA** — the QA
  harness pre-confirms the immersive-mode prompt and logs it; the app-side Back handling remains.

In this upgrade pass:

- **Atmosphere+ integration regressions** caught by the expanded browser audit during development
  (adaptive audio startup/state and panel/HUD preference assertions) were fixed; revision 13 passed
  all 20 browser checks.
- **Input sticky-state risk** when opening the Atmosphere+ panel/blurring the page was addressed
  with explicit key/touch clearing.
- **AI stun re-lock frustration** was addressed with the short post-stun grace window.
- **Compass/HUD/panel left running when switching modes or restarting the HTML runtime** is guarded
  by runtime re-attachment and per-frame mode checks.

No failing automated check remains. Library deprecation/usage notices may still appear as harmless
warnings; the audits report **zero console errors**.

---

## 4. Verification evidence (automated, actual observed results)

### 4.1 Offline Chromium browser audit

Command: `node tools/audit-browser.cjs` against the final working HTML
(`SHA-256 dad5a4b4…d65145`) in an offline browser context.

**Result: `AUDIT RESULT: ALL PASSED` — 20 checks PASS, 0 FAIL, 0 NOT TESTED.**

Covered checks:

- **T4** Game ID creation persists the ID and opens the main menu.
- **T5** New Game reaches play mode offline.
- **T6** Game loop animates; 3D scene renders non-black pixels; player responds to WASD movement;
  mouse look rotates the camera under pointer lock.
- **T7** AudioContext runs offline; sound effects produce an audible signal; eSpeak NG `speak`
  produces an audible signal; ambient/gameplay audio is present.
- **T8** Save persists; page reload; Continue restores position and mission.
- **T11** Atmosphere+ layer attaches with adaptive audio running and no overlay errors; offline
  compass and danger-sense HUD render in play mode; panel opens from pause, toggles visuals live,
  persists preferences and closes with Escape; zero overlay errors after the UI round trip.
- **T9** No network/external requests in the offline context (0 non-file requests).
- **T10** No failed resource loads/missing assets; no uncaught JavaScript errors; no console
  errors; no renderer crash.

### 4.2 Android emulator audit

Device: **Android API 34 (x86_64) emulator**, final APK in test: `app-debug.apk`, 3,527,806 bytes,
installed and driven through the real WebView app.

**Result: `ANDROID AUDIT RESULT: ALL PASSED` — 20 checks PASS, 0 FAIL, 0 NOT TESTED.**

Observed results:

- Installation and launch on API 34 emulator; process alive at end of audit (`pid=3439`).
- Game ID creation persisted and opened the main menu.
- New Game reached play mode offline (`intro -> play`).
- Hardware Back opened in-game pause instead of closing the app; Back from pause resumed gameplay.
- Game loop animated in play; real-device screenshot was non-black (720×1280, average luminance
  ~61, 85.5% lit pixels).
- WASD moved the player 1.967 world units in 1.6 s.
- Touch camera drag rotated the view (yaw `0.000 -> -0.464`).
- Offline AudioContext running at 48 kHz; SFX audible signal peak 0.945; eSpeak voice `speak(...)`
  returned true with audible peak 1.0; ambient/gameplay audio peak 0.967.
- Save persisted across WebView reload; Continue restored position with zero position drift
  (`save size=1022`, `dPos=0`).
- Zero network/external requests in the Android WebView (all 20 observed requests were local/file).
- Zero failed resource loads, uncaught JS errors, console errors, renderer crashes, fatal logcat
  entries.

### 4.3 Build job and dependency scan

- `build-apk` job PASS (see run 51627991433).
- OSV-Scanner dependency scan: 213 packages checked, **0 findings**, 0 blocking findings at the
  revision scanned. No dependency files were changed by this upgrade layer. This is dependency
  evidence only, not a claim that the whole application is secure.

---

## 5. Requested Phase 15 coverage matrix — PASS / FAIL / NOT TESTED

| # | Requirement | Status | Evidence / note |
|---|---|---|---|
| 1 | Initial installation and launch | **PASS** (emulator) | CI emulator-audit installed and launched final APK; physical phone not used. |
| 2 | Main menu | **PASS** | Game ID flow reaches main menu in both audits. |
| 3 | New Game | **PASS** | Offline `intro -> play` in browser and Android audits. |
| 4 | Game ID creation | **PASS** | Persisted and reopened main menu in both audits. |
| 5 | All five missions from beginning to completion | **NOT TESTED** | No end-to-end manual playthrough of all missions was performed. Existing missions were preserved. |
| 6 | All puzzles and interactions | **NOT TESTED** | No exhaustive manual puzzle walkthrough / softlock sweep was performed. |
| 7 | All enemy AI states | **NOT TESTED** | AI fairness guard added and source-reviewed; automated audits did not individually exercise every AI state. |
| 8 | Every ending | **NOT TESTED** | Not reached/verified in automated runs. |
| 9 | All touchscreen buttons individually | **NOT TESTED** | Touch camera drag and hardware Back were automated PASS; every button was not separately exercised. |
| 10 | Save and Load | **PASS** (round trip) | Save persisted; reload + Continue restored position (and mission in browser audit). |
| 11 | Continue | **PASS** | Continue visible after reload and restores play position. |
| 12 | Checkpoints | **NOT TESTED** | Checkpoint restoration was not individually verified. |
| 13 | Offline gameplay | **PASS** | 0 network/external requests in offline browser and Android WebView audits. |
| 14 | Audio | **PASS** (engine/probe) | WebAudio running, SFX/ambient/voice audible-signal probes passed; Atmosphere+ adaptive audio passed in browser. Human mix and every individual sound cue were not auditioned. |
| 15 | Different Android screen sizes | **NOT TESTED** | Emulator audit used one 720×1280-class API 34 profile; no multi-size device matrix was run. |
| 16 | Restart and failure recovery | **NOT TESTED** | Hardware Back pause/resume and reload verified; full restart/failure-recovery gameplay flows were not tested. |
| 17 | Long gameplay stability | **NOT TESTED** | Audits are short automated runs, not a long soak test. |
| 18 | Performance and frame rate | **NOT TESTED** | No sustained FPS/battery/memory profiling was done; emulator software rendering is not a real-device benchmark. |
| 19 | Asset loading | **PASS** | Zero failed loads / missing assets in browser and Android audits. |
| 20 | Final APK installation and launch | **PASS** (emulator) | Final APK 3,527,806 bytes installed/launched on API 34 x86_64 emulator; physical phone not tested. |

**Automated audit totals:** Android emulator audit 20/20 PASS; browser audit 20/20 PASS; 0 FAIL in
both. **Manual gameplay coverage:** the NOT TESTED items above remain genuinely unverified and are
not claimed complete.

---

## 6. Honest provisional ratings (not a 9.5/10 claim)

These ratings are based on automated checks, source inspection and observed outputs — not a
professional human playtest or subjective art/audio review. They are provisional and deliberately
conservative.

| Category | Rating | Basis / limitation |
|---|---|---|
| Graphics | **7.0 / 10** | Existing 3D renderer rendered non-black frames and the new atmosphere layer works, but original models/textures were not rebuilt into higher-fidelity art. |
| Gameplay | **7.0 / 10** | Game ID/New Game/core loop/WASD/touch/save/Continue are verified; all five missions/puzzles/endings were not manually played in this audit. |
| Horror atmosphere | **7.5 / 10** | Adaptive fog/vignette/grain, danger HUD and procedural score are implemented and browser-verified; overall balance/pacing is not human-tested. |
| Enemy AI | **6.5 / 10** | Existing AI plus fairness guard; navigation/AI was not rebuilt, and every state was not individually exercised. |
| Sound | **7.5 / 10** | Offline WebAudio, audible SFX/ambient/voice probes and adaptive score audio passed; a human mix/audition on real speakers was not performed. |
| Controls | **7.5 / 10** | WASD, touch camera drag and hardware Back pause/resume verified; every touch control/screen size was not tested. |
| Performance | **6.5 / 10** | Lightweight 20 Hz layer and touch/reduced-motion guard; no real-device FPS, battery or memory profile exists. Emulator software WebGL is not representative. |
| Stability | **8.0 / 10** | Two 20/20 automated audits with zero JS/console errors, failed loads, renderer crashes or fatal logcat; short-duration only. |
| **Overall** | **7.5 / 10** | A solid offline, tested WebView horror build with a meaningful atmosphere/UX layer. **Not 9.5/10**: that rating is not justified without physical-device performance testing, full mission/puzzle/AI playthroughs and professional art/audio review. |

---

## 7. Remaining limitations and recommended next steps

1. **Physical Android device not tested** — all Android claims are for an Android API 34 x86_64
   emulator only.
2. **Debug-signed APK** — suitable for sideloading; Play Store release signing needs the author's
   private keystore (not available here and not invented).
3. **Full content QA still needed** — manual playthrough of all five missions, puzzles, endings,
   checkpoints, every enemy AI state and every touch button.
4. **Performance not profiled** — run on representative phones and measure FPS, memory, battery
   and startup time before claiming a premium performance rating.
5. **Atmosphere+ Android-specific panel check** — the Android emulator audit verifies gameplay,
   audio, errors and offline operation with the final asset, but it does not separately assert the
   Atmosphere+ panel/HUD interactions; those UI interactions passed in desktop Chromium.
6. **Content scope** — this pass adds an offline atmosphere, procedural score, HUD/UX and AI
   fairness layer around the existing game; it does not replace the original art assets, level
   geometry or create a new AAA campaign.

---

## 8. Source, backup and reproducibility notes

- Working browser game: `Komal-5.6.html` — SHA-256
  `dad5a4b4ca723bda48158142b662d5d87949c0b7d33daa353b434f9811d65145`.
- Android asset: `android-app/app/src/main/assets/Komal-5.6.html` — same synchronized SHA-256.
- Original verified backup: `backups/komal-horror-5.6-source/Komal-5.6.html` — SHA-256
  `3017b12e07364ec165a27526224970b17fe70cf789ea9c196f9a6cdd01d634de` (unchanged).
- Pre-upgrade rollback backup: `backups/komal-horror-5.6-pre-upgrade/Komal-5.6.html` (unchanged
  baseline kept separately).
- Upgrade source: `upgrade/komal-upgrade.js` v1.1.0; injector: `tools/apply-komal-upgrade.py`.
- Browser audit: `node tools/audit-browser.cjs`; Android audit harness:
  `tools/audit-android.cjs` driven by `.github/workflows/build-android-apk.yml`.
- Re-running the Android workflow rebuilds/signs a fresh APK, so the APK file SHA-256 changes per
  build; the embedded game SHA-256 and original backup SHA-256 above are the stable content checks.
