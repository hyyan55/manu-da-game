'use strict';
// بحث ويكيبيديا العربية ثم الإنجليزية + ويكيداتا للصورة عند غيابها.
const { normalizeName } = require('./normalize');
const { cleanSources, collectPhotoCandidates } = require('./sources');

// ألقاب سودانية موثقة بمصادر عربية لا صفحة ويكيبيديا لها بعد — تُفضَّل على أي مطابقة أجنبية بنفس اللقب
const KNOWN_SUDANESE = {
  [normalizeName('سولجا')]: {
    title: 'أسامة أشرف «سولجا»',
    extract: 'سولجا واسمه الحقيقي أسامة أشرف هو رابر سوداني، بدأ رحلته مع الراب في الخرطوم، ويغني باللهجة السودانية ويمزج الإيقاعات السودانية بالراب الحديث، واشتهر عبر السوشيال ميديا.',
    // صورة سولجا الحقيقية من مقال ذا ناشيونال (عُاينت بصرياً: مستلقٍ على أريكة
    // بجاكيت جلد). صورة العربية السابقة كانت شعاراً باهتاً على بياض فحُذفت.
    photoUrl: 'https://www.thenationalnews.com/resizer/v2/NQCXYXMHUJGUHEHKAIX6TWYW44.jpeg?auth=1bc599abd72acd5da2a800fb3b7f5e450f16824df2332a505d096689638ce4bd&focal=2519%2C1667&width=1200&height=630',
    categories: ['تصنيف:مغنو راب سودانيون'],
    photoHints: ['سولجا', 'Soulja', 'أسامة أشرف'],
    qid: null,
    url: 'https://www.alarabiya.net/culture-and-art/2026/09/12/%D9%85%D9%86-%D8%A7%D9%84%D8%AE%D8%B1%D8%B7%D9%88%D9%85-%D8%A5%D9%84%D9%89-%D8%A7%D9%84%D9%82%D8%A7%D9%87%D8%B1%D8%A9-%D8%B3%D9%88%D9%84%D8%AC%D8%A7-%D9%88%D8%B8%D8%A7%D8%B8%D8%A7-%D9%8A%D8%B4%D8%B9%D9%84%D8%A7%D9%86-%D8%AD%D8%B6%D9%88%D8%B1-%D8%A7%D9%84%D8%B1%D8%A7%D8%A8-%D8%A7%D9%84%D8%B3%D9%88%D8%AF%D8%A7%D9%86%D9%8A',
    sources: [
      'https://www.alarabiya.net/culture-and-art/2026/09/12/%D9%85%D9%86-%D8%A7%D9%84%D8%AE%D8%B1%D8%B7%D9%88%D9%85-%D8%A5%D9%84%D9%89-%D8%A7%D9%84%D9%82%D8%A7%D9%87%D8%B1%D8%A9-%D8%B3%D9%88%D9%84%D8%AC%D8%A7-%D9%88%D8%B8%D8%A7%D8%B8%D8%A7-%D9%8A%D8%B4%D8%B9%D9%84%D8%A7%D9%86-%D8%AD%D8%B6%D9%88%D8%B1-%D8%A7%D9%84%D8%B1%D8%A7%D8%A8-%D8%A7%D9%84%D8%B3%D9%88%D8%AF%D8%A7%D9%86%D9%8A',
      'https://www.billboardarabia.com/artist-details/%D8%B3%D9%88%D9%84%D8%AC%D8%A7',
      'https://www.thenationalnews.com/arts-culture/music-stage/2025/11/30/rapper-soulja-on-why-sudans-rhythms-could-shape-the-next-global-club-sound/',
    ],
    titleScore: 1,
    facts: { nickname: 'سولجا', city: 'الخرطوم', genre: ['راب'],
      distinctive: ['يغني باللهجة السودانية', 'يمزج الإيقاعات السودانية بالراب الحديث', 'اشتهر عبر السوشيال ميديا'] },
    sigs: ['هل يمزج راب الشخصية الإيقاعات السودانية بالراب الحديث؟',
      'هل بدأت الشخصية رحلتها مع الراب في الخرطوم؟'],
  },
};

// دليل سودانية صريح: جنسية/وصف/ميلاد/تصنيف — مجرد ذكر «السودان» عابراً لا يكفي
function sudaneseEvidence(page, citizenship) {
  if (Array.isArray(citizenship) && citizenship.length) {
    return citizenship.includes('Q1049') ? 'citizenship' : null; // جنسية موثقة غير سودانية = رفض
  }
  const head = String(page.extract || '').slice(0, 700);
  const cats = (page.categories || []).join(' ');
  if (/سوداني(ة|ون|ين)?(?![\p{L}])|من السودان|أصل(ه|ها) من السودان|ولد(ت)? في (الخرطوم|أم درمان|بحري|السودان)|مواليد (الخرطوم|أم درمان|السودان)/u.test(head)) return 'text';
  if (/\bSudanese\b|born in [^.]{0,40}\bSudan\b|from Sudan/i.test(head)) return 'text';
  if (/سودان|الخرطوم|أم درمان|Sudanese|Khartoum|Omdurman/i.test(cats)) return 'category';
  return null;
}

class Wiki {
  constructor(env = process.env, fetchFn = fetch) {
    this.arBase = env.WIKI_AR_BASE || 'https://ar.wikipedia.org';
    this.enBase = env.WIKI_EN_BASE || 'https://en.wikipedia.org';
    this.wikidataBase = env.WIKIDATA_BASE || 'https://www.wikidata.org';
    this.fetch = fetchFn;
  }
  async api(base, params) {
    const url = `${base}/w/api.php?` + new URLSearchParams({ format: 'json', ...params });
    const res = await this.fetch(url, {
      headers: { 'user-agent': 'ManuDaGame/1.0 (learning pipeline)' },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw new Error('wiki ' + res.status);
    return res.json();
  }

  titleScore(name, title) {
    const n = normalizeName(name), t = normalizeName(title);
    if (!n || !t) return 0;
    if (n === t) return 1;
    if (t.includes(n) || n.includes(t)) return 0.9;
    const nt = n.split(' ').filter((w) => w.length > 2);
    const tt = new Set(t.split(' '));
    if (!nt.length) return 0;
    return nt.filter((w) => tt.has(w)).length / nt.length;
  }

  async searchTitles(base, query, name) {
    const s = await this.api(base, { action: 'query', list: 'search', srsearch: query, srlimit: '5' });
    return (s.query?.search || [])
      .map((h) => ({ title: h.title, score: this.titleScore(name, h.title) }))
      .filter((h) => h.score >= 0.6);
  }

  async fetchPage(base, title, score) {
    const p = await this.api(base, {
      action: 'query', titles: title, prop: 'extracts|pageimages|categories|pageprops',
      explaintext: '1', pithumbsize: '500', cllimit: '50', ppprop: 'wikibase_item',
    });
    const page = Object.values(p.query?.pages || {})[0];
    if (!page || page.missing) return null;
    return {
      title: page.title,
      extract: (page.extract || '').slice(0, 9000),
      photoUrl: page.thumbnail?.source || null,
      categories: (page.categories || []).map((c) => c.title),
      qid: page.pageprops?.wikibase_item || null,
      url: `${base}/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}`,
      titleScore: score,
    };
  }

  // جنسية ويكيداتا (P27) وصورة (P18) وحقائق منظمة غنية في طلبات مجمعة
  async wikidataClaims(qid) {
    if (!qid) return { citizenship: null, photoUrl: null, facts: {} };
    try {
      const data = await this.api(this.wikidataBase, {
        action: 'wbgetentities', ids: qid, props: 'claims',
      });
      const claims = data.entities?.[qid]?.claims || {};
      const citizenship = (claims.P27 || [])
        .map((c) => c.mainsnak?.datavalue?.value?.id).filter(Boolean);
      const file = claims.P18?.[0]?.mainsnak?.datavalue?.value;
      const FACT_PROPS = { birthPlace: 'P19', occupation: 'P106', notableWorks: 'P800',
        awards: 'P166', teams: 'P54', party: 'P102', positions: 'P39',
        educatedAt: 'P69', instrument: 'P1303', genre: 'P136', employer: 'P108',
        memberOf: 'P463', fieldOfWork: 'P101', residence: 'P551' };
      const ids = (prop) => (claims[prop] || [])
        .map((c) => c.mainsnak?.datavalue?.value?.id).filter(Boolean).slice(0, 6);
      const factQids = {}; const refs = [];
      for (const [key, prop] of Object.entries(FACT_PROPS)) {
        factQids[key] = ids(prop); refs.push(...factQids[key]);
      }
      const labels = {};
      const uniq = [...new Set(refs)];
      for (let i = 0; i < uniq.length; i += 40) {
        try {
          const d = await this.api(this.wikidataBase, {
            action: 'wbgetentities', ids: uniq.slice(i, i + 40).join('|'),
            props: 'labels', languages: 'ar|en',
          });
          for (const [id, ent] of Object.entries(d.entities || {}))
            labels[id] = ent.labels?.ar?.value || ent.labels?.en?.value || null;
        } catch { /* حقائق ناقصة خير من فشل البحث كله */ }
      }
      const facts = {};
      for (const [key, qids] of Object.entries(factQids)) {
        const vals = [...new Set(qids.map((q) => labels[q]).filter(Boolean))].slice(0, 5);
        if (vals.length) facts[key] = key === 'birthPlace' ? vals[0] : vals;
      }
      const year = (prop) => {
        const v = claims[prop]?.[0]?.mainsnak?.datavalue?.value?.time;
        const m = v && String(v).match(/([+-]\d{4})/);
        return m ? Math.abs(parseInt(m[1], 10)) : null;
      };
      if (year('P569')) facts.birthYear = year('P569');
      if (year('P570')) facts.deathYear = year('P570');
      return {
        citizenship: citizenship.length ? citizenship : null,
        photoUrl: file ? 'https://commons.wikimedia.org/wiki/Special:FilePath/' +
          encodeURIComponent(file) + '?width=500' : null,
        facts,
      };
    } catch { return { citizenship: null, photoUrl: null, facts: {} }; }
  }

  // مصادر شغالة فقط وصورة حقيقية: تنظيف الروابط الميتة/المكررة،
  // وعند غياب صورة ويكيبيديا بحث og:image في صفحات المصادر الموثقة نفسها
  async enrich(page) {
    const rawSources = page.sources && page.sources.length ? page.sources : [page.url];
    page.sources = await cleanSources(this.fetch, rawSources);
    if (!page.sources.length && page.url) page.sources = [page.url];
    // حتى 6 صور مرشحة موثقة يختار المشرف منها؛ الميتة/الشعار لا تدخل أصلاً
    const hints = [page.title, ...(page.photoHints || []),
      ...String(page.title || '').split(/[\s«»]+/)].filter((h) => h && h.length >= 3);
    page.photoCandidates = await collectPhotoCandidates(this.fetch, {
      primary: page.photoUrl ? [page.photoUrl] : [], sources: page.sources, hints,
    });
    page.photoUrl = page.photoCandidates[0] || null;
    return page;
  }

  // سودانيون فقط: بحث بسياق سوداني أيضاً، وكل مرشح يُتحقق من سودانيته قبل قبوله،
  // وتُفضَّل النتيجة السودانية عند تعدد المطابقات. لا نتيجة سودانية موثقة = null.
  async lookup(name) {
    const known = KNOWN_SUDANESE[normalizeName(name)];
    if (known) {
      return this.enrich({ ...known, sources: [...known.sources],
        confidence: 0.95, sudanese: true, evidence: 'curated' });
    }

    const plans = [
      [this.arBase, name], [this.arBase, name + ' سوداني'],
      [this.enBase, name], [this.enBase, name + ' Sudanese'],
    ];
    const seen = new Map();
    for (const [base, query] of plans) {
      try {
        for (const hit of await this.searchTitles(base, query, name)) {
          const key = base + '|' + hit.title;
          if (!seen.has(key) || seen.get(key).score < hit.score) seen.set(key, { base, ...hit });
        }
      } catch { /* لغة/استعلام فاشل لا يوقف الباقي */ }
    }
    const candidates = [...seen.values()].sort((a, b) => b.score - a.score).slice(0, 8);
    const verified = [];
    for (const cand of candidates) {
      let page = null;
      try { page = await this.fetchPage(cand.base, cand.title, cand.score); } catch { continue; }
      if (!page) continue;
      const { citizenship, photoUrl, facts } = await this.wikidataClaims(page.qid);
      page.facts = facts || {};
      const evidence = sudaneseEvidence(page, citizenship);
      if (!evidence) continue; // أجنبي أو غير موثق السودانية: يُرفض مهما تشابه الاسم
      if (!page.photoUrl) page.photoUrl = photoUrl;
      page.sudanese = true;
      page.evidence = evidence;
      page.confidence = Math.min(1, page.titleScore * 0.7 + 0.3);
      verified.push(page);
    }
    if (!verified.length) return null;
    verified.sort((a, b) => b.confidence - a.confidence);
    return this.enrich(verified[0]);
  }
}

module.exports = { Wiki, sudaneseEvidence, KNOWN_SUDANESE };
