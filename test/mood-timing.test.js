'use strict';
// توقيت التعابير زي أكيناتور: التعبير ثابت طوال السؤال ولا يتغير إلا بعد إجابة اللاعب.
// يثبت غياب أي مؤقّت يعيد التعبير للافتراضي بعد ثوانٍ (المؤقّت الوحيد المسموح تنظيف التلاشي المتداخل).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const appJs = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

test('لا مؤقّت يعيد التعبير بعد ثوانٍ', () => {
  assert.ok(!/setTimeout\([^)]*setMood/.test(appJs), 'وجد مؤقّت يبدّل التعبير');
  assert.ok(!appJs.includes('1600') && !appJs.includes('2200'), 'بقيت مدد مؤقّتات التعبير القديمة');
  const timers = appJs.match(/setTimeout/g) || [];
  assert.strictEqual(timers.length, 1, 'المؤقّت الوحيد المسموح هو تنظيف التلاشي المتداخل');
});

test('التعبير يتغير مع انتقال الحالة فقط', () => {
  assert.ok(appJs.includes("setMood('unsure')"), 'حيرة عند ما عارف');
  assert.ok(appJs.includes("setMood('sorry')"), 'اعتذار عند المواصلة');
  assert.ok(appJs.includes("setMood('happy')"), 'فرح عند الإعلان');
  assert.ok(appJs.includes("setMood('sad')"), 'استسلام عند غلبتني');
});

test('غضب وتفكير عند لا وغالباً لا، ثابت للسؤال التالي', () => {
  assert.ok(appJs.includes("btn.dataset.answer === 'no'"), 'لا تثير الغضب');
  assert.ok(appJs.includes("btn.dataset.answer === 'probably_no'"), 'غالباً لا تثير الغضب');
  assert.ok(appJs.includes("setMood('angry')"), 'مزاج الغضب');
  assert.ok(appJs.includes("angry: 'angry'"), 'وجه الغضب في خريطة التعابير');
  // render لا يمسح الغضب عند عرض السؤال التالي
  assert.ok(appJs.includes("['sorry', 'angry', 'unsure']"), 'الغضب والحيرة محفوظان عند عرض السؤال التالي');
  const indexHtml = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  assert.ok(indexHtml.includes('rel="preload" as="image" href="assets/char-angry.svg"'), 'تحميل مسبق لوجه الغضب');
  assert.ok(indexHtml.includes('class="face f-angry" src="assets/char-angry.svg"'), 'صورة وجه الغضب بنفس المقاس');
  assert.ok(fs.existsSync(path.join(__dirname, '..', 'public', 'assets', 'char-angry.svg')), 'أصل وجه الغضب موجود');
});
