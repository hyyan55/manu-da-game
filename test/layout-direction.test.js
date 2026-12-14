'use strict';
// اتجاه المشهد زي أكيناتور: في RTL العمود الأول يمين الشاشة والثاني يسارها،
// فالجنّي لازم يكون المنطقة الثانية دائماً (يساراً) والفقاعة/السؤال يمينه، في كل الشاشات.
// شاشة البداية كانت وحدها معكوسة ("genie speech") فظهر الجنّي يميناً («مالو مشقلب»).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const css = fs.readFileSync(path.join(__dirname, '..', 'public', 'styles.css'), 'utf8');

test('الجنّي يسار الشاشة في كل الشاشات', () => {
  assert.ok(!css.includes('"genie speech"'), 'بقيت مناطق معكوسة تضع الجنّي يميناً');
  assert.ok(!css.includes('"genie panel"'), 'بقيت مناطق معكوسة تضع الجنّي يميناً');
  // الافتراضي (إعلان/غلبتني) والبداية: الفقاعة يميناً والجنّي يساراً
  assert.strictEqual((css.match(/"speech genie"/g) || []).length, 2, 'البداية والافتراضي: speech يميناً وgenie يساراً');
  // السؤال: اللوحة يميناً والجنّي يساراً
  assert.ok(css.includes('"panel genie"'), 'شاشة السؤال: panel يميناً وgenie يساراً');
});

test('صورة الجنّي غير معكوسة وذيل الفقاعة يشير إليه يساراً', () => {
  assert.ok(!/scaleX\(-1\)|scale\(-1/.test(css), 'وجد انعكاس أفقي على الصورة');
  assert.ok(/\.speech::after \{[^}]*left: -8px/.test(css), 'ذيل الفقاعة على يسارها نحو الجنّي');
  assert.ok(!css.includes('right: -8px'), 'بقي ذيل فقاعة معكوس من التخطيط القديم');
});
