package com.hayyan.manuda.ads;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.view.View;
import android.view.ViewGroup;

import com.startapp.sdk.ads.banner.Banner;
import com.startapp.sdk.adsbase.Ad;
import com.startapp.sdk.adsbase.StartAppAd;
import com.startapp.sdk.adsbase.StartAppSDK;
import com.startapp.sdk.adsbase.adlisteners.AdEventListener;

/**
 * إعلانات Native خفيفة عبر Start.io SDK الرسمي، قابلة للتفعيل/التعطيل
 * من الإعدادات دون مساس بمحرك اللعبة: بانر أسفل الشاشة خارج منطقة
 * اللعب، وإعلان بيني بعد انتهاء الجولة فقط بحد مرة كل 45 ثانية.
 * لا Splash ولا Return Ads. المعرّف ووضع الاختبار في AdsConfig فقط.
 */
public final class AdsManager {
    public static final String PREFS = "manuda_settings";
    public static final String KEY_ADS_ENABLED = "ads_enabled";
    private static final long INTERSTITIAL_MIN_INTERVAL_MS = 45_000;
    private static boolean sdkInitialized;

    private final Activity activity;
    private final SharedPreferences prefs;
    private Banner bannerView;
    private StartAppAd interstitial;
    private boolean interstitialReady;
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

    /** يهيئ SDK مرة واحدة، ثم يركّب البانر ويحمّل البيني في الخلفية. */
    public void attachBanner(final ViewGroup container) {
        if (!isEnabled() || container == null) return;
        if (sdkInitialized) {
            showBanner(container);
            preloadInterstitial();
            return;
        }
        StartAppSDK.setTestAdsEnabled(AdsConfig.TEST_ADS);
        StartAppSDK.initParams(activity, AdsConfig.STARTIO_APP_ID)
                .setReturnAdsEnabled(false)
                .setCallback(() -> activity.runOnUiThread(() -> {
                    sdkInitialized = true;
                    if (isEnabled() && !activity.isFinishing()) {
                        showBanner(container);
                        preloadInterstitial();
                    }
                }))
                .init();
    }

    private void showBanner(ViewGroup container) {
        bannerView = new Banner(activity);
        bannerView.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT));
        container.removeAllViews();
        container.addView(bannerView);
    }

    private void preloadInterstitial() {
        if (!isEnabled() || interstitial != null) return;
        interstitial = new StartAppAd(activity);
        interstitial.loadAd(new AdEventListener() {
            @Override public void onReceiveAd(Ad ad) { interstitialReady = true; }
            @Override public void onFailedToReceiveAd(Ad ad) {
                interstitialReady = false;
                interstitial = null;
            }
        });
    }

    /** يُنادى فقط بعد انتهاء جولة وقرار اللاعب، أبداً أثناء الأسئلة. */
    public void roundFinished() {
        if (!isEnabled()) return;
        long now = System.currentTimeMillis();
        if (now - lastInterstitialShownAt < INTERSTITIAL_MIN_INTERVAL_MS) return;
        if (interstitial != null && interstitialReady && interstitial.showAd()) {
            lastInterstitialShownAt = now;
            interstitial = null;
            interstitialReady = false;
            preloadInterstitial();
        } else {
            preloadInterstitial();
        }
    }

    public void pause() {
        if (interstitial != null) interstitial.onPause();
    }

    public void resume() {
        if (interstitial != null) interstitial.onResume();
    }

    public void destroy() {
        if (bannerView != null) {
            bannerView.setVisibility(View.GONE);
            ViewGroup parent = (ViewGroup) bannerView.getParent();
            if (parent != null) parent.removeView(bannerView);
            bannerView = null;
        }
        interstitial = null;
        interstitialReady = false;
    }
}
