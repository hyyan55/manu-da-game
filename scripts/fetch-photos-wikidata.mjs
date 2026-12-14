// تكميل الصور الناقصة: ويكيبيديا العربية -> QID -> ويكيداتا P18 -> كومنز.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import Module from 'node:module';
const require = createRequire(import.meta.url);
const orig = Module._load;
Module._load = function (req, ...a) { if (req.endsWith('photos.json')) return {}; return orig.call(this, req, ...a); };
const { characters } = require('../src/seed-data.js');
Module._load = orig;

const photosPath = new URL('../src/photos.json', import.meta.url);
const photos = JSON.parse(readFileSync(photosPath, 'utf8'));
const missing = characters.map((c) => c.name).filter((n) => !photos[n]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(host, params, tries = 0) {
  const url = `https://${host}/w/api.php?` + new URLSearchParams({ format: 'json', ...params });
  const res = await fetch(url, { headers: { 'user-agent': 'ManuDaGame/1.0 (seed photo fetch)' } });
  if (res.status === 429 && tries < 5) { await sleep(3000 * (tries + 1)); return api(host, params, tries + 1); }
  if (!res.ok) throw new Error(host + ' ' + res.status);
  return res.json();
}

// 1) الاسم -> QID
const qidByName = {};
for (let i = 0; i < missing.length; i += 40) {
  const batch = missing.slice(i, i + 40);
  const data = await api('ar.wikipedia.org', {
    action: 'query', titles: batch.join('|'), prop: 'pageprops',
    ppprop: 'wikibase_item', redirects: '1',
  });
  const pages = Object.values(data.query?.pages || {});
  const byTitle = new Map(pages.map((p) => [p.title, p]));
  const redirectTo = new Map((data.query?.redirects || []).map((r) => [r.from, r.to]));
  const normalizedTo = new Map((data.query?.normalized || []).map((r) => [r.from, r.to]));
  for (const name of batch) {
    let title = normalizedTo.get(name) || name;
    title = redirectTo.get(title) || title;
    const qid = byTitle.get(title)?.pageprops?.wikibase_item;
    if (qid) qidByName[name] = qid;
  }
  await sleep(600);
}
// 2) QID -> اسم ملف الصورة P18
const fileByName = {};
const entries = Object.entries(qidByName);
for (let i = 0; i < entries.length; i += 40) {
  const batch = entries.slice(i, i + 40);
  const data = await api('www.wikidata.org', {
    action: 'wbgetentities', ids: batch.map(([, q]) => q).join('|'),
    props: 'claims', format: 'json',
  });
  for (const [name, qid] of batch) {
    const file = data.entities?.[qid]?.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
    if (file) fileByName[name] = file;
  }
  await sleep(600);
}
// 3) ملف كومنز -> رابط مصغرة
const fileEntries = Object.entries(fileByName);
let added = 0;
for (let i = 0; i < fileEntries.length; i += 40) {
  const batch = fileEntries.slice(i, i + 40);
  const data = await api('commons.wikimedia.org', {
    action: 'query', titles: batch.map(([, f]) => 'File:' + f).join('|'),
    prop: 'imageinfo', iiprop: 'url', iiurlwidth: '500',
  });
  const pages = Object.values(data.query?.pages || {});
  const byTitle = new Map(pages.map((p) => [p.title, p]));
  const normalizedTo = new Map((data.query?.normalized || []).map((r) => [r.from, r.to]));
  for (const [name, file] of batch) {
    const title = normalizedTo.get('File:' + file) || ('File:' + file);
    const url = byTitle.get(title)?.imageinfo?.[0]?.thumburl;
    if (url) { photos[name] = url; added++; }
  }
  await sleep(600);
}
writeFileSync(photosPath, JSON.stringify(photos, null, 1));
console.log(`missing=${missing.length} withQid=${entries.length} withP18=${fileEntries.length} added=${added} totalPhotos=${Object.keys(photos).length} default=${characters.length - Object.keys(photos).length}`);
