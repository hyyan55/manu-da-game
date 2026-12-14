'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { sourceLabel, dedupeSources, verifyUrl, cleanSources,
  extractOgImage, findPhotoFromSources } = require('../src/sources');
const { refreshPendingCharacter } = require('../src/learn');
const { Wiki } = require('../src/wiki');

function res(status, ct, body = '') {
  return { ok: status >= 200 && status < 300, status,
    headers: { get: (h) => (h.toLowerCase() === 'content-type' ? ct : null) },
    text: async () => body, json: async () => ({}) };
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

test('سولجا: صورة حقيقية ومصادر مصححة شغالة من البيانات الموثقة', async () => {
  const fetchFn = async (url) => {
    if (url.includes('vid.alarabiya.net')) return res(200, 'image/jpeg');
    return res(200, 'text/html');
  };
  const wiki = new Wiki({}, fetchFn);
  const found = await wiki.lookup('سولجا');
  assert.ok(found.photoUrl && found.photoUrl.includes('vid.alarabiya.net'), found.photoUrl);
  assert.ok(found.sources.some((u) => u.includes('alarabiya.net')));
  assert.ok(found.sources.some((u) => u.includes('billboardarabia.com')));
  // لا رابط العربية المكسور القديم (إلى القاهرة بلا لام)
  assert.ok(!found.sources.some((u) => u.includes('%D8%A7%D9%82%D8%A7%D9%87%D8%B1%D8%A9')));
});

test('تحديث المنتظر عند فتح الأدمن: صورة سولجا وحذف المصدر الميت', async () => {
  const fetchFn = async (url) => {
    if (url.includes('%D8%A7%D9%82%D8%A7%D9%87%D8%B1%D8%A9')) return res(404, 'text/html');
    if (url.includes('vid.alarabiya.net')) return res(200, 'image/jpeg');
    return res(200, 'text/html');
  };
  const wiki = new Wiki({}, fetchFn);
  let saved = null;
  const store = { updateCharacter: async (slug, patch) => { saved = { slug, ...patch }; return saved; } };
  const pending = {
    slug: 'soulja-1', name: 'أسامة أشرف «سولجا»', photoUrl: null,
    sources: [
      'https://www.alarabiya.net/culture-and-art/2026/09/12/x-%D8%A7%D9%82%D8%A7%D9%87%D8%B1%D8%A9',
      'https://www.billboardarabia.com/artist-details/%D8%B3%D9%88%D9%84%D8%AC%D8%A7',
    ],
  };
  const fresh = await refreshPendingCharacter({ store, wiki }, pending);
  assert.ok(fresh.photoUrl && fresh.photoUrl.includes('vid.alarabiya.net'), fresh.photoUrl);
  assert.ok(!fresh.sources.some((u) => u.includes('%D8%A7%D9%82%D8%A7%D9%87%D8%B1%D8%A9')));
  assert.ok(fresh.sources.some((u) => u.includes('alarabiya.net')));
  assert.ok(saved && saved.photoUrl === fresh.photoUrl, 'حُفظ التحديث في القاعدة');
});

test('أدمن مضغوط: عنوان سطر واحد ووصف سطرين وJSON مطوي', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'admin.html'), 'utf8');
  assert.ok(html.includes('<h1>مراجعة المتعلمة</h1>'));
  assert.ok(/white-space:\s*nowrap/.test(html), 'العنوان لا يلتف');
  assert.ok(html.includes('-webkit-line-clamp: 2'), 'الوصف سطران');
  assert.ok(html.includes('المزيد'));
  assert.ok(!html.includes("el('a', null, 'المصدر ↗')"), 'لا مصدر مكرر الاسم');
  assert.ok(!/<details[^>]+open/.test(html), 'JSON مطوي افتراضياً');
  assert.ok(html.includes('position: sticky'), 'أزرار ثابتة');
});
