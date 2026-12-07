package com.canalretro.mobile;

import android.app.PictureInPictureParams;
import android.app.admin.DevicePolicyManager;
import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Build;
import android.util.Rational;
import java.util.Collections;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.view.ViewGroup.LayoutParams;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import androidx.activity.OnBackPressedCallback;
import androidx.appcompat.app.AlertDialog;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

public class PlayerActivity extends AppCompatActivity {
    static final String SERVER_URL = "serverUrl";

    private FrameLayout content;
    private WebView player;
    private Uri server;
    private View fullscreenView;
    private int orientationBeforeFullscreen;
    private WebChromeClient.CustomViewCallback fullscreenCallback;
    private AlertDialog connectionError;
    private boolean pictureInPictureAvailable;
    private boolean videoPlaying;
    private boolean audioEnabled;
    private boolean audioServiceRunning;
    private boolean audioReceiverRegistered;
    private final BroadcastReceiver audioStopReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            audioEnabled = false;
            audioServiceRunning = false;
            if (player != null) {
                player.evaluateJavascript(
                    "window.CanalRetroAndroid?.onmessage?.({data:'audio:stopped'})", null);
            }
        }
    };
    private Insets cameraInsets = Insets.NONE;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        String url = getIntent().getStringExtra(SERVER_URL);
        if (url == null) {
            finish();
            return;
        }
        server = Uri.parse(url);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams attributes = getWindow().getAttributes();
            attributes.layoutInDisplayCutoutMode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
                : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(attributes);
        }
        content = new FrameLayout(this);
        content.setBackgroundColor(0xff1d2021);
        player = new WebView(this);
        player.getSettings().setJavaScriptEnabled(true);
        player.getSettings().setDomStorageEnabled(true);
        player.getSettings().setMediaPlaybackRequiresUserGesture(false);
        player.getSettings().setAllowFileAccess(false);
        player.getSettings().setAllowContentAccess(false);
        player.setBackgroundColor(0xff1d2021);
        configureWebControls();
        ContextCompat.registerReceiver(this, audioStopReceiver,
            new IntentFilter(BackgroundAudioService.AUDIO_STOPPED), ContextCompat.RECEIVER_NOT_EXPORTED);
        audioReceiverRegistered = true;
        player.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return request.isForMainFrame() && !sameOrigin(request.getUrl());
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (sameOrigin(Uri.parse(url))) applyCameraInsets();
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) showConnectionError();
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                if (request.isForMainFrame()) showConnectionError();
            }
        });
        player.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onShowCustomView(View view, CustomViewCallback callback) {
                if (fullscreenView != null) {
                    callback.onCustomViewHidden();
                    return;
                }
                orientationBeforeFullscreen = getRequestedOrientation();
                fullscreenView = view;
                fullscreenCallback = callback;
                player.setVisibility(View.INVISIBLE);
                content.addView(view, new FrameLayout.LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT));
                hideSystemBars();
                setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
            }

            @Override
            public void onHideCustomView() {
                exitFullscreen();
            }
        });
        content.addView(player, new FrameLayout.LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT));
        ViewCompat.setOnApplyWindowInsetsListener(content, (view, insets) -> {
            Insets cutout = insets.getInsets(WindowInsetsCompat.Type.displayCutout());
            if (!cameraInsets.equals(cutout)) {
                cameraInsets = cutout;
                applyCameraInsets();
            }
            return insets;
        });
        setContentView(content);
        hideSystemBars();

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (fullscreenView != null) exitFullscreen();
                else if (player.canGoBack()) player.goBack();
                else finish();
            }
        });
        player.loadUrl(url);
    }

    private void applyCameraInsets() {
        if (player == null) return;
        Insets safe = inPictureInPicture() ? Insets.NONE : cameraInsets;
        float density = getResources().getDisplayMetrics().density;
        player.evaluateJavascript(
            "document.documentElement.classList.add('android-app');" +
            "document.documentElement.style.setProperty('--camera-top','" + (safe.top / density) + "px');" +
            "document.documentElement.style.setProperty('--camera-left','" + (safe.left / density) + "px');" +
            "document.documentElement.style.setProperty('--camera-right','" + (safe.right / density) + "px');", null);
    }

    private void configureWebControls() {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
        pictureInPictureAvailable = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
            getPackageManager().hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE);

        String origin = server.getScheme() + "://" + server.getEncodedAuthority();
        WebViewCompat.addWebMessageListener(player, "CanalRetroAndroid", Collections.singleton(origin),
            (view, message, sourceOrigin, isMainFrame, reply) -> {
                if (!isMainFrame || !sameOrigin(sourceOrigin)) return;
                String action = message.getData();
                if ("status".equals(action)) {
                    if (!pictureInPictureAvailable) reply.postMessage("pip:unavailable");
                    reply.postMessage(audioEnabled ? "audio:on" : "audio:off");
                    if (getPackageManager().hasSystemFeature(PackageManager.FEATURE_DEVICE_ADMIN)) {
                        reply.postMessage(sleepLockEnabled() ? "sleep:on" : "sleep:off");
                    }
                } else if ("audio:toggle".equals(action) && hasWindowFocus()) {
                    audioEnabled = !audioEnabled;
                    if (audioEnabled && videoPlaying) startBackgroundAudio();
                    if (!audioEnabled) stopBackgroundAudio();
                    reply.postMessage(audioEnabled ? "audio:on" : "audio:off");
                } else if ("audio:finished".equals(action)) {
                    audioEnabled = false;
                    stopBackgroundAudio();
                    reply.postMessage("audio:off");
                } else if ("sleep:toggle".equals(action) && hasWindowFocus()) {
                    toggleSleepLock();
                    reply.postMessage(sleepLockEnabled() ? "sleep:on" : "sleep:off");
                } else if ("sleep:finished".equals(action) && sleepLockEnabled()) {
                    try {
                        getSystemService(DevicePolicyManager.class).lockNow();
                    } catch (SecurityException ignored) {
                        // A permissão pode ter sido desativada enquanto o vídeo tocava.
                    }
                } else if ("enter".equals(action)) {
                    enterVideoWindow();
                } else if ("ready".equals(action) || "idle".equals(action)) {
                    boolean playing = "ready".equals(action);
                    if (videoPlaying == playing) return;
                    videoPlaying = playing;
                    if (playing && audioEnabled && hasWindowFocus()) startBackgroundAudio();
                    if (pictureInPictureAvailable && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                        setPictureInPictureParams(pictureInPictureParams());
                    }
                }
            });
    }

    private void startBackgroundAudio() {
        if (audioServiceRunning) return;
        try {
            ContextCompat.startForegroundService(this, new Intent(this, BackgroundAudioService.class));
            audioServiceRunning = true;
        } catch (IllegalStateException | SecurityException error) {
            audioEnabled = false;
            player.evaluateJavascript("window.CanalRetroAndroid?.onmessage?.({data:'audio:off'})", null);
        }
    }

    private void stopBackgroundAudio() {
        if (!audioServiceRunning) return;
        stopService(new Intent(this, BackgroundAudioService.class));
        audioServiceRunning = false;
    }

    private ComponentName sleepAdmin() {
        return new ComponentName(this, SleepScreenAdmin.class);
    }

    private boolean sleepLockEnabled() {
        DevicePolicyManager policy = getSystemService(DevicePolicyManager.class);
        return policy != null && policy.isAdminActive(sleepAdmin());
    }

    private void toggleSleepLock() {
        DevicePolicyManager policy = getSystemService(DevicePolicyManager.class);
        if (policy == null) return;
        if (sleepLockEnabled()) {
            policy.removeActiveAdmin(sleepAdmin());
            return;
        }

        Intent intent = new Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN)
            .putExtra(DevicePolicyManager.EXTRA_DEVICE_ADMIN, sleepAdmin())
            .putExtra(DevicePolicyManager.EXTRA_ADD_EXPLANATION, getString(R.string.sleep_screen_help))
            .addFlags(Intent.FLAG_ACTIVITY_NO_USER_ACTION);
        try {
            startActivity(intent);
        } catch (ActivityNotFoundException ignored) {
            // Este aparelho não oferece a tela de permissão.
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (player != null) {
            player.evaluateJavascript("window.CanalRetroAndroid?.postMessage('status')", null);
        }
    }

    private PictureInPictureParams pictureInPictureParams() {
        PictureInPictureParams.Builder params = new PictureInPictureParams.Builder()
            .setAspectRatio(new Rational(16, 9));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) params.setAutoEnterEnabled(videoPlaying);
        return params.build();
    }

    private void enterVideoWindow() {
        if (!pictureInPictureAvailable || !videoPlaying || isFinishing() || inPictureInPicture()) return;
        try {
            enterPictureInPictureMode(pictureInPictureParams());
        } catch (IllegalStateException | IllegalArgumentException ignored) {
            // Android can disable PiP individually for an app.
        }
    }

    private boolean inPictureInPicture() {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && isInPictureInPictureMode();
    }

    @Override
    protected void onUserLeaveHint() {
        super.onUserLeaveHint();
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) enterVideoWindow();
    }

    @Override
    public void onPictureInPictureModeChanged(boolean active, Configuration configuration) {
        super.onPictureInPictureModeChanged(active, configuration);
        if (player == null) return;
        player.evaluateJavascript("document.documentElement.classList.toggle('android-pip', " + active + ")", null);
        if (!active) {
            hideSystemBars();
            if (fullscreenView != null) setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
        }
        applyCameraInsets();
        ViewCompat.requestApplyInsets(content);
    }

    @Override
    public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused && content != null) hideSystemBars();
    }

    private void hideSystemBars() {
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), content);
        bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        bars.hide(WindowInsetsCompat.Type.systemBars());
        ViewCompat.requestApplyInsets(content);
    }

    private boolean sameOrigin(Uri target) {
        return server.getScheme().equalsIgnoreCase(target.getScheme()) &&
            server.getHost().equalsIgnoreCase(target.getHost()) &&
            effectivePort(server) == effectivePort(target);
    }

    private static int effectivePort(Uri url) {
        if (url.getPort() != -1) return url.getPort();
        return "https".equalsIgnoreCase(url.getScheme()) ? 443 : 80;
    }

    private void showConnectionError() {
        if (isFinishing() || connectionError != null) return;
        connectionError = new AlertDialog.Builder(this)
            .setTitle(R.string.connection_error)
            .setMessage(getString(R.string.connection_help, server.toString()))
            .setPositiveButton(R.string.retry, (dialog, which) -> player.loadUrl(server.toString()))
            .setNegativeButton(R.string.change_server, (dialog, which) -> finish())
            .create();
        connectionError.setOnDismissListener(dialog -> connectionError = null);
        connectionError.show();
    }

    private void exitFullscreen() {
        if (fullscreenView == null) return;
        content.removeView(fullscreenView);
        fullscreenView = null;
        setRequestedOrientation(orientationBeforeFullscreen);
        WebChromeClient.CustomViewCallback callback = fullscreenCallback;
        fullscreenCallback = null;
        player.setVisibility(View.VISIBLE);
        hideSystemBars();
        callback.onCustomViewHidden();
    }

    @Override
    protected void onDestroy() {
        stopBackgroundAudio();
        if (audioReceiverRegistered) unregisterReceiver(audioStopReceiver);
        if (connectionError != null) connectionError.dismiss();
        exitFullscreen();
        if (player != null) {
            content.removeView(player);
            player.destroy();
        }
        super.onDestroy();
    }
}
