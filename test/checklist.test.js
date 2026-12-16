'use strict';
// قائمة تنبيهات المستخدم السابقة — فحص آلي لكل بند قابل للفحص
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const index = read('public/index.html'), app = read('public/app.js'),
  css = read('public/styles.css'), admin = read('public/admin.html'),
  server = read('src/app.js');

test('ذاكرة صامتة: لا واجهة معلومات مجمعة/ثقة/تاريخ إجابات', () => {
  for (const bad of ['المعروف حتى الآن', 'ثقة', 'سجل الإجابات', 'مرشحون', 'confidence'])
    assert.ok(!index.includes(bad) && !app.includes(bad), bad);
});

test('إعلان تصريحي ومواصلة غلط كمّل', () => {
  assert.ok(server.includes('الشخصية هي ${c.name}'));
  assert.ok(!server.includes('${c.name}؟'), 'لا سؤال متردد');
  assert.ok(index.includes('غلط، كمّل') && index.includes('صح!'));
  assert.ok(server.includes('reject-announce'));
});

test('صور: عدة مرشحات وقص وجه وافتراضية عند الغياب فقط', () => {
  assert.ok(admin.includes('photo-grid') && admin.includes('اختر الصورة المناسبة'));
  assert.ok(admin.includes('object-position: 50% 12%'));
  assert.ok(css.includes('object-position: 50% 12%'), 'إعلان يركز على الوجه');
  assert.ok(admin.includes('default-avatar.svg'));
  assert.ok(admin.includes('verify-photo'), 'رابط يدوي متحقق منه');
});

test('أدمن: لا تعديل JSON أبداً وأزرار واضحة وبلا كاش', () => {
  assert.ok(!admin.includes('تعديل متقدم'), 'لا زر تعديل متقدم');
  assert.ok(!admin.includes('json-toggle') && (admin.match(/<textarea/g) || []).length === 1,
    'لا حاوية JSON في الصفحة ولا سكربتها');
  assert.ok(admin.includes('[hidden] { display: none !important; }'));
  assert.ok(server.includes("Cache-Control', 'no-store'"), 'صفحة الأدمن بلا كاش');
  assert.ok(admin.includes('اعتماد') && admin.includes('رفض'));
});

test('تخطيط أكيناتور فاتح وترحيب وجني يساراً غير مشقلب', () => {
  assert.ok(index.includes('حبابك، فكّر في شخصية'));
  assert.ok(!css.includes('scaleX(-1)') && !index.includes('scaleX(-1)'));
  assert.ok(css.includes('--sky') || /#bfe3f7|#d9eefb|sky/i.test(css), 'ألوان فاتحة');
  for (const a of ['نعم', 'لا', 'ما عارف', 'غالباً نعم', 'غالباً لا'])
    assert.ok(index.includes(a), a);
});

test('تعابير محملة مسبقاً وغضب عند لا وبلا مؤقت إخفاء', () => {
  for (const f of ['welcome', 'thinking', 'happy', 'puzzled', 'angry'])
    assert.ok(index.includes(`rel="preload" as="image" href="assets/char-${f}.svg"`), f);
  assert.ok(app.includes('angry'));
  assert.ok(!/setTimeout\([^)]*setMood/.test(app), 'لا مؤقت يعيد التعبير');
});

test('كل صورة في الصفحات مقيدة الحجم', () => {
  for (const html of [index, admin]) {
    for (const m of html.matchAll(/<img\b[^>]*>/g)) {
      assert.ok(/width=/.test(m[0]) && /height=/.test(m[0]), m[0]);
    }
  }
  assert.ok(/img\s*\{[^}]*max-width:\s*100%/.test(css) || admin.includes('max-width'));
});
