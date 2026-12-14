'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { genderizeText } = require('../src/gender');
const { characters } = require('../src/seed-data');
const { TRAITS } = require('../src/questions');
const { TRAIT_LABELS } = require('../src/trait-labels');
const engine = require('../src/engine');

const stripQuoted = (s) => s.replace(/«[^»]*»|"[^"]*"/g, '')
  .replace(/حزب سياسي|بطولة عالم|عُرف شعر|ارتبطت أعمال|وسيلة إعلامية/g, '');
// صيغ مؤنثة تخص الشخصية لا يجوز ظهورها لرجل، والعكس لامرأة
const FEM = ['اشتهرت', 'وُلدت', 'غنّت', 'لُقّبت', 'سُجنت', 'عاشت', 'تولّت', 'كتبت',
  'أسست', 'شاركت', 'نالت', 'تخصصت', 'قادت', 'لعبت', 'حملت', 'احترفت', 'عملت',
  'دخلت', 'عُرفت', 'أدارت', 'اعتزلت', 'أصدرت', 'ترأست', 'قدّمت', 'بدأت', 'برزت',
  'شغلت', 'درست', 'توفيت', 'وصلت', 'حكمت', 'فازت', 'كانت', 'مثّلت', 'ارتبطت',
  'مغنية', 'كاتبة', 'شاعرة', 'ممثلة', 'طبيبة', 'صحفية', 'سياسية', 'عدّاءة',
  'رائدة', 'باحثة', 'يسارية', 'إعلامية', 'روائية', 'وزيرة', 'مؤرخة', 'مهاجمة',
  'لاعبة', 'مدافعة', 'قائدة', 'خبيرة', 'صانعة', 'مراسلة', 'أستاذة', 'عالمة',
  'فنانة', 'ملحنة', 'مخرجة', 'مذيعة', 'ناشطة', 'تغنّي', 'تنتمي', 'تلحّن',
  'تكتب', 'تعمل', 'تظهر', 'تشغل', 'تحمل', 'تقيم', 'تعزف', 'تقدّم', 'تمزج',
  'تجمع', 'تلعب', 'تُلقّب', 'كوميدية السوشيال', 'الشخصية كوميدية', 'الشخصية صوفية'];
const MASC = ['اشتهر', 'وُلد', 'غنّى', 'لُقّب', 'سُجن', 'عاش', 'تولّى', 'كتب',
  'أسس', 'شارك', 'نال', 'تخصص', 'قاد', 'لعب', 'حمل', 'احترف', 'عمل', 'دخل',
  'عُرف', 'أدار', 'اعتزل', 'أصدر', 'ترأس', 'قدّم', 'بدأ', 'برز', 'شغل',
  'درس', 'توفي', 'وصل', 'حكم', 'فاز', 'كان', 'مثّل', 'ارتبط', 'مغنٍ',
  'كاتب', 'شاعر', 'ممثل', 'طبيب', 'صحفي', 'سياسي', 'عدّاء', 'رائد', 'باحث',
  'يساري', 'إعلامي', 'روائي', 'وزير', 'مؤرخ', 'مهاجم', 'لاعب', 'مدافع',
  'قائد', 'خبير', 'صانع', 'مراسل', 'أستاذ', 'عالم', 'فنان', 'ملحن', 'مخرج',
  'مذيع', 'ناشط', 'يغنّي', 'ينتمي', 'يلحّن', 'يكتب', 'يعمل', 'يظهر', 'يشغل',
  'يحمل', 'يقيم', 'يعزف', 'يقدّم', 'يمزج', 'يجمع', 'يلعب', 'يُلقّب'];
const wordIn = (text, word) =>
  new RegExp(`(?<![\\u0621-\\u064A\\u064B-\\u0652\\u0670])و?${word}(?![\\u0621-\\u064A\\u064B-\\u0652\\u0670])`).test(text);

test('محمد يونس إدريس: سؤال مميز مذكر لا مؤنث', () => {
  const c = characters.find((x) => x.name === 'محمد يونس إدريس');
  assert.ok(c && c.male);
  assert.strictEqual(genderizeText(c.sig, c.male),
    'هل تخصص في الوثب العالي ونال ذهبية الألعاب الأفريقية 2011؟');
  for (const t of c.traits) {
    const label = genderizeText(TRAIT_LABELS[t], true);
    for (const w of FEM) assert.ok(!wordIn(stripQuoted(label), w), `${t}: ${label}`);
  }
});

test('كل الأسئلة المميزة: لا مؤنث لرجل ولا مذكر لامرأة', () => {
  for (const c of characters) {
    for (const sig of c.sigs || []) {
      const shown = stripQuoted(genderizeText(sig, c.male));
      const bad = (c.male ? FEM : MASC).filter((w) => wordIn(shown, w));
      assert.deepStrictEqual(bad, [], `${c.name}: ${shown} ← ${bad}`);
    }
  }
});

test('قوالب أسئلة الصفات وعناوين الأدمن بصيغتين سليمتين', () => {
  for (const [trait, [text]] of Object.entries(TRAITS)) {
    const m = stripQuoted(genderizeText(text, true));
    const f = stripQuoted(genderizeText(text, false));
    assert.deepStrictEqual(FEM.filter((w) => wordIn(m, w)), [], `مذكر ${trait}: ${m}`);
    // «ممثلة» صفة نسائية بذاتها و«داعية/خليفة» مشتركة
    if (trait !== 'actress')
      assert.deepStrictEqual(MASC.filter((w) => wordIn(f, w)), [], `مؤنث ${trait}: ${f}`);
  }
  for (const [trait, label] of Object.entries(TRAIT_LABELS)) {
    const m = stripQuoted(genderizeText(label, true));
    const f = stripQuoted(genderizeText(label, false));
    assert.deepStrictEqual(FEM.filter((w) => wordIn(m, w)), [], `عنوان مذكر ${trait}: ${m}`);
    if (trait !== 'actress')
      assert.deepStrictEqual(MASC.filter((w) => wordIn(f, w)), [], `عنوان مؤنث ${trait}: ${f}`);
  }
});

test('المحرك يعرض السؤال المميز بصيغة جنس صاحبه', () => {
  const target = characters.find((c) => c.name === 'محمد يونس إدريس');
  let state = { answers: [], confirmationFor: null, confirmationMatches: 0 };
  const texts = [];
  for (let i = 0; i < 35; i++) {
    const step = engine.nextStep(characters, state);
    if (step.type !== 'question') break;
    texts.push(step.question.text);
    state.pendingConfirmationFor = step.confirmation ? step.confirmationFor : null;
    const { valueOf } = require('../src/questions');
    const v = valueOf(target, step.question.id);
    state = engine.applyAnswer(characters, state, step.question.id,
      v === null ? 'dont_know' : v ? 'yes' : 'no');
  }
  for (const t of texts)
    assert.deepStrictEqual(FEM.filter((w) => wordIn(stripQuoted(t), w)), [], t);
});

test('المقتبس لا يُمس وصيغة الجنس المجهول تبقى كما هي', () => {
  assert.strictEqual(genderizeText('هل غنّت الشخصية «حلاة زوزو»؟', true),
    'هل غنّى «حلاة زوزو»؟');
  assert.strictEqual(genderizeText('هل تخصصت الشخصية في الوثب العالي؟', null),
    'هل تخصصت الشخصية في الوثب العالي؟');
});
