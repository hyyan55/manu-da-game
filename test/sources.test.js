'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { sourceLabel, sourceLabels, dedupeSources, verifyUrl, cleanSources,
  extractOgImage, findPhotoFromSources, inspectImageBytes, verifyPhoto } = require('../src/sources');
const { refreshPendingCharacter } = require('../src/learn');
const { Wiki } = require('../src/wiki');

// بايتات JPEG بأبعاد وحجم محددين لفحص الصور النائبة شبه البيضاء
function jpegBytes(width, height, total) {
  const head = Buffer.alloc(21);
  head[0] = 0xff; head[1] = 0xd8; head[2] = 0xff; head[3] = 0xc0;
  head.writeUInt16BE(17, 4); head[6] = 8;
  head.writeUInt16BE(height, 7); head.writeUInt16BE(width, 9);
  return Buffer.concat([head, Buffer.alloc(Math.max(0, total - head.length), 0x5a)]);
}
const REAL_PHOTO = jpegBytes(1200, 630, 158000);   // كصورة ذا ناشيونال الحقيقية
const PLACEHOLDER = jpegBytes(1920, 1079, 15186);  // كشعار العربية على بياض
function res(status, ct, body = '') {
  return { ok: status >= 200 && status < 300, status,
    headers: { get: (h) => (h.toLowerCase() === 'content-type' ? ct : null) },
    text: async () => body, json: async () => ({}),
    arrayBuffer: async () => REAL_PHOTO.buffer.slice(
      REAL_PHOTO.byteOffset, REAL_PHOTO.byteOffset + REAL_PHOTO.length) };
}

test('تسمية المصادر بأسماء مواقعها لا «المصدر» مكررة', () => {
  assert.strictEqual(sourceLabel('https://www.alarabiya.net/x'), 'العربية');
  assert.strictEqual(sourceLabel('https://www.billboardarabia.com/artist-details/x'), 'بيلبورد عربية');
  assert.strictEqual(sourceLabel('https://ar.wikipedia.org/wiki/x'), 'ويكيبيديا العربية');
  assert.strictEqual(sourceLabel('https://www.thenationalnews.com/x'), 'ذا ناشيونال');
  assert.strictEqual(sourceLabel('https://example.com/x'), 'example.com');
});

test('إزالة تكرار المصادر رغم www والشرطة الأخيرة والترميز', () => {
  const out = dedupeSources([
    'https://www.alarabiya.net/a/b',
    'https://alarabiya.net/a/b/',
    'https://www.alarabiya.net/a/%62',
    'https://www.billboardarabia.com/x',
  ]);
  assert.strictEqual(out.length, 2);
});

test('التحقق الحي: الميت يُحذف والشغال يبقى، والصورة يجب أن تكون صورة', async () => {
  const fetchFn = async (url) => {
    if (url.includes('dead')) return res(404, 'text/html');
    if (url.endsWith('.jpg')) return res(200, 'image/jpeg');
    if (url.includes('notimage')) return res(200, 'text/html');
    return res(200, 'text/html; charset=utf-8');
  };
  assert.strictEqual(await verifyUrl(fetchFn, 'https://x.test/dead'), false);
  assert.strictEqual(await verifyUrl(fetchFn, 'https://x.test/alive'), true);
  assert.strictEqual(await verifyUrl(fetchFn, 'https://x.test/pic.jpg', { image: true }), true);
  assert.strictEqual(await verifyUrl(fetchFn, 'https://x.test/notimage', { image: true }), false);
  const cleaned = await cleanSources(fetchFn, [
    'https://x.test/dead', 'https://x.test/alive', 'https://www.x.test/alive/',
  ]);
  assert.deepStrictEqual(cleaned, ['https://x.test/alive']);
});

test('استخراج og:image وبحث الصورة من صفحة المصدر مع رفض الشعار', async () => {
  const html = '<meta property="og:image" content="/img/person.jpg">';
  assert.strictEqual(extractOgImage(html, 'https://news.test/a'),
    'https://news.test/img/person.jpg');
  const fetchFn = async (url) => {
    if (url.includes('logo-page')) {
      return res(200, 'text/html', '<meta property="og:image" content="https://news.test/logo.png">');
    }
    if (url.includes('article')) {
      return res(200, 'text/html', '<meta property="og:image" content="https://cdn.test/soulja.jpg">');
    }
    if (url.endsWith('.jpg')) return res(200, 'image/jpeg');
    return res(404, 'text/html');
  };
  const photo = await findPhotoFromSources(fetchFn,
    ['https://news.test/logo-page', 'https://news.test/article']);
  assert.strictEqual(photo, 'https://cdn.test/soulja.jpg');
});

test('فحص الصورة: شعار شبه أبيض يُرفض وصورة حقيقية تُقبل', async () => {
  assert.strictEqual(inspectImageBytes(PLACEHOLDER).ok, false);
  assert.strictEqual(inspectImageBytes(PLACEHOLDER).reason, 'near-blank');
  assert.strictEqual(inspectImageBytes(REAL_PHOTO).ok, true);
  assert.strictEqual(inspectImageBytes(Buffer.from('<html>404</html>')).ok, false);
  const fetchFn = async (url) => {
    const r = res(200, 'image/jpeg');
    if (url.includes('placeholder')) r.arrayBuffer = async () => PLACEHOLDER;
    return r;
  };
  assert.strictEqual(await verifyPhoto(fetchFn, 'https://cdn.test/placeholder.jpg'), false);
  assert.strictEqual(await verifyPhoto(fetchFn, 'https://cdn.test/logo.png'), false);
  assert.strictEqual(await verifyPhoto(fetchFn, 'https://cdn.test/person.jpg'), true);
});

test('مصدر مكرر الاسم يُميَّز بوصف صفحته ولا يتكرر بمعاملات تتبع', () => {
  const out = sourceLabels([
    'https://www.billboardarabia.com/artist-details/%D8%B3%D9%88%D9%84%D8%AC%D8%A7?utm_source=share',
    'https://billboardarabia.com/artist-details/سولجا/',
    'https://www.billboardarabia.com/news/soulja-cairo',
    'https://www.thenationalnews.com/arts/x',
  ]);
  assert.strictEqual(out.length, 3);
  assert.strictEqual(new Set(out.map((o) => o.label)).size, 3, out.map((o) => o.label).join(' | '));
  assert.ok(out[0].label.includes('صفحة الفنان'));
  assert.strictEqual(out[2].label, 'ذا ناشيونال');
});

test('سولجا: صورة حقيقية ومصادر مصححة شغالة من البيانات الموثقة', async () => {
  const fetchFn = async (url) => {
    if (url.includes('thenationalnews.com/arts')) return res(200, 'text/html',
      '<meta property="og:image" content="https://www.thenationalnews.com/resizer/v2/AAA.jpeg?width=1200">' +
      '<img alt="Soulja aims to bring Sudanese music" src="https://www.thenationalnews.com/resizer/v2/BBB.jpg?width=400">' +
      '<img alt="Soulja says moving often" src="https://www.thenationalnews.com/resizer/v2/CCC.jpeg?width=400">' +
      '<img alt="Ibrahim Maalouf" src="https://www.thenationalnews.com/resizer/v2/DDD.jpg">');
    return res(200, url.includes('resizer') ? 'image/jpeg' : 'text/html');
  };
  const wiki = new Wiki({}, fetchFn);
  const found = await wiki.lookup('سولجا');
  assert.ok(found.photoCandidates.length >= 3, 'عدة صور مرشحة: ' + found.photoCandidates.length);
  assert.ok(!found.photoCandidates.some((u) => u.includes('DDD')), 'لا صورة شخص آخر');
  assert.ok(found.photoUrl && found.photoUrl.includes('thenationalnews.com'), found.photoUrl);
  assert.ok(!found.photoUrl.includes('alarabiya'), 'لا شعار العربية');
  assert.ok(found.sources.some((u) => u.includes('alarabiya.net')));
  assert.ok(found.sources.some((u) => u.includes('billboardarabia.com')));
  // لا رابط العربية المكسور القديم (إلى القاهرة بلا لام)
  assert.ok(!found.sources.some((u) => u.includes('%D8%A7%D9%82%D8%A7%D9%87%D8%B1%D8%A9')));
});

test('تحديث المنتظر عند فتح الأدمن: صورة سولجا وحذف المصدر الميت', async () => {
  const fetchFn = async (url) => {
    if (url.includes('%D8%A7%D9%82%D8%A7%D9%87%D8%B1%D8%A9')) return res(404, 'text/html');
    if (url.includes('vid.alarabiya.net')) { // الشعار النائب القديم في البطاقة
      const r = res(200, 'image/jpeg'); r.arrayBuffer = async () => PLACEHOLDER; return r;
    }
    if (url.includes('thenationalnews.com/resizer')) return res(200, 'image/jpeg');
    return res(200, 'text/html');
  };
  const wiki = new Wiki({}, fetchFn);
  let saved = null;
  const store = { updateCharacter: async (slug, patch) => { saved = { slug, ...patch }; return saved; } };
  const pending = {
    slug: 'soulja-1', name: 'أسامة أشرف «سولجا»',
    photoUrl: 'https://vid.alarabiya.net/images/x.jpg', // شعار نائب يجب استبداله
    sources: [
      'https://www.alarabiya.net/culture-and-art/2026/09/12/x-%D8%A7%D9%82%D8%A7%D9%87%D8%B1%D8%A9',
      'https://www.billboardarabia.com/artist-details/%D8%B3%D9%88%D9%84%D8%AC%D8%A7',
    ],
  };
  const fresh = await refreshPendingCharacter({ store, wiki }, pending);
  assert.ok(fresh.photoUrl && fresh.photoUrl.includes('thenationalnews.com'), fresh.photoUrl);
  assert.ok(!fresh.sources.some((u) => u.includes('%D8%A7%D9%82%D8%A7%D9%87%D8%B1%D8%A9')));
  assert.ok(fresh.sources.some((u) => u.includes('alarabiya.net')));
  assert.ok(saved && saved.photoUrl === fresh.photoUrl, 'حُفظ التحديث في القاعدة');
});

test('أدمن مضغوط: عنوان سطر واحد ووصف سطرين وبلا تعديل JSON', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'admin.html'), 'utf8');
  assert.ok(html.includes('<h1>لوحة المشرف</h1>'));
  assert.ok(/white-space:\s*nowrap/.test(html), 'العنوان لا يلتف');
  assert.ok(html.includes('-webkit-line-clamp: 2'), 'الوصف سطران');
  assert.ok(html.includes('المزيد'));
  assert.ok(!html.includes("el('a', null, 'المصدر ↗')"), 'لا مصدر مكرر الاسم');
  assert.ok(!html.includes("el('details')"), 'لا details أصلاً');
  assert.ok(!html.includes('تعديل متقدم') &&
    (html.match(/<textarea/g) || []).length === 1 &&
    html.includes('id="announcement-text"'),
    'لا تعديل JSON في الأدمن أبداً (textarea وحيدة لرسالة المستخدمين)');
  assert.ok(html.includes('[hidden] { display: none !important; }'), 'hidden يُخفى فعلاً');
  assert.ok(html.includes('photo-grid'), 'شبكة صور مرشحة');
  assert.ok(html.includes('object-position: 50% 12%'), 'قص يركز على الوجه');
  assert.ok(html.includes('position: sticky'), 'أزرار ثابتة');
});
