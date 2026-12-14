'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const read = (p) => fs.readFileSync(p, 'utf8');

test('appbrain sdk official, no admob, no ad ids in app', () => {
  const gradle = read('android/app/build.gradle');
  assert.match(gradle, /com\.appbrain:appbrain-sdk:18\.20/);
  assert.doesNotMatch(gradle, /play-services-ads|user-messaging-platform/);
  assert.match(gradle, /minSdk 23/);
  const ads = read('android/app/src/main/java/com/hayyan/manuda/ads/AdsManager.java');
  assert.match(ads, /AppBrainBanner/);
  assert.match(ads, /InterstitialBuilder\.create\(\)/);
  assert.match(ads, /AdId\.LEVEL_COMPLETE/);
  assert.doesNotMatch(ads, /ca-app-pub/);
  assert.ok(!fs.existsSync('android/admob.properties'));
});

test('interstitial only after round end, never during questions', () => {
  const main = read('android/app/src/main/java/com/hayyan/manuda/ui/MainActivity.java');
  const calls = main.match(/ads\.roundFinished\(\)/g) || [];
  assert.strictEqual(calls.length, 2);
  const ads = read('android/app/src/main/java/com/hayyan/manuda/ads/AdsManager.java');
  assert.match(ads, /INTERSTITIAL_MIN_INTERVAL_MS = 45_000/);
  assert.match(ads, /ads_enabled/);
  assert.doesNotMatch(read('public/app.js'), /ManuDaAds/);
});

test('banner below game, privacy mentions appbrain, no webview in app code', () => {
  assert.match(read('android/app/src/main/res/layout/activity_main.xml'), /bannerContainer/);
  assert.match(read('android/app/src/main/assets/privacy.txt'), /AppBrain/);
  assert.match(read('android/app/src/main/assets/privacy.txt'), /appbrain\.com\/docs\/privacy\/sdk-privacy/);
  for (const dir of ['ui', 'ads', 'data', 'model']) {
    for (const f of fs.readdirSync(`android/app/src/main/java/com/hayyan/manuda/${dir}`)) {
      const src = read(`android/app/src/main/java/com/hayyan/manuda/${dir}/${f}`);
      assert.doesNotMatch(src, /android\.webkit|WebView|loadUrl|JavascriptInterface/, f);
    }
  }
});
