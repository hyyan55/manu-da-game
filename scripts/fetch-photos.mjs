// يجلب صور الشخصيات من ويكيبيديا العربية بطلبات مجمعة (pageimages) مع تحقق العنوان.
// الاستخدام: node scripts/fetch-photos.mjs -> يكتب src/photos.json ويطبع تقريراً.
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import Module from 'node:module';
const require = createRequire(import.meta.url);
const orig = Module._load;
Module._load = function (req, ...a) { if (req.endsWith('photos.json')) return {}; return orig.call(this, req, ...a); };
const { characters } = require('../src/seed-data.js');
Module._load = orig;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function api(params, tries = 0) {
  const url = 'https://ar.wikipedia.org/w/api.php?' + new URLSearchParams({ format: 'json', ...params });
  const res = await fetch(url, { headers: { 'user-agent': 'ManuDaGame/1.0 (seed photo fetch; contact: local dev)' } });
  if (res.status === 429 && tries < 5) { await sleep(3000 * (tries + 1)); return api(params, tries + 1); }
  if (!res.ok) throw new Error('wiki ' + res.status);
  return res.json();
}

const photos = {};
const missing = [];
const names = characters.map((c) => c.name);
for (let i = 0; i < names.length; i += 40) {
  const batch = names.slice(i, i + 40);
  const data = await api({
    action: 'query', titles: batch.join('|'), prop: 'pageimages',
    pithumbsize: '500', redirects: '1',
  });
  const pages = Object.values(data.query?.pages || {});
  const byTitle = new Map(pages.map((p) => [p.title, p]));
  const redirectTo = new Map((data.query?.redirects || []).map((r) => [r.from, r.to]));
  const normalizedTo = new Map((data.query?.normalized || []).map((r) => [r.from, r.to]));
  for (const name of batch) {
    let title = normalizedTo.get(name) || name;
    title = redirectTo.get(title) || title;
    const page = byTitle.get(title);
    const thumb = page && !page.missing ? page.thumbnail?.source : null;
    if (thumb) photos[name] = thumb;
    else missing.push(name + (page && !page.missing ? ' (صفحة بلا صورة)' : ' (لا صفحة بالاسم)'));
  }
  await sleep(800);
}
writeFileSync(new URL('../src/photos.json', import.meta.url), JSON.stringify(photos, null, 1));
console.log(`total=${names.length} photos=${Object.keys(photos).length} default=${names.length - Object.keys(photos).length}`);
for (const m of missing) console.log('DEFAULT | ' + m);
