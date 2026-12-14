package com.hayyan.manuda.ads;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Dialog;
import android.graphics.Color;
import android.view.Gravity;
import android.view.ViewGroup;
import android.view.Window;
import android.util.Log;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;

/**
 * Adsterra الاحتياطية. لا SDK لها، فتُعرض أكواد JavaScript الرسمية
 * داخل WebView محصور بالإعلان فقط؛ بقية التطبيق Native كما هو.
 * بلا معرّفات في AdsConfig لا يُنشأ أي WebView ولا يُطلب أي إعلان.
 */
final class AdsterraAds {
    private static final String TAG = "ManuDaAds";

    interface DiagListener {
        void onDiag(String message);
    }

    private AdsterraAds() {}

    static boolean showBanner(Activity activity, ViewGroup container, DiagListener diag) {
        if (!AdsConfig.adsterraBannerConfigured() || container == null) {
            if (diag != null) diag.onDiag("Adsterra banner not configured");
            return false;
        }
        WebView web = createWebView(activity, diag);
        // أبعاد ظاهرة صريحة: عرض الحاوية كاملاً وارتفاع 50dp،
        // والمحتوى 320x50 متمركزاً داخل الصفحة.
        web.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(activity, 50)));
        web.setVisibility(android.view.View.VISIBLE);
        container.setVisibility(android.view.View.VISIBLE);
        container.removeAllViews();
        container.addView(web);
        if (diag != null) diag.onDiag("Adsterra banner loading 320x50");
        web.loadDataWithBaseURL("https://manu-da-game.onrender.com/",
                page(AdsConfig.ADSTERRA_BANNER_CODE), "text/html", "UTF-8", null);
        return true;
    }

    static boolean showInterstitial(Activity activity) {
        if (!AdsConfig.adsterraInterstitialConfigured()
                || activity.isFinishing() || activity.isDestroyed()) return false;
        Dialog dialog = new Dialog(activity);
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
        LinearLayout root = new LinearLayout(activity);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.WHITE);
        Button close = new Button(activity);
        close.setText("إغلاق الإعلان ✕");
        close.setOnClickListener(v -> dialog.dismiss());
        LinearLayout.LayoutParams closeParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        closeParams.gravity = Gravity.END;
        root.addView(close, closeParams);
        WebView web = createWebView(activity, null);
        root.addView(web, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        dialog.setContentView(root);
        dialog.setOnDismissListener(d -> {
            web.stopLoading();
            web.destroy();
        });
        if (dialog.getWindow() != null) {
            dialog.getWindow().setLayout(ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT);
        }
        dialog.show();
        String code = AdsConfig.ADSTERRA_INTERSTITIAL_CODE;
        if (code != null && !code.trim().isEmpty()) {
            web.loadDataWithBaseURL("https://manu-da-game.onrender.com/",
                    page(code), "text/html", "UTF-8", null);
        } else {
            web.loadUrl(AdsConfig.ADSTERRA_SMARTLINK_URL.trim());
        }
        return true;
    }

    @SuppressLint("SetJavaScriptEnabled")
    private static WebView createWebView(Activity activity, DiagListener diag) {
        WebView web = new WebView(activity);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setLoadWithOverviewMode(false);
        settings.setUseWideViewPort(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setMediaPlaybackRequiresUserGesture(false);
        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(web, true);
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onConsoleMessage(android.webkit.ConsoleMessage msg) {
                Log.i(TAG, "Adsterra console: " + msg.message());
                return true;
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override public void onPageFinished(WebView view, String url) {
                Log.i(TAG, "Adsterra page finished: " + url);
                if (diag != null) diag.onDiag("Adsterra banner page loaded");
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest request,
                                                  WebResourceError error) {
                String msg = "Adsterra load error " + error.getErrorCode()
                        + " " + error.getDescription() + " " + request.getUrl();
                Log.e(TAG, msg);
                if (diag != null && request.isForMainFrame()) diag.onDiag(msg);
            }
        });
        web.setBackgroundColor(Color.TRANSPARENT);
        return web;
    }

    private static String page(String adCode) {
        return "<!doctype html><html><head><meta charset=\"utf-8\">"
                + "<meta name=\"viewport\" content=\"width=320,initial-scale=1\">"
                + "<style>html,body{margin:0;padding:0;width:320px;height:50px;"
                + "overflow:hidden;background:transparent}"
                + "body{display:flex;justify-content:center;align-items:center}</style>"
                + "</head><body>" + adCode + "</body></html>";
    }

    private static int dp(Activity activity, int value) {
        return Math.round(value * activity.getResources().getDisplayMetrics().density);
    }
}
