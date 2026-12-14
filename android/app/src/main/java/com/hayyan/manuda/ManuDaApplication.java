package com.hayyan.manuda;

import android.app.Application;
import android.content.Intent;

import com.hayyan.manuda.ads.AdsManager;
import com.hayyan.manuda.ui.CrashActivity;

import java.io.File;
import java.io.FileWriter;
import java.io.PrintWriter;
import java.io.StringWriter;

/**
 * معالج انهيار أخير: بدل الخروج الصامت عند أي خطأ غير متوقع، يُحفظ
 * سبب الخطأ في ملف ويُعرض عربياً على الشاشة ليراه المستخدم ويرسله.
 */
public final class ManuDaApplication extends Application {
    public static final String CRASH_FILE = "last-crash.txt";
    public static volatile boolean crashScreenShowing = false;

    @Override public void onCreate() {
        super.onCreate();
        // تهيئة الإعلانات قبل أي شاشة كما توثق Start.io.
        AdsManager.initSdk(this);
        final Thread.UncaughtExceptionHandler previous =
                Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((thread, error) -> {
            String report = report(error);
            try {
                File file = new File(getFilesDir(), CRASH_FILE);
                try (FileWriter writer = new FileWriter(file)) {
                    writer.write(report);
                }
            } catch (Throwable ignored) {
                // العرض على الشاشة أهم من الحفظ.
            }
            if (!crashScreenShowing) {
                try {
                    Intent intent = new Intent(this, CrashActivity.class);
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK
                            | Intent.FLAG_ACTIVITY_CLEAR_TASK);
                    intent.putExtra(CrashActivity.EXTRA_REPORT, report);
                    startActivity(intent);
                } catch (Throwable ignored) {
                    if (previous != null) previous.uncaughtException(thread, error);
                    return;
                }
            }
            // لا نقتل العملية فوراً: startActivity غير متزامن، والقتل
            // الفوري كان يلغي شاشة الخطأ قبل ظهورها (خروج صامت).
            // نمنح النظام وقتاً لبدء CrashActivity ثم ننهي العملية
            // القديمة حتى لا تبقى حالة مكسورة خلفها.
            new Thread(() -> {
                try { Thread.sleep(1500); } catch (InterruptedException ignored) {}
                android.os.Process.killProcess(android.os.Process.myPid());
                System.exit(10);
            }).start();
        });
    }

    private static String report(Throwable error) {
        StringWriter buffer = new StringWriter();
        error.printStackTrace(new PrintWriter(buffer));
        return "منو ده؟ — حدث خطأ غير متوقع\n"
                + "الإصدار: " + BuildConfig.VERSION_NAME
                + " (" + BuildConfig.VERSION_CODE + ")\n"
                + "أندرويد: " + android.os.Build.VERSION.RELEASE
                + " (API " + android.os.Build.VERSION.SDK_INT + ")\n"
                + "الجهاز: " + android.os.Build.MANUFACTURER + " "
                + android.os.Build.MODEL + "\n\n"
                + buffer;
    }
}
