package com.cao772.onebite;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowInsets;
import android.webkit.*;
import android.widget.FrameLayout;
import java.io.IOException;
import java.io.ByteArrayInputStream;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final String HOME = "https://appassets.androidplatform.net/index.html";
    private WebView web;
    private ValueCallback<Uri[]> picker;
    private UsbKitchen kitchen;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout frame = new FrameLayout(this);
        web = new WebView(this);
        frame.addView(web);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            frame.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets i = insets.getInsets(WindowInsets.Type.systemBars()
                    | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                v.setPadding(i.left, i.top, i.right, i.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(frame);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setBlockNetworkLoads(true);
        web.setBackgroundColor(0xfffffcf8);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                if ("https://appassets.androidplatform.net/brand.png".equals(req.getUrl().toString())) {
                    int brand = getResources().getIdentifier("brand", "drawable", getPackageName());
                    return new WebResourceResponse("image/png", null, getResources().openRawResource(brand));
                }
                if (req.isForMainFrame() && HOME.equals(req.getUrl().toString())) {
                    try {
                        return new WebResourceResponse("text/html", "UTF-8", getAssets().open("index.html"));
                    } catch (IOException ignored) {}
                }
                return new WebResourceResponse("text/plain", "UTF-8", new ByteArrayInputStream(new byte[0]));
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (picker != null) picker.onReceiveValue(null);
                picker = cb;
                Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE).setType("image/*");
                try { startActivityForResult(pick, 10); }
                catch (android.content.ActivityNotFoundException e) { picker = null; cb.onReceiveValue(null); }
                return true;
            }
        });
        kitchen = new UsbKitchen(this::dispatch);
        web.addJavascriptInterface(new Bridge(), "OneBite");
        web.loadUrl(HOME);
        if (Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
            android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::onBackPressed);
        pair(getIntent());
    }

    private void pair(Intent intent) {
        String channel = intent.getStringExtra("kitchenChannel");
        if (channel != null && channel.matches("[a-f0-9]{48}")) kitchen.listen(channel);
    }
    @Override protected void onNewIntent(Intent intent) { super.onNewIntent(intent); pair(intent); }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        if (code != 10 || picker == null) return;
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        picker.onReceiveValue(uri != null && "content".equals(uri.getScheme()) ? new Uri[]{uri} : null);
        picker = null;
    }

    private void dispatch(String message) {
        runOnUiThread(() -> {
            if (web != null) web.evaluateJavascript("window.onKitchen?.(" + JSONObject.quote(message) + ")", null);
        });
    }

    private final class Bridge {
        @JavascriptInterface public boolean connected() { return kitchen.connected(); }
        @JavascriptInterface public void send(String message) { kitchen.send(message); }
        @JavascriptInterface public void openLink(String url) {
            Uri uri = Uri.parse(url);
            if (!"https".equals(uri.getScheme()) || uri.getUserInfo() != null || uri.getPort() != -1) return;
            String host = uri.getHost();
            if (!"chengpeiquan.com".equals(host) && !"www.xiaohongshu.com".equals(host)
                    && !"github.com".equals(host) && !"commons.wikimedia.org".equals(host)
                    && !"creativecommons.org".equals(host)) return;
            runOnUiThread(() -> {
                try { startActivity(new Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE)); }
                catch (android.content.ActivityNotFoundException e) {
                    android.widget.Toast.makeText(MainActivity.this,"请安装可打开此链接的浏览器",0).show();
                }
            });
        }
        @JavascriptInterface public void awake(boolean enabled) {
            runOnUiThread(() -> { if (web != null) web.setKeepScreenOn(enabled); });
        }
    }

    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() {
        web.evaluateJavascript("window.onKitchenBack?.()", value -> {
            if (!"true".equals(value)) moveTaskToBack(true);
        });
    }
    @Override protected void onDestroy() {
        kitchen.close();
        if (picker != null) picker.onReceiveValue(null);
        web.removeJavascriptInterface("OneBite");
        web.destroy();
        web = null;
        super.onDestroy();
    }
}
