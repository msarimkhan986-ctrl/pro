# KOMAL HORROR 5.6 — Upload Inspection Report (read-only)

Date: 2026-12-22
Repository: `msarimkhan986-ctrl/pro`, branch `appjet`

## 1. What was uploaded

| Property | Value |
|---|---|
| File name in repo | `Survival horror game build - Claude.html` |
| Size | 782,343 bytes (283 lines, ASCII text, very long lines up to ~65 KB) |
| First bytes | `<!DOCTYPE html>\n` — **HTML, not a ZIP/APK** |
| SHA-256 (original, untouched) | `0740bad784ebb5b35b5c137994b4b144d2073f89195d7ab0debec2ec17488420` |
| SHA-256 (backup copy in this folder) | `0740bad784ebb5b35b5c137994b4b144d2073f89195d7ab0debec2ec17488420` (identical, `cmp` verified) |
| Origin header | `<!-- saved from url=(0105)https://claude.ai/chat/5828ec0a-62d9-3a93-8616-9ef5b9f08eaf?artifact=3630f3e6-a762-4f2a-bbd2-11f15e85a071 -->` |
| Document title | `Survival horror game build - Claude` |

The original file was **never modified or deleted**. All analysis was performed
on a copy outside the working tree, and the backup in this folder is a byte-identical
copy of the original.

## 2. What the file actually is

It is a Chrome **"Webpage, Complete" save of a claude.ai chat page** — the Claude web
application shell, not the game.

Evidence:

- 39 inline `<script>` blocks (largest 32,618 chars) contain Claude UI code
  (`__crashReportBoot`, `__NO_EARLY_BOX__`, `__PRELOADED_IDB_CACHE__`, i18n strings, etc.).
- Only 1 `<iframe>` exists: a hidden 1x1 px `saved_resource.html` preload frame belonging
  to the Claude page. **The artifact (game) iframe body is NOT embedded.**
- Game-code signatures are absent: `gameLoop`, `startGame`, `Monster`, `Player`,
  `AudioContext`, `pointerLock`, `update(`, `draw(` → **0 occurrences**.
- `KOMAL` appears 193 times, but only inside saved **chat text** (user prompts and
  conversation headings such as "ULTIMATE GAME UPGRADE – KOMAL HORROR (VERSION 5.3)"
  and "KOMAL HORROR 5.5 – FINAL PROFESSIONAL UPGRADE"), not in code.

Conclusion: **the uploaded file does not contain the KOMAL HORROR 5.6 APK and does not
contain the game source code (HTML/JS).** It is a screenshot-like capture of the ChatGPT-style
conversation page around the artifact that lives at claude.ai.

Privacy note: the saved page also contains the Claude sidebar conversation list and the
user prompts from that chat. Treat this file as private; do not publish it.

## 3. Assets and dependencies found in the uploaded file

These are dependencies of the **Claude web page shell**, not of the game:

External hosts:

| Host | Occurrences |
|---|---|
| `https://assets-proxy.anthropic.com` | 85 |
| `https://claude.ai` | 54 |
| `https://support.claude.com` | 1 |

Missing companion assets: the saved page references a companion folder
`./Survival horror game build - Claude_files/` with **30 unique files** (41 references):
Claude JS chunks (`shared-960-U0yxFc1j.js.download` etc.), CSS files
(`shell-rules`, `shell-parts`, `shared-styles`, `shell-*.css`) and 13 thumbnail images
(`thumbnail`, `thumbnail(1..11)`, `preview`). That folder was **not uploaded** — only the single
HTML file exists in the repository.

Other injected references: 3 scripts from a browser extension
`chrome-extension://eppiocemhmnlbhjplcgkofciiegomcon/...` (an extension installed in the
browser that saved the page; not part of Claude or the game).

## 4. Repository state

Tracked files (branch `appjet`): `README.md` (2 bytes), a Facebook JPG image,
`Survival horror game build - Claude.html`, and now this backup folder.

Commits: `2804b05` Initial commit → `7c6edfd` Add files via upload →
`d916441` Add uploaded file Survival horror game build - Claude.html (platform auto-commit).

**The repository still does not contain the KOMAL HORROR game source code, its assets,
or the APK.**

## 5. How to recover the editable source project (from claude.ai)

The game was built as a Claude **artifact**. To turn it into real editable source files:

1. Open claude.ai, sign in, and open the chat "Survival horror game build" (URL in the
   saved page header: `claude.ai/chat/5828ec0a-62d9-3a93-8616-9ef5b9f08eaf`, artifact
   `3630f3e6-a762-4f2a-bbd2-11f15e85a071`). Also check the recents entry "Komal game APK".
2. Open the artifact panel (the preview on the right side of the chat).
3. Click the artifact's menu → **Download / Copy code**. For an HTML artifact this gives you
   a single `.html` file containing the full game (HTML + CSS + JS).
4. Save it locally, then push it into this repository (or upload it here in chat). Once the
   real source is here we can:
   - run a full error/missing-file check,
   - remove every cloud/CDN reference and make it fully offline,
   - package it as an Android APK (see below).

If the chat no longer has the artifact, look in Claude's "Your library"/recents for
"Survival horror game build" and "Komal game APK" and export from there.

## 6. Android build instructions (once real source is available)

Two practical paths depending on what the exported source is:

**A. If the game is an HTML/JS artifact (most likely):**

1. Put the exported `index.html` (and any assets) in a folder, e.g. `game/`.
2. Wrap it with a WebView or Capacitor:
   - Quick path — Capacitor:
     `npm init -y && npm i @capacitor/core @capacitor/cli @capacitor/android`
     `npx cap init "Komal Horror" com.komal.horror --web-dir=game`
     `npx cap add android && npx cap sync android`
     `cd android && ./gradlew assembleRelease` → APK at
     `android/app/build/outputs/apk/release/app-release.apk`
   - Or a minimal native Android WebView project loading `file:///android_asset/index.html`
     (fully offline, no server needed; enable `setJavaScriptEnabled(true)` and
     `setDomStorageEnabled(true)` for audio/save games).
3. Sign the release APK with your keystore before installing on a device.
   (Google Play requires an App Bundle `.aab`; a direct install only needs a signed APK.)

**B. If the game is already an Android Studio project (Java/Kotlin + Gradle):**

1. Open it in Android Studio → Build → Build Bundle(s)/APK(s) → Build APK(s).
2. For release: Build → Generate Signed Bundle/APK, choose/select a keystore, build APK.

Note: this environment has no Android SDK or device, so APK compilation and on-device
testing must be done locally (Android Studio) — here only static inspection is possible.

## 7. Making the game independent of cloud services (plan for the real source)

Nothing to change yet, because the game source is not in the repository. Once it is:

1. Search the source for `http://`, `https://`, `fetch(`, `WebSocket`, `localStorage` and any
   CDN/asset URLs; download every remote asset into `assets/` and point to relative paths.
2. Remove analytics/telemetry and any login/online save; keep save data in `localStorage`
   (or IndexedDB) so it works fully offline.
3. For the APK: put assets inside `android_asset` (WebView) or Capacitor's bundled `www/`
   folder, so no network is required; add `INTERNET` permission only if truly needed.
4. Verify offline by opening the game with networking disabled.
