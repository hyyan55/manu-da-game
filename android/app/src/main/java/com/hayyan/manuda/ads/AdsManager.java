package com.hayyan.manuda.ads;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.view.Gravity;
import android.widget.TextView;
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
    public static final String KEY_STARTIO = "startio_status";
    public static final String KEY_ADSTERRA = "adsterra_status";
    private final Activity activity;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private ViewGroup bannerContainer;
    private boolean bannerLoaded;
    private boolean adsterraBannerShown;
    private boolean bannerRequestInFlight;
    private boolean adsterraRetryScheduled;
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
        // محتوى مرئي من أول لحظة فوق شريط التنقل، لا شريط أبيض
        // أثناء تحميل Adsterra أو عند غياب ملئها.
        showHouseBanner();
        // بانر Adsterra يظهر فوراً أسفل الشاشة دون انتظار Start.io،
        // فمخزونها عند المستخدم صفر (204) ولا معنى لحجب البديل.
        showAdsterraBannerFallback();
        initSdk(activity);
        whenReady(() -> activity.runOnUiThread(() -> {
            if (!destroyed && !activity.isFinishing()) {
                if (!adsterraBannerShown) loadBanner();
                preloadInterstitial();
            }
        }));
        // إن تأخر رد التهيئة لا ننتظر للأبد: اطلب بعد مهلة قصيرة أيضاً،
        // فالطلب نفسه يوقظ SDK، وإعادة المحاولة تغطي أي فشل.
        handler.postDelayed(() -> {
            if (!destroyed && !bannerLoaded && !adsterraBannerShown) loadBanner();
        }, 4_000);
    }

    private void loadBanner() {
        if (destroyed || bannerLoaded || bannerRequestInFlight || bannerContainer == null) return;
        bannerRequestInFlight = true;
        Log.i(TAG, "requesting banner");
        new BannerRequest(activity.getApplicationContext())
                .setAdFormat(BannerFormat.BANNER)
                .setAdPreferences(new AdPreferences())
                .load((creator, error) -> activity.runOnUiThread(() -> {
                    bannerRequestInFlight = false;
                    if (destroyed || activity.isFinishing()) return;
                    if (creator != null && adsterraBannerShown) {
                        // Adsterra هي الأساسية: لا تستبدل بانرها الظاهر.
                        Log.i(TAG, "Start.io banner ignored, Adsterra primary shown");
                        saveStartIoDiag("banner loaded but Adsterra primary kept");
                    } else if (creator != null) {
                        View adView = creator.create(activity.getApplicationContext(),
                                new BannerListener() {
                                    @Override public void onReceiveAd(View banner) {
                                        Log.i(TAG, "banner onReceiveAd");
                                        saveStartIoDiag("banner received");
                                    }
                                    @Override public void onFailedToReceiveAd(View banner) {
                                        Log.e(TAG, "banner onFailedToReceiveAd");
                                        saveStartIoDiag("banner view failed to receive");
                                    }
                                    @Override public void onImpression(View banner) {
                                        Log.i(TAG, "banner impression");
                                        saveStartIoDiag("banner impression");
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
                        saveStartIoDiag("banner request failed: " + error);
                        showAdsterraBannerFallback();
                        handler.postDelayed(this::loadBanner, BANNER_RETRY_MS);
                    }
                }));
    }

    private void showAdsterraBannerFallback() {
        if (destroyed || bannerLoaded || adsterraBannerShown || bannerContainer == null) return;
        // لا يُعدّ البانر ظاهراً عند بدء التحميل: AdsterraAds يتحقق
        // من الإطار وغياب 403، وعند الفشل نرجع إلى Start.io ونعيد
        // محاولة Adsterra بعد دقيقة بدل فراغ دائم أسفل الشاشة.
        boolean started = AdsterraAds.showBanner(activity, bannerContainer,
                this::saveAdsterraDiag, new AdsterraAds.ResultListener() {
                    @Override public void onVerified() {
                        adsterraBannerShown = true;
                        Log.i(TAG, "Adsterra banner verified visible");
                        saveAdsterraDiag("Adsterra banner verified visible");
                    }
                    @Override public void onFailed(String reason) {
                        adsterraBannerShown = false;
                        showHouseBanner();
                        Log.e(TAG, "Adsterra banner failed: " + reason);
                        saveAdsterraDiag("Adsterra banner failed: " + reason);
                        if (destroyed || activity.isFinishing()) return;
                        loadBanner();
                        if (!adsterraRetryScheduled) {
                            adsterraRetryScheduled = true;
                            handler.postDelayed(() -> {
                                adsterraRetryScheduled = false;
                                if (!destroyed && !bannerLoaded) showAdsterraBannerFallback();
                            }, 60_000);
                        }
                    }
                });
        if (started) {
            adsterraBannerShown = true;
            Log.i(TAG, "Adsterra banner loading");
            saveAdsterraDiag("Adsterra banner loading");
        } else {
            saveAdsterraDiag("Adsterra banner could not be shown");
        }
    }

    // عند فراغ شبكتي الإعلان (لا ملء) لا يبقى الشريط أبيض فارغاً:
    // إعلان بوصلة مرئي، مع بقاء إعادة محاولة Adsterra كل دقيقة.
    private void showHouseBanner() {
        if (destroyed || bannerContainer == null || bannerLoaded) return;
        TextView house = new TextView(activity);
        house.setText("أكاديمية بوصلة للذكاء الاصطناعي — وجّه فكرتك نحو المستقبل  •  boslaacademy.com");
        house.setTextColor(Color.WHITE);
        house.setBackgroundColor(Color.parseColor("#101D35"));
        house.setGravity(Gravity.CENTER);
        house.setTextSize(13);
        house.setPadding(16, 0, 16, 0);
        house.setOnClickListener(v -> {
            try {
                activity.startActivity(new Intent(Intent.ACTION_VIEW,
                        Uri.parse("https://boslaacademy.com")));
            } catch (Exception ignored) {}
        });
        bannerContainer.removeAllViews();
        bannerContainer.addView(house, new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));
        saveAdsterraDiag("house banner shown (networks blank), retrying Adsterra");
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
                saveStartIoDiag("interstitial failed: " + msg);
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
        // Adsterra هي الأساسية للبيني، وStart.io احتياطية عند غيابها
        // أو فشل ملئها الموثّق (يُغلق الحوار الفارغ ثم يظهر البديل).
        boolean adsterraStarted = AdsterraAds.showInterstitial(activity,
                this::saveAdsterraDiag, new AdsterraAds.ResultListener() {
                    @Override public void onVerified() {
                        Log.i(TAG, "Adsterra interstitial verified visible");
                        saveAdsterraDiag("Adsterra interstitial verified visible");
                    }
                    private boolean houseShown;
                    @Override public void onHouseShown() { houseShown = true; }
                    @Override public void onFailed(String reason) {
                        Log.e(TAG, "Adsterra interstitial failed: " + reason);
                        saveAdsterraDiag("Adsterra interstitial failed: " + reason
                                + (houseShown ? " (house interstitial shown)" : ""));
                        if (destroyed || activity.isFinishing()) return;
                        // محتوى بوصلة ظاهر في الحوار: لا بديل فوقه
                        if (!houseShown && interstitial != null && interstitialReady && interstitial.showAd()) {
                            interstitial = null;
                            interstitialReady = false;
                            saveStartIoDiag("fallback interstitial shown after Adsterra failure");
                        }
                        preloadInterstitial();
                    }
                });
        if (adsterraStarted) {
            lastInterstitialShownAt = now;
            Log.i(TAG, "Adsterra primary interstitial loading");
            saveAdsterraDiag("Adsterra primary interstitial loading");
            preloadInterstitial();
        } else if (interstitial != null && interstitialReady && interstitial.showAd()) {
            lastInterstitialShownAt = now;
            interstitial = null;
            interstitialReady = false;
            saveStartIoDiag("fallback interstitial shown");
            preloadInterstitial();
        } else {
            preloadInterstitial();
        }
    }

    private void saveStartIoDiag(String message) { saveDiag(KEY_STARTIO, "Start.io: " + message); }
    private void saveAdsterraDiag(String message) { saveDiag(KEY_ADSTERRA, message); }

    private void saveDiag(String key, String message) {
        try {
            android.content.SharedPreferences prefs =
                    activity.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            String stamped = new java.util.Date() + " — " + message;
            String startio = KEY_STARTIO.equals(key) ? stamped
                    : prefs.getString(KEY_STARTIO, "Start.io: لا تشخيص بعد");
            String adsterra = KEY_ADSTERRA.equals(key) ? stamped
                    : prefs.getString(KEY_ADSTERRA, "Adsterra: لا تشخيص بعد");
            prefs.edit()
                    .putString(key, stamped)
                    .putString(KEY_LAST_ERROR, adsterra + "\n" + startio)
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
