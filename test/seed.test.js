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
  console.log(`شخصيات=${characters.length} بصورة=${withPhoto} افتراضية=${characters.length - withPhoto} بسؤال مميز=${characters.filter((c) => c.sig).length}`);
});

test('كل مجموعة بصمات متطابقة يمكن فصلها بسؤال مميز', () => {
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
    if (g.length > 1) {
      const withoutSig = g.filter((c) => !c.sig);
      assert.ok(withoutSig.length <= 1,
        'مجموعة لا يمكن فصلها: ' + g.map((c) => c.name).join(' | '));
    }
  }
});
