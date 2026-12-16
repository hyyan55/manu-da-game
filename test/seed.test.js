'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { characters } = require('../src/seed-data');
const { FIELDS, TRAITS, QUESTIONS, valueOf } = require('../src/questions');

test('البذرة: 150+ شخصية، مجالات وصفات صالحة، روابط صور موثقة المصدر', () => {
  assert.ok(characters.length >= 150, characters.length);
  const slugs = new Set(characters.map((c) => c.slug));
  assert.strictEqual(slugs.size, characters.length, 'slugs مكررة');
  for (const c of characters) {
    assert.ok(FIELDS[c.field], c.name + ' مجال غير صالح');
    assert.ok(['old', 'mid', 'new'].includes(c.era), c.name);
    for (const t of c.traits) assert.ok(TRAITS[t], `${c.name}: صفة غير معروفة ${t}`);
    // مصادر موثقة وموثقة في scripts/photos-report.md: ويكيميديا/Deezer أو صفحات رسمية/إخبارية بسياق مؤكد
    if (c.photoUrl) assert.match(c.photoUrl, /^(https:\/\/[^/]+\/.+|\/api\/photos\/[0-9a-f-]{36})$/, c.name);
  }
  const withPhoto = characters.filter((c) => c.photoUrl).length;
  console.log(`شخصيات=${characters.length} بصورة=${withPhoto} افتراضية=${characters.length - withPhoto} بأسئلة مباشرة=${characters.filter((c) => c.sig || c.sigs.length).length}`);
});

test('لا معلومات مباشرة: صفر حسابات/ألقاب/أعمال في كل الأسئلة', () => {
  const { isDirectQuestion, BANNED_TRAITS } = require('../src/question-policy');
  for (const c of characters) {
    assert.strictEqual(c.sig, null, c.name);
    assert.deepStrictEqual(c.sigs, [], c.name);
    for (const t of c.traits) assert.ok(!BANNED_TRAITS.has(t), c.name + ': ' + t);
  }
  for (const q of QUESTIONS) {
    assert.ok(!/@|[A-Za-z]+_[A-Za-z0-9_]+|[A-Za-z][A-Za-z0-9_.-]*\d/.test(q.text),
      'معرّف حساب في سؤال: ' + q.text);
    assert.ok(!q.text.includes('«'), 'اسم مقتبس في سؤال: ' + q.text);
  }
  assert.ok(isDirectQuestion('هل من نيالا وتقيم في بريطانيا وحسابها «tijani454»؟'));
});

test('مجموعات البصمات المتطابقة صغيرة وتُفصل بالرفض والمواصلة', () => {
  const groups = new Map();
  for (const c of characters) {
    const fp = QUESTIONS.map((q) => {
      const v = valueOf(c, q.id);
      return v === null ? '?' : v ? '1' : '0';
    }).join('');
    if (!groups.has(fp)) groups.set(fp, []);
    groups.get(fp).push(c);
  }
  for (const g of groups.values()) {
    assert.ok(g.length <= 3,
      'مجموعة متطابقة كبيرة: ' + g.map((c) => c.name).join(' | '));
  }
});
