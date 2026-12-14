package com.hayyan.manuda.ads;

import android.app.Activity;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;

import com.startapp.sdk.ads.banner.BannerFormat;
import com.startapp.sdk.ads.banner.BannerListener;
import com.startapp.sdk.ads.banner.BannerRequest;
import com.startapp.sdk.adsbase.Ad;
import com.startapp.sdk.adsbase.StartAppAd;
import com.startapp.sdk.adsbase.StartAppSDK;
import com.startapp.sdk.adsbase.adlisteners.AdEventListener;

import com.startapp.sdk.adsbase.model.AdPreferences;

import java.util.ArrayList;
import java.util.List;

/**
 * إعلانات Start.io دائمة (لا مفتاح إيقاف): بانر أسفل الشاشة بارتفاع
 * ثابت يُطلب فعلياً ويُعاد طلبه عند الفشل، وبيني بعد انتهاء الجولة فقط
 * بحد مرة كل 45 ثانية. التهيئة تبدأ من Application قبل أي شاشة كما
 * توثق Start.io (قبل setContentView)، لا بعد بناء الواجهة.
 */
public final class AdsManager {
    private static final String TAG = "ManuDaAds";
    private static final long INTERSTITIAL_MIN_INTERVAL_MS = 45_000;
    private static final long BANNER_RETRY_MS = 30_000;
    private static boolean sdkReady;
    private static boolean sdkInitStarted;
    private static final List<Runnable> readyWaiters = new ArrayList<>();

    public static final String PREFS = "ads_diag";
    public static final String KEY_LAST_ERROR = "last_ad_error";
    private final Activity activity;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private ViewGroup bannerContainer;
    private boolean bannerLoaded;
    private boolean adsterraBannerShown;
    private StartAppAd interstitial;
    private boolean interstitialReady;
    private long lastInterstitialShownAt;
    private boolean destroyed;

    public AdsManager(Activity activity) {
        this.activity = activity;
    }

    /** تُنادى من ManuDaApplication.onCreate قبل إنشاء أي نشاط. */
    public static synchronized void initSdk(Context context) {
        if (sdkInitStarted) return;
        sdkInitStarted = true;
        Log.i(TAG, "init Start.io SDK appId=" + AdsConfig.STARTIO_APP_ID
                + " testAds=" + AdsConfig.TEST_ADS);
        StartAppSDK.setTestAdsEnabled(AdsConfig.TEST_ADS);
        StartAppSDK.initParams(context.getApplicationContext(), AdsConfig.STARTIO_APP_ID)
                .setReturnAdsEnabled(false)
                .setCallback(() -> {
                    List<Runnable> waiters;
                    synchronized (AdsManager.class) {
                        sdkReady = true;
                        waiters = new ArrayList<>(readyWaiters);
                        readyWaiters.clear();
                    }
                    Log.i(TAG, "Start.io SDK ready");
                    for (Runnable waiter : waiters) waiter.run();
                })
                .init();
    }

    private static void whenReady(Runnable action) {
        synchronized (AdsManager.class) {
            if (!sdkReady) {
                readyWaiters.add(action);
                return;
            }
        }
        action.run();
    }

    public void attachBanner(ViewGroup container) {
        if (container == null) return;
        bannerContainer = container;
        initSdk(activity);
        whenReady(() -> activity.runOnUiThread(() -> {
            if (!destroyed && !activity.isFinishing()) {
                loadBanner();
                preloadInterstitial();
            }
        }));
        // إن تأخر رد التهيئة لا ننتظر للأبد: اطلب بعد مهلة قصيرة أيضاً،
        // فالطلب نفسه يوقظ SDK، وإعادة المحاولة تغطي أي فشل.
        handler.postDelayed(() -> {
            if (!destroyed && !bannerLoaded) loadBanner();
        }, 4_000);
    }

    private void loadBanner() {
        if (destroyed || bannerLoaded || bannerContainer == null) return;
        Log.i(TAG, "requesting banner");
        new BannerRequest(activity.getApplicationContext())
                .setAdFormat(BannerFormat.BANNER)
                .setAdPreferences(new AdPreferences())
                .load((creator, error) -> activity.runOnUiThread(() -> {
                    if (destroyed || activity.isFinishing()) return;
                    if (creator != null) {
                        View adView = creator.create(activity.getApplicationContext(),
                                new BannerListener() {
                                    @Override public void onReceiveAd(View banner) {
                                        Log.i(TAG, "banner onReceiveAd");
                                        saveDiag("banner received");
                                    }
                                    @Override public void onFailedToReceiveAd(View banner) {
                                        Log.e(TAG, "banner onFailedToReceiveAd");
                                        saveDiag("banner view failed to receive");
                                    }
                                    @Override public void onImpression(View banner) {
                                        Log.i(TAG, "banner impression");
                                        saveDiag("banner impression");
                                    }
                                    @Override public void onClick(View banner) {
                                        Log.i(TAG, "banner click");
                                    }
                                });
                        adView.setLayoutParams(new ViewGroup.LayoutParams(
                                ViewGroup.LayoutParams.MATCH_PARENT,
                                ViewGroup.LayoutParams.MATCH_PARENT));
                        bannerContainer.removeAllViews();
                        bannerContainer.addView(adView);
                        bannerLoaded = true;
                        adsterraBannerShown = false;
                        Log.i(TAG, "banner loaded");
                    } else {
                        Log.e(TAG, "banner request failed: " + error + ", retrying");
                        saveDiag("banner request failed: " + error);
                        showAdsterraBannerFallback();
                        handler.postDelayed(this::loadBanner, BANNER_RETRY_MS);
                    }
                }));
    }

    private void showAdsterraBannerFallback() {
        if (destroyed || bannerLoaded || adsterraBannerShown || bannerContainer == null) return;
        if (AdsterraAds.showBanner(activity, bannerContainer)) {
            adsterraBannerShown = true;
            Log.i(TAG, "Adsterra fallback banner shown");
            saveDiag("Adsterra fallback banner shown");
        }
    }

    private void preloadInterstitial() {
        if (interstitial != null) return;
        interstitial = new StartAppAd(activity);
        interstitial.loadAd(new AdEventListener() {
            @Override public void onReceiveAd(Ad ad) {
                interstitialReady = true;
                Log.i(TAG, "interstitial loaded");
            }
            @Override public void onFailedToReceiveAd(Ad ad) {
                String msg = ad != null ? ad.getErrorMessage() : "null ad";
                Log.e(TAG, "interstitial failed: " + msg);
                saveDiag("interstitial failed: " + msg);
                interstitialReady = false;
                interstitial = null;
                handler.postDelayed(AdsManager.this::preloadInterstitial, BANNER_RETRY_MS);
            }
        });
    }

    /** يُنادى فقط بعد انتهاء جولة وقرار اللاعب، أبداً أثناء الأسئلة. */
    public void roundFinished() {
        long now = System.currentTimeMillis();
        if (now - lastInterstitialShownAt < INTERSTITIAL_MIN_INTERVAL_MS) return;
        if (interstitial != null && interstitialReady && interstitial.showAd()) {
            lastInterstitialShownAt = now;
            interstitial = null;
            interstitialReady = false;
            preloadInterstitial();
        } else if (AdsterraAds.showInterstitial(activity)) {
            lastInterstitialShownAt = now;
            Log.i(TAG, "Adsterra fallback interstitial shown");
            saveDiag("Adsterra fallback interstitial shown");
            preloadInterstitial();
        } else {
            preloadInterstitial();
        }
    }

    private void saveDiag(String message) {
        try {
            activity.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                    .putString(KEY_LAST_ERROR,
                            new java.util.Date() + " — " + message)
                    .apply();
        } catch (Throwable ignored) {}
    }

    public void pause() {
        if (interstitial != null) interstitial.onPause();
    }

    public void resume() {
        if (interstitial != null) interstitial.onResume();
    }

    public void destroy() {
        destroyed = true;
        handler.removeCallbacksAndMessages(null);
        if (bannerContainer != null) bannerContainer.removeAllViews();
        interstitial = null;
        interstitialReady = false;
    }
}
