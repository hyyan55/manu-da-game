'use strict';
// Regression guard for the v3.0.0 launch crash + blank launcher icon:
// R8 in the manual build kept only the three activities, so library
// manifest providers (androidx.startup.InitializationProvider,
// StartAppInitProvider) were obfuscated/removed and Android exited
// instantly on open. The adaptive icon foreground existed only in
// xxxhdpi with no monochrome layer, leaving a blank home-screen icon.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const android = path.join(__dirname, '..', 'android');
const read = (p) => fs.readFileSync(path.join(android, p), 'utf8');

test('manual build keeps every manifest component and guards the dex', () => {
  const build = read('build-native.py');
  assert.match(build, /reflective_names/);
  assert.match(build, /manifest components missing from dex/);
  assert.match(build, /launch guard ok/);
  const rules = read('proguard-rules.pro');
  for (const cls of [
    'androidx.startup.InitializationProvider',
    'com.startapp.**',
    'androidx.profileinstaller.ProfileInstallReceiver',
  ]) {
    assert.ok(rules.includes(`-keep class ${cls}`), `missing keep for ${cls}`);
  }
});

test('adaptive icon foreground exists at every density, no monochrome', () => {
  // v3.0.4: black monochrome silhouette was invisible on the user's
  // dark launcher wallpaper (blank icon); coloured logo on white only.
  for (const density of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
    for (const name of ['ic_launcher.png', 'ic_launcher_round.png',
      'ic_launcher_foreground.png']) {
      const file = path.join(android, 'app/src/main/res', `mipmap-${density}`, name);
      assert.ok(fs.existsSync(file) && fs.statSync(file).size > 0,
        `missing ${density}/${name}`);
    }
  }
  const adaptive = read('app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml');
  assert.doesNotMatch(adaptive, /<monochrome/);
  assert.match(adaptive, /ic_launcher_foreground/);
});

test('version is bumped consistently for the fix release', () => {
  assert.match(read('app/build.gradle'), /versionCode 15/);
  assert.match(read('app/build.gradle'), /versionName "3\.1\.0"/);
  assert.match(read('build-native.py'), /VERSION_NAME = "3\.1\.0"/);
  assert.match(read('build-native.py'), /VERSION_CODE = "15"/);
});

test('v3.0.3: name-instantiated classes and styleable arrays survive R8', () => {
  // v3.0.2 still exited on the phone: the guard covered manifest
  // components only, while R8 renamed appComponentFactory
  // (androidx.core.app.CoreComponentFactory), every layout custom
  // view and AppCompat/Material inflater widget, and library
  // R$styleable int[] arrays were never generated.
  const build = read('build-native.py');
  assert.match(build, /CoreComponentFactory/);
  assert.match(build, /layout_views/);
  assert.match(build, /app_attr_classes/);
  assert.match(build, /inflater_widgets/);
  assert.match(build, /reflective-name guard ok/);
  assert.match(build, /styleable guard ok/);
  assert.ok(build.includes('public static final int[] {name}'));
  const rules = read('proguard-rules.pro');
  assert.ok(rules.includes('-keep class androidx.core.app.CoreComponentFactory'));
  assert.ok(rules.includes('extends android.view.View'));
  const manifest = read('app/src/main/AndroidManifest.xml');
  assert.match(manifest, /ManuDaApplication/);
  assert.match(manifest, /CrashActivity/);
  const app = read('app/src/main/java/com/hayyan/manuda/ManuDaApplication.java');
  assert.match(app, /setDefaultUncaughtExceptionHandler/);
  assert.match(app, /CrashActivity/);
});

test('v3.0.4: release has no minify/shrink/obfuscation (no R8)', () => {
  const gradle = read('app/build.gradle');
  assert.match(gradle, /minifyEnabled false/);
  assert.match(gradle, /shrinkResources false/);
  const build = read('build-native.py');
  assert.doesNotMatch(build, /com\.android\.tools\.r8\.R8/);
  assert.match(build, /"d8"\), "--release"/);
});
