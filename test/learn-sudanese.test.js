'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { Wiki } = require('../src/wiki');
const { learnCharacter } = require('../src/learn');

// محاكاة ويكيبيديا/ويكيداتا: صفحات بعناوين ومستخلصات وجنسيات محددة
function fakeWiki(pages) {
  const fetchFn = async (url) => {
    const u = new URL(url);
    const q = u.searchParams;
    let data = {};
    if (q.get('list') === 'search') {
      const query = q.get('srsearch');
      data = { query: { search: pages
        .filter((p) => query.includes(p.match))
        .map((p) => ({ title: p.title })) } };
    } else if (q.get('titles')) {
      const p = pages.find((x) => x.title === q.get('titles'));
      data = { query: { pages: p ? { 1: {
        title: p.title, extract: p.extract,
        categories: (p.categories || []).map((title) => ({ title })),
        pageprops: { wikibase_item: p.qid },
      } } : { '-1': { missing: '' } } } };
    } else if (q.get('action') === 'wbgetentities') {
      const p = pages.find((x) => x.qid === q.get('ids'));
      data = { entities: { [q.get('ids')]: { claims: {
        P27: (p?.citizenship || []).map((id) => ({ mainsnak: { datavalue: { value: { id } } } })),
      } } } };
    }
    return { ok: true, status: 200, json: async () => data };
  };
  return new Wiki({}, fetchFn);
}

function stubStore() {
  const inserted = [];
  return {
    inserted,
    listCharacters: async () => [],
    findByNormalized: async () => null,
    insertCharacter: async (c) => { inserted.push(c); return c; },
  };
}
const noGemini = { available: false };

test('سولجا: الرابر السوداني أسامة أشرف، لا Soulja Boy الأمريكي', async () => {
  const wiki = fakeWiki([{
    match: 'سولجا', title: 'سولجا بوي', qid: 'Q1', citizenship: ['Q30'],
    extract: 'سولجا بوي هو مغني راب أمريكي ولد في شيكاغو بالولايات المتحدة.',
    categories: ['تصنيف:مغنو راب أمريكيون'],
  }]);
  const store = stubStore();
  const res = await learnCharacter({ store, wiki, gemini: noGemini }, 'سولجا');
  assert.strictEqual(res.status, 'pending_review');
  assert.ok(res.character.name.includes('أسامة أشرف'), res.character.name);
  assert.ok(!/بوي|Boy/.test(res.character.name), res.character.name);
  assert.strictEqual(res.character.field, 'singer');
  assert.ok(res.character.sources.some((u) => u.includes('alarabiya.net')));
});

test('أجنبي صرف لا يدخل الانتظار مهما تشابه الاسم', async () => {
  const wiki = fakeWiki([{
    match: 'مايكل', title: 'مايكل جاكسون', qid: 'Q2', citizenship: ['Q30'],
    extract: 'مايكل جاكسون مغني أمريكي ولد في إنديانا، زار السودان في جولة.',
    categories: ['تصنيف:مغنون أمريكيون'],
  }]);
  assert.strictEqual(await wiki.lookup('مايكل جاكسون'), null);
  const store = stubStore();
  const res = await learnCharacter({ store, wiki, gemini: noGemini }, 'مايكل جاكسون');
  assert.strictEqual(res.status, 'not_found');
  assert.strictEqual(store.inserted.length, 0);
});

test('عند تعدد المطابقات تُفضَّل النتيجة السودانية الموثقة', async () => {
  const wiki = fakeWiki([
    { match: 'أحمد الشريف', title: 'أحمد الشريف', qid: 'Q3', citizenship: ['Q79'],
      extract: 'أحمد الشريف ممثل مصري ولد في القاهرة.', categories: ['تصنيف:ممثلون مصريون'] },
    { match: 'أحمد الشريف', title: 'أحمد الشريف (مغنٍ سوداني)', qid: 'Q4', citizenship: ['Q1049'],
      extract: 'أحمد الشريف مغنٍ سوداني من أم درمان.', categories: ['تصنيف:مغنون سودانيون'] },
  ]);
  const found = await wiki.lookup('أحمد الشريف');
  assert.ok(found, 'وجد نتيجة');
  assert.strictEqual(found.sudanese, true);
  assert.ok(found.title.includes('سوداني'), found.title);
});
