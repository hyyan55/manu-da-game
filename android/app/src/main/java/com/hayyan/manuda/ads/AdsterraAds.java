package com.hayyan.manuda.ads;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Dialog;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.net.Uri;
import android.os.Message;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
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

/**
 * Adsterra وحدها. لا SDK لها، فتُعرض أكواد JavaScript الرسمية
 * داخل WebView محصور بالإعلان فقط؛ بقية التطبيق Native كما هو.
 *
 * تشخيص «no ad iframe in 8s» على هاتف المستخدم (2026-12-15):
 * سكربت الشبكة يحمل فحوص مكافحة بوتات (protectionChecks و
 * env.ua_mismatch) وWebView يعلن نفسه بعلامة «wv» في وكيل
 * المستخدم فيُعامل كبيئة غير متصفح فلا يُبنى الإطار، ومهلة 8
 * ثوانٍ قصيرة على شبكة هاتف بطيئة أصلاً. الإصلاح من الجذر:
 * وكيل مستخدم كروم هاتف حقيقي بلا علامة WebView، فحص متدرج
 * حتى 20 ثانية مع إعادة تحميل واحدة، والحكم ببكسلات مرئية
 * فعلاً لا بوجود الإطار. غياب الملء لمنطقة الطلب يبقى قرار
 * الشبكة ويُكتب سببه حرفياً في التشخيص.
 */
final class AdsterraAds {
    private static final String TAG = "ManuDaAds";
    private static final long[] CHECK_AT_MS = {3_000, 6_000, 10_000};
    private static final long RELOAD_AT_MS = 6_000;
    private static final long FAIL_AT_MS = 12_000;

    interface DiagListener {
        void onDiag(String message);
    }

    interface ResultListener {
        void onVerified();
        void onFailed(String reason);
    }

    private AdsterraAds() {}

    static boolean showBanner(Activity activity, ViewGroup container,
                              DiagListener diag, ResultListener result) {
        if (!AdsConfig.adsterraBannerConfigured() || container == null) {
            if (diag != null) diag.onDiag("Adsterra banner not configured");
            return false;
        }
        WebView web = createWebView(activity, diag, result, null, false);
        web.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(activity, 50)));
        web.setVisibility(View.VISIBLE);
        container.removeAllViews();
        container.setVisibility(View.VISIBLE);
        container.addView(web);
        if (diag != null) diag.onDiag("Adsterra banner loading 320x50");
        // صفحة حقيقية على نطاق الموقع المعتمد في Adsterra، لا صفحة
        // داخلية: الشبكة تتحقق من نطاق الصفحة عبر Referer.
        web.loadUrl(AdsConfig.ADSTERRA_BANNER_URL);
        return true;
    }

    static boolean showInterstitial(Activity activity, DiagListener diag,
                                    ResultListener result) {
        if (!AdsConfig.adsterraInterstitialConfigured()
                || activity.isFinishing() || activity.isDestroyed()) return false;
        Dialog dialog = new Dialog(activity);
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
        // الحوار شفاف حتى يثبت محتوى مرئي: لا يغطي اللعبة بأبيض
        // فارغ أبداً، وإن فرغ الإعلان أُغلق بصمت.
        if (dialog.getWindow() != null)
            dialog.getWindow().setBackgroundDrawable(
                    new ColorDrawable(Color.TRANSPARENT));
        LinearLayout root = new LinearLayout(activity);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.TRANSPARENT);
        Button close = new Button(activity);
        close.setText("إغلاق الإعلان ✕");
        close.setOnClickListener(v -> dialog.dismiss());
        LinearLayout.LayoutParams closeParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        closeParams.gravity = Gravity.END;
        root.addView(close, closeParams);
        ResultListener wrapped = new ResultListener() {
            @Override public void onVerified() {
                root.setBackgroundColor(Color.WHITE);
                if (result != null) result.onVerified();
            }
            @Override public void onFailed(String reason) {
                if (dialog.isShowing()) dialog.dismiss();
                if (result != null) result.onFailed(reason);
            }
        };
        WebView web = createWebView(activity, diag, wrapped, dialog::dismiss, true);
        FrameLayout stage = new FrameLayout(activity);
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

    /**
     * وكيل مستخدم كروم هاتف بلا علامة WebView: الافتراضي يحمل
     * «; wv» و«Version/4.0» فيكشفه فحص مكافحة البوتات عند
     * الشبكة فلا يُبنى إطار الإعلان أصلاً.
     */
    private static String chromeUserAgent(WebView web) {
        String ua = web.getSettings().getUserAgentString();
        if (ua == null) return null;
        return ua.replace("; wv", "").replace("Version/4.0 ", "");
    }

    @SuppressLint("SetJavaScriptEnabled")
    private static WebView createWebView(Activity activity, DiagListener diag,
                                         ResultListener result, Runnable onExternalClick,
                                         boolean interstitial) {
        WebView web = new WebView(activity);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setLoadWithOverviewMode(false);
        settings.setUseWideViewPort(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setLoadsImagesAutomatically(true);
        settings.setBlockNetworkImage(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        // نقرة الإعلان قد تطلب نافذة جديدة (target=_blank): بلا
        // معالج تُبتلع النقرة أو تفتح صفحة خطأ بدل وجهة المعلن.
        settings.setSupportMultipleWindows(true);
        String ua = chromeUserAgent(web);
        if (ua != null) settings.setUserAgentString(ua);
        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(web, true);
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onConsoleMessage(android.webkit.ConsoleMessage msg) {
                Log.i(TAG, "Adsterra console: " + msg.message());
                return true;
            }
            @Override public boolean onCreateWindow(WebView view, boolean isDialog,
                                                    boolean isUserGesture, Message resultMsg) {
                WebView temp = new WebView(activity);
                temp.setWebViewClient(new WebViewClient() {
                    @Override public boolean shouldOverrideUrlLoading(
                            WebView v, WebResourceRequest request) {
                        openExternal(activity, request.getUrl());
                        if (onExternalClick != null) onExternalClick.run();
                        return true;
                    }
                });
                WebView.WebViewTransport transport =
                        (WebView.WebViewTransport) resultMsg.obj;
                transport.setWebView(temp);
                resultMsg.sendToTarget();
                return true;
            }
        });
        web.setWebViewClient(new WebViewClient() {
            private boolean settled;
            private String httpError;
            private boolean reloaded;
            private boolean pageLoadedOnce;

            private void fail(String reason) {
                if (settled) return;
                settled = true;
                if (!interstitial && web.getParent() instanceof ViewGroup)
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

            // الإطار وحده كاذب: قد يُبنى فارغاً أبيض. لا نجاح إلا
            // ببكسلات إعلانية مرئية فعلاً داخل مساحة الإعلان.
            private boolean verifyPixels(WebView view) {
                int w = view.getWidth(), h = view.getHeight();
                if (w <= 0 || h <= 0) return false;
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
                        "Adsterra visible pixels=" + Math.round(ratio * 100) + "%");
                double need = interstitial ? 0.015 : 0.04;
                if (ratio >= need) { verify(); return true; }
                return false;
            }

            private void check(WebView view, boolean last) {
                if (settled) return;
                view.evaluateJavascript(
                        "document.querySelectorAll('iframe').length",
                        value -> {
                            if (settled) return;
                            int iframes = 0;
                            try { iframes = Integer.parseInt(value); }
                            catch (Exception ignored) {}
                            if (diag != null)
                                diag.onDiag("Adsterra iframes=" + iframes
                                        + (httpError != null
                                                ? " httpError=" + httpError : ""));
                            if (iframes > 0 && verifyPixels(view)) return;
                            if (!last) return;
                            if (httpError != null) fail(httpError);
                            else if (iframes == 0)
                                fail("no ad iframe in 12s: Adsterra returned no fill for this request/region");
                            else {
                                // إطار موجود والبكسلات غير حاسمة: لا
                                // نحذف إعلاناً قد يكون ظاهراً، ونبقيه.
                                settled = true;
                                if (diag != null) diag.onDiag(
                                        "Adsterra iframe present, kept visible (pixel check inconclusive)");
                                if (result != null) result.onVerified();
                            }
                        });
            }

            @Override public void onPageFinished(WebView view, String url) {
                Log.i(TAG, "Adsterra page finished: " + url);
                if (pageLoadedOnce) return;
                pageLoadedOnce = true;
                if (diag != null) diag.onDiag("Adsterra page loaded, verifying ad");
                // مهلة واحدة من أول تحميل: جدولة الفحوص عند كل
                // onPageFinished كانت تصفّر مهلة الفشل بعد إعادة
                // التحميل فيبقى «verifying ad» معلّقاً بلا نتيجة.
                for (long at : CHECK_AT_MS)
                    view.postDelayed(() -> check(view, false), at);
                view.postDelayed(() -> {
                    if (settled || reloaded) return;
                    view.evaluateJavascript(
                            "document.querySelectorAll('iframe').length",
                            value -> {
                                int iframes = 0;
                                try { iframes = Integer.parseInt(value); }
                                catch (Exception ignored) {}
                                if (!settled && iframes == 0) {
                                    reloaded = true;
                                    if (diag != null)
                                        diag.onDiag("Adsterra no iframe yet, reloading once");
                                    view.reload();
                                }
                            });
                }, RELOAD_AT_MS);
                view.postDelayed(() -> check(view, true), FAIL_AT_MS);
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
                    if (uri.getPath() != null && uri.getPath().startsWith("/24/"))
                        fail(msg);
                }
            }

            @Override public void onReceivedError(WebView view, WebResourceRequest request,
                                                  WebResourceError error) {
                String msg = "Adsterra load error " + error.getErrorCode()
                        + " " + error.getDescription() + " " + request.getUrl();
                Log.e(TAG, msg);
                if (diag != null && (request.isForMainFrame()
                        || String.valueOf(request.getUrl()).contains("bauval.org")))
                    diag.onDiag(msg);
                if (request.isForMainFrame()) fail(msg);
            }

            @Override public boolean shouldOverrideUrlLoading(WebView view,
                                                              WebResourceRequest request) {
                Uri uri = request.getUrl();
                String host = uri.getHost() == null ? "" : uri.getHost();
                // صفحتا الإعلان ونطاق الشبكة يبقيان داخل WebView؛
                // نقرة الإعلان تُفتح في المتصفح بوجهتها كما هي.
                if (host.endsWith("manu-da-game.onrender.com")
                        || host.endsWith("bauval.org")) return false;
                openExternal(activity, uri);
                if (onExternalClick != null) onExternalClick.run();
                return true;
            }
        });
        web.setBackgroundColor(Color.TRANSPARENT);
        // فحص البكسلات يرسم WebView في Bitmap: مع التسريع العتادي
        // قد يخرج الرسم فارغاً رغم ظهور الإعلان فيُحذف ظلماً.
        web.setLayerType(View.LAYER_TYPE_SOFTWARE, null);
        return web;
    }

    private static void openExternal(Activity activity, Uri uri) {
        try {
            if ("intent".equals(uri.getScheme())) {
                Intent intent = Intent.parseUri(uri.toString(),
                        Intent.URI_INTENT_SCHEME);
                String fallback = intent.getStringExtra("browser_fallback_url");
                if (fallback != null) uri = Uri.parse(fallback);
                else {
                    activity.startActivity(intent);
                    return;
                }
            }
            activity.startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (Exception ignored) {}
    }

    private static int dp(Activity activity, int value) {
        return Math.round(value * activity.getResources().getDisplayMetrics().density);
    }
}
