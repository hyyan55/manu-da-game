'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { FileStore } = require('../src/store');
const { createApp } = require('../src/app');
const { characters } = require('../src/seed-data');

async function startServer(t, gemini) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'manuda-lat-'));
  const store = new FileStore(path.join(dir, 'db.json'));
  await store.init(characters);
  const app = createApp({ store, gemini, wiki: { lookup: async () => null } });
  const server = app.listen(0);
  t.after(() => server.close());
  return { store, base: `http://127.0.0.1:${server.address().port}` };
}
const post = async (base, p, body) => {
  const res = await fetch(base + p, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body || {}),
  });
  return res.json();
};

test('تأخر Gemini لا يعلّق الإجابة: مهلة 800ms ثم الصياغة الحتمية', async (t) => {
  const gemini = {
    available: true,
    chooseQuestion: () => new Promise((r) => setTimeout(() => r(null), 5000)),
    extractCharacter: async () => null,
  };
  const { base } = await startServer(t, gemini);
  const step = await post(base, '/api/sessions');
  const started = Date.now();
  const next = await post(base, `/api/sessions/${step.sessionId}/answer`, { answer: 'yes' });
  const elapsed = Date.now() - started;
  assert.strictEqual(next.type, 'question');
  assert.ok(elapsed < 2000, `الإجابة استغرقت ${elapsed}ms رغم مهلة الذكاء`);
});

test('الشخصيات المعتمدة من ذاكرة مؤقتة لا تُجلب في كل ضغطة', async (t) => {
  const gemini = { available: false, chooseQuestion: async () => null, extractCharacter: async () => null };
  const { base, store } = await startServer(t, gemini);
  let lists = 0;
  const original = store.listCharacters.bind(store);
  store.listCharacters = async (...args) => { lists++; return original(...args); };
  const step = await post(base, '/api/sessions');
  await post(base, `/api/sessions/${step.sessionId}/answer`, { answer: 'yes' });
  await post(base, `/api/sessions/${step.sessionId}/answer`, { answer: 'yes' });
  assert.ok(lists <= 1, `جُلبت الشخصيات ${lists} مرات في ثلاث ضغطات`);
});

test('الواجهة تميّز المختار فور الضغط قبل الرد', () => {
  const appJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'styles.css'), 'utf8');
  assert.match(appJs, /classList\.toggle\('picked'/);
  assert.match(css, /\.answers button\.picked/);
});
