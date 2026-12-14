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

test('banner below game, privacy mentions start.io, no webview in app code', () => {
  assert.match(read('android/app/src/main/res/layout/activity_main.xml'), /bannerContainer/);
  assert.match(read('android/app/src/main/res/layout/activity_main.xml'), /bannerContainer[\s\S]*?50dp/);
  assert.match(read('android/app/src/main/java/com/hayyan/manuda/ManuDaApplication.java'), /AdsManager\.initSdk\(this\)/);
  assert.doesNotMatch(read('android/app/src/main/res/layout/activity_about.xml'), /adsSwitch|adminFromAbout/);
  assert.doesNotMatch(read('android/app/src/main/res/layout/activity_main.xml'), /adminButton|genieUnder|maxLines/);
  assert.match(read('android/app/src/main/assets/privacy.txt'), /Start\.io/);
  assert.match(read('android/app/src/main/assets/privacy.txt'), /start\.io\/policy\/privacy-policy/);
  for (const dir of ['ui', 'ads', 'data', 'model']) {
    for (const f of fs.readdirSync(`android/app/src/main/java/com/hayyan/manuda/${dir}`)) {
      const src = read(`android/app/src/main/java/com/hayyan/manuda/${dir}/${f}`);
      assert.doesNotMatch(src, /android\.webkit|WebView|loadUrl|JavascriptInterface/, f);
    }
  }
});
