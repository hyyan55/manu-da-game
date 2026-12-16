'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const read = (p) => fs.readFileSync(p, 'utf8');
const adsDir = 'android/app/src/main/java/com/hayyan/manuda/ads';
const adsSrc = () => fs.readdirSync(adsDir).map((f) => read(`${adsDir}/${f}`)).join('\n');

test('v3.2.3: Adsterra only — no Start.io, no house ad anywhere in app', () => {
  const gradle = read('android/app/build.gradle');
  assert.doesNotMatch(gradle, /startapp|play-services-ads|user-messaging-platform/i);
  assert.match(gradle, /minSdk 23/);
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  assert.doesNotMatch(manifest, /startapp|AD_ID/i);
  const all = adsSrc()
    + read('android/app/src/main/java/com/hayyan/manuda/ui/MainActivity.java')
    + read('android/app/src/main/java/com/hayyan/manuda/ui/AboutActivity.java')
    + read('android/app/src/main/res/layout/activity_about.xml')
    + read('android/app/src/main/assets/privacy.txt')
    + read('public/privacy.html')
    + read('android/proguard-rules.pro');
  assert.doesNotMatch(all, /startapp|start\.io/i);
  assert.doesNotMatch(adsSrc(), /بوصلة|boslaacademy|showHouse|onHouseShown/i);
  assert.doesNotMatch(all, /211959655/);
});

test('interstitial only after round end, never during questions', () => {
  const main = read('android/app/src/main/java/com/hayyan/manuda/ui/MainActivity.java');
  const calls = main.match(/ads\.roundFinished\(this::startGame\)/g) || [];
  assert.strictEqual(calls.length, 1); // «العب تاني» فقط: بيني ثم جولة جديدة
  assert.match(main, /againButton\)\.setOnClickListener\(v -> guard\(this::playAgain/);
  assert.match(main, /again2Button\)\.setOnClickListener\(v -> guard\(this::playAgain/);
  const adsterra = read(`${adsDir}/AdsterraAds.java`);
  assert.match(adsterra, /setVisibility\(View\.INVISIBLE\)/); // لا طبقة تبتلع لمسة الزر
  assert.match(adsterra, /onClosed\.run\(\)/);
  const web = read('public/app.js');
  assert.match(web, /guard\(playAgain/);
  assert.match(web, /ad-countdown/);
  assert.match(web, /pointer-events:none/);
  const ads = read(`${adsDir}/AdsManager.java`);
  assert.match(ads, /INTERSTITIAL_MIN_INTERVAL_MS = 45_000/);
  assert.doesNotMatch(ads, /ads_enabled|setAdsEnabled/);
  assert.doesNotMatch(read('public/app.js'), /ManuDaAds/);
});

test('banner below game, privacy mentions Adsterra, webview confined to AdsterraAds', () => {
  assert.match(read('android/app/src/main/res/layout/activity_main.xml'), /bannerContainer/);
  assert.match(read('android/app/src/main/res/layout/activity_main.xml'), /bannerContainer[\s\S]*?100dp/);
  assert.doesNotMatch(read('android/app/src/main/res/layout/activity_about.xml'), /adsSwitch|adminFromAbout/);
  assert.doesNotMatch(read('android/app/src/main/res/layout/activity_main.xml'), /adminButton|genieUnder/);
  assert.match(read('android/app/src/main/assets/privacy.txt'), /Adsterra/);
  assert.match(read('android/app/src/main/assets/privacy.txt'), /adsterra\.com\/privacy-policy/);
  assert.match(read('android/app/src/main/res/layout/activity_about.xml'), /سياسة خصوصية Adsterra/);
  for (const dir of ['ui', 'ads', 'data', 'model']) {
    for (const f of fs.readdirSync(`android/app/src/main/java/com/hayyan/manuda/${dir}`)) {
      if (f === 'AdsterraAds.java') continue;
      const src = read(`android/app/src/main/java/com/hayyan/manuda/${dir}/${f}`);
      assert.doesNotMatch(src, /android\.webkit|WebView|loadUrl|JavascriptInterface/, f);
    }
  }
  const config = read(`${adsDir}/AdsConfig.java`);
  assert.match(config, /7c5831aeb772d760943692f3c37b93ad/);
  assert.match(config, /fc3e3d33662b561734446f87dd176f2d/);
  assert.match(config, /06a431be6580740ef4e1838a75c60cb0/);
  assert.match(config, /araplhn\.org\/4\/ba331b8e85d97e149756c98b2c1847da/);
  const ads = read(`${adsDir}/AdsManager.java`);
  assert.match(ads, /KEY_ADSTERRA/);
  assert.match(read(`${adsDir}/AdsterraAds.java`), /setDomStorageEnabled\(true\)/);
  assert.match(ads, /AdsterraAds\.showInterstitial\(activity,/);
});

test('ad pages send referrer, failure is honest and retried', () => {
  for (const page of ['public/ad-banner.html', 'public/ad-interstitial.html']) {
    const html = read(page);
    assert.match(html, /name="referrer" content="strict-origin-when-cross-origin"/, page);
    assert.doesNotMatch(html, /dir="rtl"/, page);
  }
  const app = read('src/app.js');
  assert.match(app, /ad-banner\.html/);
  assert.match(app, /strict-origin-when-cross-origin/);
  const adsterra = read(`${adsDir}/AdsterraAds.java`);
  assert.match(adsterra, /onReceivedHttpError/);
  assert.match(adsterra, /bauval\.org/);
  assert.match(adsterra, /shouldOverrideUrlLoading/);
  const ads = read(`${adsDir}/AdsManager.java`);
  assert.match(ads, /Adsterra banner failed/);
  assert.match(ads, /Adsterra interstitial failed/);
  assert.match(ads, /BANNER_RETRY_MS = 60_000/);
});

test('v3.2.3: root-cause fix for no ad iframe on the phone', () => {
  const adsterra = read(`${adsDir}/AdsterraAds.java`);
  assert.match(adsterra, /replace\("; wv", ""\)/);
  assert.match(adsterra, /setUserAgentString\(ua\)/);
  assert.match(adsterra, /FAIL_AT_MS = 30_000/);
  assert.match(adsterra, /pageLoadedOnce/);
  assert.match(adsterra, /LAYER_TYPE_SOFTWARE/);
  assert.match(adsterra, /no fill for this request\/region/);
  assert.match(adsterra, /onCreateWindow/);
  assert.match(adsterra, /setSupportMultipleWindows\(true\)/);
  const ads = read(`${adsDir}/AdsManager.java`);
  assert.match(ads, /bannerContainer\.setVisibility\(View\.GONE\)/);
  assert.match(adsterra, /Color\.TRANSPARENT/);
  assert.doesNotMatch(adsterra, /iframes >= 2\) verify/);
  assert.match(read('public/ad-banner.html'), /bauval\.org\/14\//);
});

test('banner above nav bar, wrong button beside character, dont-know mood stable', () => {
  const main = read('android/app/src/main/java/com/hayyan/manuda/ui/MainActivity.java');
  assert.match(main, /WindowInsetsCompat\.Type\.navigationBars\(\)/);
  assert.match(main, /v\.setPadding\(0, 0, 0, nav\)/);
  assert.match(main, /R\.id\.wrongButton\)\.setVisibility\(View\.VISIBLE\)/);
  assert.match(main, /!"unsure"\.equals\(vm\.mood\)/);
  assert.match(read('public/app.js'), /\['sorry', 'angry', 'unsure'\]/);
  assert.match(read('android/app/src/main/res/layout/activity_main.xml'), /غلط، كمّل/);
});

test('v3.2.5: interstitial preloads hidden, card-sized, never blank; wrong button full text', () => {
  const adsterra = read(`${adsDir}/AdsterraAds.java`);
  assert.match(adsterra, /attachPreload/);
  assert.match(adsterra, /setAlpha\(0f\)/);
  assert.match(adsterra, /showInterstitialCard/);
  assert.doesNotMatch(adsterra, /setLayout\(ViewGroup\.LayoutParams\.MATCH_PARENT/);
  assert.match(adsterra, /ad not visible in 30s: no fill/);
  assert.doesNotMatch(read('public/ad-interstitial.html'), /background:#fff/);
  const main = read('android/app/src/main/res/layout/activity_main.xml');
  assert.match(main, /wrongButton[\s\S]*?غلط، كمّل[\s\S]*?backgroundTint="@color\/white"/);
  assert.match(main, /wrongButton[\s\S]*?minWidth="0dp"/);
});

test('v3.2.6: interstitial shows ad only, no auto entry to advertiser site', () => {
  const adsterra = read(`${adsDir}/AdsterraAds.java`);
  // لا نوافذ JS تلقائية في البيني، والبانر كما هو
  assert.match(adsterra, /setJavaScriptCanOpenWindowsAutomatically\(!interstitial\)/);
  // التنقل الخارجي بنقرة صريحة فقط: إيماءة أو لمسة حديثة
  assert.match(adsterra, /explicitTapAt/);
  assert.match(adsterra, /MotionEvent\.ACTION_DOWN/);
  assert.match(adsterra, /consumeExplicitTap\(\)/);
  assert.match(adsterra, /blocked auto redirect/);
  assert.match(adsterra, /blocked auto popup/);
  assert.doesNotMatch(adsterra, /lastTouchAt/);
});

test('v3.2.8: photo by name fallback kept, ad pages back to v3.2.6 (iframe + social)', () => {
  const loader = read('android/app/src/main/java/com/hayyan/manuda/data/ImageLoader.java');
  assert.match(loader, /name:" \+ characterName/);
  assert.match(loader, /http:\/\//);
  assert.match(read('android/bundle-assets.py'), /"name:" \+ name/);
  assert.match(read('android/app/src/main/java/com/hayyan/manuda/ui/MainActivity.java'),
    /optString\("name"/);
  // صفحتا v3.2.6 حرفياً: وحدة iframe + Social Bar معاً؛
  // Social Bar وحدها في v3.2.7 خرّبت البانر والبيني عند المستخدم
  assert.match(read('public/ad-banner.html'), /bauval\.org\/22\/7c5831aeb772d760943692f3c37b93ad/);
  assert.match(read('public/ad-interstitial.html'), /bauval\.org\/22\/fc3e3d33662b561734446f87dd176f2d/);
  for (const page of ['public/ad-banner.html', 'public/ad-interstitial.html'])
    assert.match(read(page), /bauval\.org\/14\/06a431be6580740ef4e1838a75c60cb0/, page);
  const adsterra = read(`${adsDir}/AdsterraAds.java`);
  assert.match(adsterra, /if \(verifyPixels\(view\)\) return;/);
  // حجب التوجيه التلقائي من v3.2.6 يبقى
  assert.match(adsterra, /blocked auto redirect/);
});

test('v3.2.9: ads exactly as v3.2.5 (pages, sizes, verification), photo + redirect block kept', () => {
  // مقارنة حرفية مع كوميت v3.2.5 (d0ed658): صفحتا الإعلان وAdsConfig
  // وAdsManager والتخطيط مطابقة، وAdsterraAds يختلف فقط بحجب
  // التوجيه التلقائي البيني من v3.2.6؛ البانر لم يُمس إطلاقاً
  const banner = read('public/ad-banner.html');
  assert.match(banner, /'height' : 50/);
  assert.match(banner, /'width' : 320/);
  assert.match(banner, /height:100px/);
  const inter = read('public/ad-interstitial.html');
  assert.match(inter, /'height' : 250/);
  assert.match(inter, /'width' : 300/);
  assert.match(inter, /height:250px/);
  const adsterra = read(`${adsDir}/AdsterraAds.java`);
  assert.match(adsterra, /if \(verifyPixels\(view\)\) return;/);
  assert.match(adsterra, /setJavaScriptCanOpenWindowsAutomatically\(!interstitial\)/);
  assert.match(adsterra, /blocked auto redirect/);
  assert.match(read('android/app/src/main/java/com/hayyan/manuda/ui/MainActivity.java'),
    /optString\("name"/);
});

test('v3.2.10: no auto entry ever, countdown + X, banner visible while loading', () => {
  const adsterra = read(`${adsDir}/AdsterraAds.java`);
  // اللمسة لا تُحسب إلا والحوار ظاهر: لمسات اللعب أثناء التحميل
  // الخفي كانت تمرّر التوجيه التلقائي رغم حجب v3.2.6
  assert.match(adsterra, /interstitialVisible/);
  assert.match(adsterra, /if \(!interstitialVisible\) return false;/);
  assert.match(adsterra, /consumeExplicitTap/);
  assert.doesNotMatch(adsterra, /lastTouchAt|hasGesture\(\)|isUserGesture\s*&&/);
  // مؤقت عدّ تنازلي وزر X واضح في حوار البيني
  assert.match(adsterra, /INTERSTITIAL_COUNTDOWN_S = 8/);
  assert.match(adsterra, /يُغلق بعد/);
  assert.match(adsterra, /close\.setText\("✕"\)/);
  // البانر ظاهر في حاويته أثناء التحميل لا تحميل خفي alpha=0
  assert.match(adsterra, /container\.addView\(web/);
  assert.doesNotMatch(adsterra, /preloaded/);
});

test('v3.2.11: verification settles without JS callback, no reload', () => {
  const adsterra = read(`${adsDir}/AdsterraAds.java`);
  assert.match(adsterra, /FAIL_AT_MS = 30_000/);
  assert.match(adsterra, /failAtDeadline/);
  assert.match(adsterra, /postDelayed\(this::failAtDeadline, FAIL_AT_MS\)/);
  assert.doesNotMatch(adsterra, /view\.reload\(\)/);
  assert.match(adsterra, /Adsterra verifying: iframes=/);
});

test('v3.2.13: banner preloads hidden, never covers a button, pages back to proven v3.2.6', () => {
  const ads = read('android/app/src/main/java/com/hayyan/manuda/ads/AdsterraAds.java');
  // الحاوية مخفية أثناء التحميل، والبانر تحميل خفي كما v3.2.5
  // التي امتلأت فعلاً؛ حجز 100dp فارغة قصّ زر الإعدادات وحول
  assert.match(ads, /container\.setVisibility\(View\.GONE\)/);
  assert.match(ads, /attachPreload\(activity, web, width, dp\(activity, 100\)\)/);
  assert.match(ads, /container\.setVisibility\(View\.VISIBLE\)/);
  const mgr = read('android/app/src/main/java/com/hayyan/manuda/ads/AdsManager.java');
  assert.doesNotMatch(mgr, /bannerContainer\.setVisibility\(View\.VISIBLE\)/);
  const main = read('android/app/src/main/res/layout/activity_main.xml');
  assert.match(main, /bannerContainer[\s\S]*?android:visibility="gone"/);
  // صفحتا v3.2.6 المثبت امتلاؤهما: بلا سكربت إعادة تموضع v3.2.12
  for (const page of ['public/ad-banner.html', 'public/ad-interstitial.html']) {
    assert.doesNotMatch(read(page), /MutationObserver/, page);
    assert.match(read(page), /bauval\.org\/14\/06a431be6580740ef4e1838a75c60cb0/, page);
  }
  assert.match(ads, /naturalWidth>40/);
  assert.match(ads, /INTERSTITIAL_COUNTDOWN_S = 8/);
  assert.match(ads, /blocked auto redirect/);
});
