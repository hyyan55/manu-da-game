'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { resolvePhotoLink, isPublicIp } = require('../src/sources');

function jpegBytes(width, height, total) {
  const head = Buffer.alloc(21);
  head[0] = 0xff; head[1] = 0xd8; head[2] = 0xff; head[3] = 0xc0;
  head.writeUInt16BE(17, 4); head[6] = 8;
  head.writeUInt16BE(height, 7); head.writeUInt16BE(width, 9);
  return Buffer.concat([head, Buffer.alloc(Math.max(0, total - head.length), 0x5a)]);
}
const REAL = jpegBytes(619, 1102, 120000);
function res(status, ct, body = '', location = null) {
  const buf = Buffer.isBuffer(body) ? body : Buffer.from(body);
  return { ok: status >= 200 && status < 300, status,
    headers: { get: (h) => h.toLowerCase() === 'content-type' ? ct
      : h.toLowerCase() === 'location' ? location : null },
    text: async () => buf.toString('utf8'),
    arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length) };
}
const publicLookup = async () => [{ address: '93.184.216.34', family: 4 }];

test('رابط مشاركة يحوّل لصفحة og:image فتُستخرج الصورة الحقيقية', async () => {
  const fetchFn = async (url, opts) => {
    assert.strictEqual(opts.redirect, 'manual', 'التحويلات تُتبع يدوياً للفحص');
    if (url.includes('share.example')) return res(302, 'text/html', '', 'https://news.example/article');
    if (url.includes('news.example/article')) return res(200, 'text/html',
      '<meta property="og:image" content="https://cdn.example/soulja.jpg">');
    if (url.endsWith('soulja.jpg')) return res(200, 'image/jpeg', REAL);
    return res(404, 'text/html');
  };
  const out = await resolvePhotoLink(fetchFn, 'https://share.example/abc',
    { lookup: publicLookup });
  assert.strictEqual(out.ok, true, out.message);
  assert.strictEqual(out.url, 'https://cdn.example/soulja.jpg');
  assert.strictEqual(out.via, 'page');
});

test('صفحة نتائج صور Google: الصورة من imgurl ولو كان og:image شعاراً', async () => {
  const fetchFn = async (url) => {
    if (url.includes('share.google')) return res(302, 'text/html', '',
      'https://www.google.example/imgres?imgurl=' +
      encodeURIComponent('https://i.pinimg.example/736x/soulja.jpg'));
    if (url.includes('google.example/imgres')) return res(200, 'text/html',
      '<meta property="og:image" content="https://www.google.example/images/logo.png">');
    if (url.endsWith('soulja.jpg')) return res(200, 'image/jpeg', REAL);
    return res(404, 'text/html');
  };
  const out = await resolvePhotoLink(fetchFn, 'https://share.google/xyz',
    { lookup: publicLookup });
  assert.strictEqual(out.ok, true, out.message);
  assert.strictEqual(out.url, 'https://i.pinimg.example/736x/soulja.jpg');
});

test('صورة مباشرة تبقى تعمل، وصفحة بلا صورة رسالتها واضحة', async () => {
  const fetchFn = async (url) => url.endsWith('.jpg')
    ? res(200, 'image/jpeg', REAL)
    : res(200, 'text/html', '<html><body>نص فقط</body></html>');
  const direct = await resolvePhotoLink(fetchFn, 'https://cdn.example/a.jpg',
    { lookup: publicLookup });
  assert.strictEqual(direct.ok, true);
  assert.strictEqual(direct.via, 'direct');
  const empty = await resolvePhotoLink(fetchFn, 'https://news.example/empty',
    { lookup: publicLookup });
  assert.strictEqual(empty.ok, false);
  assert.strictEqual(empty.reason, 'no-image-in-page');
  assert.ok(empty.message.includes('ما لقينا صورة'));
});

test('SSRF: عناوين داخلية محظورة مباشرة وبالتحويل وبالتحلل', async () => {
  let fetched = 0;
  const fetchFn = async (url) => {
    fetched++;
    if (url.includes('share.example')) return res(302, 'text/html', '',
      'http://169.254.169.254/latest/meta-data/');
    return res(200, 'image/jpeg', REAL);
  };
  for (const bad of ['http://127.0.0.1/admin', 'http://[::1]/x.jpg',
      'http://192.168.1.1/x.jpg', 'http://localhost:3000/x.jpg',
      'file:///etc/passwd', 'https://user:pass@cdn.example/a.jpg']) {
    const out = await resolvePhotoLink(fetchFn, bad, { lookup: publicLookup });
    assert.strictEqual(out.ok, false, bad);
  }
  assert.strictEqual(fetched, 0, 'لا جلب أصلاً لعنوان محظور');
  const viaRedirect = await resolvePhotoLink(fetchFn, 'https://share.example/evil',
    { lookup: publicLookup });
  assert.strictEqual(viaRedirect.ok, false);
  assert.strictEqual(viaRedirect.reason, 'blocked-address');
  const rebinding = await resolvePhotoLink(fetchFn, 'https://evil.example/a.jpg',
    { lookup: async () => [{ address: '10.0.0.5', family: 4 }] });
  assert.strictEqual(rebinding.reason, 'blocked-address');
  assert.strictEqual(isPublicIp('8.8.8.8'), true);
  assert.strictEqual(isPublicIp('172.16.0.1'), false);
  assert.strictEqual(isPublicIp('::ffff:127.0.0.1'), false);
});

test('تحويلات لا نهائية تتوقف برسالة واضحة', async () => {
  const fetchFn = async () => res(302, 'text/html', '', 'https://share.example/loop');
  const out = await resolvePhotoLink(fetchFn, 'https://share.example/loop',
    { lookup: publicLookup, maxRedirects: 3 });
  assert.strictEqual(out.ok, false);
  assert.strictEqual(out.reason, 'too-many-redirects');
});
