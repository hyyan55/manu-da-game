'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const NET = require('../public/network.js');

const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

test('رسالة انقطاع الإنترنت واضحة ومميزة عن أخطاء السيرفر', () => {
  assert.equal(NET.OFFLINE_MESSAGE,
    'لا يوجد اتصال بالإنترنت، شغّل الشبكة وجرّب تاني');
  assert.equal(NET.messageForError({ network: true }, 'عام', true), NET.OFFLINE_MESSAGE);
  assert.equal(NET.messageForError(new TypeError('Failed to fetch'), 'عام', true),
    NET.OFFLINE_MESSAGE);
  assert.equal(NET.messageForError({ status: 502 }, 'عام', true), NET.OFFLINE_MESSAGE);
  assert.equal(NET.messageForError({ status: 504 }, 'عام', true), NET.OFFLINE_MESSAGE);
  assert.equal(NET.messageForError(new Error('x'), 'عام', false), NET.OFFLINE_MESSAGE);
  // أخطاء تطبيق معروفة لا تُنسب للإنترنت
  assert.equal(NET.messageForError({ status: 500, code: 'server_error' }, 'عام', true), 'عام');
  assert.equal(NET.messageForError(
    { status: 503, code: 'admin_disabled', serverMessage: 'غير مفعلة' }, 'عام', true), 'عام');
  assert.equal(NET.messageForError({ status: 429, code: 'rate_limited' }, 'عام', true), 'عام');
});

test('مراقبة الشبكة تنبه فوراً وتستعيد عند العودة', () => {
  const listeners = {};
  const target = {
    addEventListener: (name, fn) => { listeners[name] = fn; },
    removeEventListener: (name) => { delete listeners[name]; },
  };
  let offline = 0, online = 0;
  const unwatch = NET.watch({
    target, navigatorObj: { onLine: false },
    onOffline: () => offline++, onOnline: () => online++,
  });
  assert.equal(offline, 1, 'تنبيه فوري إن بدأت الصفحة دون شبكة');
  listeners.online();
  assert.equal(online, 1);
  listeners.offline();
  assert.equal(offline, 2);
  unwatch();
  assert.deepEqual(Object.keys(listeners), []);
});

test('اللعبة والأدمن والتطبيق يعرضون تنبيه الإنترنت مع إعادة محاولة', () => {
  const index = read('public/index.html');
  const app = read('public/app.js');
  const admin = read('public/admin.html');
  const api = read('android/app/src/main/java/com/hayyan/manuda/data/ApiClient.java');
  const main = read('android/app/src/main/java/com/hayyan/manuda/ui/MainActivity.java');
  const bundle = read('android/bundle-assets.py');

  assert.ok(index.includes('network.js?v=30') && index.includes('id="error-retry"'));
  assert.ok(index.includes('إعادة المحاولة'));
  assert.ok(app.includes('NET.OFFLINE_MESSAGE') || app.includes('messageForError'));
  assert.ok(!app.includes("fail('حصلت مشكلة، جرّب تاني')"),
    'لا رسالة عامة عند انقطاع الشبكة');
  assert.ok(app.includes('autoRetryOnOnline'), 'استعادة تلقائية للأفعال الآمنة');
  assert.ok(admin.includes('network.js?v=30'));
  assert.ok(admin.includes('NET.OFFLINE_MESSAGE'));
  assert.ok(admin.includes('id="retry-btn"') && admin.includes('إعادة المحاولة'));
  assert.ok(api.includes(NET.OFFLINE_MESSAGE), 'رسالة التطبيق الأصلية نفسها');
  assert.ok(main.includes('إعادة المحاولة') || read('android/app/src/main/res/layout/activity_main.xml').includes('إعادة المحاولة'));
  assert.ok(!bundle.includes('network.js'), 'لا وحدة ويب في APK الأصلي');
});
