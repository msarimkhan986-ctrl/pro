# KOMAL HORROR 5.6 — verified source backup, offline status, Android build guide

Date: 2026-12-22 · Repository: `msarimkhan986-ctrl/pro` · branch `appjet`

## 1. Your real game source (now in the repository)

| File | Size | SHA-256 |
|---|---|---|
| `Komal-5.6.html` (repo root, original upload) | 3,469,427 bytes | `3017b12e07364ec165a27526224970b17fe70cf789ea9c196f9a6cdd01d634de` |
| `Komal.html` (repo root, duplicate upload — byte-identical to above) | 3,469,427 bytes | `3017b12e07364ec165a27526224970b17fe70cf789ea9c196f9a6cdd01d634de` |
| `backups/komal-horror-5.6-source/Komal-5.6.html` (verified backup copy) | 3,469,427 bytes | `3017b12e07364ec165a27526224970b17fe70cf789ea9c196f9a6cdd01d634de` |

The backup copy is byte-identical to the original (`cmp` and `sha256sum` verified). The
original files in the repository root were **not modified or deleted**.

What it is: a **single self-contained HTML file** that contains the complete game —
HTML, CSS (2 style blocks: 320,602 + 18,436 chars), one inline script (3,090,424 chars)
with the bundled 3D engine (three.js), game logic, 11 embedded WOFF2 fonts,
1 embedded JPEG, the embedded espeak-ng speech engine + voice data (offline text-to-speech
in Roman Urdu) and embedded MP3 audio clips.

The earlier upload `Survival horror game build - Claude.html` was only a saved Claude chat
page (no game code). It is kept untouched and documented in
`backups/komal-horror-session-upload/`.

## 2. Cloud dependencies and external services

**None in the game.** A static scan of `Komal-5.6.html` found no CDN, no external host,
no API URL, no analytics, no login, no database. The only URL-like strings are:

- `http://www.w3.org/1999/xhtml` — an XML namespace identifier inside the bundled engine
  (never fetched, not a service).
- `https://local/espeak.mjs` — a placeholder base path inside the bundled espeak-ng
  (WebAssembly) loader. The engine and its data are embedded inside the file as base64;
  this string is never used to contact any server.

Nothing else: `WebSocket` 0, `EventSource` 0, `sendBeacon` 0, `speechSynthesis` 0,
`SpeechRecognition` 0, `indexedDB` 0, `serviceWorker` 0.

Saves are stored locally on the device only (`localStorage` keys
`aakhri-saans-save-1`, `aakhri-saans-opts-1`, `aakhri-saans-ids`), wrapped in
`try/catch` so the game keeps working even if storage is blocked.

## 3. Offline verification (measured, not assumed)

The game was loaded in headless Chromium with **networking switched off**:

- Requests made: **only the local HTML file itself** — 0 network requests.
- Failed resource requests: **0**.
- Uncaught page errors: **0**.
- Console: one harmless three.js warning (`THREE.Material: parameter 'map' has value of
  undefined.`), which does not stop rendering.
- WebGL context created successfully; the 3D canvas renders the scene.
- The start flow works: first-run "Apni Game ID banao" → create ID → main menu
  ("Nayi game shuru karo") → new game loads.

So **offline gameplay already works** as-is — no cloud service is needed. Nothing in the
source had to be changed to achieve that.

Re-run the check yourself (needs Node + Playwright, already present in this workspace):

```bash
node backups/komal-horror-5.6-source/verify-offline.js
```

Optional extra hardening you can do later on your own machine (not required for offline):
open the file in a text editor, search for `localStorage` and confirm nothing else
references remote URLs. There is no remote reference to remove.

## 4. Complete ZIP backup

`backups/komal-horror-5.6-source/Komal-Horror-5.6-Backup.zip` contains:

- `Komal-5.6.html` — the complete game (identical to the repo root original)
- `README_BACKUP_AND_ANDROID.md` — this document
- `SHA256SUMS.txt` — checksums of every file in the ZIP
- `verify-offline.js` — the offline verification script

Download it from the repository (`backups/komal-horror-5.6-source/`), keep a copy on your
computer, a USB drive and a cloud drive. To verify after download:

```bash
sha256sum Komal-5.6.html          # expected 3017b12e07364ec165a27526224970b17fe70cf789ea9c196f9a6cdd01d634de
sha256sum -c SHA256SUMS.txt       # inside the unzipped folder (checks all files)
```

## 5. Android build instructions

This environment has no Android SDK/emulator and cannot compile APKs. Build the APK on
your computer with Android Studio. Two working paths:

### Option A (recommended, simplest): WebView wrapper around the HTML file

Because the game is one self-contained HTML file, this gives a 100% offline APK.

1. In Android Studio create **New Project → Empty Views Activity**
   (name `Komal Horror`, package `com.komal.horror`, minimum SDK 24).
2. Create folder `app/src/main/assets/` and copy `Komal-5.6.html` into it.
3. `app/src/main/java/com/komal/horror/MainActivity.java`:

```java
package com.komal.horror;

import android.annotation.SuppressLint;
import android.os.Bundle;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.appcompat.app.AppCompatActivity;

public class MainActivity extends AppCompatActivity {
  @SuppressLint("SetJavaScriptEnabled")
  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    WebView w = new WebView(this);
    setContentView(w);
    WebSettings s = w.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);          // localStorage saves
    s.setMediaPlaybackRequiresUserGesture(false); // voice / sound
    s.setAllowFileAccess(true);
    s.setAllowContentAccess(true);
    w.setBackgroundColor(0xFF000000);
    w.loadUrl("file:///android_asset/Komal-5.6.html");
  }
  @Override public void onBackPressed() {
    // prevent quitting by accident; keep back handled by game UI
    super.onBackPressed();
  }
}
```

4. `app/src/main/AndroidManifest.xml`: **do not add the INTERNET permission** — the game
   needs no network. (Set `android:screenOrientation="landscape"` if you want forced landscape;
   for full-screen add `android:theme="@style/Theme.AppCompat.NoActionBar"`.)
5. Build: **Build → Build Bundle(s)/APK(s) → Build APK(s)**. APK appears at
   `app/build/outputs/apk/debug/app-debug.apk`.
6. For release: **Build → Generate Signed Bundle / APK → APK**, create/select a keystore
   (keep the keystore file + passwords safe — you need the same keystore for every future
   update), choose `release`, finish. Install
   `app/build/outputs/apk/release/app-release.apk` on your phone
   (allow "Install unknown apps" for your file manager).

### Option B: Capacitor (npm) — same HTML, wrapped by Capacitor

Requires Node.js + Android Studio on your computer.

```bash
mkdir komal-app && cd komal-app
npm init -y
npm i @capacitor/core @capacitor/cli @capacitor/android
mkdir www && cp /path/to/Komal-5.6.html www/index.html
npx cap init "Komal Horror" com.komal.horror --web-dir=www
npx cap add android
npx cap sync android
cd android && ./gradlew assembleDebug
```

APK: `android/app/build/outputs/apk/debug/app-debug.apk`.
For release: `./gradlew assembleRelease` (after configuring your keystore in
`android/app/build.gradle`). For Google Play upload use `./gradlew bundleRelease`
(`.aab`) instead of an APK.

Offline note: do not add any plugin or remote URL — the HTML inside `www/` stays
self-contained, so the APK works with airplane mode on.

## 6. Error / missing-file check summary

- Inline script syntax: **OK** (`node --check`).
- Missing files: **none** — every font, image, audio clip and the speech engine are
  embedded as base64 data inside the single HTML file.
- Runtime errors while offline: **0 page errors, 0 failed requests**.
- Only warning: `THREE.Material: parameter 'map' has value of undefined.` — a cosmetic
  three.js warning when a material is created without a texture; the scene still renders
  and gameplay runs. Not an error, no fix required.
- Not verifiable here: full playthrough of all six missions and Android device
  performance (no device/emulator in this environment).
