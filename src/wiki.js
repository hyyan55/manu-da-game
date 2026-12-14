'use strict';
// بحث ويكيبيديا العربية ثم الإنجليزية + ويكيداتا للصورة عند غيابها.
const { normalizeName } = require('./normalize');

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

  async searchLang(base, name) {
    const s = await this.api(base, { action: 'query', list: 'search', srsearch: name, srlimit: '5' });
    const hits = (s.query?.search || [])
      .map((h) => ({ title: h.title, score: this.titleScore(name, h.title) }))
      .filter((h) => h.score >= 0.6)
      .sort((a, b) => b.score - a.score);
    if (!hits.length) return null;
    const title = hits[0].title;
    const p = await this.api(base, {
      action: 'query', titles: title, prop: 'extracts|pageimages|categories|pageprops',
      exintro: '1', explaintext: '1', pithumbsize: '500', cllimit: '50', ppprop: 'wikibase_item',
    });
    const page = Object.values(p.query?.pages || {})[0];
    if (!page || page.missing) return null;
    return {
      title: page.title,
      extract: page.extract || '',
      photoUrl: page.thumbnail?.source || null,
      categories: (page.categories || []).map((c) => c.title),
      qid: page.pageprops?.wikibase_item || null,
      url: `${base}/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}`,
      titleScore: hits[0].score,
    };
  }

  async wikidataPhoto(qid) {
    if (!qid) return null;
    try {
      const data = await this.api(this.wikidataBase, {
        action: 'wbgetentities', ids: qid, props: 'claims',
      });
      const file = data.entities?.[qid]?.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
      if (!file) return null;
      return 'https://commons.wikimedia.org/wiki/Special:FilePath/' +
        encodeURIComponent(file) + '?width=500';
    } catch { return null; }
  }

  // يعيد أفضل نتيجة موثقة أو null. الثقة من تطابق العنوان وذكر السودان.
  async lookup(name) {
    let result = null;
    try { result = await this.searchLang(this.arBase, name); } catch { /* جرّب الإنجليزية */ }
    if (!result) {
      try { result = await this.searchLang(this.enBase, name); } catch { result = null; }
    }
    if (!result) return null;
    if (!result.photoUrl) result.photoUrl = await this.wikidataPhoto(result.qid);
    const text = result.extract + ' ' + result.categories.join(' ');
    const sudanese = /سودان|Sudan/i.test(text);
    result.confidence = Math.min(1, result.titleScore * 0.7 + (sudanese ? 0.3 : 0));
    result.sudanese = sudanese;
    return result;
  }
}

module.exports = { Wiki };
