package com.canalretro.mobile;

import android.app.PictureInPictureParams;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Build;
import android.util.Rational;
import java.util.Collections;
import android.os.Bundle;
import android.view.View;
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

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        String url = getIntent().getStringExtra(SERVER_URL);
        if (url == null) {
            finish();
            return;
        }
        server = Uri.parse(url);
        content = new FrameLayout(this);
        content.setBackgroundColor(0xff1d2021);
        player = new WebView(this);
        player.getSettings().setJavaScriptEnabled(true);
        player.getSettings().setDomStorageEnabled(true);
        player.getSettings().setMediaPlaybackRequiresUserGesture(false);
        player.getSettings().setAllowFileAccess(false);
        player.getSettings().setAllowContentAccess(false);
        player.setBackgroundColor(0xff1d2021);
        configurePictureInPicture();
        player.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return request.isForMainFrame() && !sameOrigin(request.getUrl());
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
            var safe = insets.getInsets(WindowInsetsCompat.Type.displayCutout());
            if (fullscreenView == null && !inPictureInPicture()) {
                view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
            } else {
                view.setPadding(0, 0, 0, 0);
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

    private void configurePictureInPicture() {
        pictureInPictureAvailable = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
            getPackageManager().hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE) &&
            WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER);
        if (!pictureInPictureAvailable) return;

        String origin = server.getScheme() + "://" + server.getEncodedAuthority();
        WebViewCompat.addWebMessageListener(player, "CanalRetroAndroid", Collections.singleton(origin),
            (view, message, sourceOrigin, isMainFrame, reply) -> {
                if (!isMainFrame || !sameOrigin(sourceOrigin)) return;
                String action = message.getData();
                if ("enter".equals(action)) {
                    enterVideoWindow();
                } else if ("ready".equals(action) || "idle".equals(action)) {
                    boolean playing = "ready".equals(action);
                    if (videoPlaying == playing) return;
                    videoPlaying = playing;
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                        setPictureInPictureParams(pictureInPictureParams());
                    }
                }
            });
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
        if (connectionError != null) connectionError.dismiss();
        exitFullscreen();
        if (player != null) {
            content.removeView(player);
            player.destroy();
        }
        super.onDestroy();
    }
}
