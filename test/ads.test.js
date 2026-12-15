'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const read = (p) => fs.readFileSync(p, 'utf8');

test('start.io sdk official, single config, production ads enabled', () => {
  const gradle = read('android/app/build.gradle');
  assert.match(gradle, /com\.startapp:inapp-sdk:5\.3\.1/);
  assert.doesNotMatch(gradle, /play-services-ads|user-messaging-platform/);
  assert.match(gradle, /minSdk 23/);
  const ads = read('android/app/src/main/java/com/hayyan/manuda/ads/AdsManager.java');
  assert.match(ads, /new BannerRequest\(activity\.getApplicationContext\(\)\)/);
  assert.match(ads, /BannerFormat\.BANNER/);
  assert.match(ads, /BANNER_RETRY_MS/);
  assert.match(ads, /new StartAppAd\(activity\)/);
  assert.match(ads, /setReturnAdsEnabled\(false\)/);
  const config = read('android/app/src/main/java/com/hayyan/manuda/ads/AdsConfig.java');
  assert.match(config, /STARTIO_APP_ID/);
  assert.match(config, /STARTIO_APP_ID = "211959655"/);
  assert.match(config, /TEST_ADS = false/);
  assert.doesNotMatch(config, /205489527/);
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  assert.match(manifest, /SPLASH_ENABLED/);
  assert.match(manifest, /RETURN_ADS_ENABLED/);
  assert.doesNotMatch(gradle + ads, /appbrain/i);
  assert.doesNotMatch(ads, /ca-app-pub/);
  assert.ok(!fs.existsSync('android/admob.properties'));
});

test('interstitial only after round end, never during questions', () => {
  const main = read('android/app/src/main/java/com/hayyan/manuda/ui/MainActivity.java');
  const calls = main.match(/ads\.roundFinished\(\)/g) || [];
  assert.strictEqual(calls.length, 2);
  const ads = read('android/app/src/main/java/com/hayyan/manuda/ads/AdsManager.java');
  assert.match(ads, /INTERSTITIAL_MIN_INTERVAL_MS = 45_000/);
  assert.doesNotMatch(ads, /ads_enabled|setAdsEnabled/);
  assert.doesNotMatch(read('public/app.js'), /ManuDaAds/);
});

test('banner below game, privacy mentions ads, webview confined to Adsterra fallback', () => {
  assert.match(read('android/app/src/main/res/layout/activity_main.xml'), /bannerContainer/);
  assert.match(read('android/app/src/main/res/layout/activity_main.xml'), /bannerContainer[\s\S]*?50dp/);
  assert.match(read('android/app/src/main/java/com/hayyan/manuda/ui/MainActivity.java'), /AdsManager\.initSdk\(this\);[\s\S]*?setContentView/);
  assert.doesNotMatch(read('android/app/src/main/res/layout/activity_about.xml'), /adsSwitch|adminFromAbout/);
  assert.doesNotMatch(read('android/app/src/main/res/layout/activity_main.xml'), /adminButton|genieUnder|maxLines/);
  assert.match(read('android/app/src/main/assets/privacy.txt'), /Start\.io/);
  assert.match(read('android/app/src/main/assets/privacy.txt'), /start\.io\/policy\/privacy-policy/);
  // Adsterra has no Android SDK: its official JS codes run in a WebView
  // confined to AdsterraAds.java only; the game itself stays Native.
  for (const dir of ['ui', 'ads', 'data', 'model']) {
    for (const f of fs.readdirSync(`android/app/src/main/java/com/hayyan/manuda/${dir}`)) {
      if (f === 'AdsterraAds.java') continue;
      const src = read(`android/app/src/main/java/com/hayyan/manuda/${dir}/${f}`);
      assert.doesNotMatch(src, /android\.webkit|WebView|loadUrl|JavascriptInterface/, f);
    }
  }
  const config = read('android/app/src/main/java/com/hayyan/manuda/ads/AdsConfig.java');
  assert.match(config, /7c5831aeb772d760943692f3c37b93ad/);
  assert.match(config, /fc3e3d33662b561734446f87dd176f2d/);
  assert.match(config, /06a431be6580740ef4e1838a75c60cb0/);
  assert.match(config, /araplhn\.org\/4\/ba331b8e85d97e149756c98b2c1847da/);
  const ads = read('android/app/src/main/java/com/hayyan/manuda/ads/AdsManager.java');
  assert.match(ads, /showAdsterraBannerFallback\(\);[\s\S]*?initSdk\(activity\);/);
  assert.match(ads, /KEY_ADSTERRA/);
  assert.match(read('android/app/src/main/java/com/hayyan/manuda/ads/AdsterraAds.java'), /setDomStorageEnabled\(true\)/);
  assert.match(ads, /AdsterraAds\.showInterstitial\(activity,/);
  assert.match(read('android/app/src/main/assets/privacy.txt'), /Adsterra/);
});

test('ad pages send referrer, failure falls back instead of blank forever', () => {
  for (const page of ['public/ad-banner.html', 'public/ad-interstitial.html']) {
    const html = read(page);
    assert.match(html, /name="referrer" content="strict-origin-when-cross-origin"/, page);
    assert.doesNotMatch(html, /dir="rtl"/, page);
  }
  const app = read('src/app.js');
  assert.match(app, /ad-banner\.html/);
  assert.match(app, /strict-origin-when-cross-origin/);
  const adsterra = read('android/app/src/main/java/com/hayyan/manuda/ads/AdsterraAds.java');
  assert.match(adsterra, /onReceivedHttpError/);
  assert.match(adsterra, /bauval\.org/);
  assert.match(adsterra, /shouldOverrideUrlLoading/);
  const ads = read('android/app/src/main/java/com/hayyan/manuda/ads/AdsManager.java');
  assert.match(ads, /Adsterra banner failed/);
  assert.match(ads, /Adsterra interstitial failed/);
  assert.match(ads, /60_000/);
});

test('v3.2.2: banner above nav bar, house content first, interstitial never blank', () => {
  const main = read('android/app/src/main/java/com/hayyan/manuda/ui/MainActivity.java');
  assert.match(main, /WindowInsetsCompat\.Type\.navigationBars\(\)/);
  assert.match(main, /bannerBox\.setPadding|v\.setPadding\(0, 0, 0, nav\)/);
  const ads = read('android/app/src/main/java/com/hayyan/manuda/ads/AdsManager.java');
  assert.match(ads, /bannerContainer = container;[\s\S]*?showHouseBanner\(\);[\s\S]*?showAdsterraBannerFallback\(\)/);
  const adsterra = read('android/app/src/main/java/com/hayyan/manuda/ads/AdsterraAds.java');
  assert.match(adsterra, /onHouseShown/);
  assert.match(adsterra, /house interstitial|محتوى بوصلة مرئي من أول/);
  assert.doesNotMatch(adsterra, /iframes >= 2\) verify/);
  // Social Bar overlay removed from the 50dp banner page (broken-image strip)
  assert.doesNotMatch(read('public/ad-banner.html'), /bauval\.org\/14\//);
});

test('v3.2.2: wrong button beside character, dont-know mood stable like no', () => {
  const main = read('android/app/src/main/java/com/hayyan/manuda/ui/MainActivity.java');
  assert.match(main, /R\.id\.wrongButton\)\.setVisibility\(View\.VISIBLE\)/);
  assert.match(main, /R\.id\.wrongButton\)\.setOnClickListener|findViewById\(R\.id\.wrongButton\)\.setOnClickListener/);
  assert.match(main, /!"unsure"\.equals\(vm\.mood\)/);
  assert.match(read('public/app.js'), /\['sorry', 'angry', 'unsure'\]/);
  assert.match(read('android/app/src/main/res/layout/activity_main.xml'), /غلط، كمّل/);
});
