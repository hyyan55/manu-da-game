'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { FileStore } = require('../src/store');
const { createApp } = require('../src/app');
const { characters } = require('../src/seed-data');
const { QUESTIONS, valueOf } = require('../src/questions');
const { genderizeText } = require('../src/gender');
const { Gemini } = require('../src/gemini');

async function startServer(t, { wiki, gemini } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'manuda-'));
  const store = new FileStore(path.join(dir, 'db.json'));
  await store.init(characters);
  process.env.ADMIN_PASSWORD = 'test-admin-pass';
  const app = createApp({
    store,
    gemini: gemini || new Gemini({}),
    wiki: wiki || { lookup: async () => null },
  });
  const server = app.listen(0);
  t.after(() => server.close());
  return { store, base: `http://127.0.0.1:${server.address().port}` };
}
const post = async (base, p, body, headers = {}) => {
  const res = await fetch(base + p, {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body || {}),
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
};

test('API الجلسات: جولة كاملة حتى إعلان جزمي مع صورة، دون تسريب مرشح', async (t) => {
  const { base } = await startServer(t);
  const target = characters.find((c) => c.name === 'عبد الفتاح البرهان');
  const textToQuestion = new Map();
  for (const q of QUESTIONS) for (const male of [true, false, null])
    textToQuestion.set(genderizeText(q.text, male), q.id);
  for (const c of characters) (c.sigs || [c.sig]).filter(Boolean)
    .forEach((q, i) => textToQuestion.set(genderizeText(q, c.male),
      i === 0 ? 'sig:' + c.slug : `sig:${c.slug}#${i}`));

  let { data: step } = await post(base, '/api/sessions');
  const sessionId = step.sessionId;
  assert.ok(sessionId);
  for (let i = 0; i < 35 && step.type === 'question'; i++) {
    assert.ok(!step.text.includes('البرهان') || step.text.includes('مجلس السيادة'),
      'تسرب اسم مرشح في سؤال: ' + step.text);
    const qid = textToQuestion.get(step.text);
    assert.ok(qid, 'سؤال غير معروف: ' + step.text);
    const v = valueOf(target, qid);
    ({ data: step } = await post(base, `/api/sessions/${sessionId}/answer`,
      { answer: v === null ? 'dont_know' : v ? 'yes' : 'no' }));
  }
  assert.strictEqual(step.type, 'announce', JSON.stringify(step));
  assert.strictEqual(step.message, 'الشخصية هي عبد الفتاح البرهان');
  assert.ok(step.character.photoUrl, 'صورة البرهان موجودة');
});

test('خط التعلم بمحاكاة ويكيبيديا وGemini: pending ثم اعتماد المشرف', async (t) => {
  const wiki = {
    lookup: async (name) => name.includes('اختبارية') ? {
      title: 'شخصية اختبارية سودانية',
      extract: 'شخصية اختبارية سودانية هي مغنية سودانية مشهورة تغني بالعود.',
      photoUrl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a4/Test.jpg/500px-Test.jpg',
      categories: ['تصنيف:مغنون سودانيون'], qid: 'Q1',
      url: 'https://ar.wikipedia.org/wiki/شخصية_اختبارية_سودانية',
      titleScore: 1, confidence: 1, sudanese: true,
    } : null,
  };
  const gemini = {
    available: true,
    chooseQuestion: async () => null,
    extractCharacter: async () => ({
      field: 'singer', male: false, alive: true, era: 'new', region: 'central',
      traits: ['oud', 'nickname', 'trait_غير_موجود'], sig: 'هل تغني الشخصية بالعود؟',
      isSudaneseFamous: true,
    }),
  };
  const { base, store } = await startServer(t, { wiki, gemini });

  // موجودة أصلاً + اسم غير صالح + غير موجودة
  assert.strictEqual((await post(base, '/api/learn', { name: 'محمد وردي' })).data.status, 'already_known');
  assert.strictEqual((await post(base, '/api/learn', { name: 'x' })).data.status, 'invalid_name');
  assert.strictEqual((await post(base, '/api/learn', { name: 'شخص مجهول تماماً' })).data.status, 'not_found');

  const learned = await post(base, '/api/learn', { name: 'شخصية اختبارية' });
  assert.strictEqual(learned.data.status, 'pending_review');
  const pending = await store.listCharacters('pending');
  assert.strictEqual(pending.length, 1);
  assert.deepStrictEqual(pending[0].traits, ['oud', 'nickname'], 'تُحذف الصفات غير المعروفة');
  assert.ok(pending[0].photoUrl.includes('wikimedia.org'));
  assert.ok(!(await store.listCharacters('approved')).some((c) => c.slug === pending[0].slug),
    'لا تدخل اللعب قبل الاعتماد');

  // لوحة المشرف محمية
  const noAuth = await fetch(base + '/api/admin/pending');
  assert.strictEqual(noAuth.status, 401);
  const loginRes = await fetch(base + '/api/admin/login', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'test-admin-pass' }),
  });
  assert.strictEqual(loginRes.status, 200);
  const auth = { cookie: loginRes.headers.get('set-cookie').split(';')[0] };
  const approved = await post(base, `/api/admin/characters/${encodeURIComponent(pending[0].slug)}/approve`, {}, auth);
  assert.strictEqual(approved.data.ok, true);
  assert.ok((await store.listCharacters('approved')).some((c) => c.slug === pending[0].slug));
});

test('انحدار حميدتي: منع التكرار بالاسم بلا لقب وباللقب وحده، وصفات بلا عبث', async (t) => {
  const { base, store } = await startServer(t);
  for (const name of ['محمد حمدان دقلو', 'حميدتي', 'محمد حمدان دقلو حميدتي']) {
    const r = await post(base, '/api/learn', { name });
    assert.strictEqual(r.data.status, 'already_known', name);
    assert.ok(r.data.message.includes('محمد حمدان دقلو حميدتي'), r.data.message);
  }
  assert.strictEqual((await store.listCharacters('pending')).length, 0, 'لا نسخة مكررة pending');

  const { heuristicExtract, validateExtract } = require('../src/learn');
  const ex = heuristicExtract('محمد حمدان دقلو ولقبه حميدتي هو قائد قوات الدعم السريع، ويعود أصله إلى قبيلة الرزيقات');
  assert.strictEqual(ex.field, 'politics');
  assert.ok(!ex.traits.includes('oud'), 'يعود ليست عود: ' + ex.traits);
  assert.ok(!ex.traits.includes('rsf') && ex.traits.includes('nickname'), 'rsf معلومة مباشرة وحيدة لا تُسأل');
  assert.deepStrictEqual(
    validateExtract({ field: 'politics', traits: ['oud', 'nickname'] }).traits, ['nickname'],
    'صفة لا تصلح للمجال تُحذف');
});

test('Gemini: تدوير المفاتيح عند 429 والبديل عند غياب المفتاح', async () => {
  let calls = 0;
  const fakeFetch = async () => {
    calls++;
    if (calls === 1) return { status: 429, ok: false };
    return {
      status: 200, ok: true,
      json: async () => ({ candidates: [{ content: { parts: [{ text: '{"index":1,"text":"هل الشخصية مغنية؟"}' }] } }] }),
    };
  };
  const gemini = new Gemini({ GEMINI_API_KEY_1: 'k1', GEMINI_API_KEY_2: 'k2' }, fakeFetch);
  const picked = await gemini.chooseQuestion(
    [{ id: 'a', text: 'سؤال أ؟' }, { id: 'b', text: 'سؤال ب؟' }], '');
  assert.strictEqual(picked.question.id, 'b');
  assert.strictEqual(calls, 2, 'جرّب المفتاح الثاني بعد 429');
  assert.strictEqual(await new Gemini({}).chooseQuestion([{ id: 'a', text: '؟' }, { id: 'b', text: '؟' }], ''), null);
});
