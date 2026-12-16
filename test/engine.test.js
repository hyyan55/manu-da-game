'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { characters } = require('../src/seed-data');
const engine = require('../src/engine');
const { valueOf } = require('../src/questions');

function playPerfect(target) {
  let state = { answers: [], confirmationFor: null, confirmationMatches: 0, sigConfirmedFor: null };
  const seen = new Set();
  for (let i = 0; i < 40; i++) {
    const step = engine.nextStep(characters, state);
    if (step.type !== 'question') return { step, questions: state.answers.length, seen };
    assert.ok(!seen.has(step.question.id), 'سؤال مكرر: ' + step.question.id);
    seen.add(step.question.id);
    state.pendingConfirmationFor = step.confirmation ? step.confirmationFor : null;
    const v = valueOf(target, step.question.id);
    state = engine.applyAnswer(characters, state, step.question.id,
      v === null ? 'dont_know' : v ? 'yes' : 'no');
  }
  throw new Error('لم تنته الجولة');
}

test('إجابات مثالية: إعلان صحيح لشخصيات من مجالات مختلفة دون تكرار', () => {
  for (const name of ['عبد الفتاح البرهان', 'محمد وردي', 'هيثم مصطفى', 'الطيب صالح', 'ندى القلعة']) {
    const target = characters.find((c) => c.name === name);
    const { step, questions } = playPerfect(target);
    assert.strictEqual(step.type, 'announce', name + ' انتهت بـ ' + step.type);
    assert.strictEqual(step.character.slug, target.slug, name);
    assert.ok(questions >= 8 && questions <= 30, name + ' أسئلة=' + questions);
    console.log(name, 'أُعلنت بعد', questions, 'سؤالاً');
  }
});

test('انحدار حميدتي: إعلان بأسئلة عامة فقط بلا معلومة مباشرة', () => {
  const target = characters.find((c) => c.name === 'محمد حمدان دقلو حميدتي');
  const { step, questions } = playPerfect(target);
  assert.strictEqual(step.type, 'announce');
  assert.strictEqual(step.character.slug, target.slug);
  assert.ok(questions <= 16, 'أسئلة=' + questions);
});

test('محاكاة لاعب واقعي (جولتان لكل شخصية)', async () => {
  const { simulate } = await import('../scripts/simulate.mjs');
  const r = simulate(2);
  console.log(JSON.stringify(r));
  assert.strictEqual(r.repeats, 0);
  assert.ok(r.announceAccuracy >= 85, 'دقة الإعلان ' + r.announceAccuracy);
  assert.ok(r.announceRate >= 35, 'نسبة الإعلان ' + r.announceRate);
});
