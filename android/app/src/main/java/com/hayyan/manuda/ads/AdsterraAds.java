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
import android.view.MotionEvent;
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
import android.widget.TextView;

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
    private static final long[] CHECK_AT_MS =
            {3_000, 6_000, 10_000, 15_000, 21_000, 27_000};
    private static final long FAIL_AT_MS = 30_000;
    private static final int INTERSTITIAL_COUNTDOWN_S = 8;
    // حالة البيني الحالي: اللمسة لا تُحسب نقرة إعلان إلا والحوار
    // ظاهر فعلاً. قبل ذلك كان التحميل الخفي يغطي أسفل الشاشة
    // فيسجّل لمسات اللعب («العب تاني») كأنها نقرة على الإعلان،
    // فيمرّ توجيه الشبكة التلقائي رغم حجب v3.2.6.
    private static boolean interstitialVisible;
    private static long explicitTapAt;
    private static long touchDownAt;
    private static float touchDownX, touchDownY;

    private static boolean consumeExplicitTap() {
        boolean ok = interstitialVisible && explicitTapAt > 0
                && System.currentTimeMillis() - explicitTapAt < 2_000;
        if (ok) explicitTapAt = 0;
        return ok;
    }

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
        // لا مساحة محجوزة ولا تغطية لأي زر: الحاوية GONE أثناء
        // التحميل، والبانر يُحمَّل خفياً (alpha=0، غير قابل للمس)
        // كما في v3.2.5 التي امتلأت فعلاً على هاتف المستخدم
        // (أيقونة الهدية وإعلان New message). حجز 100dp فارغة
        // أثناء التحقق في v3.2.10-v3.2.12 ضغط الشاشة وقصّ زر
        // «الإعدادات وحول» ولم يملأ شيئاً (iframes=1 pixels=0%).
        // لا تظهر الحاوية إلا بعد تحقق محتوى مرئي، وحينها تنكمش
        // منطقة التمرير فوقها فلا يُغطى أي زر أبداً.
        container.removeAllViews();
        container.setVisibility(View.GONE);
        final WebView[] holder = new WebView[1];
        ResultListener wrapped = new ResultListener() {
            @Override public void onVerified() {
                WebView web = holder[0];
                detachPreload(web);
                web.setAlpha(1f);
                web.setVisibility(View.VISIBLE);
                web.setClickable(true);
                web.setFocusable(true);
                container.removeAllViews();
                container.addView(web, new ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT, dp(activity, 100)));
                container.setVisibility(View.VISIBLE);
                if (result != null) result.onVerified();
            }
            @Override public void onFailed(String reason) {
                detachPreload(holder[0]);
                holder[0].destroy();
                container.removeAllViews();
                container.setVisibility(View.GONE);
                if (result != null) result.onFailed(reason);
            }
        };
        WebView web = createWebView(activity, diag, wrapped, null, false);
        holder[0] = web;
        int width = activity.getResources().getDisplayMetrics().widthPixels;
        attachPreload(activity, web, width, dp(activity, 100));
        if (diag != null) diag.onDiag("Adsterra banner loading 320x50+social");
        web.loadUrl(AdsConfig.ADSTERRA_BANNER_URL);
        return true;
    }

    /** إرفاق خفي في نافذة النشاط حتى يرسم ويُفحص دون أن يراه اللاعب. */
    private static void attachPreload(Activity activity, WebView web, int w, int h) {
        ViewGroup decor = (ViewGroup) activity.getWindow().getDecorView();
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(w, h);
        lp.gravity = Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL;
        // INVISIBLE لا alpha=0: الطبقة الشفافة المرئية كانت تغطي
        // أسفل الشاشة وتبتلع لمسة «العب تاني» فلا يعمل الزر.
        // غير المرئي لا يستقبل لمساً أصلاً، ويُرسم يدوياً للفحص.
        web.setAlpha(0f);
        web.setVisibility(View.INVISIBLE);
        web.setClickable(false);
        web.setFocusable(false);
        decor.addView(web, lp);
    }

    private static void detachPreload(WebView web) {
        if (web.getParent() instanceof ViewGroup)
            ((ViewGroup) web.getParent()).removeView(web);
    }

    static boolean showInterstitial(Activity activity, DiagListener diag,
                                    ResultListener result, Runnable onClosed) {
        if (!AdsConfig.adsterraInterstitialConfigured()
                || activity.isFinishing() || activity.isDestroyed()) return false;
        // لا حوار قبل إثبات المحتوى: كان الحوار بملء الشاشة
        // وصفحة بيضاء ففتح شاشة بيضاء كاملة ثم أيقونة هدية.
        // الآن تحميل مسبق خفي 300x250، وإن تحققت البكسلات فقط
        // يفتح حوار بطاقة بحجم الإعلان مع إغلاق واضح، وإن فرغ
        // لا يفتح شيء أبداً.
        interstitialVisible = false;
        explicitTapAt = 0;
        final WebView[] holder = new WebView[1];
        ResultListener wrapped = new ResultListener() {
            @Override public void onVerified() {
                if (activity.isFinishing() || activity.isDestroyed()) {
                    detachPreload(holder[0]);
                    return;
                }
                showInterstitialCard(activity, holder[0], onClosed);
                if (result != null) result.onVerified();
            }
            @Override public void onFailed(String reason) {
                detachPreload(holder[0]);
                holder[0].destroy();
                if (result != null) result.onFailed(reason);
            }
        };
        WebView web = createWebView(activity, diag, wrapped, null, true);
        holder[0] = web;
        attachPreload(activity, web, dp(activity, 300), dp(activity, 250));
        String code = AdsConfig.ADSTERRA_INTERSTITIAL_CODE;
        if (code != null && !code.trim().isEmpty()) {
            web.loadUrl(AdsConfig.ADSTERRA_INTERSTITIAL_URL);
        } else {
            web.loadUrl(AdsConfig.ADSTERRA_SMARTLINK_URL.trim());
        }
        return true;
    }

    private static void showInterstitialCard(Activity activity, WebView web,
                                             Runnable onClosed) {
        detachPreload(web);
        web.setAlpha(1f);
        web.setVisibility(View.VISIBLE);
        web.setClickable(true);
        Dialog dialog = new Dialog(activity);
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
        if (dialog.getWindow() != null) {
            dialog.getWindow().setBackgroundDrawable(
                    new ColorDrawable(Color.TRANSPARENT));
            dialog.getWindow().setDimAmount(0.55f);
        }
        LinearLayout root = new LinearLayout(activity);
        root.setOrientation(LinearLayout.VERTICAL);
        android.graphics.drawable.GradientDrawable card =
                new android.graphics.drawable.GradientDrawable();
        card.setColor(Color.WHITE);
        card.setCornerRadius(dp(activity, 20));
        root.setBackground(card);
        int pad = dp(activity, 12);
        root.setPadding(pad, pad, pad, pad);
        // صف علوي: مؤقت عدّ تنازلي + زر X واضح للإلغاء فوراً.
        LinearLayout header = new LinearLayout(activity);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setGravity(Gravity.CENTER_VERTICAL);
        final TextView countdown = new TextView(activity);
        countdown.setTextSize(15);
        countdown.setTextColor(Color.DKGRAY);
        header.addView(countdown, new LinearLayout.LayoutParams(
                0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        Button close = new Button(activity);
        close.setText("✕");
        close.setTextSize(18);
        close.setContentDescription("إغلاق الإعلان");
        close.setOnClickListener(v -> dialog.dismiss());
        header.addView(close, new LinearLayout.LayoutParams(
                dp(activity, 52), dp(activity, 48)));
        root.addView(header, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT));
        root.addView(web, new LinearLayout.LayoutParams(
                dp(activity, 300), dp(activity, 250)));
        final int[] remaining = {INTERSTITIAL_COUNTDOWN_S};
        final Runnable[] tick = new Runnable[1];
        tick[0] = () -> {
            if (!dialog.isShowing()) return;
            countdown.setText("إعلان — يُغلق بعد " + remaining[0] + " ث");
            if (remaining[0] <= 0) { dialog.dismiss(); return; }
            remaining[0]--;
            countdown.postDelayed(tick[0], 1_000);
        };
        dialog.setOnShowListener(d -> {
            interstitialVisible = true;
            explicitTapAt = 0;
            tick[0].run();
        });
        dialog.setContentView(root);
        dialog.setOnDismissListener(d -> {
            interstitialVisible = false;
            explicitTapAt = 0;
            web.stopLoading();
            web.destroy();
            // بعد إغلاق الإعلان أو انتهاء مؤقته تبدأ الجولة الجديدة
            if (onClosed != null) onClosed.run();
        });
        if (dialog.getWindow() != null) {
            dialog.getWindow().setLayout(ViewGroup.LayoutParams.WRAP_CONTENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT);
        }
        dialog.show();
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
        // البيني يعرض الإعلان فقط: لا نوافذ JS تلقائية أبداً،
        // النافذة لا تُفتح إلا استجابة لنقرة صريحة من المستخدم.
        // البانر كما هو (المستخدم: نوعاً ما كويس).
        settings.setJavaScriptCanOpenWindowsAutomatically(!interstitial);
        // نقرة الإعلان قد تطلب نافذة جديدة (target=_blank): بلا
        // معالج تُبتلع النقرة أو تفتح صفحة خطأ بدل وجهة المعلن.
        settings.setSupportMultipleWindows(true);
        String ua = chromeUserAgent(web);
        if (ua != null) settings.setUserAgentString(ua);
        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(web, true);
        // آخر لمسة حقيقية على الإعلان البيني: التنقل الخارجي لا
        // يُسمح إلا بنقرة صريحة، وأي إعادة توجيه تلقائية أو
        // نافذة منبثقة من صفحة الإعلان تُحجب ولا تدخل موقع
        // المعلن طوالي كما اشتكى المستخدم (2026-12-15).
        if (interstitial) {
            web.setOnTouchListener((v, event) -> {
                // لا تسجيل قبل ظهور الحوار: لمسات اللعب أثناء
                // التحميل الخفي ليست نقرة على الإعلان.
                if (!interstitialVisible) return false;
                int action = event.getActionMasked();
                if (action == MotionEvent.ACTION_DOWN) {
                    touchDownAt = System.currentTimeMillis();
                    touchDownX = event.getX();
                    touchDownY = event.getY();
                } else if (action == MotionEvent.ACTION_UP) {
                    long dt = System.currentTimeMillis() - touchDownAt;
                    float dx = event.getX() - touchDownX;
                    float dy = event.getY() - touchDownY;
                    if (dt < 600 && dx * dx + dy * dy < dp(activity, 24) * dp(activity, 24))
                        explicitTapAt = System.currentTimeMillis();
                }
                return false;
            });
        }
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onConsoleMessage(android.webkit.ConsoleMessage msg) {
                Log.i(TAG, "Adsterra console: " + msg.message());
                return true;
            }
            @Override public boolean onCreateWindow(WebView view, boolean isDialog,
                                                    boolean isUserGesture, Message resultMsg) {
                if (interstitial && !consumeExplicitTap()) {
                    Log.w(TAG, "Adsterra interstitial blocked auto popup");
                    if (diag != null) diag.onDiag(
                            "Adsterra interstitial blocked auto popup (no tap)");
                    return false;
                }
                WebView temp = new WebView(activity);
                temp.setWebViewClient(new WebViewClient() {
                    @Override public boolean shouldOverrideUrlLoading(
                            WebView v, WebResourceRequest request) {
                        if (interstitial && !consumeExplicitTap()) {
                            if (diag != null) diag.onDiag(
                                    "Adsterra interstitial blocked auto redirect: "
                                            + request.getUrl().getHost());
                            return true;
                        }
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
            private boolean pageLoadedOnce;
            private int lastIframes = -1;
            private int lastPixelsPct = -1;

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
                lastPixelsPct = (int) Math.round(ratio * 100);
                double need = interstitial ? 0.015 : 0.02;
                if (ratio >= need) { verify(); return true; }
                return false;
            }

            // فحص البكسلات متزامن ولا يعتمد على رد JavaScript:
            // قبلاً كان كل فحص ومهلة الفشل نفسها داخل رد
            // evaluateJavascript، فإن لم يرجع الرد (صفحة مشغولة
            // أو النشاط خلف شاشة حول) بقيت الحالة «verifying ad»
            // معلّقة للأبد، لا نجاح ولا فشل ولا إعادة محاولة.
            private void check(WebView view) {
                if (settled) return;
                if (verifyPixels(view)) return;
                // ودجت Social Bar ثابت أسفل الصفحة وقد لا يُرسم في
                // Bitmap فحص البكسلات رغم ظهوره؛ نتحقق أيضاً من DOM:
                // صورة إعلانية محمّلة فعلاً داخل منطقة العرض.
                view.evaluateJavascript(
                        "(function(){var n=document.querySelectorAll('iframe').length,m=0;"
                        + "document.querySelectorAll('img').forEach(function(i){"
                        + "var r=i.getBoundingClientRect();"
                        + "if(i.complete&&i.naturalWidth>40&&r.width>40&&r.height>15"
                        + "&&r.bottom>0&&r.top<innerHeight)m++;});"
                        + "return n+'|'+m;})()",
                        value -> {
                            try {
                                String v = value.replace("\"", "");
                                String[] parts = v.split("\\|");
                                lastIframes = Integer.parseInt(parts[0]);
                                if (parts.length > 1
                                        && Integer.parseInt(parts[1]) > 0) verify();
                            } catch (Exception ignored) {}
                        });
                if (diag != null) diag.onDiag("Adsterra verifying: iframes="
                        + lastIframes + " pixels=" + lastPixelsPct + "%"
                        + (httpError != null ? " httpError=" + httpError : ""));
            }

            private void failAtDeadline() {
                if (settled) return;
                if (verifyPixels(web)) return;
                String detail = " [iframes=" + lastIframes
                        + " pixels=" + lastPixelsPct + "%]";
                if (httpError != null) fail(httpError + detail);
                else if (lastIframes == 0)
                    fail("no ad iframe in 30s: no fill for this request/region" + detail);
                else fail("ad not visible in 30s: no fill for this request/region" + detail);
            }

            @Override public void onPageFinished(WebView view, String url) {
                Log.i(TAG, "Adsterra page finished: " + url);
                if (pageLoadedOnce) return;
                pageLoadedOnce = true;
                if (diag != null) diag.onDiag("Adsterra page loaded, verifying ad");
                // لا إعادة تحميل: كانت تصفّر تقدّم ملء الشبكة
                // وتعيد بدء سكربت Social Bar من الصفر.
                for (long at : CHECK_AT_MS)
                    view.postDelayed(() -> check(view), at);
                // مهلة فشل مستقلة تماماً عن أي رد JavaScript.
                view.postDelayed(this::failAtDeadline, FAIL_AT_MS);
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
                // البيني: لا دخول لموقع المعلن إلا بنقرة صريحة
                // (إيماءة تنقل أو لمسة حديثة على الإعلان نفسه).
                // إعادة التوجيه التلقائية تُحجب ويبقى الإعلان
                // معروضاً داخل الحوار فقط.
                if (interstitial && !consumeExplicitTap()) {
                    Log.w(TAG, "Adsterra interstitial blocked auto redirect: " + host);
                    if (diag != null) diag.onDiag(
                            "Adsterra interstitial blocked auto redirect: " + host);
                    return true;
                }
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
