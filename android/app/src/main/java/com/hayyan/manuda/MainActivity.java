package com.hayyan.manuda;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.Menu;
import android.view.MenuItem;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebResourceResponse;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;

/**
 * «منو ده؟» — نسخة كاملة: الواجهة والجني والخط وصور الشخصيات
 * مضمّنة داخل التطبيق وتفتح فوراً، واللعب والتعلم والأدمن يتصلون
 * بالسيرفر الحي وقاعدة Neon، والتحديثات تُزامن من السيرفر دون إعادة تثبيت.
 */
public class MainActivity extends Activity {

    private static final String HOME_URL = "https://manu-da-game.onrender.com/";
    private static final String ALLOWED_HOST = "manu-da-game.onrender.com";
    private static final int FILE_CHOOSER_REQUEST = 1001;
    private static final int BUNDLED_UI_VERSION = 27;
    private volatile boolean useRemoteUi = false;
    private Map<String, String> photoMap;

    private WebView webView;
    private FrameLayout root;
    private LinearLayout loadingView;
    private LinearLayout errorView;
    private ValueCallback<Uri[]> filePathCallback;
    private boolean pageLoadedOnce = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        root = new FrameLayout(this);

        webView = new WebView(this);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setUserAgentString(settings.getUserAgentString() + " ManuDaAndroid/2.0.1");

        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, false);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                String url = request.getUrl().toString();
                String clean = url.split("\\?")[0];
                // صور الشخصيات المضمّنة: تظهر فوراً دون شبكة
                String localPhoto = photoMap().get(clean);
                if (localPhoto != null) {
                    return assetResponse("www/" + localPhoto, "image/jpeg");
                }
                if (!useRemoteUi && ALLOWED_HOST.equals(request.getUrl().getHost())) {
                    String path = request.getUrl().getPath();
                    if (path == null || path.equals("/") || path.equals("/index.html")) {
                        return assetResponse("www/index.html", "text/html");
                    }
                    if (path.equals("/admin") || path.equals("/admin.html")) {
                        return assetResponse("www/admin.html", "text/html");
                    }
                    if (!path.startsWith("/api/")) {
                        String mime = mimeFor(path);
                        if (mime != null) {
                            WebResourceResponse r = assetResponse("www" + path, mime);
                            if (r != null) return r;
                        }
                    }
                }
                return null; // API وباقي الطلبات إلى السيرفر الحي وقاعدة Neon
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String scheme = uri.getScheme();
                if ("https".equals(scheme) && ALLOWED_HOST.equals(uri.getHost())) {
                    return false; // داخل التطبيق
                }
                // أي رابط خارجي يفتح في المتصفح، ولا حركة غير مشفرة داخل التطبيق
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (ActivityNotFoundException ignored) {
                }
                return true;
            }

            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                if (!pageLoadedOnce) {
                    loadingView.setVisibility(View.VISIBLE);
                }
                errorView.setVisibility(View.GONE);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                pageLoadedOnce = true;
                loadingView.setVisibility(View.GONE);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request,
                                        WebResourceError error) {
                if (request.isForMainFrame()) {
                    if (useRemoteUi) { // تحديث بعيد تعذّر: ارجع للأصول المحلية
                        useRemoteUi = false;
                        view.loadUrl(HOME_URL);
                    } else {
                        loadingView.setVisibility(View.GONE);
                        errorView.setVisibility(View.VISIBLE);
                    }
                }
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view,
                                             ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                Intent intent = params.createIntent();
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                try {
                    startActivityForResult(intent, FILE_CHOOSER_REQUEST);
                } catch (ActivityNotFoundException e) {
                    filePathCallback = null;
                    return false;
                }
                return true;
            }
        });

        root.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT));

        loadingView = buildMessageView("منو ده؟", "جارٍ التحميل…", false);
        errorView = buildMessageView("لا يوجد اتصال بالإنترنت",
                "لا يوجد اتصال بالإنترنت، شغّل الشبكة وجرّب تاني", true);
        errorView.setVisibility(View.GONE);
        root.addView(loadingView);
        root.addView(errorView);

        setContentView(root);

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            webView.loadUrl(HOME_URL); // يُخدم محلياً فوراً عبر الاعتراض
        }
        checkUiUpdate();
    }

    private Map<String, String> photoMap() {
        if (photoMap == null) {
            photoMap = new HashMap<>();
            try (InputStream in = getAssets().open("www/photos-map.json")) {
                byte[] buf = new byte[in.available()];
                int n = in.read(buf);
                String json = new String(buf, 0, n, StandardCharsets.UTF_8);
                Matcher m = Pattern.compile("\"([^\"]+)\":\\s*\"([^\"]+)\"").matcher(json);
                while (m.find()) photoMap.put(m.group(1), m.group(2));
            } catch (Exception ignored) {
            }
        }
        return photoMap;
    }

    private WebResourceResponse assetResponse(String assetPath, String mime) {
        try {
            InputStream in = getAssets().open(assetPath);
            return new WebResourceResponse(mime, "UTF-8", in);
        } catch (Exception e) {
            return null;
        }
    }

    private String mimeFor(String path) {
        if (path.endsWith(".html")) return "text/html";
        if (path.endsWith(".css")) return "text/css";
        if (path.endsWith(".js")) return "application/javascript";
        if (path.endsWith(".png")) return "image/png";
        if (path.endsWith(".jpg") || path.endsWith(".jpeg")) return "image/jpeg";
        if (path.endsWith(".svg")) return "image/svg+xml";
        if (path.endsWith(".woff2")) return "font/woff2";
        if (path.endsWith(".json")) return "application/json";
        return null;
    }

    /** مزامنة تحديثات الواجهة من السيرفر دون إعادة تثبيت. */
    private void checkUiUpdate() {
        new Thread(new Runnable() {
            @Override public void run() {
                try {
                    HttpURLConnection c = (HttpURLConnection) new URL(HOME_URL).openConnection();
                    c.setConnectTimeout(6000);
                    c.setReadTimeout(6000);
                    StringBuilder sb = new StringBuilder();
                    try (BufferedReader r = new BufferedReader(new InputStreamReader(
                            c.getInputStream(), StandardCharsets.UTF_8))) {
                        String line;
                        while ((line = r.readLine()) != null && sb.length() < 200000) sb.append(line);
                    }
                    Matcher m = Pattern.compile("styles\\.css\\?v=(\\d+)").matcher(sb.toString());
                    if (m.find() && Integer.parseInt(m.group(1)) > BUNDLED_UI_VERSION) {
                        useRemoteUi = true;
                        runOnUiThread(new Runnable() {
                            @Override public void run() {
                                if (webView != null) webView.loadUrl(HOME_URL);
                            }
                        });
                    }
                } catch (Exception ignored) {
                    // دون نت: النسخة المحلية تعمل وتعرض رسالتها العربية عند الحاجة
                }
            }
        }).start();
    }

    private LinearLayout buildMessageView(String title, String message, boolean withRetry) {
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setGravity(Gravity.CENTER);
        layout.setPadding(64, 64, 64, 64);
        layout.setBackgroundColor(0xFFDCEEF9);

        TextView titleView = new TextView(this);
        titleView.setText(title);
        titleView.setTextSize(30);
        titleView.setTextColor(0xFF101D35);
        titleView.setGravity(Gravity.CENTER);
        layout.addView(titleView);

        if (!withRetry) {
            ProgressBar progress = new ProgressBar(this);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT);
            lp.topMargin = 40;
            layout.addView(progress, lp);
        }

        TextView messageView = new TextView(this);
        messageView.setText(message);
        messageView.setTextSize(17);
        messageView.setTextColor(0xFF33506B);
        messageView.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams mp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT,
                LinearLayout.LayoutParams.WRAP_CONTENT);
        mp.topMargin = 28;
        layout.addView(messageView, mp);

        if (withRetry) {
            Button retry = new Button(this);
            retry.setText("إعادة المحاولة");
            retry.setTextSize(17);
            LinearLayout.LayoutParams bp = new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT);
            bp.topMargin = 44;
            retry.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    errorView.setVisibility(View.GONE);
                    loadingView.setVisibility(View.VISIBLE);
                    webView.loadUrl(HOME_URL);
                }
            });
            layout.addView(retry, bp);
        }

        layout.setLayoutParams(new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT));
        return layout;
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == FILE_CHOOSER_REQUEST) {
            Uri[] results = null;
            if (resultCode == RESULT_OK && data != null) {
                if (data.getClipData() != null) {
                    int count = data.getClipData().getItemCount();
                    results = new Uri[count];
                    for (int i = 0; i < count; i++) {
                        results[i] = data.getClipData().getItemAt(i).getUri();
                    }
                } else if (data.getData() != null) {
                    results = new Uri[]{data.getData()};
                }
            }
            if (filePathCallback != null) {
                filePathCallback.onReceiveValue(results);
                filePathCallback = null;
            }
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        webView.saveState(outState);
    }

    @Override
    protected void onPause() {
        super.onPause();
        CookieManager.getInstance().flush();
        if (webView != null) webView.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            root.removeView(webView);
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    @Override
    public boolean onCreateOptionsMenu(Menu menu) {
        menu.add(0, 1, 0, "حول والترخيص");
        menu.add(0, 2, 0, "تحديث الصفحة");
        return true;
    }

    @Override
    public boolean onOptionsItemSelected(MenuItem item) {
        if (item.getItemId() == 1) {
            new AlertDialog.Builder(this)
                    .setTitle("منو ده؟ — الترخيص")
                    .setMessage(readLicense())
                    .setPositiveButton("حسناً", null)
                    .show();
            return true;
        }
        if (item.getItemId() == 2) {
            webView.reload();
            return true;
        }
        return super.onOptionsItemSelected(item);
    }

    private String readLicense() {
        StringBuilder sb = new StringBuilder();
        try (InputStream in = getAssets().open("license.txt");
             BufferedReader reader = new BufferedReader(
                     new InputStreamReader(in, StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) {
                sb.append(line).append('\n');
            }
        } catch (Exception e) {
            return "منو ده؟ © حيان محمد. جميع الحقوق محفوظة.";
        }
        return sb.toString();
    }
}
