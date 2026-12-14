'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { characters } = require('../src/seed-data');
const engine = require('../src/engine');
const { valueOf } = require('../src/questions');
const { createApp } = require('../src/app');
const { FileStore } = require('../src/store');
const { characters: seed } = require('../src/seed-data');

// لاعب يجيب كشخصية، وعند كل إعلان يرفضه حتى الإعلان الأخير المطلوب
function playWithRejects(targets) {
  let state = { answers: [], confirmationFor: null, confirmationMatches: 0, excludedSlugs: [] };
  const seen = new Set();
  const announced = [];
  for (let i = 0; i < 80; i++) {
    const step = engine.nextStep(characters, state);
    if (step.type === 'announce') {
      announced.push(step.character.slug);
      if (announced.length < targets.length) {
        state = engine.rejectAnnouncement(state, step.character.slug);
        continue;
      }
      return { step, announced, questions: state.answers.length, seen };
    }
    assert.strictEqual(step.type, 'question', 'انتهت الجولة بـ ' + step.type);
    assert.ok(!seen.has(step.question.id), 'سؤال مكرر: ' + step.question.id);
    seen.add(step.question.id);
    state.pendingConfirmationFor = step.confirmation ? step.confirmationFor : null;
    const target = targets[Math.min(announced.length, targets.length - 1)];
    const v = valueOf(target, step.question.id);
    state = engine.applyAnswer(characters, state, step.question.id,
      v === null ? 'dont_know' : v ? 'yes' : 'no');
  }
  throw new Error('لم تنته الجولة');
}
const byName = (n) => characters.find((c) => c.name === n);

test('مواصلة بعد إعلان خاطئ: خالد عمر يوسف ثم البرهان دون تكرار أو إعادة إعلان', () => {
  const khalid = byName('خالد عمر يوسف');
  const burhan = byName('عبد الفتاح البرهان');
  const { step, announced, questions } = playWithRejects([khalid, burhan]);
  assert.deepStrictEqual(announced, [khalid.slug, burhan.slug]);
  assert.strictEqual(step.character.slug, burhan.slug);
  assert.ok(questions > 10 && questions <= 40, 'أسئلة=' + questions);
  console.log('مواصلة:', announced.join(' -> '), 'بعد', questions, 'سؤالاً');
});

test('إعلانان خاطئان متتاليان: حد الأسئلة يمتد والمستبعدتان لا تعودان', () => {
  assert.strictEqual(engine.effectiveMaxQuestions({ excludedSlugs: [] }), 30);
  assert.strictEqual(engine.effectiveMaxQuestions({ excludedSlugs: ['a'] }), 40);
  assert.strictEqual(engine.effectiveMaxQuestions({ excludedSlugs: ['a', 'b'] }), 50);
  assert.strictEqual(engine.effectiveMaxQuestions({ excludedSlugs: ['a', 'b', 'c'] }), 50);
  const wardi = byName('محمد وردي');
  const osman = byName('عثمان حسين');
  const { announced } = playWithRejects([wardi, osman, osman]);
  assert.strictEqual(announced[0], wardi.slug);
  assert.ok(!announced.slice(1).includes(wardi.slug), 'أُعيد إعلان المستبعدة');
});

test('API: إعلان ثم «غلط، كمّل» يواصل بأسئلة، و«صح» ينهي الجولة', async () => {
  const store = new FileStore('/tmp/manu-continue-test.json');
  require('node:fs').rmSync('/tmp/manu-continue-test.json', { force: true });
  await store.init(seed.map((c) => ({ ...c, status: 'approved', source: 'seed' })));
  const app = createApp({ store, gemini: null, wiki: null });
  const server = app.listen(0);
  const base = 'http://127.0.0.1:' + server.address().port;
  const post = async (path, body) => {
    const r = await fetch(base + path, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body || {}),
    });
    return { status: r.status, data: await r.json() };
  };
  try {
    // نلعب كخالد عمر يوسف حتى الإعلان
    const khalid = byName('خالد عمر يوسف');
    let { data: step } = await post('/api/sessions');
    const sessionId = step.sessionId;
    const askedTexts = [];
    // نحتاج questionId: نستنتجه من حالة الجلسة في المتجر
    for (let i = 0; i < 40 && step.type === 'question'; i++) {
      const session = await store.getSession(sessionId);
      const qid = session.state.pendingQuestionId;
      askedTexts.push(qid);
      const v = valueOf(khalid, qid);
      ({ data: step } = await post(`/api/sessions/${sessionId}/answer`,
        { answer: v === null ? 'dont_know' : v ? 'yes' : 'no' }));
    }
    assert.strictEqual(step.type, 'announce');
    assert.ok(step.message.includes('خالد عمر يوسف'), step.message);

    // غلط، كمّل: يجب أن تعود أسئلة جديدة
    const cont = await post(`/api/sessions/${sessionId}/reject-announce`);
    assert.strictEqual(cont.status, 200);
    assert.strictEqual(cont.data.type, 'question');
    assert.strictEqual(cont.data.continued, true);
    const session2 = await store.getSession(sessionId);
    assert.ok(session2.state.excludedSlugs.includes(khalid.slug));
    assert.ok(!askedTexts.includes(session2.state.pendingQuestionId), 'سؤال مكرر بعد المواصلة');

    // رفض ثانٍ بلا إعلان قائم مرفوض
    const again = await post(`/api/sessions/${sessionId}/reject-announce`);
    assert.strictEqual(again.status, 404);
  } finally { server.close(); }
});
