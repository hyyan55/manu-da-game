'use strict';
const $ = (id) => document.getElementById(id);
const screens = ['start', 'question', 'announce', 'giveup'];
let busy = false;
let lastFailedAction = null;
let lastFailedAutoRetry = false;
const NET = window.ManuNetwork;

// عدد الشخصيات الحقيقي من السيرفر، والرقم المكتوب في الصفحة احتياطي عند فشل الشبكة
(function loadCharacterCount() {
  fetch('/api/health').then((r) => r.json()).then((d) => {
    const n = Number(d && d.characters);
    if (!Number.isFinite(n) || n <= 0) return;
    const arabic = String(n).replace(/[0-9]/g, (c) => '٠١٢٣٤٥٦٧٨٩'[c]);
    const el = $('hint-count');
    if (el) el.textContent = arabic + ' شخصية سودانية بصورها';
  }).catch(() => {});
})();

const SPEECH = {
  welcome: 'حبابك، فكّر في شخصية',
  thinking: 'خليني أفكّر…',
  unsure: 'ما عارف؟ طيب، سؤال تاني',
  happy: 'عرفتها!',
  sad: 'غلبتني… علّمني كانت منو',
  sorry: 'طيب، خليني أكمّل…',
  angry: 'لا؟ طيب، خليني أفكّر أكتر…',
};
const MOOD_FACE = { welcome: 'welcome', thinking: 'thinking', sorry: 'thinking', happy: 'happy', unsure: 'puzzled', sad: 'puzzled', angry: 'angry' };
let faceTimer = null;
// تحميل وفك ترميز التعابير الخمسة مسبقاً حتى لا تختفي الصورة لحظة التبديل
document.querySelectorAll('.face').forEach((img) => { if (img.decode) img.decode().catch(() => {}); });
function setMood(mood) {
  document.body.dataset.mood = mood;
  $('speech').textContent = SPEECH[mood] || '';
  const next = document.querySelector('.face.f-' + (MOOD_FACE[mood] || 'welcome'));
  const current = document.querySelector('.face.on');
  if (!next || next === current) return;
  // تلاشٍ متداخل: القديمة تبقى ظاهرة تماماً تحت الجديدة حتى تكتمل عتامتها، فلا فراغ ولا وميض
  document.querySelectorAll('.face.under').forEach((f) => f.classList.remove('under'));
  if (current) { current.classList.remove('on'); current.classList.add('under'); }
  next.classList.remove('under');
  void next.offsetWidth; // تثبيت الحالة قبل بدء التلاشي
  next.classList.add('on');
  clearTimeout(faceTimer);
  faceTimer = setTimeout(() => {
    document.querySelectorAll('.face.under').forEach((f) => f.classList.remove('under'));
  }, 520);
}
function show(name) {
  document.body.dataset.screen = name;
  for (const s of screens) $('screen-' + s).hidden = s !== name;
}
function fail(msg, retryAction) {
  const e = $('error');
  $('error-text').textContent = msg || '';
  $('error-retry').hidden = !retryAction;
  e.hidden = !msg;
  if (!msg) { lastFailedAction = null; lastFailedAutoRetry = false; }
}
function showOffline(retryAction) {
  setMood('unsure');
  fail(NET.OFFLINE_MESSAGE, retryAction || lastFailedAction);
}
async function api(path, body) {
  if (navigator.onLine === false) {
    const err = new Error('network'); err.network = true; err.connection = true; throw err;
  }
  let res;
  try {
    res = await fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body || {}),
    });
  } catch (e) {
    throw NET.tagFetchError(e);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || 'خطأ في الاتصال');
    err.code = data.error; err.status = res.status;
    err.serverMessage = data.message || '';
    if (NET.isConnectionError(err, navigator.onLine)) err.connection = true;
    throw err;
  }
  return data;
}
// عميل الجلسة: يسترجع الجلسة تلقائياً بإعادة تشغيل الإجابات إذا ضاعت من السيرفر
const game = window.ManuSession.createGameClient({ request: api });
function render(step) {
  fail('');
  document.querySelectorAll('[data-answer].picked').forEach((b) => b.classList.remove('picked'));
  if (step.type === 'question') {
    $('qnum').textContent = step.questionNumber;
    $('progress-fill').style.width = Math.min(100, Math.max(3, step.questionNumber / 40 * 100)) + '%';
    const qEl = $('question');
    qEl.textContent = step.text;
    // خط السؤال يتناسب مع طوله حتى لا يتجاوز ثلاثة أسطر في صندوق واسع
    const qLen = step.text.length;
    qEl.className = 'question ' + (qLen <= 30 ? 'q-short' : qLen <= 48 ? 'q-mid' : qLen <= 64 ? 'q-long' : 'q-xlong');
    // التعبير ثابت طوال السؤال ولا يتغير إلا بعد إجابة اللاعب وانتقال الحالة (زي أكيناتور) — لا مؤقّتات
    if (!['sorry', 'angry', 'unsure'].includes(document.body.dataset.mood)) setMood('thinking');
    show('question');
  } else if (step.type === 'announce') {
    $('announce-text').textContent = step.message;
    $('announce-field').textContent = step.character.field;
    const img = $('announce-photo');
    img.src = step.character.photoUrl || 'default-avatar.svg';
    img.alt = step.character.name;
    img.onerror = () => { img.onerror = null; img.src = 'default-avatar.svg'; };
    setMood('happy');
    $('announce-actions').hidden = false;
    $('btn-again').hidden = true;
    show('announce');
    preloadInterstitial();
  } else if (step.type === 'give_up') {
    $('learn-msg').textContent = '';
    $('learn-name').value = '';
    setMood('sad');
    show('giveup');
    preloadInterstitial();
  }
}
async function guard(fn, options = {}) {
  if (busy) return;
  busy = true;
  document.querySelectorAll('button').forEach((b) => { b.disabled = true; });
  try {
    await fn();
    lastFailedAction = null; lastFailedAutoRetry = false;
  } catch (e) {
    lastFailedAction = fn;
    lastFailedAutoRetry = !!options.autoRetryOnOnline;
    fail(NET.messageForError(e, 'حصلت مشكلة، جرّب تاني', navigator.onLine), fn);
  } finally {
    busy = false;
    document.querySelectorAll('button').forEach((b) => { b.disabled = false; });
  }
}
$('error-retry').addEventListener('click', () => {
  if (lastFailedAction) guard(lastFailedAction, { autoRetryOnOnline: lastFailedAutoRetry });
});
// تنبيه فوري عند انقطاع الشبكة، واستعادة تلقائية للأفعال الآمنة عند عودتها.
// الإجابات لا تُعاد تلقائياً حتى لا تتكرر إن وصلت للسيرفر وضاع الرد؛
// يبقى زر «إعادة المحاولة» ظاهراً لها.
NET.watch({
  onOffline: () => showOffline(),
  onOnline: () => {
    if (lastFailedAction && lastFailedAutoRetry) {
      guard(lastFailedAction, { autoRetryOnOnline: true });
    } else if (!lastFailedAction) {
      fail('');
    }
  },
});

// «العب تاني»: يفتح الإعلان المنبثق أولاً (مؤقت 8 ثوانٍ وX فوري،
// ولا دخول لموقع المعلن إلا بضغطة صريحة)، وبعد إغلاقه/انتهائه
// تبدأ جولة جديدة فوراً. إن لم يملأ الإعلان تبدأ الجولة مباشرة
// بلا تعليق. التحميل المسبق خفي وغير قابل للمس فلا يبتلع ضغطة الزر.
let adFrame = null;
let adPreloadAt = 0;
let lastAdShownAt = 0;
function preloadInterstitial() {
  if (adFrame || Date.now() - lastAdShownAt < 45000) return;
  adPreloadAt = Date.now();
  const frame = document.createElement('iframe');
  frame.title = 'إعلان';
  frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups');
  frame.style.cssText = 'position:fixed;inset:auto 0 0 auto;width:300px;height:250px;' +
    'visibility:hidden;pointer-events:none;border:0;z-index:-1';
  frame.src = '/ad-interstitial.html';
  document.body.appendChild(frame);
  adFrame = frame;
}
function adHasContent() {
  try {
    const doc = adFrame && adFrame.contentDocument;
    if (!doc) return false;
    for (const img of doc.querySelectorAll('img')) {
      const r = img.getBoundingClientRect();
      if (img.complete && img.naturalWidth > 40 && r.width > 40 && r.height > 15) return true;
    }
    for (const f of doc.querySelectorAll('iframe')) {
      const r = f.getBoundingClientRect();
      if (r.width > 100 && r.height > 50) {
        try {
          const inner = f.contentDocument;
          if (inner && inner.querySelector('img')) return true;
        } catch { return true; } // إطار شبكة عبر النطاقات بحجم إعلان
      }
    }
  } catch { /* لا محتوى مثبت */ }
  return false;
}
function dropAdFrame() {
  if (adFrame) { adFrame.remove(); adFrame = null; }
}
async function playAgain() {
  preloadInterstitial();
  // انتظر الملء قليلاً فقط: لا تعليق للاعب إن لم يملأ الإعلان
  const deadline = Date.now() + 4000;
  while (adFrame && !adHasContent() && Date.now() < deadline)
    await new Promise((r) => setTimeout(r, 250));
  if (!adFrame || !adHasContent()) {
    dropAdFrame();
    await start();
    return;
  }
  lastAdShownAt = Date.now();
  const frame = adFrame;
  frame.style.cssText = '';
  $('ad-slot').appendChild(frame);
  $('ad-modal').hidden = false;
  $('ad-close').disabled = false; // guard عطّل أزرار اللعبة، X يبقى فورياً
  await new Promise((resolve) => {
    let remaining = 8;
    const tick = () => {
      $('ad-countdown').textContent = 'إعلان — يُغلق بعد ' + remaining + ' ث';
      if (remaining <= 0) { close(); return; }
      remaining--;
      timer = setTimeout(tick, 1000);
    };
    let timer = null;
    const close = () => {
      clearTimeout(timer);
      $('ad-modal').hidden = true;
      dropAdFrame();
      resolve();
    };
    $('ad-close').onclick = close;
    tick();
  });
  await start();
}

async function start() {
  setMood('thinking');
  render(await game.start());
}
$('btn-start').addEventListener('click', () => guard(start, { autoRetryOnOnline: true }));
$('btn-again').addEventListener('click', () => guard(playAgain, { autoRetryOnOnline: true }));
$('btn-again2').addEventListener('click', () => guard(playAgain, { autoRetryOnOnline: true }));
$('btn-restart').addEventListener('click', () => guard(start, { autoRetryOnOnline: true }));
document.querySelectorAll('[data-answer]').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (busy) return;
    // تغذية بصرية فورية في نفس لحظة الضغط: تمييز المختار قبل انتظار الرد
    document.querySelectorAll('[data-answer]').forEach((b) => b.classList.toggle('picked', b === btn));
    guard(async () => {
    // التعبير حسب الإجابة ويبقى ثابتاً طوال السؤال التالي حتى الإجابة التالية — دون مؤقّت إخفاء
    // «لا/غالباً لا» غضب وتفكير، «نعم/غالباً نعم» تفكير، «ما عارف» حيرة ثابتة طوال السؤال التالي مثل غضب «لا»، تتغير بعد الإجابة التالية فقط
    if (btn.dataset.answer === 'dont_know') setMood('unsure');
    else if (btn.dataset.answer === 'no' || btn.dataset.answer === 'probably_no') setMood('angry');
    else setMood('thinking');
    render(await game.answer(btn.dataset.answer));
    });
  });
});
$('btn-correct').addEventListener('click', () => guard(async () => {
  await game.confirm();
  $('announce-actions').hidden = true;
  $('btn-again').hidden = false;
  setMood('happy');
}));
$('btn-wrong').addEventListener('click', () => guard(async () => {
  setMood('sorry');
  const step = await game.reject();
  render(step);
  // اعتذار/تفكير يبقى ثابتاً طوال سؤال المواصلة حتى إجابة اللاعب التالية — دون مؤقّت
  if (step.type === 'question') setMood('sorry');
}));
$('btn-undo').addEventListener('click', () => guard(async () => {
  setMood('thinking');
  render(await game.undo());
}));
$('btn-learn').addEventListener('click', () => guard(async () => {
  const name = $('learn-name').value.trim();
  if (!name) { fail('اكتب الاسم أولاً'); return; }
  const res = await api('/api/learn', { name });
  $('learn-msg').textContent = res.message;
}, { autoRetryOnOnline: true }));
setMood('welcome');
show('start');
// رسالة المستخدمين مرة واحدة: تُجلب من السيرفر عند الفتح، وتظهر إن لم
// يرَ هذا المتصفح معرّفها؛ «موافق» يحفظ المعرّف فلا تظهر ثانية أبداً،
// ورسالة جديدة من الإدارة بمعرّف جديد تظهر مرة واحدة من جديد
let announcementShowingId = null;
async function checkAnnouncement() {
  try {
    const res = await fetch('/api/announcement', { cache: 'no-store' });
    if (!res.ok) return;
    const { announcement } = await res.json();
    if (!announcement || !announcement.id || !announcement.text) return;
    let seen = null;
    try { seen = localStorage.getItem('manu_seen_announcement_id'); } catch {}
    if (seen === announcement.id || announcementShowingId === announcement.id) return;
    announcementShowingId = announcement.id;
    $('announce-modal-text').textContent = announcement.text;
    $('announce-modal').hidden = false;
    $('announce-modal-ok').onclick = () => {
      try { localStorage.setItem('manu_seen_announcement_id', announcement.id); } catch {}
      $('announce-modal').hidden = true;
      announcementShowingId = null;
    };
  } catch { /* بلا شبكة: لا رسالة ولا خطأ، تظهر في فتح لاحق */ }
}
checkAnnouncement();
// الهاتف قد يستعيد تبويباً قديماً من الذاكرة (bfcache) بلا إعادة تحميل،
// فلا يُستدعى فحص الفتح أصلاً؛ أعد الفحص عند الاستعادة وعودة الواجهة
window.addEventListener('pageshow', checkAnnouncement);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') checkAnnouncement();
});
