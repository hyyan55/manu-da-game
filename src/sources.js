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
    // معاملات التتبع لا تصنع مصدراً جديداً (سبب ظهور بيلبورد مرتين)
    const params = [...u.searchParams.entries()]
      .filter(([k]) => !/^(utm_|fbclid|gclid|ref$|source$)/i.test(k))
      .sort().map(([k, v]) => k + '=' + v).join('&');
    return (u.hostname.toLowerCase().replace(/^www\./, '') +
      path.replace(/\/+$/, '') + (params ? '?' + params : '')).toLowerCase();
  } catch { return String(url || '').trim().toLowerCase(); }
}

// تسميات مميزة: اسم موقع واحد لا يظهر مرتين بلا تمييز —
// عند تكرار الموقع يُضاف وصف الصفحة (صفحة الفنان/مقال/عنوان الرابط)
function sourceLabels(urls) {
  const list = dedupeSources(urls);
  const counts = {};
  for (const url of list) counts[sourceLabel(url)] = (counts[sourceLabel(url)] || 0) + 1;
  return list.map((url) => {
    const label = sourceLabel(url);
    if (counts[label] < 2) return { url, label };
    let hint = '';
    try {
      const parts = new URL(url).pathname.split('/').filter(Boolean)
        .map((x) => { try { return decodeURIComponent(x); } catch { return x; } });
      if (parts.some((x) => /artist/.test(x))) hint = 'صفحة الفنان';
      else {
        const words = parts.filter((x) => !/^\d+$/.test(x) && x.length > 2)
          .slice(-1)[0]?.replace(/[-_]+/g, ' ').trim();
        hint = words ? words.slice(0, 42) : 'صفحة أخرى';
      }
    } catch { hint = 'صفحة أخرى'; }
    return { url, label: label + ' — ' + hint };
  });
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
  return /logo|favicon|sprite|placeholder|default|blank|no[-_]?image|noimage|avatar|og[-_]?image[-_]?default|share[-_]?default|site[-_]?icon|watermark/.test(u);
}

// فحص محتوى الصورة فعلياً لا رابطها فقط: صورة العربية النائبة كانت
// 1920×1079 لكن 15KB فقط وشعاراً باهتاً على بياض — بايت/بكسل شبه صفر.
// صورة فوتوغرافية حقيقية تحمل تفاصيل فلا تنضغط لهذا الحد.
function imageDimensions(buf) {
  if (buf.length < 24) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50) // PNG
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  if (buf.toString('ascii', 0, 3) === 'GIF')
    return { width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    const kind = buf.toString('ascii', 12, 16);
    if (kind === 'VP8X') return { width: 1 + buf.readUIntLE(24, 3), height: 1 + buf.readUIntLE(27, 3) };
    if (kind === 'VP8L') {
      const b = buf.readUInt32LE(21);
      return { width: 1 + (b & 0x3fff), height: 1 + ((b >> 14) & 0x3fff) };
    }
    if (kind === 'VP8 ' && buf.length > 30)
      return { width: buf.readUInt16LE(26) & 0x3fff, height: buf.readUInt16LE(28) & 0x3fff };
    return null;
  }
  if (buf[0] === 0xff && buf[1] === 0xd8) { // JPEG: ابحث عن SOF
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const marker = buf[i + 1];
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
        return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
      i += 2 + buf.readUInt16BE(i + 2);
    }
  }
  return null;
}

function inspectImageBytes(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input || []);
  const dims = imageDimensions(buf);
  if (!dims || !dims.width || !dims.height)
    return { ok: false, reason: 'not-image', bytes: buf.length };
  const { width, height } = dims;
  const bpp = buf.length / (width * height);
  const aspect = width / height;
  if (Math.min(width, height) < 180) return { ok: false, reason: 'too-small', width, height, bytes: buf.length, bpp };
  if (aspect > 3.2 || aspect < 0.31) return { ok: false, reason: 'logo-aspect', width, height, bytes: buf.length, bpp };
  if (buf.length < 6000) return { ok: false, reason: 'tiny-file', width, height, bytes: buf.length, bpp };
  // شبه بيضاء/فارغة: أبعاد كبيرة وحجم ضئيل (العربية: 0.007 بايت/بكسل)
  if (width * height > 200_000 && bpp < 0.025)
    return { ok: false, reason: 'near-blank', width, height, bytes: buf.length, bpp };
  return { ok: true, width, height, bytes: buf.length, bpp };
}

// صورة حقيقية: GET فعلي + نوع صورة + فحص بايتات (لا HEAD ولا 200 فقط)
async function verifyPhoto(fetchFn, url) {
  if (!url || !/^https?:\/\//i.test(url) || looksLikeLogo(url)) return false;
  try {
    const res = await fetchWithTimeout(fetchFn, url, { method: 'GET', timeoutMs: 10000 });
    const status = res.status ?? (res.ok ? 200 : 0);
    if (status < 200 || status >= 300) return false;
    const ct = contentType(res);
    if (ct && !ct.startsWith('image/')) return false;
    if (typeof res.arrayBuffer !== 'function') return false;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 10 * 1024 * 1024) return false;
    return inspectImageBytes(buf).ok;
  } catch { return false; }
}

// صور داخل صفحة المصدر يذكر نصها البديل اسم الشخصية/لقبها —
// مرشحة موثقة لا صور مقالات مجاورة لأشخاص آخرين
function extractInlineImages(html, baseUrl, hints) {
  const needles = (hints || []).map((h) => String(h || '').trim().toLowerCase())
    .filter((h) => h.length >= 3);
  if (!needles.length) return [];
  const out = [];
  for (const m of String(html || '').matchAll(/<img\b[^>]*>/gi)) {
    const tag = m[0];
    const alt = decodeEntities((tag.match(/\balt=["']([^"']*)["']/i) || [])[1] || '').toLowerCase();
    if (!needles.some((n) => alt.includes(n))) continue;
    let src = (tag.match(/\b(?:src|data-src|data-lazy-src)=["']([^"']+)["']/i) || [])[1];
    if (!src || src.startsWith('data:')) continue;
    src = decodeEntities(src);
    // رابط وسيط Next.js يحمل الأصل في url= — الأصل أولى إن كان حياً، والوسيط بديل
    try {
      const abs = new URL(src, baseUrl);
      const inner = abs.searchParams.get('url');
      if (inner && /^https?:\/\//i.test(inner)) out.push(inner);
      out.push(abs.href);
    } catch { /* تجاهل */ }
  }
  return out;
}

// مفتاح صورة للتكرار: نفس الصورة بأحجام مختلفة (width/height) = مرشحة واحدة
function photoKey(url) {
  try {
    let u = new URL(url);
    const inner = u.searchParams.get('url'); // وسيط Next.js = نفس الصورة الأصلية
    if (inner && /^https?:\/\//i.test(inner)) u = new URL(inner);
    for (const k of [...u.searchParams.keys()])
      if (/^(width|height|w|h|q|quality|smart|focal|auth)$/i.test(k)) u.searchParams.delete(k);
    return (u.hostname + u.pathname + u.search).toLowerCase();
  } catch { return String(url || '').toLowerCase(); }
}

function dedupePhotos(urls) {
  const seen = new Set(), out = [];
  for (const url of urls || []) {
    if (!url || typeof url !== 'string' || looksLikeLogo(url)) continue;
    const key = photoKey(url);
    if (seen.has(key)) continue;
    seen.add(key); out.push(url);
  }
  return out;
}

// جمع حتى 6 صور مرشحة موثقة: الأساسية (ويكيبيديا) + og:image المصادر
// الشغالة + صور داخلها يذكر بديلها الاسم. كلها مجتازة فحص الصورة الحقيقية.
async function collectPhotoCandidates(fetchFn, { primary = [], sources = [], hints = [], max = 6 } = {}) {
  const found = [...(Array.isArray(primary) ? primary : [primary])];
  for (const url of dedupeSources(sources).slice(0, 5)) {
    if (dedupePhotos(found).length >= max + 3) break;
    try {
      const res = await fetchWithTimeout(fetchFn, url, { method: 'GET' });
      const status = res.status ?? (res.ok ? 200 : 0);
      if (status < 200 || status >= 300) continue;
      const ct = contentType(res);
      if (ct && !/text\/html|application\/xhtml/.test(ct)) continue;
      if (typeof res.text !== 'function') continue;
      const html = await res.text();
      const og = extractOgImage(html, url);
      if (og) found.push(og);
      found.push(...extractInlineImages(html, url, hints));
    } catch { /* مصدر فاشل لا يوقف الباقي */ }
  }
  const out = [];
  for (const url of dedupePhotos(found)) {
    if (out.length >= max) break;
    if (await verifyPhoto(fetchFn, url)) out.push(url);
  }
  return out;
}

async function findPhotoFromSources(fetchFn, sourceUrls) {
  const list = await collectPhotoCandidates(fetchFn, { sources: sourceUrls, max: 1 });
  return list[0] || null;
}

module.exports = {
  sourceLabel, sourceLabels, sourceKey, dedupeSources, verifyUrl, cleanSources,
  extractOgImage, extractInlineImages, looksLikeLogo, findPhotoFromSources,
  collectPhotoCandidates, dedupePhotos, verifyPhoto, inspectImageBytes,
};
