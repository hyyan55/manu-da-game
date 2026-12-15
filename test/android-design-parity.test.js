'use strict';
// مطابقة تصميم التطبيق Native مع الموقع (public/styles.css) شاشة بشاشة:
// الفرق الوحيد المسموح بانر الإعلانات وزر الإعدادات وحول. لا لوحة تحكم
// في التطبيق، لا زر إيقاف إعلانات، جنّي واحد بلا وجه شبحي، سؤال كامل
// بلا قص، تعابير مستقرة والغضب عند «لا».
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const main = read('android/app/src/main/res/layout/activity_main.xml');
const about = read('android/app/src/main/res/layout/activity_about.xml');
const activity = read('android/app/src/main/java/com/hayyan/manuda/ui/MainActivity.java');
const css = read('public/styles.css');

test('نصوص الموقع حرفياً في التطبيق', () => {
  for (const text of [
    'حبابك، فكّر في شخصية',
    '١٧٨ شخصية سودانية بصورها',
    'خمّن الشخصية السودانية',
    'فكّر في شخصية سودانية مشهورة، وأنا حأخمّنها بأسئلة بسيطة.',
    'غلبتني المرة دي',
    'كانت منو؟ اكتب اسمها عشان أتعلمها.',
    'غلط، كمّل',
    'منو ده؟ — لعبة تخمين الشخصيات السودانية',
  ]) assert.ok(main.includes(text), `نص مفقود: ${text}`);
});

test('مساحة علوية بسيطة 30dp للتناسق بطلب المستخدم في الشاشتين', () => {
  assert.match(css, /padding: max\(18px/);
  assert.ok(main.includes('android:paddingTop="30dp"'));
  assert.ok(about.includes('android:paddingTop="30dp"'));
  assert.ok(!main.includes('paddingTop="36dp"') && !about.includes('paddingTop="44dp"'));
});

test('جنّي واحد فقط بأحجام الموقع لكل شاشة وبلا ظل مستطيل', () => {
  assert.strictEqual((main.match(/@\+id\/genieImage/g) || []).length, 1);
  assert.ok(!/genieImage[^>]*elevation/.test(main), 'ظل مستطيل خلف الجنّي الشفاف');
  // بداية 166×320، سؤال 152×293، إعلان/غلبتني 132×254
  assert.match(activity, /start \? 166 : question \? 152 : 132/);
  assert.match(activity, /start \? 320 : question \? 293 : 254/);
  // قاعدتا الشاشات الضيقة والقصيرة كما في CSS
  assert.match(activity, /widthDp <= 380/);
  assert.match(activity, /heightDp <= 700/);
  // تبديل فوري لصورة واحدة بلا طبقة تحتية
  assert.match(activity, /genieImage\.setImageBitmap\(next\)/);
  assert.ok(!activity.includes('genieImage.setAlpha(0'), 'تلاشي يصنع وجهاً شبحياً');
});

test('فقاعة بذيل وصندوق سؤال بشريط رقم وذيل وسؤال بلا قص', () => {
  assert.ok(main.includes('@drawable/bg_tail'), 'ذيل الفقاعة/السؤال مفقود');
  assert.ok(main.includes('@drawable/bg_qnum'), 'شريط رقم السؤال بزوايا مفقود');
  assert.ok(main.includes('@drawable/bg_qbox'));
  assert.ok(!main.includes('ellipsize'), 'قص نص السؤال');
  assert.ok(!main.slice(main.indexOf('@+id/questionText'), main.indexOf('@+id/questionText') + 500).includes('maxLines'), 'قص نص السؤال');
  assert.match(main, /progressTint="@color\/red"/, 'شريط التقدم أحمر كما في الموقع');
});

test('إجابات خفيفة بفواصل وزر غلط أبيض لا أحمر', () => {
  assert.ok(main.includes('@drawable/bg_answers'));
  assert.ok((main.match(/android:background="@color\/paper2"\/>/g) || []).length >= 4,
    'فواصل بين الإجابات');
  const wrong = main.slice(main.indexOf('@+id/wrongButton'));
  assert.ok(wrong.slice(0, 700).includes('backgroundTint="@color/white"'), 'زر غلط أبيض كما الموقع');
  assert.ok(wrong.slice(0, 700).includes('غلط، كمّل') && wrong.slice(0, 700).includes('minWidth="0dp"'), 'نص غلط كمّل كامل بلا قص');
  assert.ok(!wrong.slice(0, 600).includes('backgroundTint="@color/red"'),
    'زر غلط أحمر والموقع أبيض بحد فاتح');
  assert.ok(read('android/app/src/main/res/drawable/bg_wrong.xml').includes('@color/white'));
});

test('صورة الإعلان بإطار أخضر وحلقة بيضاء وزوايا كما في الموقع', () => {
  assert.ok(main.includes('ShapeableImageView'));
  assert.ok(main.includes('@drawable/bg_photo_ring'));
  assert.match(main, /strokeColor="@color\/green" app:strokeWidth="4dp"/);
  assert.ok(read('android/app/src/main/res/values/styles.xml').includes('22dp'));
});

test('لا لوحة تحكم ولا زر إيقاف إعلانات، والبانر 100dp هو الفرق', () => {
  const layouts = main + about;
  assert.ok(!/admin/i.test(layouts), 'عنصر إدارة في التطبيق');
  assert.ok(!layouts.includes('إيقاف الإعلانات') && !layouts.includes('تعطيل الإعلانات'));
  assert.match(main, /bannerContainer[\s\S]*?100dp/);
});

test('تعابير مستقرة والغضب عند لا وغالباً لا', () => {
  assert.match(activity, /"no"\.equals\(answer\) \|\| "probably_no"\.equals\(answer\)\) setMood\("angry"\)/);
  assert.match(activity, /!"sorry"\.equals\(vm\.mood\) && !"angry"\.equals\(vm\.mood\)/);
  assert.ok(!/postDelayed|Timer/.test(activity), 'مؤقت يعيد التعبير');
});

test('خصوصية التطبيق مطابقة لنص الموقع', () => {
  const site = read('public/privacy.html');
  const app = read('android/app/src/main/assets/privacy.txt').trim();
  assert.ok(site.includes(app), 'نص الخصوصية مختلف عن الموقع');
});
