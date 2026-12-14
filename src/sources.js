'use strict';
const dns = require('node:dns');
const net = require('node:net');
// مصادر وصور التعلم: تسمية باسم الموقع، إزالة تكرار، تحقق حي من الروابط،
// واستخراج og:image من صفحات المصادر الموثوقة عند غياب صورة ويكيبيديا،
// وحل روابط المشاركة/الصفحات التي يلصقها المشرف يدوياً بأمان (SSRF).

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

function inspectImageBytes(input, totalBytes) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input || []);
  // فحص بثّي جزئي: الرأس يكفي للأبعاد، والحجم الكلي لحساب بايت/بكسل —
  // صورة حقيقية كبيرة لا تُرفض لمجرد كبرها ولا تُحمّل كاملة في الذاكرة
  const total = Math.max(buf.length, totalBytes || 0);
  const dims = imageDimensions(buf);
  if (!dims || !dims.width || !dims.height)
    return { ok: false, reason: 'not-image', bytes: total };
  const { width, height } = dims;
  const bpp = total / (width * height);
  const aspect = width / height;
  if (Math.min(width, height) < 180) return { ok: false, reason: 'too-small', width, height, bytes: total, bpp };
  if (aspect > 3.2 || aspect < 0.31) return { ok: false, reason: 'logo-aspect', width, height, bytes: total, bpp };
  if (total < 6000) return { ok: false, reason: 'tiny-file', width, height, bytes: total, bpp };
  // شبه بيضاء/فارغة: أبعاد كبيرة وحجم ضئيل (العربية: 0.007 بايت/بكسل)
  if (width * height > 200_000 && bpp < 0.025)
    return { ok: false, reason: 'near-blank', width, height, bytes: total, bpp };
  return { ok: true, width, height, bytes: total, bpp };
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
    const { buf, total } = await readPartial(res,
      { keep: 1024 * 1024, maxTotal: 80 * 1024 * 1024 });
    return inspectImageBytes(buf, total).ok;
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

// ---------- حل رابط مشاركة/صفحة يلصقه المشرف يدوياً ----------
// رابط share.google ونحوه صفحة لا صورة مباشرة: نتبع التحويلات يدوياً
// بحد أقصى ومهلة إجمالية، ونتحقق أن كل قفزة لعنوان عام (منع SSRF:
// لا localhost ولا عناوين خاصة/محجوزة ولا اسم يتحلل إليها)، ثم نستخرج
// og:image/twitter:image أو الصورة الرئيسية ونفحص بايتاتها كالمعتاد.

function isPublicIp(ip) {
  const kind = net.isIP(ip);
  if (kind === 4) {
    const [a, b, c] = ip.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;      // CGNAT
    if (a === 169 && b === 254) return false;                  // link-local/ميتاداتا
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)) ||
        (b === 88 && c === 99))) return false;
    if (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) return false;
    if (a === 203 && b === 0 && c === 113) return false;      // TEST-NET-3
    return true;
  }
  if (kind === 6) {
    const h = ip.toLowerCase().replace(/^\[|\]$/g, '');
    if (h === '::' || h === '::1') return false;
    const mapped = h.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPublicIp(mapped[1]);
    const head = h.split(':')[0];
    const first = parseInt(head || '0', 16);
    if ((first & 0xffc0) === 0xfe80) return false;             // fe80::/10
    if ((first & 0xfe00) === 0xfc00) return false;             // fc00::/7
    if ((first & 0xff00) === 0xff00) return false;             // multicast
    if (h.startsWith('2001:db8:') || h === '2001:db8::') return false;
    return true;
  }
  return false;
}

// عنوان عام آمن للجلب؟ يرجع URL أو يرمي {reason}
async function assertPublicUrl(raw, lookup) {
  let u;
  try { u = new URL(String(raw || '').trim()); } catch { throw { reason: 'invalid-url' }; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password)
    throw { reason: 'invalid-url' };
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') ||
      host.endsWith('.local') || host.endsWith('.internal') || !host.includes('.'))
    throw { reason: 'blocked-address' };
  if (net.isIP(host)) {
    if (!isPublicIp(host)) throw { reason: 'blocked-address' };
    return u;
  }
  // الاسم يجب أن يتحلل لعناوين عامة فقط (منع إعادة ربط DNS لعنوان داخلي)
  let addrs;
  try {
    addrs = await (lookup || ((h) => dns.promises.lookup(h, { all: true, verbatim: true })))(host);
  } catch { throw { reason: 'unreachable' }; }
  const list = (Array.isArray(addrs) ? addrs : [addrs])
    .map((a) => (typeof a === 'string' ? a : a && a.address)).filter(Boolean);
  if (!list.length || !list.every(isPublicIp)) throw { reason: 'blocked-address' };
  return u;
}

// جلب آمن: تحويلات يدوية محدودة، كل قفزة تُفحص، ومهلة إجمالية واحدة
async function safeFetch(fetchFn, rawUrl, { lookup, timeoutMs = 12000, maxRedirects = 5 } = {}) {
  const deadline = Date.now() + timeoutMs;
  let current = rawUrl;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const u = await assertPublicUrl(current, lookup);
    const left = deadline - Date.now();
    if (left <= 0) throw { reason: 'timeout' };
    let res;
    try {
      res = await fetchFn(u.href, { method: 'GET', redirect: 'manual',
        headers: { ...UA, accept: 'image/*,text/html;q=0.9,*/*;q=0.5' },
        signal: AbortSignal.timeout(left) });
    } catch (e) {
      throw { reason: (e && (e.name === 'TimeoutError' || e.name === 'AbortError'))
        ? 'timeout' : 'unreachable' };
    }
    const status = res.status ?? (res.ok ? 200 : 0);
    if ([301, 302, 303, 307, 308].includes(status)) {
      const loc = res.headers?.get?.('location');
      if (!loc) throw { reason: 'http-' + status };
      if (hop === maxRedirects) throw { reason: 'too-many-redirects' };
      try { current = new URL(loc, u.href).href; } catch { throw { reason: 'invalid-url' }; }
      continue;
    }
    return { res, status, finalUrl: u.href };
  }
  throw { reason: 'too-many-redirects' };
}

// قراءة جسم بسقف حجم: لا صفحة/صورة عملاقة تستنزف الذاكرة
async function readCapped(res, cap) {
  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    const chunks = []; let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > cap) { try { await reader.cancel(); } catch { /* تجاهل */ }
        throw { reason: 'too-large' }; }
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks);
  }
  if (typeof res.arrayBuffer === 'function') {
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > cap) throw { reason: 'too-large' };
    return buf;
  }
  if (typeof res.text === 'function') {
    const buf = Buffer.from(await res.text());
    if (buf.length > cap) throw { reason: 'too-large' };
    return buf;
  }
  throw { reason: 'unreachable' };
}

// قراءة جزئية بثّية: نحتفظ بالرأس فقط ونعدّ الحجم الكلي دون تخزينه،
// فلا صورة/صفحة عملاقة تستنزف الذاكرة ولا تُرفض صورة حقيقية لكبرها.
// stopAtKeep: للصفحات يكفي الرأس (og:image فيه) فنوقف القراءة مبكراً.
async function readPartial(res, { keep = 1024 * 1024, maxTotal = 80 * 1024 * 1024,
  stopAtKeep = false } = {}) {
  if (res.body && typeof res.body.getReader === 'function') {
    const reader = res.body.getReader();
    const chunks = []; let kept = 0, total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > maxTotal) { try { await reader.cancel(); } catch { /* تجاهل */ }
        throw { reason: 'too-large' }; }
      if (kept < keep) {
        const slice = value.subarray(0, keep - kept);
        chunks.push(Buffer.from(slice)); kept += slice.length;
        if (stopAtKeep && kept >= keep) {
          try { await reader.cancel(); } catch { /* تجاهل */ }
          break;
        }
      }
    }
    return { buf: Buffer.concat(chunks), total };
  }
  let buf;
  if (typeof res.arrayBuffer === 'function')
    buf = Buffer.from(await res.arrayBuffer());
  else if (typeof res.text === 'function')
    buf = Buffer.from(await res.text());
  else throw { reason: 'unreachable' };
  if (buf.length > maxTotal) throw { reason: 'too-large' };
  return { buf: buf.subarray(0, keep), total: buf.length };
}

// نسخة أصغر من نفس صورة pinimg إن وُجدت (originals/1200x -> 736x):
// أخف على الهاتف ونفس الصورة، وتُفضّل على الأصلية العملاقة
function pinimgSmaller(url) {
  try {
    const u = new URL(url);
    if (!/(^|\.)pinimg\.com$/i.test(u.hostname)) return null;
    const m = u.pathname.match(/^\/(originals|(\d+)x)\/(.+)$/);
    if (!m || (m[2] && Number(m[2]) <= 736)) return null;
    u.pathname = '/736x/' + m[3];
    return u.href;
  } catch { return null; }
}

// مرشحات الصورة من صفحة نهائية: og/twitter أولاً، ثم رابط صورة مضمّن
// في معاملات الرابط/الصفحة (نتائج صور Google: imgurl=)، ثم أكبر <img>
function pageImageCandidates(html, finalUrl) {
  const out = [];
  const push = (raw) => {
    if (!raw) return;
    try {
      const abs = new URL(decodeEntities(String(raw).trim()), finalUrl);
      if (/^https?:$/.test(abs.protocol) && !looksLikeLogo(abs.href) &&
          !out.includes(abs.href)) out.push(abs.href);
    } catch { /* تجاهل */ }
  };
  push(extractOgImage(html, finalUrl));
  try {
    const q = new URL(finalUrl).searchParams;
    for (const k of ['imgurl', 'image_url', 'imageUrl', 'img_url', 'url'])
      if (q.get(k) && /\.(jpe?g|png|webp|gif)(\?|$)/i.test(q.get(k))) push(q.get(k));
  } catch { /* تجاهل */ }
  for (const m of String(html || '').matchAll(
      /[?&](?:imgurl|image_url|img_url)=([^&"'<> ]+)/gi)) {
    try { push(decodeURIComponent(m[1])); } catch { push(m[1]); }
  }
  const imgs = [];
  for (const m of String(html || '').matchAll(/<img\b[^>]*>/gi)) {
    const tag = m[0];
    const src = (tag.match(/\b(?:src|data-src|data-lazy-src)=["']([^"']+)["']/i) || [])[1];
    if (!src || src.startsWith('data:')) continue;
    const w = Number((tag.match(/\bwidth=["']?(\d+)/i) || [])[1] || 0);
    const h = Number((tag.match(/\bheight=["']?(\d+)/i) || [])[1] || 0);
    imgs.push({ src, area: w * h });
  }
  imgs.sort((a, b) => b.area - a.area);
  for (const i of imgs.slice(0, 6)) push(i.src);
  return out.slice(0, 8);
}

const RESOLVE_MESSAGES = {
  'invalid-url': 'الرابط غير صالح، الصق رابط صورة أو رابط مشاركة كاملاً',
  'blocked-address': 'الرابط يشير لعنوان داخلي/غير عام فحُظر لأمان الخادم',
  'too-many-redirects': 'الرابط يحوّل مرات كثيرة فتوقفنا، جرّب رابط الصورة المباشر',
  'timeout': 'انتهت مهلة جلب الرابط، حاول مجدداً',
  'unreachable': 'تعذّر الوصول للرابط، تأكد أنه شغال وحاول مجدداً',
  'too-large': 'الملف المرتبط ضخم جداً (أكبر من 80MB) فلا يصلح صورة شخصية',
  'no-image-in-page': 'فتحنا الرابط لكن ما لقينا صورة رئيسية في الصفحة، الصق رابط الصورة المباشر',
  'image-not-real': 'الصورة المستخرجة ليست صورة حقيقية صالحة (شعار/نائبة/صغيرة)',
  'not-image': 'الرابط لا يشير لصورة ولا لصفحة فيها صورة',
};

// حل رابط يدوي: صورة مباشرة أو صفحة/مشاركة -> رابط صورة حقيقية مختارة
async function resolvePhotoLink(fetchFn, rawUrl, opts = {}) {
  const fail = (reason) => ({ ok: false, url: null, reason,
    message: RESOLVE_MESSAGES[reason] ||
      (reason.startsWith('http-')
        ? 'الرابط رد بخطأ ' + reason.slice(5) + '، تأكد أنه شغال'
        : 'الرابط ليس صورة حقيقية شغالة') });
  let first;
  try { first = await safeFetch(fetchFn, rawUrl, opts); }
  catch (e) { return fail((e && e.reason) || 'unreachable'); }
  if (first.status < 200 || first.status >= 300) return fail('http-' + first.status);
  const ct = contentType(first.res);
  try {
    if (ct.startsWith('image/')) {
      if (looksLikeLogo(first.finalUrl)) return fail('image-not-real');
      const { buf, total } = await readPartial(first.res,
        { keep: 1024 * 1024, maxTotal: 80 * 1024 * 1024 });
      if (!inspectImageBytes(buf, total).ok) return fail('image-not-real');
      // نسخة pinimg أصغر من نفس الصورة تُفضّل إن كانت حية وصالحة
      const smaller = pinimgSmaller(first.finalUrl);
      if (smaller && await verifyPhoto(fetchFn, smaller))
        return { ok: true, url: smaller, via: 'direct', message: 'صورة صالحة' };
      return { ok: true, url: first.finalUrl, via: 'direct', message: 'صورة صالحة' };
    }
    if (ct && !/text\/html|application\/xhtml/.test(ct)) return fail('not-image');
    // صفحة Pinterest ونحوها أكبر من 1MB: نقرأ الرأس فقط ولا نرفضها لكبرها
    const html = (await readPartial(first.res,
      { keep: 1536 * 1024, maxTotal: 80 * 1024 * 1024, stopAtKeep: true })).buf.toString('utf8');
    const candidates = pageImageCandidates(html, first.finalUrl);
    if (!candidates.length) return fail('no-image-in-page');
    // نسخة pinimg أصغر تُجرّب قبل الأصلية العملاقة
    const expanded = [];
    for (const cand of candidates) {
      const smaller = pinimgSmaller(cand);
      if (smaller) expanded.push(smaller);
      expanded.push(cand);
    }
    for (const cand of expanded) {
      try {
        const got = await safeFetch(fetchFn, cand, opts);
        if (got.status < 200 || got.status >= 300) continue;
        const ict = contentType(got.res);
        if (ict && !ict.startsWith('image/')) continue;
        const { buf, total } = await readPartial(got.res,
          { keep: 1024 * 1024, maxTotal: 80 * 1024 * 1024 });
        if (inspectImageBytes(buf, total).ok)
          return { ok: true, url: got.finalUrl, via: 'page',
            message: 'استخرجنا الصورة من الرابط وأُضيفت واختيرت ✓' };
      } catch { /* مرشحة فاشلة لا توقف الباقي */ }
    }
    return fail('image-not-real');
  } catch (e) { return fail((e && e.reason) || 'unreachable'); }
}

module.exports = {
  sourceLabel, sourceLabels, sourceKey, dedupeSources, verifyUrl, cleanSources,
  extractOgImage, extractInlineImages, looksLikeLogo, findPhotoFromSources,
  collectPhotoCandidates, dedupePhotos, verifyPhoto, inspectImageBytes, imageDimensions,
  resolvePhotoLink, pageImageCandidates, isPublicIp, assertPublicUrl, pinimgSmaller, readPartial,
};
