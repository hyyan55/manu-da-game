'use strict';
// خط التعلم: اسم يكتبه اللاعب -> تطبيع ومنع تكرار -> بحث ويكيبيديا/ويكيداتا
// -> استخراج صفات (Gemini أو قواعد احتياطية) -> تحقق صارم -> حفظ pending للمراجعة.
const { FIELDS, TRAITS } = require('./questions');
const { normalizeName } = require('./normalize');
const { slugify } = require('./seed-data');
const { cleanSources, collectPhotoCandidates, dedupeSources } = require('./sources');

const ERAS = ['old', 'mid', 'new'];
const REGIONS = ['north', 'central', 'east', 'west', 'south', 'unknown'];

// مطابقة كلمات كاملة لا أجزاء كلمات: «يعود» ليست «عود» (سبب صفة oud لحميدتي)
function hasWord(t, ...words) {
  const tokens = String(t).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return words.some((w) => {
    const parts = w.split(' ');
    if (parts.length === 1) return tokens.some((tok) => tok === w || tok === 'ال' + w || tok === 'و' + w || tok === 'وال' + w);
    return String(t).includes(w);
  });
}

// استخراج احتياطي بقواعد كلمات مفتاحية عند غياب Gemini
function heuristicExtract(text) {
  const t = String(text || '');
  const has = (...words) => hasWord(t, ...words);
  let field = 'society';
  if (has('مغني', 'مغنية', 'مطرب', 'رابر', 'راب', 'singer', 'rapper')) field = 'singer';
  else if (has('لاعب كرة', 'footballer')) field = 'football';
  else if (has('شاعر', 'روائي', 'كاتب', 'poet', 'novelist')) field = 'writer';
  else if (has('رئيس', 'وزير', 'سياسي', 'قائد قوات', 'الدعم السريع', 'politician')) field = 'politics';
  else if (has('ممثل', 'كوميدي', 'actor')) field = 'acting';
  else if (has('صحفي', 'إعلامي', 'journalist')) field = 'media';
  else if (has('صوفي', 'شيخ', 'داعية')) field = 'religion';
  else if (has('عداء', 'ألعاب القوى', 'athlete')) field = 'sport';
  const traits = [];
  const map = {
    oud: ['عود'], hilal: ['هلال'], merrikh: ['مريخ'], poet: ['شاعر'],
    novelist: ['رواية', 'روائي'], president: ['رئيس الجمهورية', 'رئيس الدولة'],
    pm: ['رئيس الوزراء'], minister: ['وزير'], military: ['عسكري', 'جيش'],
    rsf: ['الدعم السريع'],
    comedian: ['كوميدي'], journalist: ['صحفي'], sufi: ['صوفي'],
    doctor: ['طبيب'], businessman: ['رجل أعمال'], professor: ['أستاذ جامعي', 'بروفيسور'],
    nickname: ['لقبه', 'لقبها', 'الشهير بـ', 'المعروف بـ', 'المعروفة بـ'],
    social: ['السوشيال ميديا', 'سوشيال ميديا'], modern: ['رابر', 'راب'],
  };
  for (const [trait, words] of Object.entries(map)) if (has(...words)) traits.push(trait);
  const dead = /\(\d{4}\s*[-–]\s*\d{4}\)|توفي|الراحل/.test(t);
  const female = has('هي', 'مغنية', 'ممثلة', 'شاعرة', 'صحفية', 'سياسية', 'عداءة', 'طبيبة');
  return { field, male: !female, alive: !dead, era: 'new', region: 'unknown', traits, sig: null };
}

// تحقق صارم من مخرجات الاستخراج أياً كان مصدرها
function validateExtract(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (!FIELDS[raw.field]) return null;
  // صفة لا تصلح لمجال الشخصية تُحذف (عود لسياسي مثلاً) أياً كان مصدر الاستخراج
  const traits = Array.isArray(raw.traits)
    ? [...new Set(raw.traits.filter((t) => TRAITS[t] &&
        (!TRAITS[t][1] || TRAITS[t][1].includes(raw.field))))].slice(0, 20) : [];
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

// أسماء بديلة لشخصية موجودة: الاسم الكامل، الاسم بلا لقب أخير، واللقب المقتبس في سؤالها المميز
function nameVariants(character) {
  const variants = new Set();
  const full = normalizeName(character.name);
  variants.add(full);
  const tokens = full.split(' ');
  if (tokens.length >= 3) variants.add(tokens.slice(0, -1).join(' '));
  const quoted = String(character.sig || '').match(/«([^»]+)»/g) || [];
  for (const q of quoted) {
    const alias = normalizeName(q.slice(1, -1));
    if (alias && alias.split(' ').length <= 3) variants.add(alias);
  }
  return variants;
}

// مطابقة اسم مكتوب مع شخصية موجودة (بذرة أو معتمدة أو pending):
// تطابق كامل، أو لقب، أو كلمات الاسم المكتوب جزء من الاسم الكامل (محمد حمدان دقلو ⊂ …حميدتي)
async function findExisting(store, name) {
  const norm = normalizeName(name);
  if (!norm) return null;
  let all = null;
  try { all = await store.listCharacters(); } catch { all = null; }
  if (!all || !all.length) return store.findByNormalized(norm);
  const written = norm.split(' ');
  for (const c of all) {
    if (c.status === 'rejected') continue;
    if (nameVariants(c).has(norm)) return c;
    const full = normalizeName(c.name).split(' ');
    if (written.length >= 2 && written.every((w) => full.includes(w))) return c;
    if (full.length >= 2 && full.every((w) => written.includes(w))) return c;
  }
  return null;
}

async function learnCharacter({ store, wiki, gemini }, rawName) {
  const name = String(rawName || '').trim().replace(/\s+/g, ' ');
  if (name.length < 3 || name.length > 80 || !/^[\p{L}\u064B-\u0652\s.'-]+$/u.test(name)) {
    return { status: 'invalid_name' };
  }
  const existing = await findExisting(store, name);
  if (existing) return { status: 'already_known', character: existing };

  const found = await wiki.lookup(name);
  // سودانيون فقط: أي نتيجة غير موثقة السودانية تُرفض ولا تدخل الانتظار أبداً
  if (!found || found.sudanese !== true || found.confidence < 0.6) {
    return { status: 'not_found', confidence: found?.confidence ?? 0 };
  }
  // الاسم الصحيح من عنوان الصفحة الموثقة، مع منع تكراره أيضاً
  const correctName = found.title;
  const existingByTitle = await findExisting(store, correctName);
  if (existingByTitle) return { status: 'already_known', character: existingByTitle };

  let extracted = null;
  if (gemini && gemini.available) {
    const raw = await gemini.extractCharacter(
      correctName, found.extract + '\n' + found.categories.join('، '),
      Object.keys(FIELDS), Object.keys(TRAITS));
    if (raw && raw.isSudaneseFamous === false) return { status: 'not_found', confidence: found.confidence };
    if (raw) extracted = validateExtract(raw);
  }
  if (!extracted) extracted = validateExtract(heuristicExtract(found.extract));

  const character = await store.insertCharacter({
    slug: slugify(correctName) + '-' + Date.now().toString(36),
    name: correctName,
    ...extracted,
    photoUrl: found.photoUrl || null,
    photoCandidates: found.photoCandidates || [],
    status: 'pending', // لا تدخل اللعب إلا بعد اعتماد المشرف
    source: 'learned',
    sources: found.sources && found.sources.length ? found.sources : [found.url],
    confidence: found.confidence,
    summary: found.extract.slice(0, 500),
  });
  return { status: 'pending_review', character };
}

// تحديث شخصية منتظرة عند فتح الأدمن: حذف المصادر الميتة/المكررة،
// وجلب صورة حقيقية من مصادرها (أو من بيانات لقب موثق) إن كانت بلا صورة.
// أي فشل يترك البطاقة كما هي ولا يكسر القائمة.
async function refreshPendingCharacter({ store, wiki }, character) {
  try {
    const fetchFn = (wiki && wiki.fetch) || fetch;
    let sources = await cleanSources(fetchFn, character.sources || []);
    const alias = String(character.name || '').match(/«([^»]+)»/)?.[1];
    let knownPhoto = null, knownCandidates = [];
    // لقب مقتبس في الاسم (أسامة أشرف «سولجا») قد له بيانات موثقة أحدث
    if (alias && wiki) {
      const known = await wiki.lookup(alias).catch(() => null);
      if (known && normalizeName(known.title) === normalizeName(character.name)) {
        knownPhoto = known.photoUrl || null;
        knownCandidates = known.photoCandidates || [];
        sources = await cleanSources(fetchFn, dedupeSources([...sources, ...(known.sources || [])]));
      }
    }
    // عدة صور مرشحة موثقة يختار المشرف منها؛ الموجودة تُفحص أيضاً
    // فالشعار/النائبة شبه البيضاء تسقط من القائمة لا تبقى
    const hints = [character.name, alias, alias === 'سولجا' ? 'Soulja' : null,
      ...String(character.name || '').split(/[\s«»]+/)].filter((h) => h && h.length >= 3);
    const collected = await collectPhotoCandidates(fetchFn, {
      primary: [character.photoUrl, ...(character.photoCandidates || []), knownPhoto, ...knownCandidates],
      sources, hints,
    });
    // اختيار المشرف الصريح ثابت: «لا تتغير بعد الاختيار الا عندما انا اريد»
    // التحديث لا يبدّل الصورة المختارة ولا يعيد ترتيب مرشحاتها ولا يستبدلها
    // حتى لو ظهرت مرشحات جديدة أو سقطت المختارة من فحص اليوم — الجديدة تُلحق آخراً فقط
    const adminChose = !!(character.photoSelected && character.photoUrl);
    let photoCandidates, photoUrl;
    if (adminChose) {
      const existing = [...(character.photoCandidates || [])];
      if (!existing.includes(character.photoUrl)) existing.unshift(character.photoUrl);
      photoCandidates = [...existing];
      for (const u of collected)
        if (!photoCandidates.includes(u) && photoCandidates.length < 8) photoCandidates.push(u);
      photoUrl = character.photoUrl;
    } else {
      photoCandidates = collected;
      // اختيار سابق غير صريح يبقى إن كان ما زال صالحاً، وإلا أول مرشحة
      photoUrl = photoCandidates.includes(character.photoUrl)
        ? character.photoUrl : (photoCandidates[0] || null);
    }

    const patch = {};
    if (photoUrl !== (character.photoUrl || null)) patch.photoUrl = photoUrl;
    if (JSON.stringify(photoCandidates) !== JSON.stringify(character.photoCandidates || []))
      patch.photoCandidates = photoCandidates;
    if (JSON.stringify(sources) !== JSON.stringify(character.sources || [])) patch.sources = sources;
    if (!Object.keys(patch).length) return character;
    return (await store.updateCharacter(character.slug, patch)) || { ...character, ...patch };
  } catch { return character; }
}

module.exports = { learnCharacter, heuristicExtract, validateExtract, findExisting, nameVariants,
  refreshPendingCharacter };
