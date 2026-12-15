package com.hayyan.manuda.ads;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Dialog;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.net.Uri;
import android.view.Gravity;
import android.view.ViewGroup;
import android.view.Window;
import android.util.Log;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * Adsterra الأساسية. لا SDK لها، فتُعرض أكواد JavaScript الرسمية
 * داخل WebView محصور بالإعلان فقط؛ بقية التطبيق Native كما هو.
 * بلا معرّفات في AdsConfig لا يُنشأ أي WebView ولا يُطلب أي إعلان.
 *
 * الظهور لا يُدّعى عند loadUrl: يُتحقق فعلياً من بناء إطار الإعلان
 * وغياب خطأ HTTP من شبكة الإعلان (طلبا القرار /19/ والإطار /24/
 * يردّان 403 فارغاً عند غياب الملء). عند الفشل يُبلَّغ AdsManager
 * ليرجع إلى Start.io ويعيد المحاولة، بدل بانر فارغ للأبد.
 */
final class AdsterraAds {
    private static final String TAG = "ManuDaAds";
    private static final long VERIFY_AT_MS = 3_500;
    private static final long FAIL_AT_MS = 8_000;

    interface DiagListener {
        void onDiag(String message);
    }

    interface ResultListener {
        void onVerified();
        void onFailed(String reason);
        /** محتوى بوصلة مرئي فعلاً بدل الفراغ؛ لا يُفتح بديل فوقه. */
        default void onHouseShown() {}
    }

    private AdsterraAds() {}

    static boolean showBanner(Activity activity, ViewGroup container,
                              DiagListener diag, ResultListener result) {
        if (!AdsConfig.adsterraBannerConfigured() || container == null) {
            if (diag != null) diag.onDiag("Adsterra banner not configured");
            return false;
        }
        WebView web = createWebView(activity, diag, result, null, false, true);
        // أبعاد ظاهرة صريحة: عرض الحاوية كاملاً وارتفاع 50dp،
        // والمحتوى 320x50 متمركزاً داخل الصفحة.
        web.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(activity, 50)));
        web.setVisibility(android.view.View.VISIBLE);
        container.setVisibility(android.view.View.VISIBLE);
        // إعلان بوصلة يبقى طبقة تحتية مرئية؛ WebView فوقه، وعند
        // الفراغ يُزال فيظهر المحتوى بدل شريط أبيض بصورة مكسورة.
        container.addView(web);
        if (diag != null) diag.onDiag("Adsterra banner loading 320x50");
        // صفحة حقيقية على نطاق الموقع المعتمد في Adsterra، لا صفحة
        // داخلية: الشبكة تتحقق من نطاق الصفحة، والصفحة الداخلية
        // تُحمَّل فارغة بلا إعلان كما ظهر على هاتف المستخدم.
        web.loadUrl(AdsConfig.ADSTERRA_BANNER_URL);
        return true;
    }

    static boolean showInterstitial(Activity activity, DiagListener diag,
                                    ResultListener result) {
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
        // لا يفتح الحوار أبيض فارغاً أبداً: محتوى بوصلة مرئي من أول
        // لحظة خلف WebView، فإن امتلأ الإعلان غطّاه، وإن فرغ أُزيل
        // WebView وبقي المحتوى مع زر الإغلاق.
        final WebView[] webRef = new WebView[1];
        ResultListener wrapped = new ResultListener() {
            @Override public void onVerified() {
                if (result != null) result.onVerified();
            }
            @Override public void onFailed(String reason) {
                if (webRef[0] != null && webRef[0].getParent() instanceof ViewGroup)
                    ((ViewGroup) webRef[0].getParent()).removeView(webRef[0]);
                if (result != null) result.onHouseShown();
                if (result != null) result.onFailed(reason);
            }
        };
        boolean hasCode = AdsConfig.ADSTERRA_INTERSTITIAL_CODE != null
                && !AdsConfig.ADSTERRA_INTERSTITIAL_CODE.trim().isEmpty();
        // Social Bar قد يمتلئ حتى لو ردّ بانر 300x250 بـ403،
        // وصفحة Smartlink هبوط بلا إطار فلا تُحاكم بمعيار الإطار.
        WebView web = createWebView(activity, diag, wrapped, dialog::dismiss, true, hasCode);
        webRef[0] = web;
        FrameLayout stage = new FrameLayout(activity);
        TextView house = new TextView(activity);
        house.setText("أكاديمية بوصلة للذكاء الاصطناعي\n\nوجّه فكرتك نحو المستقبل\n\nboslaacademy.com");
        house.setTextColor(Color.WHITE);
        house.setBackgroundColor(Color.parseColor("#101D35"));
        house.setGravity(Gravity.CENTER);
        house.setTextSize(24);
        house.setPadding(32, 32, 32, 32);
        house.setOnClickListener(v -> {
            try {
                activity.startActivity(new Intent(Intent.ACTION_VIEW,
                        Uri.parse("https://boslaacademy.com")));
            } catch (Exception ignored) {}
            dialog.dismiss();
        });
        stage.addView(house, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        stage.addView(web, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        root.addView(stage, new LinearLayout.LayoutParams(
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
            web.loadUrl(AdsConfig.ADSTERRA_INTERSTITIAL_URL);
        } else {
            web.loadUrl(AdsConfig.ADSTERRA_SMARTLINK_URL.trim());
        }
        return true;
    }

    @SuppressLint("SetJavaScriptEnabled")
    private static WebView createWebView(Activity activity, DiagListener diag,
                                         ResultListener result, Runnable onExternalClick,
                                         boolean allowSocialBar, boolean verifyEnabled) {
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
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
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
            private boolean settled;
            private String httpError;
            private int blankRetries;

            private void fail(String reason) {
                if (settled) return;
                settled = true;
                if (!allowSocialBar && web.getParent() instanceof ViewGroup)
                    ((ViewGroup) web.getParent()).removeView(web);
                Log.e(TAG, "Adsterra failed: " + reason);
                if (diag != null) diag.onDiag("Adsterra failed: " + reason);
                if (result != null) result.onFailed(reason);
            }

            private void verify() {
                if (settled) return;
                settled = true;
                Log.i(TAG, "Adsterra verified: visible ad content");
                if (diag != null) diag.onDiag("Adsterra verified: visible ad content");
                if (result != null) result.onVerified();
            }

            // الإطار وحده كاذب: قد يُبنى فارغاً أبيض كما ظهر على هاتف
            // المستخدم مع حالة verified. لا نجاح إلا ببكسلات إعلانية
            // مرئية فعلاً داخل البانر، وإلا إعادة تحميل ثم فشل صادق.
            private void verifyPixels(WebView view) {
                if (settled) return;
                int w = view.getWidth(), h = view.getHeight();
                if (w <= 0 || h <= 0) { fail("banner has no size"); return; }
                Bitmap bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
                view.draw(new Canvas(bmp));
                int colored = 0, sampled = 0;
                for (int y = 2; y < h - 2; y += 3) {
                    for (int x = 2; x < w - 2; x += 3) {
                        int px = bmp.getPixel(x, y);
                        sampled++;
                        if (Color.alpha(px) < 200) continue;
                        int r = Color.red(px), g = Color.green(px), b = Color.blue(px);
                        if (r > 245 && g > 245 && b > 245) continue;
                        colored++;
                    }
                }
                bmp.recycle();
                double ratio = sampled == 0 ? 0 : (double) colored / sampled;
                if (diag != null) diag.onDiag(
                        "Adsterra banner visible pixels=" + Math.round(ratio * 100) + "%");
                double need = allowSocialBar ? 0.015 : 0.04;
                if (ratio >= need) { verify(); return; }
                if (blankRetries < (allowSocialBar ? 0 : 2)) {
                    blankRetries++;
                    if (diag != null) diag.onDiag("Adsterra banner blank, reloading");
                    view.reload();
                    return;
                }
                fail("banner blank: no visible ad content");
            }

            @Override public void onPageFinished(WebView view, String url) {
                Log.i(TAG, "Adsterra page finished: " + url);
                if (diag != null) diag.onDiag("Adsterra page loaded, verifying ad");
                if (!verifyEnabled) { verify(); return; }
                // تحقق فعلي: إطار إعلان مبني وبلا خطأ HTTP من الشبكة.
                // الإطار وحده لا يكفي: يُبنى حتى عند رد 403 الفارغ.
                view.postDelayed(() -> view.evaluateJavascript(
                        "document.querySelectorAll('iframe').length",
                        value -> {
                            int iframes = 0;
                            try { iframes = Integer.parseInt(value); } catch (Exception ignored) {}
                            if (diag != null)
                                diag.onDiag("Adsterra iframes=" + iframes
                                        + (httpError != null ? " httpError=" + httpError : ""));
                            // عدد الإطارات وحده كاذب (يُبنى فارغاً أبيض):
                            // الحكم الوحيد بكسلات مرئية، للبانر والبيني.
                            if (iframes > 0) verifyPixels(view);
                            else if (httpError != null) fail(httpError);
                        }), VERIFY_AT_MS);
                view.postDelayed(() -> {
                    if (settled) return;
                    view.evaluateJavascript(
                            "document.querySelectorAll('iframe').length",
                            value -> {
                                int iframes = 0;
                                try { iframes = Integer.parseInt(value); } catch (Exception ignored) {}
                                if (iframes > 0) verifyPixels(view);
                                else fail(httpError != null ? httpError : "no ad iframe in 8s");
                            });
                }, FAIL_AT_MS);
            }

            @Override public void onReceivedHttpError(WebView view, WebResourceRequest request,
                                                      WebResourceResponse response) {
                int status = response.getStatusCode();
                if (status < 400) return;
                Uri uri = request.getUrl();
                String msg = "HTTP " + status + " " + uri.getHost() + uri.getPath();
                Log.e(TAG, "Adsterra " + msg);
                if (diag != null) diag.onDiag("Adsterra " + msg);
                // 403 من نطاق الشبكة = لا ملء لهذا الطلب (بلد/مخزون/تحقق).
                if (uri.getHost() != null && uri.getHost().endsWith("bauval.org")) {
                    httpError = msg;
                    // خطأ الإطار /24/ حاسم فوراً؛ خطأ القرار /19/ قد
                    // يتبعه إطار يُحمَّل، فيُحسم عند التحقق بعد ثوانٍ.
                    if (uri.getPath() != null
                            && uri.getPath().startsWith("/24/"))
                        fail(msg);
                }
            }

            @Override public void onReceivedError(WebView view, WebResourceRequest request,
                                                  WebResourceError error) {
                String msg = "Adsterra load error " + error.getErrorCode()
                        + " " + error.getDescription() + " " + request.getUrl();
                Log.e(TAG, msg);
                if (diag != null && request.isForMainFrame()) diag.onDiag(msg);
                if (request.isForMainFrame()) fail(msg);
            }

            @Override public boolean shouldOverrideUrlLoading(WebView view,
                                                              WebResourceRequest request) {
                Uri uri = request.getUrl();
                String host = uri.getHost() == null ? "" : uri.getHost();
                // صفحتا الإعلان ونطاق الشبكة يبقيان داخل WebView؛
                // نقرة الإعلان (صفحة المعلن) تُفتح في المتصفح حتى
                // لا يتحول البانر نفسه إلى صفحة هبوط.
                if (host.endsWith("manu-da-game.onrender.com")
                        || host.endsWith("bauval.org")) return false;
                try {
                    activity.startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception ignored) {}
                if (onExternalClick != null) onExternalClick.run();
                return true;
            }
        });
        web.setBackgroundColor(Color.TRANSPARENT);
        return web;
    }

    private static int dp(Activity activity, int value) {
        return Math.round(value * activity.getResources().getDisplayMetrics().density);
    }
}
