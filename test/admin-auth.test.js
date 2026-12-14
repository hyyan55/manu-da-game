'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { FileStore } = require('../src/store');
const { createApp } = require('../src/app');
const { characters } = require('../src/seed-data');
const { Gemini } = require('../src/gemini');

async function startServer(t, env = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'manuda-admin-'));
  const store = new FileStore(path.join(dir, 'db.json'));
  await store.init(characters);
  const saved = { ...process.env };
  delete process.env.ADMIN_PASSWORD; delete process.env.ADMIN_USERNAME;
  Object.assign(process.env, env);
  t.after(() => { process.env = saved; });
  const app = createApp({ store, gemini: new Gemini({}), wiki: { lookup: async () => null } });
  const server = app.listen(0);
  t.after(() => server.close());
  return `http://127.0.0.1:${server.address().port}`;
}
const login = (base, username, password) => fetch(base + '/api/admin/login', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ username, password }),
});

test('دخول المشرف: صفحة عربية بلا Basic Auth، جلسة كوكي، خروج', async (t) => {
  const base = await startServer(t, { ADMIN_PASSWORD: 'secret-pass' });

  const page = await fetch(base + '/admin');
  assert.strictEqual(page.status, 200);
  assert.strictEqual(page.headers.get('www-authenticate'), null, 'لا نافذة متصفح');
  const html = await page.text();
  assert.ok(html.includes('لوحة المشرف') && html.includes('تسجيل الدخول'));

  const noSession = await fetch(base + '/api/admin/pending');
  assert.strictEqual(noSession.status, 401);
  assert.strictEqual(noSession.headers.get('www-authenticate'), null);

  for (const [u, p] of [['admin', 'wrong'], ['nobody', 'secret-pass']]) {
    const bad = await login(base, u, p);
    assert.strictEqual(bad.status, 401);
    assert.ok((await bad.json()).message.includes('غير صحيحة'));
    assert.strictEqual(bad.headers.get('set-cookie'), null);
  }

  const ok = await login(base, 'admin', 'secret-pass');
  assert.strictEqual(ok.status, 200);
  const cookie = ok.headers.get('set-cookie');
  assert.ok(cookie.includes('HttpOnly') && cookie.includes('SameSite=Lax'));
  assert.ok(!cookie.includes('secret-pass'), 'لا كلمة سر في الكوكي');
  const session = cookie.split(';')[0];

  const pending = await fetch(base + '/api/admin/pending', { headers: { cookie: session } });
  assert.strictEqual(pending.status, 200);

  const tampered = await fetch(base + '/api/admin/pending',
    { headers: { cookie: session.slice(0, -2) + 'xx' } });
  assert.strictEqual(tampered.status, 401, 'كوكي معدّلة مرفوضة');

  const out = await fetch(base + '/api/admin/logout', { method: 'POST', headers: { cookie: session } });
  assert.strictEqual(out.status, 200);
  assert.ok(out.headers.get('set-cookie').includes('Max-Age=0'));
});

test('تحديد محاولات الدخول واسم مستخدم مضبوط ولوحة غير مفعلة', async (t) => {
  const base = await startServer(t, { ADMIN_PASSWORD: 'pw', ADMIN_USERNAME: 'boss' });
  assert.strictEqual((await login(base, 'admin', 'pw')).status, 401, 'الافتراضي لا يعمل مع ضبط اسم');
  for (let i = 0; i < 9; i++) await login(base, 'boss', 'wrong');
  const limited = await login(base, 'boss', 'pw');
  assert.strictEqual(limited.status, 429);
  assert.ok((await limited.json()).message.includes('انتظر'));

  const base2 = await startServer(t, {});
  const disabled = await login(base2, 'admin', 'x');
  assert.strictEqual(disabled.status, 503);
  assert.ok((await disabled.json()).message.includes('غير مفعلة'));
  assert.strictEqual((await fetch(base2 + '/admin')).status, 200, 'صفحة لا نافذة متصفح');
});
