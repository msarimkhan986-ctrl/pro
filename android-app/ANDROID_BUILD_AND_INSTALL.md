# KOMAL HORROR 5.6 — Android build & installation guide

This folder is a complete Android Studio project that wraps your verified game
file (`Komal-5.6.html`) in an offline Android WebView app.

> **Status (honest):** the Android project source in this folder is complete and
> was statically checked (asset hash, XML, manifest permissions). The APK **has
> now been compiled successfully** by the repository's GitHub Actions workflow
> and published as a GitHub Release asset, so you can download it directly
> without a GitHub sign-in:
>
> **https://github.com/msarimkhan986-ctrl/pro/releases/download/komal-horror-5.6-apk/Komal-Horror-5.6-debug.apk**
> (about 3.5 MB). The exact SHA-256 of the current APK file is printed in the
> release notes on the [release page](https://github.com/msarimkhan986-ctrl/pro/releases/tag/komal-horror-5.6-apk).
> Every rebuild re-signs the APK with fresh timestamps, so the APK file's own
> hash changes from build to build; what never changes is the game file inside
> it: `assets/Komal-5.6.html` SHA-256
> `3017b12e07364ec165a27526224970b17fe70cf789ea9c196f9a6cdd01d634de`.
>
> Build run [51073056678](https://github.com/msarimkhan986-ctrl/pro/actions/runs/51073056678)
> passed every packaging check: zero permissions (no INTERNET), valid signature
> (`apksigner verify`), and the game file inside the APK identical to the
> verified backup. The published file was also downloaded from that public URL
> into the AppJet workspace and re-checked: it is a valid APK whose
> `assets/Komal-5.6.html` hashes to `3017b12e…d634de`, and its entries include
> `AndroidManifest.xml`, `classes.dex`, `resources.arsc` and the launcher icons.
> It has **not** been installed on an Android device from the AppJet workspace,
> so on-device runtime behavior is still to be confirmed with the checklist in
> section 5. You can also rebuild it with Android Studio (Option A) or the
> command line (Option B). Android Studio's first sync needs internet to
> download Gradle and the Android plugin; after that, building is local.

## 1. What the app does

| Item | Detail |
|---|---|
| App name | Komal Horror 5.6 |
| Package / applicationId | `com.komalhorror.game` |
| Version | 5.6 (versionCode 1) |
| Min Android | 7.0 (API 24) |
| Game file | `app/src/main/assets/Komal-5.6.html` — byte-identical copy of the verified backup (`SHA-256 3017b12e07364ec165a27526224970b17fe70cf789ea9c196f9a6cdd01d634de`) |
| Permissions | **None**. No `INTERNET` permission is declared. |
| UI | Fullscreen WebView with hardware acceleration |

Everything the game needs is inline in the single HTML file: three.js 3D
renderer, textures, fonts, eSpeak NG voice engine (WebAssembly) and synthesized
audio. The WebView only loads `file:///android_asset/Komal-5.6.html`; any
navigation to a non-asset URL is blocked in code (`shouldOverrideUrlLoading`).
Because the app requests no network permission, Android itself prevents any
network access even if a remote URL were somehow requested.

WebView features enabled in `MainActivity.java` for the game:

- JavaScript + `localStorage` (Game IDs, saves, options persist between launches)
- Hardware-accelerated WebGL (3D scene)
- `setMediaPlaybackRequiresUserGesture(false)` (ambient audio starts reliably)
- Real Android dialogs for `confirm()` / `prompt()` / `alert()` (the game uses
  `confirm()` when deleting a Game ID; stock WebViews silently cancel these)
- No reload on rotation (`configChanges`) and fullscreen immersive mode

## 2. Requirements

1. **Android Studio** (latest stable) on Windows, macOS or Linux. It includes
   JDK 17 and the Android SDK needed for compileSdk 35.
2. First Gradle sync needs **internet on your PC** (downloads Gradle 8.9 /
   Android Gradle Plugin 8.7.3). If Android Studio offers to upgrade the AGP
   version, accept it.
3. **Phone:** Android 7.0 or newer with a GPU. Keep **Android System WebView**
   (or Chrome, on older Android) updated from the Play Store — WebAssembly and
   WebGL are required for the voice engine and 3D rendering.

## 3. Build the APK

### Option A — Android Studio (recommended)

1. File → **Open…** → select the `android-app` folder in this repository.
2. Wait for Gradle sync to finish (first run downloads the toolchain).
3. Menu **Build → Build App Bundle(s) / APK(s) → Build APK(s)**.
4. Click **locate** in the notification, or open:
   `android-app/app/build/outputs/apk/debug/app-debug.apk`
5. That file is the installable APK.

### Option B — command line

```bash
cd android-app
gradle wrapper --gradle-version 8.9    # one time (or let Android Studio create it)
./gradlew assembleDebug
# → app/build/outputs/apk/debug/app-debug.apk
```

A release-signed-for-sideload build can be made with:

```bash
./gradlew assembleRelease
# → app/build/outputs/apk/release/app-release.apk
```

`release` currently reuses the debug keystore so the APK installs on your phone
without extra setup. For a Play Store upload, create your own keystore
(`keytool -genkeypair -keystore komal-release.jks -alias komal -keyalg RSA -keysize 2048 -validity 10000`)
and add a `signingConfigs.release` block in `app/build.gradle`.

### Option C — GitHub Actions cloud build (no Android Studio needed)

The repository includes `.github/workflows/build-android-apk.yml`. GitHub runs it
on its own Ubuntu runner with the Android SDK, JDK 17 and Gradle 8.9 and
produces a self-signed, installable debug APK:

**Ready-built APK — direct download (no GitHub sign-in needed):**
[**Komal-Horror-5.6-debug.apk**](https://github.com/msarimkhan986-ctrl/pro/releases/download/komal-horror-5.6-apk/Komal-Horror-5.6-debug.apk)
· about 3.5 MB · the APK file's own SHA-256 is printed in the release notes on
the [release page](https://github.com/msarimkhan986-ctrl/pro/releases/tag/komal-horror-5.6-apk)
(it changes on every rebuild because Android re-signs each build). The value to
verify is the embedded game file `assets/Komal-5.6.html` =
`3017b12e07364ec165a27526224970b17fe70cf789ea9c196f9a6cdd01d634de`.
The workflow publishes this file automatically on every successful build as
the asset of release tag `komal-horror-5.6-apk`
([release page](https://github.com/msarimkhan986-ctrl/pro/releases/tag/komal-horror-5.6-apk)).
The same APK is also attached to each run as the artifact
**Komal-Horror-5.6-debug-apk** (a ZIP containing `app-debug.apk`, about 1.5 MB;
artifacts need a GitHub sign-in and are kept 30 days), e.g.
[run 51073056678](https://github.com/msarimkhan986-ctrl/pro/actions/runs/51073056678).

To build it yourself:

1. Open the repository on GitHub → **Actions** tab.
2. Select **Build Komal Horror 5.6 APK (offline WebView)**.
3. Click **Run workflow** (it also runs automatically on pushes that change
   `android-app/`).
4. When the run finishes (about 1–2 minutes), open the run and download the
   artifact **Komal-Horror-5.6-debug-apk** (a ZIP containing `app-debug.apk`),
   or grab the same APK from the release page linked above without signing in.
5. Install that `app-debug.apk` using section 4 below.

The build uses the Android SDK that comes preinstalled on GitHub's
`ubuntu-latest` runner (platform 35 and build-tools 35.0.0 installed with
`sdkmanager`), JDK 17 and Gradle 8.9. Before uploading, the workflow itself
checks that the bundled game is the exact verified file (SHA-256), that the
built APK requests **no permissions** (`aapt2 dump badging` — so no INTERNET),
that its signature verifies with `apksigner`, and that the game file extracted
from the APK hashes to the verified value. The final step then attaches the
`app-debug.apk` to the GitHub Release tagged `komal-horror-5.6-apk`, replacing
the previous asset (`gh release upload --clobber`) and rewriting the release
notes with the fresh APK SHA-256 (`gh release edit --notes-file`), so the
direct download link above always points at the newest verified build.

### Optional: confirm the APK contains your exact game file

```bash
unzip -l app/build/outputs/apk/debug/app-debug.apk | grep Komal-5.6.html
unzip -p app/build/outputs/apk/debug/app-debug.apk assets/Komal-5.6.html | sha256sum
```

The hash must equal `3017b12e07364ec165a27526224970b17fe70cf789ea9c196f9a6cdd01d634de`.

### Dependency verification and security-scan coverage

The Android build pins build-time `org.apache.commons:commons-lang3` to `3.18.0`
and compiles with Gradle dependency verification enabled. The committed
`gradle/verification-metadata.xml` records SHA-256 checksums for the resolved
Gradle/Android build classpath.

The AppJet workspace dependency scan checked 221 Maven components recorded in
that verification metadata and reported **0 high/critical findings**, but its
status is **incomplete**, not clean: it could not resolve a normal dependency
lockfile for `android-app/build.gradle` or `android-app/app/build.gradle` because
this web-only workspace cannot execute Gradle to generate project lockfiles.
The verification metadata is not a substitute for a resolved lockfile or a
complete source/dependency security audit. Run a Gradle lockfile-based scan in
an environment with the Android SDK/Gradle available if you need full coverage.

## 4. Install on the phone

**Via USB (adb):**

1. Phone → Settings → About phone → tap **Build number** 7 times to enable
   Developer options.
2. Enable **USB debugging**, connect USB, accept the prompt on the phone.
3. `adb install -r android-app/app/build/outputs/apk/debug/app-debug.apk`

**Without a computer:** copy `app-debug.apk` to the phone (USB cable, SD card
or any file transfer), tap it in the file manager, and allow
**Install unknown apps** for that file manager when prompted.

## 5. Prove offline operation on the device

1. Turn on **Airplane mode** (and disable Wi-Fi) before the first launch.
2. Open **Komal Horror 5.6** from the launcher.
3. If everything works in airplane mode — title screen, Game ID creation, New
   Game, 3D scene, sound, voice — the game needs no network by construction, and
   the manifest has no INTERNET permission anyway.

### On-device acceptance checklist (run this after you build)

- [ ] First launch shows the Komal title / "Apni Game ID banao" screen
- [ ] Tapping the name box opens the keyboard; typing a name and pressing
      "ID banao" creates the Game ID and opens the main menu
- [ ] "Nayi game shuru karo" starts the game and the 3D scene renders
      (night, rain, Raunaq Mahal) — not a black screen
- [ ] Mission 1 text appears in the HUD and controls respond
- [ ] Rain/ambience is audible (turn volume up)
- [ ] Komal's greeting / dialogue is spoken by the eSpeak voice engine
- [ ] Closing the app and reopening it keeps the Game ID (localStorage works)
- [ ] Rotating the phone does not reload the game
- [ ] Deleting a Game ID shows the confirmation dialog
- [ ] Everything above works in Airplane mode

## 6. Troubleshooting

| Symptom | Fix |
|---|---|
| Black screen or no 3D | Update **Android System WebView** (and Chrome) in Play Store; WebGL needs a reasonably new Chromium WebView. Check `adb logcat -s KomalHorror` for `console:` lines. |
| No voice, other sounds fine | Old WebView without WebAssembly. Update Android System WebView. |
| Keyboard does not appear on the ID field | Tap directly on the input box; the activity uses `adjustResize`. |
| App reloads when rotating | Make sure the APK was built from this project's `MainActivity` (it sets `configChanges` so rotation keeps state). |
| `adb install` fails with `INSTALL_FAILED_UPDATE_INCOMPATIBLE` | Uninstall the old copy of the app first (`adb uninstall com.komalhorror.game`), then install again. |
| Gradle sync fails on first open | Ensure internet on the PC during first sync; check Android Studio → SDK Manager has Android 15 (API 35) / latest build tools. |

## 7. Project layout

```
android-app/
├── settings.gradle / build.gradle / gradle.properties
├── ANDROID_BUILD_AND_INSTALL.md        (this file)
└── app/
    ├── build.gradle
    └── src/main/
        ├── AndroidManifest.xml          (zero permissions)
        ├── assets/Komal-5.6.html        (verified game file, byte-identical)
        ├── java/com/komalhorror/game/MainActivity.java
        └── res/
            ├── drawable/ic_launcher_foreground.xml
            ├── mipmap-anydpi-v26/ic_launcher.xml
            ├── mipmap-*/ic_launcher.png (48…192 px launcher icons)
            └── values/{strings,colors,styles}.xml
```

Your original files (`Komal-5.6.html` in the repository root and everything in
`backups/komal-horror-5.6-source/`) were not modified — the Android app uses a
byte-identical copy.
