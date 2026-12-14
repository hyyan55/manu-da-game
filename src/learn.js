'use strict';
// خط التعلم: اسم يكتبه اللاعب -> تطبيع ومنع تكرار -> بحث ويكيبيديا/ويكيداتا
// -> استخراج صفات (Gemini أو قواعد احتياطية) -> تحقق صارم -> حفظ pending للمراجعة.
const { FIELDS, TRAITS, deriveComboTraits } = require('./questions');
const { normalizeName } = require('./normalize');
const { slugify } = require('./seed-data');
const { cleanSources, collectPhotoCandidates, dedupeSources } = require('./sources');
const { normalizePhotoChoice } = require('./photo-choice');
const { genderizeText } = require('./gender');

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
    nickname: ['لقبه', 'لقبها', 'الشهير بـ', 'المعروف بـ', 'المعروفة بـ', 'يلقب', 'يُلقب'],
    social: ['السوشيال ميديا', 'سوشيال ميديا'], modern: ['رابر', 'راب'],
    // استخراج غني: كل صفة بكلمة كاملة في نص المصدر الموثق
    award_winner: ['جائزة', 'وسام'],
    university_graduate: ['جامعة الخرطوم', 'تخرج في جامعة', 'حصل على البكالوريوس', 'درجة الدكتوراه'],
    former_teacher: ['عمل مدرساً', 'عملت مدرسة'],
    lived_exile: ['المنفى', 'منفاه'],
    born_khartoum: ['ولد في الخرطوم', 'وُلد في الخرطوم', 'ولدت في الخرطوم'],
    born_omdurman: ['ولد في أم درمان', 'وُلد في أم درمان', 'ولدت في أم درمان'],
    born_wad_madani: ['ولد في ود مدني', 'وُلد في ود مدني', 'ولدت في ود مدني'],
    born_kassala: ['ولد في كسلا', 'وُلد في كسلا', 'ولدت في كسلا'],
    born_port_sudan: ['ولد في بورتسودان', 'وُلد في بورتسودان'],
    born_atbara: ['ولد في عطبرة', 'وُلد في عطبرة'],
    born_shendi: ['ولد في شندي', 'وُلد في شندي'],
    born_elobeid: ['ولد في الأبيض', 'وُلد في الأبيض'],
    born_nyala: ['ولد في نيالا', 'وُلد في نيالا'],
    born_dongola: ['ولد في دنقلا', 'وُلد في دنقلا'],
    prison: ['سجن', 'اعتقل', 'اعتُقل'],
    diaspora: ['هاجر', 'المهجر', 'اغترب'],
    theatre: ['المسرح', 'مسرحية'], radio: ['الإذاعة'], tv: ['التلفزيون', 'قناة'],
    union: ['النقابات', 'نقابة'], activist: ['ناشط', 'ناشطة'],
    women: ['حقوق المرأة', 'تعليم البنات'], human_rights: ['حقوق الإنسان'],
    historian: ['مؤرخ'], diplomat: ['سفير', 'دبلوماسي'],
    governor: ['والي', 'حاكم إقليم'], parliament: ['البرلمان'],
    party_leader: ['رئيس حزب', 'زعيم حزب', 'الأمين العام لحزب'],
    foreign_minister: ['وزير الخارجية', 'وزيرة الخارجية'],
    defence_minister: ['وزير الدفاع'],
    editor_in_chief: ['رئيس تحرير', 'رئيسة تحرير'],
    columnist: ['كاتب عمود'], presenter: ['مذيع', 'مذيعة', 'مقدم برامج'],
    director: ['مخرج', 'مخرجة'], playwright: ['كاتب مسرحي'],
    short_stories: ['قصص قصيرة', 'مجموعة قصصية'], diwan: ['ديوان'],
    literary_prize: ['جائزة أدبية', 'البوكر'], translated: ['تُرجمت', 'ترجمت أعمال'],
    dialect: ['بالعامية', 'شعر عامي'],
    wedding_singer: ['حفلات الأعراس', 'غناء الأعراس'],
    aghani_program: ['أغاني وأغاني'], heritage: ['أغاني تراثية', 'التراث الغنائي'],
    hakiba: ['أغاني الحقيبة'], daluka: ['الدلوكة'], tambour: ['الطنبور'],
    orchestra: ['فرقة موسيقية'], album: ['ألبوم'],
    love_songs: ['أغاني عاطفية'], madih_singer: ['المديح النبوي'],
    national_team: ['المنتخب الوطني', 'منتخب السودان'],
    afcon: ['كأس أمم أفريقيا', 'أمم أفريقيا'],
    league_title: ['الدوري الممتاز', 'الدوري السوداني'],
    continental_club: ['دوري أبطال أفريقيا', 'الكونفدرالية'],
    captain: ['كابتن', 'شارة القيادة'], abroad: ['احترف في'],
    striker: ['مهاجم', 'رأس حربة'], midfielder: ['لاعب وسط'],
    defender: ['مدافع', 'قلب دفاع'], goalkeeper: ['حارس مرمى'],
    sheikh: ['الشيخ'], madah: ['المدائح'], qadiriyya: ['القادرية'],
    khatmiyya: ['الختمية'], burhaniyya: ['البرهانية'],
    tomb_shrine: ['ضريح'], scholar: ['عالم دين', 'فقيه'],
    imam: ['إمام مسجد'], preacher: ['داعية'], salafi: ['السلفي', 'السلفية'],
    friday_preacher: ['خطب الجمعة', 'خطيب الجمعة'],
    ansar: ['طائفة الأنصار'], ansar_sunna: ['أنصار السنة'],
    islamist: ['الحركة الإسلامية', 'الجبهة الإسلامية'],
    leftist: ['الحزب الشيوعي'], communist_leader: ['الحزب الشيوعي'],
    umma_party: ['حزب الأمة'], ncp: ['المؤتمر الوطني'],
    coup: ['انقلاب'], sovereign_council: ['مجلس السيادة'],
    darfur_link: ['دارفور'], rebel: ['حركة مسلحة', 'حركة تحرير'],
    transitional_gov: ['الحكومة الانتقالية'], protest2019: ['ثورة ديسمبر'],
    un_role: ['الأمم المتحدة'], company_founder: ['أسس شركة', 'مؤسس شركة', 'أسس مجموعة'],
    industry: ['مصنع', 'الصناعة'], club_president: ['رئيس نادي'],
    executed: ['أُعدم', 'الإعدام'], olympic: ['الأولمبياد', 'الألعاب الأولمبية'],
    medal: ['ميدالية'], world_champion: ['بطل العالم', 'بطولة العالم'],
    african_games_gold: ['الألعاب الأفريقية'], national_record: ['رقم قياسي'],
    race800: ['800 متر'], race400: ['400 متر'], high_jump: ['الوثب العالي'],
    athletics: ['ألعاب القوى', 'عداء', 'عداءة'],
    radio_drama: ['الدراما الإذاعية'], tv_series: ['مسلسل تلفزيوني', 'دراما تلفزيونية'],
    correspondent: ['مراسل', 'مراسلة'],
    media_founder: ['أسس صحيفة', 'أسست صحيفة', 'أسس قناة'],
    writer: ['مؤلف', 'مؤلفات'], lyricist: ['شاعر غنائي'],
    english: ['بالإنجليزية', 'باللغة الإنجليزية'],
    vice_president: ['نائب رئيس', 'النائب الأول'],
    economist: ['اقتصادي'], pioneer: ['رائد', 'رائدة', 'من أوائل'],
    composer: ['ملحن', 'تلحين'],
  };
  for (const [trait, words] of Object.entries(map)) if (has(...words)) traits.push(trait);
  const dead = /\(\d{4}\s*[-–]\s*\d{4}\)|توفي|الراحل/.test(t);
  const female = has('هي', 'مغنية', 'ممثلة', 'شاعرة', 'صحفية', 'سياسية', 'عداءة', 'طبيبة');
  // حقائق منظمة من النص الموثق فقط
  const facts = {};
  const nick = t.match(/(?:يلقب|يُلقب|الشهير|المعروف|المعروفة)\s*بـ?\s*([^،.\n]{2,40})/);
  if (nick) facts.nickname = nick[1].trim().replace(/\s+/g, ' ');
  const birth = t.match(/(?:ولد|وُلد|ولدت)\s+في\s+([^،.\n]{2,40})/);
  if (birth) facts.birthPlace = birth[1].trim().replace(/\s+/g, ' ');
  const works = [...t.matchAll(/«([^»]{2,60})»/g)].map((m) => m[1].trim());
  if (works.length) facts.famousWorks = [...new Set(works)].slice(0, 5);
  const aff = t.match(/(?:نادي|حزب|الطريقة|فرقة)\s+([^،.\n]{2,40})/);
  if (aff) facts.affiliation = aff[0].trim().replace(/\s+/g, ' ');
  const sigs = [];
  for (const w of (facts.famousWorks || []).slice(0, 2)) {
    const q = `هل من الأعمال المشهورة للشخصية «${w}»؟`;
    if (q.length <= 90) sigs.push(q);
  }
  if (facts.nickname && facts.nickname.length <= 30)
    sigs.push(`هل لقب الشخصية «${facts.nickname}»؟`);
  return { field, male: !female, alive: !dead, era: 'new', region: 'unknown',
    traits, sig: sigs[0] || null, sigs, facts };
}

// تحقق صارم من مخرجات الاستخراج أياً كان مصدرها
function validateExtract(raw) {
  if (!raw || typeof raw !== 'object') return null;
  if (!FIELDS[raw.field]) return null;
  // صفة لا تصلح لمجال الشخصية تُحذف (عود لسياسي مثلاً) أياً كان مصدر الاستخراج
  const traits = Array.isArray(raw.traits)
    ? [...new Set(raw.traits.filter((t) => TRAITS[t] &&
        (!TRAITS[t][1] || TRAITS[t][1].includes(raw.field))))].slice(0, 28) : [];
  // عدة أسئلة مميزة صارمة: قصيرة، سؤال بنعم/لا، بلا تكرار
  const cleanSig = (q) => typeof q === 'string' && q.trim().length >= 8 &&
    q.trim().length <= 90 && q.includes('؟') ? q.trim() : null;
  const sigs = [...new Set([...(Array.isArray(raw.sigs) ? raw.sigs : []), raw.sig]
    .map(cleanSig).filter(Boolean)
    .map((q) => genderizeText(q, raw.male !== false)))].slice(0, 4);
  // حقائق منظمة بمفاتيح معروفة فقط وقيم مقصوصة
  const FACT_KEYS = ['nickname', 'birthPlace', 'city', 'affiliation', 'role',
    'famousWorks', 'awards', 'distinctive', 'occupation', 'notableWorks', 'teams',
    'party', 'positions', 'educatedAt', 'instrument', 'genre', 'employer',
    'memberOf', 'fieldOfWork', 'residence'];
  const facts = {};
  if (raw.facts && typeof raw.facts === 'object') {
    for (const k of FACT_KEYS) {
      const v = raw.facts[k];
      if (typeof v === 'string' && v.trim()) facts[k] = v.trim().slice(0, 120);
      else if (Array.isArray(v)) {
        const arr = [...new Set(v.filter((x) => typeof x === 'string' && x.trim())
          .map((x) => x.trim().slice(0, 120)))].slice(0, 6);
        if (arr.length) facts[k] = arr;
      }
    }
    for (const k of ['birthYear', 'deathYear'])
      if (Number.isInteger(raw.facts[k]) && raw.facts[k] > 1000 && raw.facts[k] < 2100)
        facts[k] = raw.facts[k];
  }
  const withCombo = [...new Set([...traits,
    ...deriveComboTraits({ field: raw.field, traits })])].slice(0, 32);
  return {
    field: raw.field,
    male: raw.male !== false,
    alive: raw.alive !== false,
    era: ERAS.includes(raw.era) ? raw.era : 'new',
    region: REGIONS.includes(raw.region) ? raw.region : 'unknown',
    traits: withCombo,
    sig: sigs[0] || null,
    sigs,
    facts,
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
  if (existing) {
    await store.recordCharacterEvent?.(existing.slug, 'searched').catch(() => {});
    return { status: 'already_known', character: existing };
  }

  const found = await wiki.lookup(name);
  // سودانيون فقط: أي نتيجة غير موثقة السودانية تُرفض ولا تدخل الانتظار أبداً
  if (!found || found.sudanese !== true || found.confidence < 0.6) {
    return { status: 'not_found', confidence: found?.confidence ?? 0 };
  }
  // الاسم الصحيح من عنوان الصفحة الموثقة، مع منع تكراره أيضاً
  const correctName = found.title;
  const existingByTitle = await findExisting(store, correctName);
  if (existingByTitle) {
    await store.recordCharacterEvent?.(existingByTitle.slug, 'searched').catch(() => {});
    return { status: 'already_known', character: existingByTitle };
  }

  // استخراج غني من ثلاث طبقات موثقة تندمج: Gemini + قواعد نصية + حقائق ويكيداتا
  const heuristic = validateExtract(heuristicExtract(found.extract));
  let extracted = null;
  if (gemini && gemini.available) {
    const raw = await gemini.extractCharacter(
      correctName, found.extract + '\n' + found.categories.join('، '),
      Object.keys(FIELDS), Object.keys(TRAITS));
    if (raw && raw.isSudaneseFamous === false) return { status: 'not_found', confidence: found.confidence };
    if (raw) extracted = validateExtract(raw);
  }
  if (!extracted) extracted = heuristic;
  else if (heuristic) {
    // صفات القواعد النصية تكمّل Gemini ولا تناقض مجاله (validateExtract يفلتر بالمجال)
    const extra = validateExtract({ ...heuristic, field: extracted.field });
    extracted.traits = [...new Set([...extracted.traits, ...(extra?.traits || [])])].slice(0, 28);
    extracted.sigs = [...new Set([...extracted.sigs, ...(extra?.sigs || [])])].slice(0, 4);
    extracted.facts = { ...(extra?.facts || {}), ...extracted.facts };
  }
  // حقائق ويكيداتا الموثقة وأسئلة مميزة مولدة منها
  extracted.facts = { ...extracted.facts, ...(found.facts || {}) };
  const factSigs = [];
  for (const w of (extracted.facts.notableWorks || []).slice(0, 2)) {
    const q = `هل من الأعمال المشهورة للشخصية «${w}»؟`;
    if (q.length <= 90) factSigs.push(q);
  }
  if (extracted.facts.birthPlace && /[\u0600-\u06FF]/.test(extracted.facts.birthPlace)) {
    const q = `هل وُلدت الشخصية في ${extracted.facts.birthPlace}؟`;
    if (q.length <= 90) factSigs.push(q);
  }
  extracted.sigs = [...new Set([...(found.sigs || []), ...extracted.sigs, ...factSigs])].slice(0, 4);
  extracted.sig = extracted.sigs[0] || extracted.sig;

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
    stats: { searches: 1, lastSearchedAt: new Date().toISOString() },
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

    // إغناء البطاقة الفقيرة معلوماتياً من بحث موثق: اتحاد فقط، لا حذف ولا تبديل اختيار
    let richPatch = {};
    const sparse = (character.traits || []).length < 8 ||
      !(character.sigs || []).length || !Object.keys(character.facts || {}).length;
    if (sparse && wiki) {
      const found = await wiki.lookup(alias || character.name).catch(() => null);
      if (found && found.sudanese === true) {
        const ext = validateExtract(heuristicExtract(found.extract));
        const traits = [...new Set([...(character.traits || []),
          ...((ext && ext.field === character.field) ? ext.traits : [])])].slice(0, 28);
        if (traits.length > (character.traits || []).length) richPatch.traits = traits;
        const facts = { ...(ext?.facts || {}), ...(found.facts || {}), ...(character.facts || {}) };
        if (JSON.stringify(facts) !== JSON.stringify(character.facts || {})) richPatch.facts = facts;
        const sigs = [...new Set([...(character.sigs || []), ...(found.sigs || []),
          ...(ext?.sigs || []), character.sig].filter(Boolean))].slice(0, 4);
        if (JSON.stringify(sigs) !== JSON.stringify(character.sigs || [])) {
          richPatch.sigs = sigs;
          if (!character.sig && sigs[0]) richPatch.sig = sigs[0];
        }
      }
    }

    // تنظيف ازدواج قديم عند التحديث: مختارة واحدة فقط هي المحفوظة فعلياً
    ({ photoUrl, photoCandidates } = normalizePhotoChoice({ photoUrl, photoCandidates }));
    const patch = { ...richPatch };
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
