package com.canalretro.mobile;

import android.net.Uri;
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

public class PlayerActivity extends AppCompatActivity {
    static final String SERVER_URL = "serverUrl";

    private FrameLayout content;
    private WebView player;
    private Uri server;
    private View fullscreenView;
    private WebChromeClient.CustomViewCallback fullscreenCallback;
    private AlertDialog connectionError;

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
                fullscreenView = view;
                fullscreenCallback = callback;
                player.setVisibility(View.INVISIBLE);
                content.addView(view, new FrameLayout.LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT));
                WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), content);
                bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                bars.hide(WindowInsetsCompat.Type.systemBars());
                ViewCompat.requestApplyInsets(content);
            }

            @Override
            public void onHideCustomView() {
                exitFullscreen();
            }
        });
        content.addView(player, new FrameLayout.LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT));
        ViewCompat.setOnApplyWindowInsetsListener(content, (view, insets) -> {
            var safe = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            if (fullscreenView == null) view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
            else view.setPadding(0, 0, 0, 0);
            return insets;
        });
        setContentView(content);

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
        WebChromeClient.CustomViewCallback callback = fullscreenCallback;
        fullscreenCallback = null;
        player.setVisibility(View.VISIBLE);
        WindowCompat.getInsetsController(getWindow(), content).show(WindowInsetsCompat.Type.systemBars());
        ViewCompat.requestApplyInsets(content);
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
