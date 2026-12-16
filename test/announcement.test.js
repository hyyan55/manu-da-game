'use strict';
// رسالة المستخدمين مرة واحدة: سيرفر + موقع + إدارة + كود التطبيق القادم
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createApp } = require('../src/app');
const { FileStore } = require('../src/store');
const { characters: seed } = require('../src/seed-data');

const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

async function startServer(t) {
  process.env.ADMIN_PASSWORD = 'test-admin-pass';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'manu-ann-'));
  const store = new FileStore(path.join(dir, 'db.json'));
  await store.init(seed);
  const app = createApp({ store, gemini: null, wiki: null });
  const server = app.listen(0);
  t.after(() => server.close());
  return { store, base: `http://127.0.0.1:${server.address().port}` };
}
async function login(base) {
  const r = await fetch(base + '/api/admin/login', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'test-admin-pass' }),
  });
  assert.equal(r.status, 200);
  return r.headers.get('set-cookie').split(';')[0];
}

test('public announcement is the seeded new-characters message', async (t) => {
  const { base } = await startServer(t);
  const d = await (await fetch(base + '/api/announcement')).json();
  assert.equal(d.announcement.id, 'new-characters-2026-12-16');
  assert.match(d.announcement.text, /تمت إضافة شخصيات جديدة/);
  assert.match(d.announcement.text, /افولي/);
});

test('admin renew gives a new id, save/disable keeps id and hides it', async (t) => {
  const { base } = await startServer(t);
  assert.equal((await fetch(base + '/api/admin/announcement')).status, 401);
  const cookie = await login(base);
  const post = (body) => fetch(base + '/api/admin/announcement', {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify(body),
  }).then((r) => r.json());

  const sent = await post({ text: 'رسالة جديدة', enabled: true, renew: true });
  assert.ok(sent.announcement.id.startsWith('msg-'));
  assert.notEqual(sent.announcement.id, 'new-characters-2026-12-16');
  let pub = await (await fetch(base + '/api/announcement')).json();
  assert.equal(pub.announcement.text, 'رسالة جديدة');

  const saved = await post({ text: 'رسالة جديدة', enabled: false, renew: false });
  assert.equal(saved.announcement.id, sent.announcement.id);
  pub = await (await fetch(base + '/api/announcement')).json();
  assert.equal(pub.announcement, null);

  const bad = await fetch(base + '/api/admin/announcement', {
    method: 'POST', headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ text: '  ', enabled: true, renew: true }),
  });
  assert.equal(bad.status, 400);
});

test('website shows once per id with موافق only; admin has message tab', () => {
  const index = read('public/index.html');
  const app = read('public/app.js');
  const admin = read('public/admin.html');
  assert.ok(index.includes('id="announce-modal"') && index.includes('>موافق</button>'));
  assert.ok(app.includes("fetch('/api/announcement'"));
  assert.ok(app.includes("localStorage.getItem('manu_seen_announcement_id')"));
  assert.ok(app.includes("localStorage.setItem('manu_seen_announcement_id', announcement.id)"));
  assert.ok(admin.includes('id="tab-message"') && admin.includes('رسالة المستخدمين'));
  assert.ok(admin.includes("saveAnnouncement(true)") && admin.includes('إرسال رسالة جديدة'));
});

test('android next release fetches announcement, موافق saves seen id', () => {
  const main = read('android/app/src/main/java/com/hayyan/manuda/ui/MainActivity.java');
  assert.ok(main.includes('api.get("/api/announcement"'));
  assert.ok(main.includes('getSharedPreferences("manu_announcements"'));
  assert.ok(main.includes('putString("seen_id", id)'));
  assert.ok(main.includes('setPositiveButton("موافق"'));
  assert.match(read('android/app/build.gradle'), /versionCode 31/);
  assert.match(read('android/app/build.gradle'), /versionName "3.2.14"/);
});

test('ad pages carry the one-time announcement for the current app', () => {
  for (const f of ['public/ad-banner.html', 'public/ad-interstitial.html']) {
    const html = read(f);
    assert.ok(html.includes("fetch('/api/announcement'"), f);
    assert.ok(html.includes('manu_seen_announcement_id'), f);
    assert.ok(html.includes("'موافق'"), f);
    assert.ok(html.includes('bauval.org/22/') && html.includes('bauval.org/14/'),
      f + ': ad units stay');
  }
  const index = read('public/index.html');
  assert.ok(index.includes('app.js?v=30'), 'asset version bumped');
});
