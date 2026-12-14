'use strict';
const $ = (id) => document.getElementById(id);
const screens = ['start', 'question', 'announce', 'giveup'];
let sessionId = null;
let busy = false;

const SPEECH = {
  welcome: 'أهلاً بيك! فكّر في شخصية…',
  thinking: 'خليني أفكّر…',
  unsure: 'ما عارف؟ طيب، سؤال تاني',
  happy: 'عرفتها!',
  sad: 'غلبتني… علّمني كانت منو',
  sorry: 'طيب، خليني أكمّل…',
};
function setMood(mood) {
  document.body.dataset.mood = mood;
  $('speech').textContent = SPEECH[mood] || '';
}
function show(name) {
  document.body.dataset.screen = name;
  for (const s of screens) $('screen-' + s).hidden = s !== name;
}
function fail(msg) {
  const e = $('error');
  e.textContent = msg || '';
  e.hidden = !msg;
}
async function api(path, body) {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body || {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'خطأ في الاتصال');
  return data;
}
function render(step) {
  fail('');
  if (step.type === 'question') {
    $('qnum').textContent = 'السؤال ' + step.questionNumber;
    $('progress-fill').style.width = Math.min(100, Math.max(3, step.questionNumber / 30 * 100)) + '%';
    $('question').textContent = step.text;
    if (!['unsure', 'sorry'].includes(document.body.dataset.mood)) setMood('thinking');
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
  } else if (step.type === 'give_up') {
    $('learn-msg').textContent = '';
    $('learn-name').value = '';
    setMood('sad');
    show('giveup');
  }
}
async function guard(fn) {
  if (busy) return;
  busy = true;
  document.querySelectorAll('button').forEach((b) => { b.disabled = true; });
  try { await fn(); }
  catch (e) { fail('حصلت مشكلة، جرّب تاني'); }
  finally {
    busy = false;
    document.querySelectorAll('button').forEach((b) => { b.disabled = false; });
  }
}
async function start() {
  const step = await api('/api/sessions');
  sessionId = step.sessionId;
  render(step);
}
$('btn-start').addEventListener('click', () => guard(start));
$('btn-again').addEventListener('click', () => guard(start));
$('btn-again2').addEventListener('click', () => guard(start));
$('btn-restart').addEventListener('click', () => guard(start));
document.querySelectorAll('[data-answer]').forEach((btn) => {
  btn.addEventListener('click', () => guard(async () => {
    if (btn.dataset.answer === 'dont_know') {
      setMood('unsure');
      setTimeout(() => { if (document.body.dataset.screen === 'question') setMood('thinking'); }, 1600);
    }
    render(await api(`/api/sessions/${sessionId}/answer`, { answer: btn.dataset.answer }));
  }));
});
$('btn-correct').addEventListener('click', () => guard(async () => {
  await api(`/api/sessions/${sessionId}/confirm-announce`);
  $('announce-actions').hidden = true;
  $('btn-again').hidden = false;
  setMood('happy');
}));
$('btn-wrong').addEventListener('click', () => guard(async () => {
  setMood('sorry');
  const step = await api(`/api/sessions/${sessionId}/reject-announce`);
  render(step);
  if (step.type === 'question') {
    setMood('sorry');
    setTimeout(() => { if (document.body.dataset.screen === 'question') setMood('thinking'); }, 2200);
  }
}));
$('btn-undo').addEventListener('click', () => guard(async () => {
  render(await api(`/api/sessions/${sessionId}/undo`));
}));
$('btn-learn').addEventListener('click', () => guard(async () => {
  const name = $('learn-name').value.trim();
  if (!name) { fail('اكتب الاسم أولاً'); return; }
  const res = await api('/api/learn', { name });
  $('learn-msg').textContent = res.message;
}));
setMood('welcome');
show('start');
