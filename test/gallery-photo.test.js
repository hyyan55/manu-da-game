'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { FileStore, PgStore } = require('../src/store');
const { createApp } = require('../src/app');
const { characters } = require('../src/seed-data');
const { Gemini } = require('../src/gemini');
const { parseUploadedImage } = require('../src/upload-photo');

function jpegBytes(width, height, total) {
  const head = Buffer.alloc(21);
  head[0] = 0xff; head[1] = 0xd8; head[2] = 0xff; head[3] = 0xc0;
  head.writeUInt16BE(17, 4); head[6] = 8;
  head.writeUInt16BE(height, 7); head.writeUInt16BE(width, 9);
  return Buffer.concat([head, Buffer.alloc(Math.max(0, total - head.length), 0x5a)]);
}
const PHOTO = jpegBytes(700, 900, 90000);
const dataUrl = (buf, mime = 'image/jpeg') =>
  `data:${mime};base64,${buf.toString('base64')}`;

test('التحقق الخادمي: صورة حقيقية فقط، وغير الصور تُرفض برسالة واضحة', () => {
  assert.strictEqual(parseUploadedImage(dataUrl(PHOTO)).ok, true);
  assert.strictEqual(parseUploadedImage(dataUrl(Buffer.from('not an image at all......'))).ok, false);
  assert.match(parseUploadedImage('data:text/plain;base64,aGVsbG8=').message, /ليس صورة/);
  assert.strictEqual(parseUploadedImage(dataUrl(PHOTO, 'image/png')).ok, false,
    'النوع المعلن يجب أن يطابق البايتات');
  assert.strictEqual(parseUploadedImage('').ok, false);
});

test('صورة المعرض تُحفظ في القاعدة مختارة ثابتة عبر إعادة التحميل والتحديث وإعادة التشغيل', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'manuda-gallery-'));
  const dbFile = path.join(dir, 'db.json');
  const store = new FileStore(dbFile);
  await store.init(characters);
  await store.insertCharacter({
    slug: 'pending-gallery', name: 'شخصية منتظرة', field: 'singing', male: true,
    alive: true, era: 'new', region: 'unknown', traits: [], sig: null,
    photoUrl: 'https://cdn.example/old.jpg',
    photoCandidates: ['https://cdn.example/old.jpg'],
    status: 'pending', source: 'learned', sources: [], confidence: 0.9, summary: '',
  });
  const savedEnv = { ...process.env };
  process.env.ADMIN_PASSWORD = 'secret-pass';
  t.after(() => { process.env = savedEnv; });
  // تحديث البطاقة عند فتح الأدمن يجلب مرشحات جديدة من الشبكة
  const fetchFn = async (url) => {
    if (url.includes('news.example')) return { ok: true, status: 200,
      headers: { get: () => 'text/html' },
      text: async () => '<meta property="og:image" content="https://cdn.example/new.jpg">' };
    return { ok: true, status: 200, headers: { get: () => 'image/jpeg' },
      arrayBuffer: async () => PHOTO.buffer.slice(PHOTO.byteOffset, PHOTO.byteOffset + PHOTO.length) };
  };
  const app = createApp({ store, gemini: new Gemini({}),
    wiki: { lookup: async () => null, fetch: fetchFn } });
  const server = app.listen(0);
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;

  // بلا جلسة مشرف: مرفوض
  const anon = await fetch(base + '/api/admin/characters/pending-gallery/photo-upload', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ imageData: dataUrl(PHOTO) }) });
  assert.strictEqual(anon.status, 401);

  const login = await fetch(base + '/api/admin/login', { method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'secret-pass' }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];

  // ملف غير صورة يُرفض برسالة واضحة ولا يبدّل الاختيار
  const bad = await fetch(base + '/api/admin/characters/pending-gallery/photo-upload', {
    method: 'POST', headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ imageData: dataUrl(Buffer.from('plain text, not a photo..')) }) });
  assert.strictEqual(bad.status, 400);
  assert.match((await bad.json()).message, /صورة/);

  const up = await fetch(base + '/api/admin/characters/pending-gallery/photo-upload', {
    method: 'POST', headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ imageData: dataUrl(PHOTO) }) });
  assert.strictEqual(up.status, 200);
  const upData = await up.json();
  assert.match(upData.url, /^\/api\/photos\/[0-9a-f-]{36}$/);
  assert.strictEqual(upData.character.photoUrl, upData.url, 'مختارة فوراً');
  assert.strictEqual(upData.character.photoSelected, true);
  assert.ok(upData.character.photoCandidates.includes(upData.url), 'في المرشحات');

  // البايتات نفسها من القاعدة، كما ستظهر في المرشحات والإعلان
  const served = await fetch(base + upData.url);
  assert.strictEqual(served.status, 200);
  assert.strictEqual(served.headers.get('content-type'), 'image/jpeg');
  assert.ok(Buffer.from(await served.arrayBuffer()).equals(PHOTO));

  // إعادة فتح الأدمن (تحديث بطاقة من الشبكة) لا تبدّلها
  const pending = await (await fetch(base + '/api/admin/pending',
    { headers: { cookie } })).json();
  assert.strictEqual(pending.pending[0].photoUrl, upData.url, 'ثابتة بعد التحديث');
  assert.strictEqual(pending.pending[0].photoSelected, true);
  assert.ok(pending.pending[0].photoCandidates.includes(upData.url));

  // إعادة تشغيل/نشر: مخزن جديد على نفس القاعدة يبقيها مختارة وبايتاتها موجودة
  const store2 = new FileStore(dbFile);
  await store2.init(characters);
  const reloaded = (await store2.listCharacters('pending'))[0];
  assert.strictEqual(reloaded.photoUrl, upData.url, 'ثابتة بعد إعادة التشغيل');
  assert.strictEqual(reloaded.photoSelected, true);
  const photoId = upData.url.split('/').pop();
  const bytes = await store2.getCharacterPhoto(photoId);
  assert.ok(bytes && bytes.data.equals(PHOTO), 'البايتات محفوظة في القاعدة نفسها');
});

test('واجهة الأدمن فيها زر المعرض وضغط قبل الإرسال، والمخطط فيه جدول الصور', () => {
  const admin = fs.readFileSync(path.join(__dirname, '..', 'public', 'admin.html'), 'utf8');
  assert.match(admin, /اختر من المعرض/);
  assert.match(admin, /accept = 'image\/\*'/);
  assert.match(admin, /compressGalleryPhoto/);
  assert.match(admin, /photo-upload/);
  const schema = fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8');
  assert.match(schema, /CREATE TABLE IF NOT EXISTS character_photos/);
  assert.match(schema, /data BYTEA NOT NULL/);
});

test('تهيئة Postgres لا تسقط الخدمة عند البدء (انحدار نشر المعرض)', async () => {
  const store = new PgStore('postgres://user:pass@ep-test.neon.tech/db');
  const queries = [];
  store.pool = { query: async (q) => { queries.push(q); return { rows: [] }; },
    end: async () => {} };
  await store.init([]);
  assert.ok(queries[0].includes('character_photos'), 'جدول صور المعرض يُنشأ في Neon');
  await store.close();
});
