package com.komalhorror.game;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.pm.ApplicationInfo;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.Log;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.view.inputmethod.InputMethodManager;
import android.window.OnBackInvokedDispatcher;
import android.webkit.ConsoleMessage;
import android.webkit.JsPromptResult;
import android.webkit.JsResult;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;

/**
 * Offline host for the single-file KOMAL HORROR 5.6 game.
 *
 * The game HTML is packaged inside the APK (assets/Komal-5.6.html) and contains
 * everything it needs inline: three.js renderer, textures, fonts, eSpeak NG
 * voice engine (WebAssembly) and audio synthesis. The manifest declares no
 * INTERNET permission, so the game cannot reach any network resource.
 */
public class MainActivity extends Activity {

    private static final String TAG = "KomalHorror";
    private static final String GAME_URL = "file:///android_asset/Komal-5.6.html";
    private static final String EXTRA_RENDERER_RECOVERY = "komal_renderer_recovery";

    private WebView webView;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Allow Chrome DevTools Protocol inspection (adb forward + CDP) ONLY on
        // debuggable builds, so automated on-emulator audits can drive the real
        // WebView. Release builds keep debugging disabled.
        boolean debuggable = (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        WebView.setWebContentsDebuggingEnabled(debuggable);
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        webView = new WebView(this) {
            @Override
            public boolean dispatchKeyEvent(KeyEvent event) {
                if (event.getKeyCode() == KeyEvent.KEYCODE_BACK) {
                    Log.i(TAG, "WebView Back event action=" + event.getAction()
                            + " repeat=" + event.getRepeatCount());
                    if (event.getAction() == KeyEvent.ACTION_DOWN
                            && event.getRepeatCount() == 0) {
                        MainActivity.this.handleBack();
                    }
                    return true;
                }
                return super.dispatchKeyEvent(event);
            }
        };
        webView.setBackgroundColor(Color.BLACK);
        webView.setFocusable(true);
        webView.setFocusableInTouchMode(true);

        FrameLayout root = new FrameLayout(this);
        root.addView(
                webView,
                new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);

        webView.requestFocus();

        // Register predictive Back after the window has real content, and keep
        // legacy dispatchKeyEvent()/onKeyDown() handlers below as fallbacks for
        // Android versions or devices where KEYCODE_BACK is delivered instead.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                    this::handleBack);
            Log.i(TAG, "Predictive Back callback registered on API " + Build.VERSION.SDK_INT);
        } else {
            Log.i(TAG, "Legacy Back dispatch path on API " + Build.VERSION.SDK_INT);
        }

        WebSettings s = webView.getSettings();
        // Game logic and the inline WebAssembly voice engine.
        s.setJavaScriptEnabled(true);
        // Save games, Game IDs and options are stored in localStorage.
        s.setDomStorageEnabled(true);
        // Ambient sound / generated audio start without an extra tap.
        s.setMediaPlaybackRequiresUserGesture(false);
        // Game is loaded from file:///android_asset/.
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(false);
        // Everything is bundled, so never serve stale cached content.
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        // Defense in depth: even if a URL ever tried to reach the network, the
        // WebView itself refuses network loads (bundled file:// assets still work).
        s.setBlockNetworkLoads(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                boolean didCrash = detail != null && detail.didCrash();
                Log.e(TAG, "WebView render process gone: didCrash=" + didCrash);
                if (webView == view) {
                    final WebView dead = view;
                    dead.post(() -> {
                        if (webView != dead) {
                            return;
                        }
                        if (dead.getParent() instanceof ViewGroup) {
                            ((ViewGroup) dead.getParent()).removeView(dead);
                        }
                        try {
                            dead.destroy();
                        } catch (Exception e) {
                            Log.w(TAG, "Dead WebView destroy failed", e);
                        }
                        webView = null;
                        // Rebuild the Activity instead of letting Android kill the
                        // whole app. Game ID, saves and options live in localStorage,
                        // so the game reopens on its menu with data intact.
                        if (getIntent() != null) {
                            getIntent().putExtra(EXTRA_RENDERER_RECOVERY, true);
                        }
                        recreate();
                    });
                }
                return true;
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                // Fully offline: block every navigation that is not inside the bundled assets.
                String url = request.getUrl() != null ? request.getUrl().toString() : "";
                return !url.startsWith("file:///android_asset/");
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                Log.i(TAG, "Game page finished loading: " + url);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request,
                                        android.webkit.WebResourceError error) {
                Log.e(TAG, "Web resource error: " + error.getDescription() +
                        " for " + request.getUrl());
            }
        });

        // WebViews do not show native JS dialogs by default; the game uses
        // confirm() when deleting a Game ID, so wire real Android dialogs.
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onJsAlert(WebView view, String url, String message,
                                     final JsResult result) {
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle(R.string.app_name)
                        .setMessage(message)
                        .setPositiveButton(android.R.string.ok,
                                (dialog, which) -> result.confirm())
                        .setOnCancelListener(dialog -> result.confirm())
                        .show();
                return true;
            }

            @Override
            public boolean onJsConfirm(WebView view, String url, String message,
                                       final JsResult result) {
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle(R.string.app_name)
                        .setMessage(message)
                        .setPositiveButton(android.R.string.ok,
                                (dialog, which) -> result.confirm())
                        .setNegativeButton(android.R.string.cancel,
                                (dialog, which) -> result.cancel())
                        .setOnCancelListener(dialog -> result.cancel())
                        .show();
                return true;
            }

            @Override
            public boolean onJsPrompt(WebView view, String url, String message,
                                      String defaultValue, final JsPromptResult result) {
                final EditText input = new EditText(MainActivity.this);
                input.setText(defaultValue == null ? "" : defaultValue);
                input.setSelection(input.getText().length());
                new AlertDialog.Builder(MainActivity.this)
                        .setTitle(R.string.app_name)
                        .setMessage(message)
                        .setView(input)
                        .setPositiveButton(android.R.string.ok,
                                (dialog, which) -> result.confirm(input.getText().toString()))
                        .setNegativeButton(android.R.string.cancel,
                                (dialog, which) -> result.cancel())
                        .setOnCancelListener(dialog -> result.cancel())
                        .show();
                return true;
            }

            @Override
            public boolean onConsoleMessage(ConsoleMessage cm) {
                Log.i(TAG, "console: " + cm.message() +
                        " (" + cm.sourceId() + ":" + cm.lineNumber() + ")");
                return true;
            }
        });

        boolean rendererRecovery = getIntent() != null
                && getIntent().getBooleanExtra(EXTRA_RENDERER_RECOVERY, false);
        if (rendererRecovery && getIntent() != null) {
            getIntent().removeExtra(EXTRA_RENDERER_RECOVERY);
        }
        if (savedInstanceState != null && !rendererRecovery) {
            webView.restoreState(savedInstanceState);
        } else {
            webView.loadUrl(GAME_URL);
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) {
            webView.saveState(outState);
        }
    }

    @Override
    protected void onPause() {
        if (webView != null) {
            // Ask the game layer to save the active run, pause gameplay and drop
            // held inputs before WebView timers are frozen by the OS background.
            try {
                webView.evaluateJavascript(
                        "(function(){try{if(window.__KHD&&window.__KHD.prepareBackground){return window.__KHD.prepareBackground();}}catch(e){}return null;})()",
                        value -> Log.i(TAG, "Background prepare JS result=" + value));
            } catch (Exception e) {
                Log.w(TAG, "Background prepare hook failed", e);
            }
            webView.onPause();
            webView.pauseTimers();
        }
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.resumeTimers();
            webView.onResume();
            // Clear stale input and record the foreground handoff so resume is clean.
            try {
                webView.evaluateJavascript(
                        "(function(){try{if(window.__KHD&&window.__KHD.onForeground){return window.__KHD.onForeground();}}catch(e){}return null;})()",
                        value -> Log.i(TAG, "Foreground resume JS result=" + value));
            } catch (Exception e) {
                Log.w(TAG, "Foreground resume hook failed", e);
            }
        }
        applyImmersiveFullScreen();
    }

    private void applyImmersiveFullScreen() {
        View decor = getWindow().getDecorView();
        decor.setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        Log.i(TAG, "Window focus changed: " + hasFocus);
        if (hasFocus) {
            // Re-assert immersive fullscreen after notification shade or dialogs.
            applyImmersiveFullScreen();
        }
    }

    @Override
    public void onBackPressed() {
        Log.i(TAG, "Activity onBackPressed");
        handleBack();
    }

    private long lastBackHandledAt = 0;

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (event.getKeyCode() == KeyEvent.KEYCODE_BACK) {
            Log.i(TAG, "Activity dispatchKeyEvent BACK action=" + event.getAction()
                    + " repeat=" + event.getRepeatCount());
            // Act on the first ACTION_DOWN instead of ACTION_UP: when the
            // Activity consumes BACK on down, the framework can mark the paired
            // UP as canceled, which previously skipped handleBack() entirely.
            if (event.getAction() == KeyEvent.ACTION_DOWN && event.getRepeatCount() == 0) {
                handleBack();
            }
            return true;
        }
        return super.dispatchKeyEvent(event);
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_BACK) {
            Log.i(TAG, "Activity onKeyDown BACK repeat=" + event.getRepeatCount());
            if (event.getRepeatCount() == 0) {
                handleBack();
            }
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }

    @Override
    public boolean onKeyUp(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_BACK) {
            Log.i(TAG, "Activity onKeyUp BACK");
            return true;
        }
        return super.onKeyUp(keyCode, event);
    }

    private void handleBack() {
        long now = SystemClock.uptimeMillis();
        // Close any soft keyboard that an earlier Game ID edit left open.
        try {
            InputMethodManager imm = (InputMethodManager) getSystemService(INPUT_METHOD_SERVICE);
            View decor = getWindow().getDecorView();
            if (imm != null && decor != null && imm.isActive()) {
                imm.hideSoftInputFromWindow(decor.getWindowToken(), 0);
            }
        } catch (Exception ignored) {
            // Keyboard cleanup must never block Back handling.
        }
        // Absorb a duplicate callback from the same physical press while still
        // allowing a deliberate second Back (~300ms later) to resume gameplay.
        if (now - lastBackHandledAt < 150) {
            return;
        }
        lastBackHandledAt = now;
        Log.i(TAG, "Hardware Back routed to game WebView");
        if (webView == null) {
            finish();
            return;
        }
        // The game is a single-page WebView, so goBack() cannot open its pause
        // screen. Route hardware Back into the game's own keyboard handlers:
        // Escape pauses/resumes gameplay and closes overlays, Enter advances
        // the intro. Only leave the Activity from the main menu / login screen
        // (where no gameplay overlay or pause menu is open).
        String script =
                "(function(){" +
                "function key(c){" +
                "if(typeof window.__komalKey==='function'){" +
                "window.__komalKey({code:c,key:c,repeat:false,ctrlKey:false,metaKey:false,altKey:false,shiftKey:false,preventDefault:function(){},stopPropagation:function(){}});" +
                "}else{" +
                "window.dispatchEvent(new KeyboardEvent('keydown',{code:c,key:c,bubbles:true,cancelable:true}));" +
                "}" +
                "}" +
                "var g=window.__G||{},m=g.mode||'',i;" +
                "var overlays=['pause','set','inv','map','note','pad','cctv','mis','cred','prog'];" +
                "for(i=0;i<overlays.length;i++){" +
                "var e=document.getElementById(overlays[i]);" +
                "if(e&&e.classList.contains('on')){key('Escape');return 'handled';}}" +
                "if(m==='play'||m==='pause'||m==='cine'||m==='note'||m==='cctv'||m==='pad'||m==='inv'||m==='map'){key('Escape');return 'handled';}" +
                "if(m==='intro'){key('Enter');return 'handled';}" +
                "if(['login','menu','dead','end'].indexOf(m)<0&&m!==''){key('Escape');return 'handled';}" +
                "return 'exit';})()";
        webView.evaluateJavascript(script, value -> {
            Log.i(TAG, "Hardware Back JS result=" + value);
            if (!"\"handled\"".equals(value)) {
                finish();
            }
        });
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.stopLoading();
            webView.loadUrl("about:blank");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
