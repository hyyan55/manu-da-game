// إغناء بذرة الشخصيات بحقائق موثقة من ويكيبيديا/ويكيداتا — بلا اختراع:
// كل حقيقة من صفحة موثقة السودانية ومطابقة للاسم، أو اشتقاق موثق من نصها.
// الناتج src/enrichment.json يدمجه seed-data.js في الشخصيات.
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { characters } = require('../src/seed-data.js');
const { normalizeName } = require('../src/normalize.js');
const { sudaneseEvidence } = require('../src/wiki.js');
const { TRAITS } = require('../src/questions.js');

const UA = { headers: { 'user-agent': 'ManuDaGame/1.0 (seed enrichment)' } };
async function api(base, params) {
  const url = `${base}/w/api.php?` + new URLSearchParams({ format: 'json', ...params });
  // إعادة محاولة بتراجع عند حد المعدل: الحظر المؤقت لا يعني غياب الصفحة
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(url, { ...UA, signal: AbortSignal.timeout(30000) });
    if (res.ok) return res.json();
    if (res.status !== 429 && res.status !== 503) throw new Error(base + ' ' + res.status);
    await sleep(2000 * (attempt + 1) ** 2);
  }
  throw new Error(base + ' rate-limited');
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function titleScore(name, title) {
  const n = normalizeName(name), t = normalizeName(title);
  if (!n || !t) return 0;
  if (n === t) return 1;
  // الاسم بلا لقب أخير (هيثم مصطفى، محمد حمدان دقلو)
  const nt = n.split(' ');
  if (nt.length >= 3 && nt.slice(0, -1).join(' ') === t) return 0.95;
  if (t.includes(n) || n.includes(t)) return 0.9;
  const words = nt.filter((w) => w.length > 2);
  const tt = new Set(t.split(' '));
  return words.length ? words.filter((w) => tt.has(w)).length / words.length : 0;
}

async function fetchPage(base, title, score) {
  const p = await api(base, {
    action: 'query', titles: title, redirects: '1',
    prop: 'extracts|categories|pageprops', explaintext: '1', exlimit: 'max',
    cllimit: '50', ppprop: 'wikibase_item',
  });
  const page = Object.values(p.query?.pages || {})[0];
  if (!page || page.missing) return null;
  return {
    title: page.title, extract: (page.extract || '').slice(0, 9000),
    categories: (page.categories || []).map((c) => c.title),
    qid: page.pageprops?.wikibase_item || null,
    url: `${base}/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}`,
    score,
  };
}

// جلب جماعي للعناوين الدقيقة: 30 عنواناً في طلب واحد بدل طلب لكل شخصية
const exactPages = new Map();
async function prefetchExact(names) {
  for (let i = 0; i < names.length; i += 30) {
    const batch = names.slice(i, i + 30);
    try {
      // extracts تُسلّم صفحة واحدة في كل رد: تابع excontinue وادمج
      const merged = new Map(); let redirects = new Map(); let cont = {};
      for (let guard = 0; guard < 40; guard++) {
        const p = await api('https://ar.wikipedia.org', {
          action: 'query', titles: batch.join('|'), redirects: '1',
          prop: 'extracts|categories|pageprops', explaintext: '1', exlimit: 'max',
          cllimit: '50', ppprop: 'wikibase_item', ...cont,
        });
        redirects = new Map((p.query?.redirects || []).map((r) => [r.from, r.to]));
        for (const pg of Object.values(p.query?.pages || {})) {
          const cur = merged.get(pg.title) || {};
          merged.set(pg.title, { ...cur, ...pg,
            extract: pg.extract || cur.extract || '',
            categories: (pg.categories && pg.categories.length) ? pg.categories : (cur.categories || []),
            pageprops: pg.pageprops || cur.pageprops });
        }
        if (!p.continue) break;
        cont = p.continue;
        await sleep(300);
      }
      const byTitle = merged;
      for (const name of batch) {
        const pg = byTitle.get(redirects.get(name) || name);
        if (!pg || pg.missing || !(pg.extract || '').trim()) continue;
        exactPages.set(name, {
          title: pg.title, extract: (pg.extract || '').slice(0, 9000),
          categories: (pg.categories || []).map((c) => c.title),
          qid: pg.pageprops?.wikibase_item || null,
          url: 'https://ar.wikipedia.org/wiki/' + encodeURIComponent(pg.title.replace(/ /g, '_')),
          score: titleScore(name, pg.title),
        });
      }
    } catch (e) { console.log('prefetch batch failed', e.message); }
    await sleep(500);
  }
  console.log('exact pages prefetched:', exactPages.size);
}

async function findPage(c) {
  const plans = [
    ['https://ar.wikipedia.org', c.name],
    ['https://ar.wikipedia.org', c.name + ' سوداني'],
    ['https://en.wikipedia.org', c.name],
  ];
  const seen = new Map();
  // العنوان الدقيق المجلوب جماعياً أولاً
  const exact = exactPages.get(c.name);
  if (exact && exact.score >= 0.9) seen.set(exact.url, exact);
  // صفحة دقيقة موجودة: هي الشخص أو سميّه، والبحث الإضافي لن يغيّر الحكم
  for (const [base, q] of exact ? [] : plans) {
    try {
      const s = await api(base, { action: 'query', list: 'search', srsearch: q, srlimit: '5' });
      for (const h of s.query?.search || []) {
        const score = titleScore(c.name, h.title);
        if (score < 0.85 || /^(قائمة|تصنيف|بوابة)/.test(h.title)) continue;
        const key = base + '|' + h.title;
        if (!seen.has(key)) seen.set(key, { base, title: h.title, score });
      }
    } catch {}
    await sleep(250);
  }
  const cands = [...seen.values()].sort((a, b) => (b.score || 0) - (a.score || 0)).slice(0, 4);
  for (const cand of cands) {
    let page = cand.extract ? cand : null;
    if (!page) { try { page = await fetchPage(cand.base, cand.title, cand.score); } catch {} }
    if (!page || !page.extract) continue;
    const claims = page.qid ? { [page.qid]: claimsCache.get(page.qid) || (await wikidataClaims([page.qid]))[page.qid] } : {};
    const citizenship = claimIds(claims[page.qid], 'P27');
    let evidence = sudaneseEvidence(page, citizenship.length ? citizenship : null);
    // شخصيات تاريخية جنسيتها الموثقة دولة سودانية قديمة (مهدية/إنجليزي مصري):
    // عنوان مطابق تماماً + تصنيف سوداني صريح دليل كافٍ لشخصية بذرة معروفة أصلاً
    if (!evidence && page.score >= 0.95 &&
        /السودان|سوداني|الخرطوم|أم درمان/.test((page.categories || []).join(' ')))
      evidence = 'category-exact';
    if (!evidence) continue; // غير موثق السودانية أو أجنبي: لا حقائق منه
    page.claims = claims[page.qid] || {};
    page.evidence = evidence;
    return page;
  }
  return null;
}

const claimsCache = new Map();
const labelsCache = {};
async function prefetchWikidata() {
  const qids = [...new Set([...exactPages.values()].map((p) => p.qid).filter(Boolean))];
  const all = await wikidataClaims(qids);
  for (const [qid, claims] of Object.entries(all)) claimsCache.set(qid, claims);
  const refs = [];
  for (const claims of Object.values(all))
    for (const prop of Object.values(FACT_PROPS)) refs.push(...claimIds(claims, prop));
  Object.assign(labelsCache, await labels(refs));
  console.log('wikidata prefetched:', claimsCache.size, 'entities,', Object.keys(labelsCache).length, 'labels');
}

async function wikidataClaims(qids) {
  const out = {};
  for (let i = 0; i < qids.length; i += 40) {
    const batch = qids.slice(i, i + 40);
    try {
      const d = await api('https://www.wikidata.org', {
        action: 'wbgetentities', ids: batch.join('|'), props: 'claims',
      });
      for (const [qid, ent] of Object.entries(d.entities || {})) out[qid] = ent.claims || {};
    } catch {}
    await sleep(80);
  }
  return out;
}
function claimIds(claims, prop) {
  return ((claims || {})[prop] || []).map((c) => c.mainsnak?.datavalue?.value?.id).filter(Boolean);
}
function claimTime(claims, prop) {
  const v = (claims || {})[prop]?.[0]?.mainsnak?.datavalue?.value?.time;
  const m = v && String(v).match(/([+-]\d{4})/);
  return m ? Math.abs(parseInt(m[1], 10)) : null;
}
async function labels(qids) {
  const out = {};
  const uniq = [...new Set(qids)].filter(Boolean);
  for (let i = 0; i < uniq.length; i += 40) {
    const batch = uniq.slice(i, i + 40);
    try {
      const d = await api('https://www.wikidata.org', {
        action: 'wbgetentities', ids: batch.join('|'), props: 'labels', languages: 'ar|en',
      });
      for (const [qid, ent] of Object.entries(d.entities || {})) {
        out[qid] = ent.labels?.ar?.value || ent.labels?.en?.value || null;
      }
    } catch {}
    await sleep(80);
  }
  return out;
}

// تعدين صفات من نص الصفحة الموثقة بكلمات كاملة فقط
function hasWord(t, ...words) {
  const tokens = String(t).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return words.some((w) => {
    if (!w.includes(' ')) return tokens.some((tok) => tok === w || tok === 'ال' + w || tok === 'و' + w || tok === 'وال' + w || tok === 'بال' + w || tok === 'لل' + w);
    return String(t).includes(w);
  });
}
const MINE = {
  award_winner: ['جائزة', 'وسام', 'تكريم'],
  university_graduate: ['جامعة الخرطوم', 'تخرج في جامعة', 'تخرّج في جامعة', 'حصل على البكالوريوس', 'درجة الدكتوراه', 'الماجستير'],
  former_teacher: ['عمل مدرساً', 'عملت مدرسة', 'معلماً', 'مدرساً في'],
  lived_exile: ['المنفى', 'منفاه', 'نفي إلى', 'أُبعد عن السودان'],
  sibling_famous: ['شقيقه', 'شقيقته', 'أخوه الأكبر', 'أخوه الأصغر'],
  born_khartoum: ['ولد في الخرطوم', 'وُلد في الخرطوم', 'ولدت في الخرطوم', 'مواليد الخرطوم'],
  born_omdurman: ['ولد في أم درمان', 'وُلد في أم درمان', 'ولدت في أم درمان', 'مواليد أم درمان'],
  born_wad_madani: ['ولد في ود مدني', 'وُلد في ود مدني', 'ولدت في ود مدني', 'مواليد ود مدني'],
  born_kassala: ['ولد في كسلا', 'وُلد في كسلا', 'ولدت في كسلا', 'مواليد كسلا'],
  born_port_sudan: ['ولد في بورتسودان', 'وُلد في بورتسودان', 'ولدت في بورتسودان'],
  born_atbara: ['ولد في عطبرة', 'وُلد في عطبرة', 'ولدت في عطبرة'],
  born_shendi: ['ولد في شندي', 'وُلد في شندي', 'ولدت في شندي'],
  born_elobeid: ['ولد في الأبيض', 'وُلد في الأبيض', 'ولدت في الأبيض'],
  born_nyala: ['ولد في نيالا', 'وُلد في نيالا', 'ولدت في نيالا'],
  born_dongola: ['ولد في دنقلا', 'وُلد في دنقلا', 'ولدت في دنقلا'],
  born_abroad: ['ولد في القاهرة', 'وُلد في القاهرة', 'ولدت في القاهرة', 'ولد في لندن', 'وُلد في لندن'],
  prison: ['سجن', 'اعتقل', 'اعتُقل', 'السجن'],
  diaspora: ['هاجر', 'المهجر', 'اغترب'],
  professor: ['أستاذ جامعي', 'بروفيسور', 'أستاذاً بجامعة'],
  doctor: ['طبيب', 'طبيبة'],
  journalist: ['صحفي', 'صحفية'],
  poet: ['شاعر', 'شاعرة'],
  novelist: ['روائي', 'روائية'],
  composer: ['ملحن', 'تلحين'],
  nickname: ['يلقب', 'يُلقب', 'لقبه', 'لقبها', 'الشهير بـ', 'المعروف بـ'],
  social: ['السوشيال ميديا', 'سوشيال ميديا', 'يوتيوب'],
  theatre: ['المسرح', 'مسرحية'],
  radio: ['الإذاعة', 'إذاعة أم درمان'],
  tv: ['التلفزيون', 'قناة'],
  union: ['النقابات', 'نقابة', 'اتحاد العمال'],
  activist: ['ناشط', 'ناشطة'],
  women: ['حقوق المرأة', 'تعليم البنات', 'قضايا المرأة'],
  human_rights: ['حقوق الإنسان'],
  education: ['تعليم البنات', 'أسس مدرسة', 'أسست مدرسة', 'خدمة التعليم'],
  historian: ['مؤرخ'],
  diplomat: ['سفير', 'دبلوماسي'],
  governor: ['والي', 'حاكم إقليم'],
  parliament: ['البرلمان', 'الجمعية التأسيسية', 'المجلس الوطني'],
  minister: ['وزير', 'وزيرة', 'وزارة'],
  party_leader: ['رئيس حزب', 'زعيم حزب', 'الأمين العام لحزب', 'سكرتير الحزب'],
  foreign_minister: ['وزير الخارجية', 'وزيرة الخارجية'],
  defence_minister: ['وزير الدفاع'],
  editor_in_chief: ['رئيس تحرير', 'رئيسة تحرير'],
  columnist: ['عمود', 'كاتب عمود'],
  talk_show: ['برنامج حواري'],
  presenter: ['مذيع', 'مذيعة', 'مقدم برامج'],
  comedian: ['كوميدي', 'كوميدية'],
  director: ['مخرج', 'مخرجة'],
  playwright: ['كاتب مسرحي', 'مسرحيات'],
  short_stories: ['قصص قصيرة', 'مجموعة قصصية', 'قاص'],
  diwan: ['ديوان'],
  literary_prize: ['جائزة أدبية', 'جائزة الطيب صالح', 'البوكر', 'جائزة نجيب محفوظ'],
  translated: ['ترجمت أعمال', 'تُرجمت', 'مترجمة إلى'],
  dialect: ['بالعامية', 'شعر عامي', 'الدارجة'],
  fusha_poetry: ['الشعر الفصيح', 'قصائد فصيحة'],
  political_poetry: ['شعر سياسي', 'قصائد وطنية'],
  sufi_poetry: ['شعر صوفي', 'قصائد صوفية'],
  wedding_singer: ['حفلات الأعراس', 'غناء الأعراس'],
  aghani_program: ['أغاني وأغاني'],
  heritage: ['أغاني تراثية', 'التراث الغنائي', 'أغنية تراثية'],
  hakiba: ['أغاني الحقيبة', 'الحقيبة'],
  daluka: ['الدلوكة'],
  tambour: ['الطنبور'],
  oud: ['العود'],
  orchestra: ['فرقة موسيقية'],
  album: ['ألبوم'],
  love_songs: ['أغاني عاطفية', 'أغنية عاطفية'],
  madih_singer: ['المديح النبوي', 'مدائح نبوية'],
  revolutionary: ['أغاني ثورية', 'أناشيد ثورية', 'أعمال حماسية'],
  national: ['أغاني وطنية', 'نشيد وطني', 'قصائد وطنية'],
  national_team: ['المنتخب الوطني', 'منتخب السودان'],
  afcon: ['كأس أمم أفريقيا', 'أمم أفريقيا'],
  league_title: ['الدوري الممتاز', 'الدوري السوداني'],
  continental_club: ['دوري أبطال أفريقيا', 'الكونفدرالية', 'بطولات أفريقيا'],
  captain: ['كابتن', 'شارة القيادة'],
  abroad: ['احترف في', 'الاحتراف الخارجي'],
  striker: ['مهاجم', 'رأس حربة'],
  midfielder: ['لاعب وسط', 'صانع ألعاب'],
  defender: ['مدافع', 'قلب دفاع'],
  goalkeeper: ['حارس مرمى'],
  hilal: ['الهلال'],
  merrikh: ['المريخ'],
  sufi: ['صوفي', 'التصوف'],
  sheikh: ['الشيخ'],
  madah: ['المدائح', 'مديح'],
  qadiriyya: ['القادرية'],
  khatmiyya: ['الختمية'],
  burhaniyya: ['البرهانية'],
  khalifa: ['خليفة الطريقة', 'مرشد الطريقة', 'خليفته'],
  tomb_shrine: ['ضريح', 'قبة الشيخ', 'قبة مشهورة'],
  scholar: ['عالم دين', 'فقيه'],
  imam: ['إمام مسجد', 'إمام وخطيب'],
  preacher: ['داعية'],
  salafi: ['السلفي', 'السلفية'],
  friday_preacher: ['خطب الجمعة', 'خطيب الجمعة'],
  ansar: ['طائفة الأنصار', 'الأنصار'],
  ansar_sunna: ['أنصار السنة'],
  islamist: ['الحركة الإسلامية', 'الجبهة الإسلامية', 'الإخوان المسلمون'],
  leftist: ['الحزب الشيوعي', 'اليسار'],
  communist_leader: ['الحزب الشيوعي'],
  umma_party: ['حزب الأمة'],
  ncp: ['المؤتمر الوطني'],
  party: ['حزب'],
  military: ['الجيش', 'عسكري', 'ضابط'],
  coup: ['انقلاب'],
  overthrown: ['أطيح', 'أُطيح', 'انقلاب عليه'],
  sovereign_council: ['مجلس السيادة'],
  war2023: ['حرب 2023', 'حرب السودان 2023'],
  darfur_link: ['دارفور'],
  rebel: ['حركة مسلحة', 'حركة تحرير', 'تمرد'],
  transitional_gov: ['الحكومة الانتقالية', 'حكومة حمدوك'],
  protest2019: ['ثورة ديسمبر', 'ثورة 2018'],
  un_role: ['الأمم المتحدة'],
  company_founder: ['أسس شركة', 'مؤسس شركة', 'أسس مجموعة', 'مؤسس مجموعة'],
  businessman: ['رجل أعمال', 'سيدة أعمال'],
  industry: ['مصنع', 'الصناعة'],
  club_president: ['رئيس نادي', 'رئاسة نادي'],
  football_admin: ['رئيس نادي', 'إدارة نادي'],
  executed: ['أعدم', 'أُعدم', 'الإعدام'],
  olympic: ['الأولمبياد', 'الألعاب الأولمبية'],
  medal: ['ميدالية'],
  world_champion: ['بطل العالم', 'بطولة العالم'],
  world_championship: ['بطولة العالم'],
  african_games_gold: ['الألعاب الأفريقية'],
  national_record: ['رقم قياسي'],
  middle_distance: ['800 متر', '400 متر'],
  race800: ['800 متر'],
  race400: ['400 متر'],
  high_jump: ['الوثب العالي'],
  athletics: ['ألعاب القوى', 'عداء', 'عداءة'],
  radio_drama: ['الدراما الإذاعية', 'مسلسل إذاعي'],
  tv_series: ['مسلسل تلفزيوني', 'مسلسلات تلفزيونية', 'دراما تلفزيونية'],
  serious_drama: ['دراما جادة', 'أدوار درامية'],
  fixed_character: ['شخصية كوميدية'],
  youtube_comedy: ['يوتيوب'],
  correspondent: ['مراسل', 'مراسلة'],
  media_founder: ['أسس صحيفة', 'أسست صحيفة', 'أسس قناة'],
  sports_media: ['الإعلام الرياضي', 'صحفي رياضي'],
  writer: ['مؤلف', 'كتاب', 'مؤلفات'],
  lyricist: ['كلمات الأغاني', 'شاعر غنائي'],
  folk_region: ['تراث كردفان', 'تراث دارفور', 'تراث الشايقية', 'أغاني التراث'],
  fusha_songs: ['قصائد فصحى', 'بالفصحى'],
  modern: ['راب', 'رابر'],
  english: ['بالإنجليزية', 'باللغة الإنجليزية'],
  arab_publishing: ['دار نشر', 'نشرت أعمال'],
  elected_office: ['انتخابات', 'منتخب'],
  security_chief: ['جهاز الأمن'],
  vice_president: ['نائب رئيس', 'النائب الأول'],
  economist: ['اقتصادي', 'الاقتصاد'],
  president: ['رئيس الجمهورية', 'رئيس الدولة', 'رئيس مجلس السيادة'],
  pm: ['رئيس الوزراء', 'رئيسة الوزراء'],
  army: ['القوات المسلحة', 'الجيش السوداني'],
  army_chief: ['القائد العام', 'قائد الجيش'],
  rsf: ['الدعم السريع'],
  pioneer: ['رائد', 'رائدة', 'من أوائل', 'أول من'],
};

const FACT_PROPS = {
  birthPlace: 'P19', occupation: 'P106', notableWorks: 'P800', awards: 'P166',
  teams: 'P54', party: 'P102', positions: 'P39', educatedAt: 'P69',
  instrument: 'P1303', genre: 'P136', employer: 'P108', memberOf: 'P463',
  fieldOfWork: 'P101', residence: 'P551',
};

// استئناف من نقاط حفظ: الموجود لا يُعاد جلبه، والناتج يُحفظ بعد كل شخصية
let out = {};
try { out = JSON.parse(fs.readFileSync(new URL('../src/enrichment.json', import.meta.url), 'utf8')); } catch {}
let found = Object.keys(out).length;
await prefetchExact(characters.filter((c) => !out[c.name]).map((c) => c.name));
await prefetchWikidata();
// أصحاب الصفحات الدقيقة أولاً (سريع وموثق)، ثم بحث الباقين
const ordered = [...characters].sort((a, b) =>
  (exactPages.has(b.name) ? 1 : 0) - (exactPages.has(a.name) ? 1 : 0));
for (const c of ordered) {
  if (out[c.name]) continue;
  const page = await findPage(c);
  if (!page) { console.log('MISS', c.name); continue; }
  found++;
  const claims = page.claims || {};
  const refQids = [];
  const factQids = {};
  for (const [key, prop] of Object.entries(FACT_PROPS)) {
    factQids[key] = claimIds(claims, prop).slice(0, 6);
    refQids.push(...factQids[key]);
  }
  const lab = { ...labelsCache, ...(await labels(refQids.filter((q) => !(q in labelsCache)))) };
  const facts = {};
  for (const [key, qids] of Object.entries(factQids)) {
    const vals = [...new Set(qids.map((q) => lab[q]).filter(Boolean))].slice(0, 5);
    if (vals.length) facts[key] = key === 'birthPlace' ? vals[0] : vals;
  }
  const birthYear = claimTime(claims, 'P569');
  const deathYear = claimTime(claims, 'P570');
  if (birthYear) facts.birthYear = birthYear;
  if (deathYear) facts.deathYear = deathYear;
  // لقب من نص الصفحة: «يلقب بـX» / «الشهير بـX»
  const nick = page.extract.match(/(?:يلقب|يُلقب|الشهير|المعروف|المعروفة)\s*بـ?\s*([^،.\n]{2,40})/);
  if (nick) facts.nickname = nick[1].trim().replace(/\s+/g, ' ');

  const mined = [];
  for (const [trait, words] of Object.entries(MINE)) {
    if (!TRAITS[trait]) continue;
    if (hasWord(page.extract, ...words)) mined.push(trait);
  }
  // اشتقاق موثق من سنوات الميلاد/الوفاة
  if (birthYear && deathYear && deathYear - birthYear < 50) mined.push('died_young');
  if (birthYear && deathYear && deathYear - birthYear >= 85) mined.push('long_lived');
  if (birthYear && birthYear < 1930) mined.push('born_before_1930');

  // أسئلة مميزة إضافية من الحقائق الموثقة (≤90 حرفاً، يجيب عنها لاعب عادي)
  const sigs = [];
  const pushSig = (q) => { if (q && q.length <= 90 && !sigs.includes(q)) sigs.push(q); };
  for (const w of (facts.notableWorks || []).slice(0, 2))
    pushSig(`هل من الأعمال المشهورة للشخصية «${w}»؟`);
  if (facts.birthPlace && /[\u0600-\u06FF]/.test(facts.birthPlace))
    pushSig(`هل وُلدت الشخصية في ${facts.birthPlace}؟`);
  for (const a of (facts.awards || []).slice(0, 1))
    pushSig(`هل نالت الشخصية ${a.startsWith('جائزة') || a.startsWith('وسام') ? a : 'جائزة ' + a}؟`);
  for (const t of (facts.teams || []).slice(0, 1))
    if (!/الهلال|المريخ/.test(t)) pushSig(`هل لعبت الشخصية لنادي ${t}؟`);
  if (facts.nickname && facts.nickname.length <= 30)
    pushSig(`هل لقب الشخصية «${facts.nickname}»؟`);

  out[c.name] = {
    source: page.url, title: page.title, evidence: page.evidence,
    facts, minedTraits: [...new Set(mined)], sigs: sigs.slice(0, 3),
  };
  console.log('OK', c.name, '->', page.title, '| facts', Object.keys(facts).length, '| mined', mined.length, '| sigs', sigs.length);
  fs.writeFileSync(new URL('../src/enrichment.json', import.meta.url), JSON.stringify(out, null, 1));
  await sleep(400);
}
fs.writeFileSync(new URL('../src/enrichment.json', import.meta.url), JSON.stringify(out, null, 1));
console.log('found', found, '/', characters.length);
