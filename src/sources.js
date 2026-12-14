'use strict';
// مصادر وصور التعلم: تسمية باسم الموقع، إزالة تكرار، تحقق حي من الروابط،
// واستخراج og:image من صفحات المصادر الموثوقة عند غياب صورة ويكيبيديا.

const SITE_NAMES = [
  [/(^|\.)alarabiya\.net$/, 'العربية'],
  [/(^|\.)billboardarabia\.com$/, 'بيلبورد عربية'],
  [/(^|\.)thenationalnews\.com$/, 'ذا ناشيونال'],
  [/^ar\.wikipedia\.org$/, 'ويكيبيديا العربية'],
  [/^en\.wikipedia\.org$/, 'ويكيبيديا الإنجليزية'],
  [/(^|\.)wikipedia\.org$/, 'ويكيبيديا'],
  [/(^|\.)wikidata\.org$/, 'ويكيداتا'],
  [/(^|\.)commons\.wikimedia\.org$/, 'ويكيميديا كومنز'],
  [/(^|\.)skynewsarabia\.com$/, 'سكاي نيوز عربية'],
  [/(^|\.)aljazeera\.net$/, 'الجزيرة'],
  [/(^|\.)bbc\.(com|co\.uk)$/, 'بي بي سي'],
  [/(^|\.)reuters\.com$/, 'رويترز'],
  [/(^|\.)apnews\.com$/, 'أسوشيتد برس'],
  [/(^|\.)youtube\.com$/, 'يوتيوب'],
  [/(^|\.)instagram\.com$/, 'إنستغرام'],
  [/(^|\.)facebook\.com$/, 'فيسبوك'],
  [/(^|\.)x\.com$/, 'إكس'],
  [/(^|\.)twitter\.com$/, 'إكس'],
  [/(^|\.)spotify\.com$/, 'سبوتيفاي'],
  [/(^|\.)anghami\.com$/, 'أنغامي'],
];

function sourceLabel(url) {
  try {
    const host = new URL(url).hostname.toLowerCase();
    for (const [re, name] of SITE_NAMES) if (re.test(host)) return name;
    return host.replace(/^www\./, '');
  } catch { return 'مصدر'; }
}

// مفتاح تطبيع للتكرار: نفس الصفحة بـ www/بدونها أو شرطة أخيرة أو ترميز مختلف = مصدر واحد
function sourceKey(url) {
  try {
    const u = new URL(url);
    let path = u.pathname;
    try { path = decodeURIComponent(path); } catch { /* اتركه كما هو */ }
    return (u.hostname.toLowerCase().replace(/^www\./, '') +
      path.replace(/\/+$/, '') + (u.search || '')).toLowerCase();
  } catch { return String(url || '').trim().toLowerCase(); }
}

function dedupeSources(urls) {
  const seen = new Set();
  const out = [];
  for (const url of urls || []) {
    if (!url || typeof url !== 'string') continue;
    const key = sourceKey(url);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(url);
  }
  return out;
}

const UA = { 'user-agent': 'Mozilla/5.0 (compatible; ManuDaGame/1.0; learning pipeline)' };

async function fetchWithTimeout(fetchFn, url, opts = {}) {
  return fetchFn(url, { ...opts, headers: { ...UA, ...(opts.headers || {}) },
    redirect: 'follow', signal: AbortSignal.timeout(opts.timeoutMs || 7000) });
}

function contentType(res) {
  try { return (res.headers?.get?.('content-type') || '').toLowerCase(); } catch { return ''; }
}

// تحقق حي: الرابط يرد 2xx فعلاً لا صفحة خطأ. HEAD أولاً، وGET عند رفض HEAD.
// للصورة: نوع المحتوى صورة. للمصدر: ليس صورة/ملفاً ثنائياً غريباً.
async function verifyUrl(fetchFn, url, { image = false } = {}) {
  if (!url || !/^https?:\/\//i.test(url)) return false;
  for (const method of ['HEAD', 'GET']) {
    try {
      const res = await fetchWithTimeout(fetchFn, url, { method });
      const status = res.status ?? (res.ok ? 200 : 0);
      if (status >= 200 && status < 300) {
        const ct = contentType(res);
        if (image) return !ct || ct.startsWith('image/');
        return !ct || /text\/html|application\/xhtml|text\/plain|application\/pdf/.test(ct);
      }
      if (method === 'HEAD' && [403, 405, 501].includes(status)) continue; // بعض المواقع ترفض HEAD
      return false;
    } catch {
      if (method === 'GET') return false;
    }
  }
  return false;
}

// مصادر شغالة فقط: إزالة التكرار ثم تحقق حي من كل رابط، والميت يُحذف
async function cleanSources(fetchFn, urls) {
  const unique = dedupeSources(urls).slice(0, 6);
  const checked = await Promise.all(unique.map(async (url) =>
    (await verifyUrl(fetchFn, url)) ? url : null));
  return checked.filter(Boolean);
}

function decodeEntities(s) {
  return String(s || '')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>');
}

// صورة الصفحة التمثيلية: og:image ثم twitter:image ثم image_src
function extractOgImage(html, baseUrl) {
  const head = String(html || '').slice(0, 300_000);
  const patterns = [
    /<meta[^>]+(?:property|name)=["']og:image(?::secure_url)?["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']og:image(?::secure_url)?["']/i,
    /<meta[^>]+(?:property|name)=["']twitter:image(?::src)?["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']twitter:image(?::src)?["']/i,
    /<link[^>]+rel=["']image_src["'][^>]+href=["']([^"']+)["']/i,
  ];
  for (const re of patterns) {
    const m = head.match(re);
    if (m) {
      try { return new URL(decodeEntities(m[1]), baseUrl).href; } catch { /* تابع */ }
    }
  }
  return null;
}

// شعارات وأيقونات وصور نائبة لا تصلح صورة شخصية
function looksLikeLogo(imageUrl) {
  const u = String(imageUrl || '').toLowerCase();
  return /logo|favicon|sprite|placeholder|default[-_]?avatar|og[-_]?default|share[-_]?default|site[-_]?icon/.test(u);
}

// بحث صورة من صفحات المصادر نفسها: og:image لصفحة موثقة عن الشخصية،
// مع تحقق أن الرابط صورة فعلية حية وليس شعاراً.
async function findPhotoFromSources(fetchFn, sourceUrls) {
  for (const url of dedupeSources(sourceUrls).slice(0, 5)) {
    try {
      const res = await fetchWithTimeout(fetchFn, url, { method: 'GET' });
      const status = res.status ?? (res.ok ? 200 : 0);
      if (status < 200 || status >= 300) continue;
      const ct = contentType(res);
      if (ct && !/text\/html|application\/xhtml/.test(ct)) continue;
      if (typeof res.text !== 'function') continue;
      const html = await res.text();
      const image = extractOgImage(html, url);
      if (!image || looksLikeLogo(image)) continue;
      if (await verifyUrl(fetchFn, image, { image: true })) return image;
    } catch { /* مصدر فاشل لا يوقف الباقي */ }
  }
  return null;
}

module.exports = {
  sourceLabel, sourceKey, dedupeSources, verifyUrl, cleanSources,
  extractOgImage, looksLikeLogo, findPhotoFromSources,
};
