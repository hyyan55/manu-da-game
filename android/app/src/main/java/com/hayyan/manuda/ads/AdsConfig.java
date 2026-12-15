package com.hayyan.manuda.ads;

/**
 * المكان الوحيد لإعدادات الإعلانات.
 *
 * Adsterra وحدها بقرار المستخدم (2026-12-15)، بلا أي شبكة
 * أخرى وبلا إعلان داخلي احتياطي. لا SDK أندرويد لـAdsterra:
 * أكوادها JavaScript ورابط Smartlink، وتُعرض من صفحتين مستضافتين
 * على نطاق الموقع المعتمد في حساب الناشر.
 */
public final class AdsConfig {
    /** كود منطقة Banner مقاس 320x50 كاملاً كما نُسخ من Adsterra. */
    public static final String ADSTERRA_BANNER_CODE = "<script>atOptions={'key':'7c5831aeb772d760943692f3c37b93ad','format':'iframe','height':50,'width':320,'params':{}};</script><script data-cfasync=\"false\" src=\"https://bauval.org/22/7c5831aeb772d760943692f3c37b93ad\"></script>";

    /** كود منطقة Banner مقاس 300x250 + Social Bar كما نُسخا من Adsterra. */
    public static final String ADSTERRA_INTERSTITIAL_CODE = "<script>atOptions={'key':'fc3e3d33662b561734446f87dd176f2d','format':'iframe','height':250,'width':300,'params':{}};</script><script data-cfasync=\"false\" src=\"https://bauval.org/22/fc3e3d33662b561734446f87dd176f2d\"></script><script data-cfasync=\"false\" src=\"https://bauval.org/14/06a431be6580740ef4e1838a75c60cb0\"></script>";

    /** صفحتا الإعلان المستضافتان على نطاق الموقع المعتمد في Adsterra. */
    public static final String ADSTERRA_BANNER_URL =
            "https://manu-da-game.onrender.com/ad-banner.html";
    public static final String ADSTERRA_INTERSTITIAL_URL =
            "https://manu-da-game.onrender.com/ad-interstitial.html";

    /** رابط Smartlink كاملاً، بديل إن لم يُملأ كود البيني. */
    public static final String ADSTERRA_SMARTLINK_URL = "https://araplhn.org/4/ba331b8e85d97e149756c98b2c1847da";

    private AdsConfig() {}

    public static boolean adsterraBannerConfigured() {
        return ADSTERRA_BANNER_CODE != null && !ADSTERRA_BANNER_CODE.trim().isEmpty();
    }

    public static boolean adsterraInterstitialConfigured() {
        return (ADSTERRA_INTERSTITIAL_CODE != null && !ADSTERRA_INTERSTITIAL_CODE.trim().isEmpty())
                || (ADSTERRA_SMARTLINK_URL != null && !ADSTERRA_SMARTLINK_URL.trim().isEmpty());
    }
}
