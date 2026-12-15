package com.hayyan.manuda.ads;

import android.app.Activity;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;

/**
 * إعلانات Adsterra وحدها بقرار المستخدم: بانر أسفل الشاشة وبيني
 * بعد انتهاء الجولة فقط بحد مرة كل 45 ثانية. لا شبكة احتياطية
 * ولا إعلان داخلي: عند غياب الملء تنطوي مساحة البانر بدل شريط
 * أبيض فارغ، وتُعاد المحاولة كل دقيقة، ويُكتب سبب الفشل حرفياً
 * في «حالة الإعلانات» بشاشة حول.
 */
public final class AdsManager {
    private static final String TAG = "ManuDaAds";
    private static final long INTERSTITIAL_MIN_INTERVAL_MS = 45_000;
    private static final long BANNER_RETRY_MS = 60_000;

    public static final String PREFS = "ads_diag";
    public static final String KEY_LAST_ERROR = "last_ad_error";
    public static final String KEY_ADSTERRA = "adsterra_status";

    private final Activity activity;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private ViewGroup bannerContainer;
    private boolean bannerShown;
    private boolean bannerLoading;
    private boolean retryScheduled;
    private long lastInterstitialShownAt;
    private boolean destroyed;

    public AdsManager(Activity activity) {
        this.activity = activity;
    }

    public void attachBanner(ViewGroup container) {
        if (container == null) return;
        bannerContainer = container;
        showBanner();
    }

    private void showBanner() {
        if (destroyed || bannerShown || bannerLoading || bannerContainer == null) return;
        // الحاوية ظاهرة أثناء التحميل: سكربت الشبكة يفحص قابلية
        // الرؤية، والتحميل في حاوية مخفية قد يمنع بناء الإطار.
        bannerContainer.setVisibility(View.VISIBLE);
        bannerLoading = true;
        boolean started = AdsterraAds.showBanner(activity, bannerContainer,
                this::saveDiag, new AdsterraAds.ResultListener() {
                    @Override public void onVerified() {
                        bannerLoading = false;
                        bannerShown = true;
                        Log.i(TAG, "Adsterra banner verified visible");
                        saveDiag("Adsterra banner verified visible");
                    }
                    @Override public void onFailed(String reason) {
                        bannerLoading = false;
                        bannerShown = false;
                        Log.e(TAG, "Adsterra banner failed: " + reason);
                        saveDiag("Adsterra banner failed: " + reason);
                        if (destroyed || activity.isFinishing()) return;
                        // لا شريط أبيض فارغ ولا إعلان بديل: تنطوي
                        // المساحة وتُعاد المحاولة بعد دقيقة.
                        if (bannerContainer != null)
                            bannerContainer.setVisibility(View.GONE);
                        scheduleBannerRetry();
                    }
                });
        if (!started) {
            bannerLoading = false;
            saveDiag("Adsterra banner could not be shown");
            if (bannerContainer != null) bannerContainer.setVisibility(View.GONE);
            scheduleBannerRetry();
        }
    }

    private void scheduleBannerRetry() {
        if (retryScheduled || destroyed) return;
        retryScheduled = true;
        handler.postDelayed(() -> {
            retryScheduled = false;
            if (!destroyed && !activity.isFinishing()) showBanner();
        }, BANNER_RETRY_MS);
    }

    /** يُنادى فقط بعد انتهاء جولة وقرار اللاعب، أبداً أثناء الأسئلة. */
    public void roundFinished() {
        long now = System.currentTimeMillis();
        if (now - lastInterstitialShownAt < INTERSTITIAL_MIN_INTERVAL_MS) return;
        boolean started = AdsterraAds.showInterstitial(activity,
                this::saveDiag, new AdsterraAds.ResultListener() {
                    @Override public void onVerified() {
                        Log.i(TAG, "Adsterra interstitial verified visible");
                        saveDiag("Adsterra interstitial verified visible");
                    }
                    @Override public void onFailed(String reason) {
                        Log.e(TAG, "Adsterra interstitial failed: " + reason);
                        saveDiag("Adsterra interstitial failed: " + reason);
                    }
                });
        if (started) lastInterstitialShownAt = now;
    }

    private void saveDiag(String message) {
        try {
            String stamped = new java.util.Date() + " — " + message;
            activity.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                    .putString(KEY_ADSTERRA, stamped)
                    .putString(KEY_LAST_ERROR, stamped)
                    .apply();
        } catch (Throwable ignored) {}
    }

    public void pause() {}
    public void resume() {}

    public void destroy() {
        destroyed = true;
        handler.removeCallbacksAndMessages(null);
        if (bannerContainer != null) bannerContainer.removeAllViews();
    }
}
