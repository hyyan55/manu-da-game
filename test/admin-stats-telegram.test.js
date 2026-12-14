'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { FileStore } = require('../src/store');
const { createApp } = require('../src/app');
const { characters } = require('../src/seed-data');
const { notifyPendingCharacter, handleTelegramUpdate, isOwnerUpdate } = require('../src/telegram');
const { Gemini } = require('../src/gemini');

async function startServer(t, { wiki, notify } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'manuda-stats-'));
  const store = new FileStore(path.join(dir, 'db.json'));
  await store.init(characters);
  process.env.ADMIN_PASSWORD = 'test-admin-pass';
  const app = createApp({ store, gemini: new Gemini({}),
    wiki: wiki || { lookup: async () => null }, notify });
  const server = app.listen(0);
  t.after(() => server.close());
  return { store, base: `http://127.0.0.1:${server.address().port}` };
}
const post = async (base, p, body, headers = {}) => {
  const res = await fetch(base + p, { method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body || {}) });
  return { status: res.status, data: await res.json().catch(() => ({})) };
};
async function login(base) {
  const res = await fetch(base + '/api/admin/login', { method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'test-admin-pass' }) });
  return { cookie: res.headers.get('set-cookie').split(';')[0] };
}

test('إحصاءات: بحث وصح وغلط وآخر مرة تظهر في كل الشخصيات', async (t) => {
  const { base, store } = await startServer(t);
  const target = characters[0];
  // بحث عن موجودة مرتين عبر التعلم
  await post(base, '/api/learn', { name: target.name });
  await post(base, '/api/learn', { name: target.name });
  // جلسة معلنة يدوياً ثم صح، وأخرى ثم غلط
  for (const action of ['confirm-announce', 'reject-announce']) {
    const s = await store.createSession({ answers: [], excludedSlugs: [] });
    await store.updateSession(s.id, { status: 'announced', announced_slug: target.slug });
    const r = await post(base, `/api/sessions/${s.id}/${action}`);
    assert.strictEqual(r.status, 200, action + JSON.stringify(r.data));
  }
  const auth = await login(base);
  const res = await fetch(base + '/api/admin/characters', { headers: auth });
  assert.strictEqual(res.status, 200);
  const data = await res.json();
  assert.ok(data.characters.length >= 178, 'كل الشخصيات موجودة');
  assert.ok(Array.isArray(data.pending));
  const c = data.characters.find((x) => x.slug === target.slug);
  assert.strictEqual(c.stats.searches, 2);
  assert.strictEqual(c.stats.correct, 1);
  assert.strictEqual(c.stats.wrong, 1);
  assert.ok(c.stats.lastSearchedAt && !isNaN(new Date(c.stats.lastSearchedAt)));
  assert.ok(c.stats.lastAnnouncedAt && !isNaN(new Date(c.stats.lastAnnouncedAt)));
  // بلا دخول لا إحصاءات
  assert.strictEqual((await fetch(base + '/api/admin/characters')).status, 401);
});

test('تيليجرام: إشعار للمعرّف الخاص وحده وفشل لا يكسر التعلم', async (t) => {
  const sent = [];
  const notify = async (args) => { sent.push(args); return { sent: true }; };
  const wiki = { lookup: async (name) => name.includes('اختبارية') ? {
    title: 'شخصية اختبارية سودانية',
    extract: 'شخصية اختبارية سودانية هي مغنية سودانية مشهورة تغني بالعود.',
    photoUrl: null, categories: [], url: 'https://example.com/x',
    confidence: 1, sudanese: true, sources: ['https://example.com/x'],
  } : null };
  const { base, store } = await startServer(t, { wiki, notify });
  const r = await post(base, '/api/learn', { name: 'شخصية اختبارية' });
  assert.strictEqual(r.data.status, 'pending_review');
  assert.strictEqual(sent.length, 1);
  assert.strictEqual(sent[0].character.name, 'شخصية اختبارية سودانية');
  assert.ok(sent[0].adminUrl.endsWith('/admin'));
  const pending = await store.listCharacters('pending');
  assert.strictEqual(pending[0].stats.searches, 1);
  assert.ok(pending[0].stats.lastSearchedAt);
});

test('تيليجرام بمحاكاة: chat_id واحد خاص وتجاهل أي معرّف آخر', async () => {
  const env = { TELEGRAM_BOT_TOKEN: 'fake-token', TELEGRAM_CHAT_ID: '111' };
  const calls = [];
  const fetchFn = async (url, opts) => {
    calls.push({ url, body: JSON.parse(opts.body) });
    return { ok: true, status: 200 };
  };
  const ok = await notifyPendingCharacter({
    character: { name: 'سولجا', field: 'singer' },
    adminUrl: 'https://example.com/admin', env, fetchFn });
  assert.strictEqual(ok.sent, true);
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(String(calls[0].body.chat_id), '111');
  assert.ok(calls[0].body.text.includes('سولجا'));
  assert.ok(calls[0].body.text.includes('الغناء'));
  assert.ok(calls[0].body.text.includes('https://example.com/admin'));
  // بلا إعداد لا إرسال
  assert.strictEqual((await notifyPendingCharacter({
    character: { name: 'س' }, env: {}, fetchFn })).sent, false);
  assert.strictEqual(calls.length, 1);
  // تحديث من غير المشرف يُتجاهل تماماً بلا أي رد
  const stranger = { message: { chat: { id: 999 }, text: '/start' } };
  assert.strictEqual(isOwnerUpdate(stranger, env), false);
  assert.deepStrictEqual(await handleTelegramUpdate(stranger, { env, fetchFn }),
    { handled: false, reason: 'ignored_not_owner' });
  assert.strictEqual(calls.length, 1, 'لا رد لغير المشرف');
  // المشرف نفسه يُخدم
  const owner = { message: { chat: { id: 111 }, text: '/start' } };
  assert.strictEqual(isOwnerUpdate(owner, env), true);
  assert.strictEqual((await handleTelegramUpdate(owner, { env, fetchFn })).handled, true);
  assert.strictEqual(String(calls[1].body.chat_id), '111');
});

test('واجهة الأدمن: قسما القبول وكل الشخصيات وبحث وتصفية وترتيب وإحصاءات', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'admin.html'), 'utf8');
  for (const marker of ['بانتظار القبول', 'كل الشخصيات', 'search-input', 'field-filter',
    'status-filter', 'sort-select', 'الأكثر خطأ', 'statsText', 'آخر بحث', 'آخر إعلان',
    '/api/admin/characters'])
    assert.ok(html.includes(marker), 'ينقص: ' + marker);
  assert.ok(!html.includes('تعديل متقدم'), 'لا JSON');
});
