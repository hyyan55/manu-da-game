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
const { createGameClient } = require('../public/session-client');

async function startServer(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'manuda-rec-'));
  const store = new FileStore(path.join(dir, 'db.json'));
  await store.init(characters);
  const app = createApp({ store, gemini: new Gemini({}), wiki: { lookup: async () => null } });
  const server = app.listen(0);
  t.after(() => server.close());
  return { store, base: `http://127.0.0.1:${server.address().port}` };
}

// نفس منطق api() في المتصفح: خطأ فيه code/status أو network
function makeRequest(base, hooks = {}) {
  return async (p, body) => {
    if (hooks.before) await hooks.before(p);
    let res;
    try {
      res = await fetch(base + p, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body || {}),
      });
    } catch (e) {
      const err = new Error('network'); err.network = true; throw err;
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || 'http'); err.code = data.error; err.status = res.status;
      throw err;
    }
    return data;
  };
}

const textToQuestion = new Map();
for (const q of QUESTIONS) for (const male of [true, false, null])
  textToQuestion.set(genderizeText(q.text, male), q.id);
for (const c of characters) (c.sigs || [c.sig]).filter(Boolean)
  .forEach((q, i) => textToQuestion.set(genderizeText(q, c.male),
    i === 0 ? 'sig:' + c.slug : `sig:${c.slug}#${i}`));
function honestAnswer(target, step) {
  const v = valueOf(target, textToQuestion.get(step.text));
  return v === null ? 'dont_know' : v ? 'yes' : 'no';
}

test('فقدان الجلسة أثناء اللعب: استرجاع شفاف بإعادة تشغيل الإجابات دون فقدان التقدم', async (t) => {
  const { store, base } = await startServer(t);
  const target = characters.find((c) => c.name === 'عبد الفتاح البرهان');
  const game = createGameClient({ request: makeRequest(base), sleep: async () => {} });

  let step = await game.start();
  for (let i = 0; i < 5; i++) step = await game.answer(honestAnswer(target, step));
  assert.strictEqual(step.type, 'question');
  assert.strictEqual(step.questionNumber, 6);
  const lostId = game.sessionId;

  // محاكاة إعادة نشر Render: كل الجلسات تضيع من السيرفر
  store.data.sessions = []; store.save();

  step = await game.answer(honestAnswer(target, step)); // لا خطأ، ويكمل من السؤال 7
  assert.strictEqual(step.type, 'question');
  assert.strictEqual(step.questionNumber, 7, 'ضاع تقدم اللاعب: ' + JSON.stringify(step));
  assert.notStrictEqual(game.sessionId, lostId);
  assert.strictEqual(game.events.length, 6);

  // والجولة تكتمل حتى إعلان البرهان كالمعتاد
  for (let i = 0; i < 35 && step.type === 'question'; i++) {
    step = await game.answer(honestAnswer(target, step));
  }
  assert.strictEqual(step.type, 'announce');
  assert.ok(step.message.includes('البرهان'), step.message);

  // فقدان الجلسة عند التأكيد: تُعامل الجولة كمنتهية دون خطأ
  store.data.sessions = []; store.save();
  const confirmed = await game.confirm();
  assert.strictEqual(confirmed.type, 'confirmed');
});

test('فقدان الجلسة عند الرفض والتراجع: استرجاع ومواصلة', async (t) => {
  const { store, base } = await startServer(t);
  const khalid = characters.find((c) => c.name === 'خالد عمر يوسف');
  const burhan = characters.find((c) => c.name === 'عبد الفتاح البرهان');
  const game = createGameClient({ request: makeRequest(base), sleep: async () => {} });

  let step = await game.start();
  for (let i = 0; i < 35 && step.type === 'question'; i++) {
    step = await game.answer(honestAnswer(khalid, step));
  }
  assert.strictEqual(step.type, 'announce');
  assert.ok(step.message.includes('خالد عمر يوسف'), step.message);

  store.data.sessions = []; store.save(); // ضاعت الجلسة قبل «غلط، كمّل»
  step = await game.reject();
  assert.strictEqual(step.type, 'question', 'الرفض بعد الاسترجاع لم يواصل: ' + JSON.stringify(step));

  for (let i = 0; i < 45 && step.type === 'question'; i++) {
    step = await game.answer(honestAnswer(burhan, step));
  }
  assert.strictEqual(step.type, 'announce');
  assert.ok(step.message.includes('البرهان'), step.message);
  assert.ok(!step.message.includes('خالد'), 'أُعيد إعلان المستبعد بعد الاسترجاع');
});

test('فقدان الجلسة عند التراجع يعيد بناء الحالة دون آخر إجابة', async (t) => {
  const { store, base } = await startServer(t);
  const target = characters.find((c) => c.name === 'محمد وردي');
  const game = createGameClient({ request: makeRequest(base), sleep: async () => {} });
  let step = await game.start();
  for (let i = 0; i < 4; i++) step = await game.answer(honestAnswer(target, step));
  assert.strictEqual(step.questionNumber, 5);
  store.data.sessions = []; store.save();
  step = await game.undo();
  assert.strictEqual(step.type, 'question');
  assert.strictEqual(step.questionNumber, 4);
  assert.strictEqual(game.events.length, 3);
});

test('فشل شبكة عابر: إعادة محاولة واحدة صامتة ثم نجاح، والفشل المتكرر يظهر', async (t) => {
  const { base } = await startServer(t);
  let failuresLeft = 1;
  const flaky = makeRequest(base, {
    before: async (p) => {
      if (p.endsWith('/answer') && failuresLeft > 0) {
        failuresLeft--;
        const err = new Error('network'); err.network = true; throw err;
      }
    },
  });
  const game = createGameClient({ request: flaky, sleep: async () => {} });
  await game.start();
  const step = await game.answer('yes');
  assert.strictEqual(step.type, 'question');
  assert.strictEqual(step.questionNumber, 2);

  const dead = createGameClient({
    request: async () => { const e = new Error('network'); e.network = true; throw e; },
    sleep: async () => {},
  });
  await assert.rejects(() => dead.start(), /network/);
});

test('السيرفر يميز الجلسة المفقودة بـ session_not_found', async (t) => {
  const { base } = await startServer(t);
  for (const suffix of ['answer', 'undo', 'confirm-announce', 'reject-announce']) {
    const res = await fetch(`${base}/api/sessions/nope/${suffix}`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ answer: 'yes' }),
    });
    assert.strictEqual(res.status, 404, suffix);
    assert.strictEqual((await res.json()).error, 'session_not_found', suffix);
  }
});
