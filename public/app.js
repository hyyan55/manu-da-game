'use strict';
const $ = (id) => document.getElementById(id);
const screens = ['start', 'question', 'announce', 'giveup'];
let sessionId = null;
let busy = false;

function show(name) {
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
    $('question').textContent = step.text;
    show('question');
  } else if (step.type === 'announce') {
    $('announce-text').textContent = step.message;
    $('announce-field').textContent = step.character.field;
    const img = $('announce-photo');
    img.src = step.character.photoUrl || 'default-avatar.svg';
    img.alt = step.character.name;
    img.onerror = () => { img.onerror = null; img.src = 'default-avatar.svg'; };
    show('announce');
  } else if (step.type === 'give_up') {
    $('learn-msg').textContent = '';
    $('learn-name').value = '';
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
    render(await api(`/api/sessions/${sessionId}/answer`, { answer: btn.dataset.answer }));
  }));
});
$('btn-undo').addEventListener('click', () => guard(async () => {
  render(await api(`/api/sessions/${sessionId}/undo`));
}));
$('btn-learn').addEventListener('click', () => guard(async () => {
  const name = $('learn-name').value.trim();
  if (!name) { fail('اكتب الاسم أولاً'); return; }
  const res = await api('/api/learn', { name });
  $('learn-msg').textContent = res.message;
}));
show('start');
