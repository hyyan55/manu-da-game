# R8: تصغير وحماية الكود. مكتبات AndroidX وMaterial وStart.io وOkHttp
# تشحن قواعدها الخاصة، فلا قواعد keep واسعة هنا.
-keepattributes Signature
# مكوّنات المانيفست تُستدعى بالانعكاس قبل أول شاشة: حذفها أو تشويشها
# يخرج التطبيق فوراً عند الفتح (حدث في v3.0.0 بالبناء اليدوي).
-keep class com.hayyan.manuda.ui.MainActivity { *; }
-keep class com.hayyan.manuda.ui.AdminActivity { *; }
-keep class com.hayyan.manuda.ui.AboutActivity { *; }
-keep class androidx.startup.InitializationProvider { *; }
-keep class androidx.emoji2.text.EmojiCompatInitializer { *; }
-keep class androidx.profileinstaller.ProfileInstallReceiver { *; }
-keep class * extends androidx.lifecycle.ViewModel { <init>(); }
-keep class com.startapp.** { *; }
-keep class com.truenet.** { *; }
-keepattributes Exceptions, InnerClasses, Signature, Deprecated, SourceFile, LineNumberTable, *Annotation*, EnclosingMethod
-dontwarn android.webkit.JavascriptInterface
-dontwarn com.startapp.**
# ما يُستدعى بالاسم انعكاسياً يجب أن يبقى باسمه: مصنع المكونات قبل أول
# شاشة، وكلاسات الواجهات التي يضخّمها LayoutInflater وبدائل
# AppCompat/Material. غيابها كان خروج v3.0.2 الفوري على الهاتف.
-keep class androidx.core.app.CoreComponentFactory { *; }
-keep class com.hayyan.manuda.ManuDaApplication { *; }
-keep class com.hayyan.manuda.ui.CrashActivity { *; }
-keep class * extends android.view.View {
    <init>(android.content.Context, android.util.AttributeSet);
    <init>(android.content.Context, android.util.AttributeSet, int);
}
