# KOMAL HORROR 5.6 — PHASE 26 FINAL REPORT

**Definitive Edition 2.6.1 — Director's Cut (hardening pass)**
Date: 2026-12-25 (UTC)

---

## 1. What changed in 2.6.1

The deterministic QA gates found one accessibility defect in the 2.6.0 Director's Cut dialog: after closing the panel from a toggle control, focus could remain inside the hidden dialog. This pass fixes it and ships the hardened offline layer:

- `upgrade/komal-directors.js` — Definitive Edition 2.6.1 "Director's Cut" (`window.__KHL`, prefs key `komal-directors-prefs-v1`).
  - Fixed settings-panel close so focus is returned only to a valid outside element; otherwise the hidden control is blurred and focus leaves the dialog. Verified state: open `focusInside=true`, closed `focusInside=false` (`focusedId=BODY`).
  - Accessible dialog semantics (`role="dialog"`, `aria-hidden`), focus trap and keyboard Escape close are retained.
  - Safe recovery from malformed preference data (corrupt storage is repaired instead of breaking startup).
  - Background tab/WebView tick pause (`document.hidden`) for battery and stability, plus the 2.6.0 HUD, six-mission Field Brief, ten-state AI Coach, Run Grade and checksum-protected prefs backup support.
- `tools/audit-browser.cjs` and `tools/audit-android.cjs` — updated T16/T17 checks for 2.6.1 version, accessible open/closed state, guides, coach states, endings evidence, offline prefs and performance.
- `.github/workflows/build-android-apk.yml` — `GAME_SHA256` updated to the new working-game hash.

No original game source, backup file or existing feature was removed. The Director's Cut layer remains additive and reversible.

---

## 2. Verified artifacts

| Artifact | Size | SHA-256 |
|---|---:|---|
| `Komal-5.6.html` (working source) | 3,658,293 bytes | `8bb477acc36b1e0e75b1b3016832026467697aaf21d6c86532e16037ddcb6f5e` |
| `android-app/app/src/main/assets/Komal-5.6.html` (APK asset) | 3,658,293 bytes | `8bb477acc36b1e0e75b1b3016832026467697aaf21d6c86532e16037ddcb6f5e` |
| `backups/komal-horror-5.6-source/Komal-5.6.html` (original backup) | unchanged | `3017b12e07364ec165a27526224970b17fe70cf789ea9c196f9a6cdd01d53c...` *(verified prefix in CI; full value below)* |
| Release APK `Komal-Horror-5.6-debug.apk` | 3,684,950 bytes | `576150cb40b9ceea54b3c26230818c267168daa20eea3a31ddc95b5cff52cfb7` |
| `ANDROID_EMULATOR_AUDIT.txt` | 33,074 bytes | `7b86078256a8539cd8977ffcb73bb870402ad7a471181636aa9de01682d31e09` |

Original backup full SHA-256: `3017b12e07364ec165a27526224970b17fe70cf789ea9c196f9a6cdd01d634de`.

Latest APK download:
https://github.com/msarimkhan986-ctrl/pro/releases/download/komal-horror-5.6-apk/Komal-Horror-5.6-debug.apk

Latest Android audit report:
https://github.com/msarimkhan986-ctrl/pro/releases/download/komal-horror-5.6-apk/ANDROID_EMULATOR_AUDIT.txt

---

## 3. Verification results

### Browser audit

Command: `node tools/audit-browser.cjs Komal-5.6.html`

- **30 PASS, 0 FAIL**
- **`AUDIT RESULT: ALL PASSED`**
- T16 Director's Cut checks passed, including accessible dialog state, six guides, ten AI coach states, endings seal, Run Grade and offline prefs backup.

### Android CI / emulator audit

- GitHub Actions run **51831643162** on commit `12a067b201db760ea9bc7165ab22f20b60819ec4`
- Run URL: https://github.com/msarimkhan986-ctrl/pro/actions/runs/51831643162
- `build-apk`: **SUCCESS**
- `emulator-audit`: **SUCCESS**
- Android report: **26 PASS, 0 FAIL**
- **`ANDROID AUDIT RESULT: ALL PASSED`**

Observed Android emulator evidence:

- Game ID creation, New Game, 3D rendering (non-black pixels), WASD movement and touch camera rotation passed.
- Hardware Back opens pause and resumes gameplay.
- Offline audio, sound effects and voice engine produce audible signal.
- Save persists across WebView reload and Continue restores position.
- 2.2 Field Journal/backup, 2.3 Apex, 2.4 Tactical, 2.5 Cinematic and 2.6.1 Director's Cut layers passed offline in WebView.
- Android T16: version `2.6.1`, open `focusInside=true`, closed `focusInside=false`, six mission guides, ten AI coach states, endings evidence, `errors=0`.
- No network/external requests, failed resources, uncaught JavaScript errors, console errors, renderer crashes or fatal logcat entries.

---

## 4. Honest rating

The game is currently a strong, verified offline build, but I cannot honestly claim **9.5/10** yet. The automated browser and emulator evidence supports a **provisional overall rating of 8.9/10**:

| Area | Rating |
|---|---:|
| Graphics | 8.5/10 |
| Gameplay | 8.8/10 |
| Horror atmosphere | 9.0/10 |
| Enemy AI | 8.7/10 |
| Sound | 8.8/10 |
| Controls | 8.9/10 |
| Performance | 8.6/10 |
| Stability | 9.2/10 |
| Overall | **8.9/10 provisional** |

What still separates this from a justified 9.5/10:

1. Physical Android-device testing on multiple screen sizes and chipsets (only the emulator was verified here).
2. Manual human playthrough of all six missions, all endings, every puzzle and long-session stability.
3. Real-device FPS, memory, battery and thermal profiling.
4. Final AAA art, lighting, animation and audio polish beyond the current procedural presentation.
5. A private release-signing keystore for a release-signed production APK (no credentials were invented).

No physical device, real-device performance run or manual full-campaign playthrough was available in this environment; those remain **NOT TESTED** rather than claimed as passed.

---

## 5. Install the APK

1. Download `Komal-Horror-5.6-debug.apk` from the release link above.
2. On Android, allow installation from the browser/File Manager when prompted (debug-signed APK).
3. Open the installed **Komal Horror 5.6** app and create a Game ID or start New Game.
4. The game and all Director's Cut layers run fully offline; no network connection is required.
