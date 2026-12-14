'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const engine = require('../src/engine');
const { valueOf, characterSigs } = require('../src/questions');
const { validateExtract, heuristicExtract } = require('../src/learn');
const { FileStore } = require('../src/store');
const { characters } = require('../src/seed-data');

test('عدة أسئلة مميزة: المحرك يسأل الثاني إن لم يُعرف الأول ولا يكرر', () => {
  const target = { slug: 'هدف', name: 'هدف', field: 'singer', male: true, alive: true,
    era: 'new', region: 'central', traits: ['modern'],
    sig: 'هل لقب الشخصية «الأول»؟',
    sigs: ['هل من الأعمال المشهورة للشخصية «عمل»؟', 'هل وُلدت الشخصية في كسلا؟'] };
  const others = Array.from({ length: 8 }, (_, i) => ({
    slug: 'آخر' + i, name: 'آخر' + i, field: 'singer', male: true, alive: true,
    era: 'new', region: 'central', traits: ['modern'], sig: null, sigs: [],
  }));
  const all = [target, ...others];
  assert.strictEqual(characterSigs(target).length, 3);
  assert.strictEqual(valueOf(target, 'sig:هدف#2'), true);
  assert.strictEqual(valueOf(others[0], 'sig:هدف#2'), false);
  let state = { answers: [], confirmationFor: null, confirmationMatches: 0,
    pendingConfirmationFor: null, excludedSlugs: [] };
  const askedSigs = [];
  for (let i = 0; i < 40; i++) {
    const step = engine.nextStep(all, state);
    if (step.type !== 'question') break;
    if (step.question.id.startsWith('sig:')) askedSigs.push(step.question.id);
    state.pendingConfirmationFor = step.confirmation ? step.confirmationFor : null;
    // اللاعب لا يعرف الأسئلة المميزة، ويعرف الباقي
    const ans = step.question.id.startsWith('sig:') ? 'dont_know'
      : valueOf(target, step.question.id) ? 'yes' : 'no';
    state = engine.applyAnswer(all, state, step.question.id, ans);
  }
  assert.ok(askedSigs.length >= 2, 'سُئل أكثر من سؤال مميز: ' + askedSigs.join(','));
  assert.strictEqual(new Set(askedSigs).size, askedSigs.length, 'لا تكرار');
});

test('استخراج غني: حقائق منظمة وعدة أسئلة مميزة بصيغة صارمة', () => {
  const v = validateExtract({
    field: 'singer', male: true, alive: true, era: 'new', region: 'east',
    traits: ['modern', 'social', 'صفة_وهمية', 'hilal'],
    facts: { nickname: 'سولجا', city: 'الخرطوم', famousWorks: ['أغنية'],
      affiliation: 'فرقة', role: 'رابر', awards: [], distinctive: ['سمات'],
      evil: 'x', birthYear: 1995 },
    sigs: ['هل يمزج راب الشخصية الإيقاعات السودانية؟', 'قصير؟',
      'هل يمزج راب الشخصية الإيقاعات السودانية؟'],
    sig: 'هل لقب الشخصية «سولجا»؟',
  });
  assert.deepStrictEqual(v.traits, ['modern', 'social']); // الوهمية وhilal لغير مجاله تسقط
  assert.strictEqual(v.facts.nickname, 'سولجا');
  assert.strictEqual(v.facts.birthYear, 1995);
  assert.strictEqual(v.facts.evil, undefined);
  assert.strictEqual(v.sigs.length, 2);
  assert.strictEqual(v.sig, v.sigs[0]);

  const h = heuristicExtract('رابر سوداني يلقب بـسولجا، ولد في الخرطوم، اشتهر بأغنية «الليل» عبر السوشيال ميديا وحفلات الأعراس.');
  assert.strictEqual(h.facts.nickname, 'سولجا');
  assert.ok(h.facts.birthPlace.includes('الخرطوم'));
  assert.ok(h.traits.includes('born_khartoum'));
  assert.ok(h.traits.includes('wedding_singer'));
  assert.ok(h.sigs.length >= 1);
});

test('دمج بذرة آمن: تحديث لا يمسح اختيار صورة المشرف ولا حالة الشخصية', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'manu-')), 'db.json');
  const seed1 = [{ slug: 'أ', name: 'أ', field: 'singer', male: true, alive: true,
    era: 'new', region: 'central', traits: ['modern'], sig: 'س؟', sigs: [], facts: {},
    photoUrl: 'https://example.com/seed.jpg', status: 'approved', source: 'seed' }];
  const store = new FileStore(file);
  await store.init(seed1);
  await store.updateCharacter('أ', { photoUrl: 'https://example.com/chosen.jpg',
    photoSelected: true, photoCandidates: ['https://example.com/chosen.jpg'] });
  // بذرة أغنى بصورة مختلفة: المعلومات تتحدث والاختيار يبقى
  const seed2 = [{ ...seed1[0], traits: ['modern', 'social', 'award_winner'],
    sigs: ['هل وُلدت الشخصية في كسلا؟'], facts: { nickname: 'لقب' },
    photoUrl: 'https://example.com/new-seed.jpg' }];
  const store2 = new FileStore(file);
  await store2.init(seed2);
  const [c] = await store2.listCharacters('approved');
  assert.strictEqual(c.photoUrl, 'https://example.com/chosen.jpg');
  assert.strictEqual(c.photoSelected, true);
  assert.deepStrictEqual(c.traits, ['modern', 'social', 'award_winner']);
  assert.strictEqual(c.facts.nickname, 'لقب');
  assert.strictEqual(c.sigs.length, 1);
});

test('بذرة غنية: متوسط صفات وأسئلة مميزة أعلى من الأساس', () => {
  const avg = (a) => a.reduce((s, x) => s + x, 0) / a.length;
  const avgTraits = avg(characters.map((c) => c.traits.length));
  const avgSigs = avg(characters.map((c) => characterSigs(c).length));
  const withFacts = characters.filter((c) => Object.keys(c.facts || {}).length).length;
  console.log(`متوسط الصفات=${avgTraits.toFixed(2)} متوسط الأسئلة المميزة=${avgSigs.toFixed(2)} بحقائق=${withFacts}/${characters.length}`);
  assert.ok(avgTraits > 7.08, 'أغنى من أساس 7.08');
  assert.ok(avgSigs > 1, 'أكثر من سؤال مميز واحد في المتوسط');
  assert.ok(withFacts >= 60, 'حقائق موثقة لأغلب الشخصيات');
  for (const c of characters) {
    for (const q of characterSigs(c)) assert.ok(q.length <= 100, c.name + ': ' + q);
  }
});

test('الأدمن يعرض الحقائق والأسئلة مقروءة وبلا JSON', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'admin.html'), 'utf8');
  assert.ok(html.includes('facts-grid'));
  assert.ok(html.includes('أسئلة مميزة'));
  assert.ok(!html.includes('تعديل متقدم'));
});
