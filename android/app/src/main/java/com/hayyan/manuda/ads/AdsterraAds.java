package com.hayyan.manuda.ads;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Dialog;
import android.graphics.Color;
import android.view.Gravity;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.WebChromeClient;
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
    private AdsterraAds() {}

    static boolean showBanner(Activity activity, ViewGroup container) {
        if (!AdsConfig.adsterraBannerConfigured() || container == null) return false;
        WebView web = createWebView(activity);
        web.setLayoutParams(new ViewGroup.LayoutParams(dp(activity, 320), dp(activity, 50)));
        container.removeAllViews();
        container.addView(web);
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
        WebView web = createWebView(activity);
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
    private static WebView createWebView(Activity activity) {
        WebView web = new WebView(activity);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient());
        web.setBackgroundColor(Color.TRANSPARENT);
        return web;
    }

    private static String page(String adCode) {
        return "<!doctype html><html><head><meta charset=\"utf-8\">"
                + "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">"
                + "<style>html,body{margin:0;padding:0;background:transparent;"
                + "display:flex;justify-content:center;align-items:center}</style></head><body>"
                + adCode + "</body></html>";
    }

    private static int dp(Activity activity, int value) {
        return Math.round(value * activity.getResources().getDisplayMetrics().density);
    }
}
