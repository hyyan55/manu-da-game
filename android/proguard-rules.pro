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
