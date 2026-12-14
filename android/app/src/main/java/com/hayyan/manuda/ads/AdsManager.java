package com.hayyan.manuda.ads;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.view.View;
import android.view.ViewGroup;

import com.appbrain.AdId;
import com.appbrain.AppBrainBanner;
import com.appbrain.InterstitialBuilder;

/**
 * إعلانات Native خفيفة عبر AppBrain SDK الرسمي، قابلة للتفعيل/التعطيل
 * من الإعدادات دون مساس بمحرك اللعبة: بانر أسفل الشاشة خارج منطقة
 * اللعب، وإعلان بيني بعد انتهاء الجولة فقط بحد مرة كل 45 ثانية.
 *
 * لا توجد معرّفات إعلانية داخل التطبيق: AppBrain يربط التطبيق بحساب
 * المطوّر بعد نشره على Google Play وإضافته من لوحة AppBrain، والربح
 * يكون من مستخدمي أجهزة عليها Google Play. قبل النشر والربط لا ربح.
 */
public final class AdsManager {
    public static final String PREFS = "manuda_settings";
    public static final String KEY_ADS_ENABLED = "ads_enabled";
    private static final long INTERSTITIAL_MIN_INTERVAL_MS = 45_000;

    private final Activity activity;
    private final SharedPreferences prefs;
    private AppBrainBanner bannerView;
    private InterstitialBuilder interstitial;
    private long lastInterstitialShownAt;

    public AdsManager(Activity activity) {
        this.activity = activity;
        prefs = activity.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    public static boolean adsEnabled(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .getBoolean(KEY_ADS_ENABLED, true);
    }

    public static void setAdsEnabled(Context context, boolean enabled) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                .edit().putBoolean(KEY_ADS_ENABLED, enabled).apply();
    }

    public boolean isEnabled() { return prefs.getBoolean(KEY_ADS_ENABLED, true); }

    /** يركّب بانر AppBrain أسفل الشاشة ويحمّل البيني مسبقاً في الخلفية. */
    public void attachBanner(ViewGroup container) {
        if (!isEnabled() || container == null) return;
        bannerView = new AppBrainBanner(activity);
        bannerView.setAdId(AdId.HOME_SCREEN);
        bannerView.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT));
        container.removeAllViews();
        container.addView(bannerView);
        bannerView.requestAd();
        preloadInterstitial();
    }

    private void preloadInterstitial() {
        if (!isEnabled()) return;
        interstitial = InterstitialBuilder.create()
                .setAdId(AdId.LEVEL_COMPLETE)
                .setOnDoneCallback(() -> {
                    // بعد إغلاق البيني نحمّل واحداً جديداً للجولة التالية.
                    if (isEnabled() && interstitial != null) {
                        interstitial.preload(activity);
                    }
                })
                .preload(activity);
    }

    /** يُنادى فقط بعد انتهاء جولة وقرار اللاعب، أبداً أثناء الأسئلة. */
    public void roundFinished() {
        if (!isEnabled() || interstitial == null) return;
        long now = System.currentTimeMillis();
        if (now - lastInterstitialShownAt < INTERSTITIAL_MIN_INTERVAL_MS) return;
        if (interstitial.show(activity)) {
            lastInterstitialShownAt = now;
        }
    }

    public void pause() { /* AppBrain يدير دورة حياة البانر بنفسه. */ }
    public void resume() { /* AppBrain يدير دورة حياة البانر بنفسه. */ }

    public void destroy() {
        if (bannerView != null) {
            bannerView.setVisibility(View.GONE);
            ViewGroup parent = (ViewGroup) bannerView.getParent();
            if (parent != null) parent.removeView(bannerView);
            bannerView = null;
        }
        interstitial = null;
    }
}
