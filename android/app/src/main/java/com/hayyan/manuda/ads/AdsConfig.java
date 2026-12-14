package com.hayyan.manuda.ads;

/**
 * الإعداد الوحيد لإعلانات Start.io.
 *
 * القيمة الحالية معرّف تجريبي رسمي من Start.io مع إعلانات اختبار،
 * للتجربة فقط ولا يدرّ ربحاً. بعد التسجيل المجاني في portal.start.io
 * والتحقق من ظهور السودان ووسيلة دفع مناسبة في حساب الناشر،
 * استبدل STARTIO_APP_ID بمعرّف التطبيق من حسابك واجعل TEST_ADS=false.
 * قبول السودان للدفع غير مثبت من مصادر Start.io العامة: وسائل الدفع
 * تختلف بحسب الدولة وتظهر في قائمة حساب الناشر.
 */
public final class AdsConfig {
    public static final String STARTIO_APP_ID = "205489527";
    public static final boolean TEST_ADS = true;

    private AdsConfig() {}
}
