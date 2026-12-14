'use strict';
// خط التعلم: اسم يكتبه اللاعب -> تطبيع ومنع تكرار -> بحث ويكيبيديا/ويكيداتا
// -> استخراج صفات (Gemini أو قواعد احتياطية) -> تحقق صارم -> حفظ pending للمراجعة.
const { FIELDS, TRAITS } = require('./questions');
const { normalizeName } = require('./normalize');
const { slugify } = require('./seed-data');

const ERAS = ['old', 'mid', 'new'];
const REGIONS = ['north', 'central', 'east', 'west', 'south', 'unknown'];

// استخراج احتياطي بقواعد كلمات مفتاحية عند غياب Gemini
function heuristicExtract(text) {
  const t = String(text || '');
  const has = (...words) => words.some((w) => t.includes(w));
  let field = 'society';
  if (has('مغن', 'مطرب', 'فنان غناء', 'singer')) field = 'singer';
  else if (has('لاعب كرة', 'footballer')) field = 'football';
  else if (has('شاعر', 'روائي', 'كاتب', 'poet', 'novelist')) field = 'writer';
  else if (has('رئيس', 'وزير', 'سياسي', 'politician')) field = 'politics';
  else if (has('ممثل', 'كوميدي', 'actor')) field = 'acting';
  else if (has('صحفي', 'إعلامي', 'journalist')) field = 'media';
  else if (has('صوفي', 'شيخ', 'داعية')) field = 'religion';
  else if (has('عداء', 'ألعاب القوى', 'athlete')) field = 'sport';
  const traits = [];
  const map = {
    oud: ['عود'], hilal: ['الهلال'], merrikh: ['المريخ'], poet: ['شاعر'],
    novelist: ['رواية', 'روائي'], president: ['رئيس الجمهورية', 'رئيس الدولة'],
    pm: ['رئيس الوزراء'], minister: ['وزير'], military: ['عسكري', 'الجيش'],
    comedian: ['كوميدي'], journalist: ['صحفي'], sufi: ['صوفي'],
    doctor: ['طبيب'], businessman: ['رجل أعمال'], professor: ['أستاذ جامعي', 'بروفيسور'],
    nickname: ['لقب', 'الشهير ب', 'المعروف ب'],
  };
  for (const [trait, words] of Object.entries(map)) if (has(...words)) traits.push(trait);
  const dead = /\(\d{4}\s*[-–]\s*\d{4}\)|توفي|الراحل/.test(t);
  const female = has('هي ', 'مغنية', 'ممثلة', 'شاعرة', 'صحفية', 'سياسية', 'عداءة', 'طبيبة');
  return { field, male: !female, alive: !dead, era: 'new', region: 'unknown', traits, sig: null };
}

// تحقق صارم من مخرجات الاستخراج أياً كان مصدرها
function validateExtract(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (!FIELDS[raw.field]) return null;
  const traits = Array.isArray(raw.traits)
    ? [...new Set(raw.traits.filter((t) => TRAITS[t]))].slice(0, 20) : [];
  return {
    field: raw.field,
    male: raw.male !== false,
    alive: raw.alive !== false,
    era: ERAS.includes(raw.era) ? raw.era : 'new',
    region: REGIONS.includes(raw.region) ? raw.region : 'unknown',
    traits,
    sig: typeof raw.sig === 'string' && raw.sig.length >= 8 && raw.sig.length <= 140 ? raw.sig : null,
  };
}

async function learnCharacter({ store, wiki, gemini }, rawName) {
  const name = String(rawName || '').trim().replace(/\s+/g, ' ');
  if (name.length < 3 || name.length > 80 || !/^[\p{L}\u064B-\u0652\s.'-]+$/u.test(name)) {
    return { status: 'invalid_name' };
  }
  const norm = normalizeName(name);
  const existing = await store.findByNormalized(norm);
  if (existing) return { status: 'already_known', character: existing };

  const found = await wiki.lookup(name);
  if (!found || found.confidence < 0.6) {
    return { status: 'not_found', confidence: found?.confidence ?? 0 };
  }
  // الاسم الصحيح من عنوان الصفحة الموثقة، مع منع تكراره أيضاً
  const correctName = found.title;
  const existingByTitle = await store.findByNormalized(normalizeName(correctName));
  if (existingByTitle) return { status: 'already_known', character: existingByTitle };

  let extracted = null;
  if (gemini && gemini.available) {
    const raw = await gemini.extractCharacter(
      correctName, found.extract + '\n' + found.categories.join('، '),
      Object.keys(FIELDS), Object.keys(TRAITS));
    if (raw && raw.isSudaneseFamous !== false) extracted = validateExtract(raw);
  }
  if (!extracted) extracted = validateExtract(heuristicExtract(found.extract));

  const character = await store.insertCharacter({
    slug: slugify(correctName) + '-' + Date.now().toString(36),
    name: correctName,
    ...extracted,
    photoUrl: found.photoUrl || null,
    status: 'pending', // لا تدخل اللعب إلا بعد اعتماد المشرف
    source: 'learned',
    sources: [found.url],
    confidence: found.confidence,
    summary: found.extract.slice(0, 500),
  });
  return { status: 'pending_review', character };
}

module.exports = { learnCharacter, heuristicExtract, validateExtract };
