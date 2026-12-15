# Adsterra احتياطية — خطوات التفعيل

الكود جاهز في التطبيق (v3.0.9): بانر Adsterra يظهر عند فشل بانر
Start.io، وبينيها بعد الجولة فقط عند غياب بيني Start.io، بحد مرة
كل 45 ثانية. بلا معرّفات لا يعمل شيء منها.

## 1. تسجيل الناشر
1. ادخل adsterra.com ← Sign Up ← Get Started as a Publisher.
2. املأ: البريد، الاسم الكامل، اسم الدخول، كلمة مرور (6+ حروف
   وأرقام ورموز)، وسيلة تواصل (Messenger)، وبلد الإقامة: Sudan.
3. وافق على الشروط واضغط Sign Up، ثم افتح بريدك واضغط
   Confirm e-mail في رسالة «Complete your registration as a Publisher».
4. سجّل الدخول إلى لوحة الناشر.

## 2. إضافة الموقع والمناطق
1. Websites ← Add Website.
2. النطاق فقط: `manu-da-game.onrender.com`
3. الفئة: الأقرب للألعاب/الترفيه (Games/Entertainment إن ظهرت).
4. **Adult ads: اتركها مطفأة (OFF) تماماً.**
5. اختر الوحدات: Banner (مقاس 320x50) + Popunder أو Social Bar.
   لا توجد صيغة Interstitial مستقلة في قائمة Adsterra الرسمية؛
   Popunder/Social Bar هو بديل البيني هنا.
6. Add، وانتظر الموافقة (عادة دقائق، ويصلك بريد).
7. أنشئ Smartlink أيضاً: Smartlink ← Add Smartlink، وانتظر Active
   ثم Copy.
8. راسل دعم Adsterra من اللوحة قبل التفعيل: اطلب حظر فئات
   المقامرة والمواعدة والعملات المشفرة وأي محتوى غير آمن للعائلة،
   وأخبرهم صراحة أن العرض داخل تطبيق أندرويد مرتبط بنطاق اللعبة،
   وخذ موافقتهم الكتابية. الضبط الموثق رسمياً في اللوحة هو مفتاح
   Adult ads فقط؛ بقية الفئات تُطلب من الدعم.

## 3. ملء المعرّفات (مكان واحد)
في `android/app/src/main/java/com/hayyan/manuda/ads/AdsConfig.java`:
- `ADSTERRA_BANNER_CODE`: كود منطقة Banner 320x50 كاملاً.
- `ADSTERRA_INTERSTITIAL_CODE`: كود Popunder/Social Bar كاملاً.
- `ADSTERRA_SMARTLINK_URL`: رابط Smartlink (بديل إن لم يُملأ الكود).
انسخ الأكواد كما هي من اللوحة (Get Code)، مع تهريب علامات التنصيص
داخل نص Java، ثم أعد البناء الرسمي ووقّع بنفس المفتاح.

## 4. الدفع PayPal
1. Payout information ← اختر البلد Sudan.
2. Choose method ← PayPal by Hyperwallet (إن ظهرت؛ غيابها يعني
   غير مدعومة لبلدك في حسابك).
3. Account type: Individual، املأ الحقول، Save، أدخل رمز التحقق،
   ثم بريد PayPal واضغط Submit.
4. الحد الأدنى 25 دولاراً والرسوم 0.65 دولار، والدفع تلقائي مرتين
   شهرياً بنظام NET15 بعد بلوغ الحد.

## مصادر رسمية
- التسجيل: https://help-publishers.adsterra.com/en/articles/5056266-signing-up-as-a-publisher
- إضافة موقع: https://help-publishers.adsterra.com/en/articles/5056373-adding-a-website
- اختيار الوحدة: https://help-publishers.adsterra.com/en/articles/5210727-selecting-the-right-ad-unit
- تركيب الأكواد وSmartlink: https://help-publishers.adsterra.com/en/articles/5210780-adding-ads-to-a-static-html-site
- PayPal: https://help-publishers.adsterra.com/en/articles/6141418-receiving-payouts-through-paypal-by-hyperwallet

## تشخيص عدم الظهور (2026-12-15)
- أكواد المناطق سليمة حرفياً، والصفحتان منشورتان على النطاق المعتمد،
  والسكربت يبني إطار 320x50 (و300x250 + Social Bar في البيني).
- Social Bar امتلأ فعلياً في الاختبار (إبداع أمريكي)، بينما طلبا
  القرار `/19/` والإطار `/24/` للبانرين ردّا **403 فارغاً** في بيئة
  اختبار بلا كوكيز/مركز بيانات: أي لا ملء لهذا الطلب، لا كود ناقص.
- كان الخادم يرسل `Referrer-Policy: no-referrer` لصفحتي الإعلان
  أيضاً؛ أُصلح باستثناء صريح + meta referrer في الصفحتين.
- كان التطبيق يعدّ البانر «ظاهراً» عند بدء التحميل فلا يرجع أبداً
  إلى Start.io عند غياب الملء؛ أُصلح: تحقق من الإطار وغياب 403،
  وعند الفشل رجوع فوري للبديل وإعادة محاولة بعد دقيقة، وتشخيص
  «حول» يعرض الآن سبب الفشل حرفياً (مثل `HTTP 403 bauval.org/24/...`).
- يلزم من اللوحة: حالة الموقع Approved والمناطق Active، وإحصاءات
  Impressions للبانرين؛ وإن بقي 403 على هاتف السودان بعد النشر
  والبناء فالسبب مخزون/قبول جغرافي عند الشبكة، يُراسَل دعمها
  بنص التشخيص من «حول».

## ما يفعله صاحب الحساب بنفسه (2026-12-15)
1. Publishers ← Websites: تأكد أن `manu-da-game.onrender.com` حالته
   **Approved** (أخضر) لا Pending، وأن وحدات Banner 320x50 و300x250
   وSocial Bar وSmartlink كلها **Active**. إن وحدة Pending/موقوفة
   فعّلها أو احذفها وأعد إضافتها من +Ad Unit ثم انتظر Approved.
2. لكل وحدة: Get Code وقارن الكود حرفياً بما أرسلته سابقاً؛ إن تغيّر
   (مفتاح/نطاق سكربت جديد) أرسل الجديد كما هو، فالكود القديم قد يرد
   فارغاً. لا تعدّل الكود بنفسك.
3. Statistics/Reports: راقب Impressions لكل وحدة بعد فتح التطبيق؛
   صفر انطباعات مع حالة Active يعني الطلب لا يصل أو لا ملء لمنطقتك.
4. تأكد أن Adult ads OFF، وأي فلاتر فئات أضفتها ليست حاجبة لكل
   الحملات (حظر واسع = لا ملء).
5. راسل دعم Adsterra من اللوحة (Support) واطلب كتابياً: حظر
   المقامرة/المواعدة/الكريبتو، وموافقة عرض الأكواد داخل تطبيق
   أندرويد مرتبط بالنطاق المعتمد، وسؤال صريح: هل يوجد ملء
   (fill) لحركة السودان على Banner 320x50/300x250؟ وأرفق نص
   «حالة الإعلانات» من شاشة حول في التطبيق.
6. Payout information: Sudan ← PayPal by Hyperwallet ← Individual
   (الحد 25 دولاراً) حتى لا يتوقف الحساب عند أول أرباح.
7. لا تنقر إعلاناتك بنفسك ولا تطلب من أحد النقر؛ حركة غير حقيقية
   قد توقف الحساب.
