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
  assert.match(build, /component_keeps/);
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

test('adaptive icon foreground and monochrome exist at every density', () => {
  for (const density of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
    for (const name of ['ic_launcher.png', 'ic_launcher_round.png',
      'ic_launcher_foreground.png', 'ic_launcher_monochrome.png']) {
      const file = path.join(android, 'app/src/main/res', `mipmap-${density}`, name);
      assert.ok(fs.existsSync(file) && fs.statSync(file).size > 0,
        `missing ${density}/${name}`);
    }
  }
  const adaptive = read('app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml');
  assert.match(adaptive, /<monochrome/);
  assert.match(adaptive, /ic_launcher_foreground/);
});

test('version is bumped consistently for the fix release', () => {
  assert.match(read('app/build.gradle'), /versionCode 6/);
  assert.match(read('app/build.gradle'), /versionName "3\.0\.1"/);
  assert.match(read('build-native.py'), /VERSION_NAME = "3\.0\.1"/);
  assert.match(read('build-native.py'), /VERSION_CODE = "6"/);
});
