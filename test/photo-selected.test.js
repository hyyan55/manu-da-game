'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { refreshPendingCharacter } = require('../src/learn');
const { FileStore } = require('../src/store');
const { createApp } = require('../src/app');
const { characters } = require('../src/seed-data');
const { Gemini } = require('../src/gemini');

function jpegBytes(width, height, total) {
  const head = Buffer.alloc(21);
  head[0] = 0xff; head[1] = 0xd8; head[2] = 0xff; head[3] = 0xc0;
  head.writeUInt16BE(17, 4); head[6] = 8;
  head.writeUInt16BE(height, 7); head.writeUInt16BE(width, 9);
  return Buffer.concat([head, Buffer.alloc(Math.max(0, total - head.length), 0x5a)]);
}
const REAL = jpegBytes(800, 1000, 120000);
function res(status, ct, body = '') {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(body);
  return { ok: status >= 200 && status < 300, status,
    headers: { get: (h) => h.toLowerCase() === 'content-type' ? ct : null },
    text: async () => buf.toString('utf8'),
    arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length) };
}

test('اختيار المشرف ثابت عبر تحديث البطاقة: لا تبديل ولا إعادة ترتيب', async () => {
  const chosen = 'https://cdn.example/chosen.jpg';
  const existing = ['https://cdn.example/a.jpg', chosen, 'https://cdn.example/b.jpg'];
  const fetchFn = async (url) => {
    if (url.includes('news.example/article')) return res(200, 'text/html',
      '<meta property="og:image" content="https://cdn.example/new.jpg">');
    if (url === chosen) return res(404, 'text/html'); // المختارة سقطت من فحص اليوم
    if (url.endsWith('.jpg')) return res(200, 'image/jpeg', REAL);
    return res(200, 'text/html');
  };
  const character = {
    slug: 'x-1', name: 'شخصية «لقب»', photoUrl: chosen, photoSelected: true,
    photoCandidates: [...existing], sources: ['https://news.example/article'],
  };
  let saved = null;
  const store = { updateCharacter: async (slug, patch) => {
    saved = patch; return { ...character, ...patch }; } };
  const wiki = { fetch: fetchFn, lookup: async () => null };
  const fresh = await refreshPendingCharacter({ store, wiki }, character);
  assert.strictEqual(fresh.photoUrl, chosen, 'المختارة لم تتغير');
  assert.deepStrictEqual(fresh.photoCandidates.slice(0, 3), existing,
    'ترتيب المرشحات كما هو');
  assert.ok(fresh.photoCandidates.includes('https://cdn.example/new.jpg'),
    'الجديدة أُلحقت آخراً فقط');
  assert.ok(!saved || saved.photoUrl === undefined, 'لا كتابة تبدّل الصورة المختارة');
});

test('الضغط على صورة يحفظ الاختيار فوراً في القاعدة ويبقى بعد إعادة الفتح', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'manuda-photo-'));
  const store = new FileStore(path.join(dir, 'db.json'));
  await store.init(characters);
  const candidates = ['https://cdn.example/a.jpg', 'https://cdn.example/b.jpg'];
  await store.insertCharacter({
    slug: 'pending-1', name: 'شخصية منتظرة', field: 'singing', male: true,
    alive: true, era: 'new', region: 'unknown', traits: [], sig: null,
    photoUrl: candidates[0], photoCandidates: candidates,
    status: 'pending', source: 'learned', sources: [], confidence: 0.9, summary: '',
  });
  const savedEnv = { ...process.env };
  process.env.ADMIN_PASSWORD = 'secret-pass'; delete process.env.ADMIN_USERNAME;
  t.after(() => { process.env = savedEnv; });
  const fetchFn = async (url) => url.endsWith('.jpg')
    ? res(200, 'image/jpeg', REAL) : res(200, 'text/html');
  const app = createApp({ store, gemini: new Gemini({}),
    wiki: { lookup: async () => null, fetch: fetchFn } });
  const server = app.listen(0);
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const login = await fetch(base + '/api/admin/login', { method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'secret-pass' }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];

  const pick = await fetch(base + '/api/admin/characters/pending-1/photo', {
    method: 'POST', headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ photoUrl: candidates[1] }) });
  assert.strictEqual(pick.status, 200);
  const stored = (await store.listCharacters('pending'))[0];
  assert.strictEqual(stored.photoUrl, candidates[1], 'حُفظت فور الضغط لا عند الاعتماد');
  assert.strictEqual(stored.photoSelected, true);

  // إعادة فتح الأدمن (تحديث بطاقة) لا تبدّل الاختيار
  const pending = await (await fetch(base + '/api/admin/pending',
    { headers: { cookie } })).json();
  assert.strictEqual(pending.pending[0].photoUrl, candidates[1]);
  assert.strictEqual(pending.pending[0].photoSelected, true);
  assert.deepStrictEqual(pending.pending[0].photoCandidates.slice(0, 2), candidates);
});
