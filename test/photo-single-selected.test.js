'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { normalizePhotoChoice, isDefaultPhoto } = require('../src/photo-choice');
const { FileStore } = require('../src/store');
const { createApp } = require('../src/app');
const { characters } = require('../src/seed-data');
const { Gemini } = require('../src/gemini');

const A = 'https://cdn.example/a.jpg';
const B = 'https://cdn.example/b.jpg';
const DEFAULT = 'default-avatar.svg';

test('تنظيف ازدواج قديم: مختارة واحدة هي المحفوظة فعلياً، بلا افتراضية', () => {
  assert.deepStrictEqual(
    normalizePhotoChoice({ photoUrl: A, photoCandidates: [DEFAULT, A, A, B] }),
    { photoUrl: A, photoCandidates: [A, B] });
  assert.deepStrictEqual(
    normalizePhotoChoice({ photoUrl: DEFAULT, photoCandidates: [DEFAULT, A, B] }),
    { photoUrl: A, photoCandidates: [A, B] });
  assert.deepStrictEqual(
    normalizePhotoChoice({ photoUrl: null, photoCandidates: [DEFAULT] }),
    { photoUrl: null, photoCandidates: [] });
  assert.strictEqual(isDefaultPhoto('/default-avatar.svg?v=1'), true);
  assert.strictEqual(isDefaultPhoto(A), false);
});

test('القاعدة: اختيار متتالٍ يلغي السابق فوراً ويُنظّف الازدواج عند التحديث', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'manuda-single-'));
  const store = new FileStore(path.join(dir, 'db.json'));
  await store.init(characters);
  // بيانات قديمة فيها ازدواج: افتراضية بين المرشحات مع صورة حقيقية محفوظة
  await store.insertCharacter({
    slug: 'pending-single', name: 'شخصية منتظرة', field: 'acting', male: true,
    alive: true, era: 'mid', region: 'central', traits: [], sig: null,
    photoUrl: A, photoCandidates: [DEFAULT, A, B],
    status: 'pending', source: 'learned', sources: [], confidence: 0.9, summary: '',
  });
  const shown = (await store.listCharacters('pending'))[0];
  assert.strictEqual(shown.photoUrl, A, 'المحفوظة فعلياً عند العرض');
  assert.deepStrictEqual(shown.photoCandidates, [A, B], 'لا افتراضية عند العرض');

  const savedEnv = { ...process.env };
  process.env.ADMIN_PASSWORD = 'secret-pass';
  t.after(() => { process.env = savedEnv; });
  const app = createApp({ store, gemini: new Gemini({}),
    wiki: { lookup: async () => null, fetch: async () => { throw new Error('offline'); } } });
  const server = app.listen(0);
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const login = await fetch(base + '/api/admin/login', { method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'secret-pass' }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const pick = (url) => fetch(base + '/api/admin/characters/pending-single/photo', {
    method: 'POST', headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ photoUrl: url }) });

  // اختيار متتالٍ: B ثم A — الأخير وحده يبقى في القاعدة
  assert.strictEqual((await pick(B)).status, 200);
  let stored = (await store.listCharacters('pending'))[0];
  assert.strictEqual(stored.photoUrl, B);
  assert.deepStrictEqual(stored.photoCandidates, [A, B]);
  assert.strictEqual((await pick(A)).status, 200);
  stored = (await store.listCharacters('pending'))[0];
  assert.strictEqual(stored.photoUrl, A, 'الأخير وحده مختاراً في القاعدة');
  assert.strictEqual(stored.photoSelected, true);
  assert.ok(!stored.photoCandidates.includes(DEFAULT), 'الازدواج نُظّف من القاعدة');

  // تحديث البطاقة عند فتح الأدمن لا يعيد الازدواج ولا يبدّل الاختيار
  const pending = await (await fetch(base + '/api/admin/pending',
    { headers: { cookie } })).json();
  assert.strictEqual(pending.pending[0].photoUrl, A);
  assert.deepStrictEqual(pending.pending[0].photoCandidates, [A, B]);
});

// محاكاة DOM لبطاقة الأدمن فعلياً: افتراضية وحدها، ثم إضافة حقيقية،
// ثم اختيار متتالٍ، ثم تحديث البطاقة — علامة «مختارة» واحدة في كل لحظة
test('واجهة الأدمن: علامة مختارة واحدة فقط بعد إضافة واختيار متتالٍ وتحديث', async () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'admin.html'), 'utf8');
  const script = html.match(/<script>([\s\S]*)<\/script>/)[1] +
    '\n;globalThis.__load = load;';
  class Node {
    constructor(tag) {
      this.tagName = tag; this.children = []; this.dataset = {};
      this.style = {}; this.hidden = false; this._className = '';
      this._text = ''; this.listeners = {}; this.parent = null; this.value = '';
      const classes = new Set();
      this.classList = {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        toggle: (c, force) => { const on = force ?? !classes.has(c);
          on ? classes.add(c) : classes.delete(c); return on; },
        contains: (c) => classes.has(c),
      };
      this._classes = classes;
    }
    set className(v) {
      this._className = v;
      this._classes.clear();
      for (const c of String(v).split(/\s+/).filter(Boolean)) this._classes.add(c);
    }
    get className() { return [...this._classes].join(' '); }
    set textContent(v) { this._text = v; }
    get textContent() { return this._text; }
    set innerHTML(v) { if (!v) this.children = []; }
    append(...ns) { for (const n of ns) this.appendChild(n); }
    appendChild(n) { n.parent = this; this.children.push(n); return n; }
    setAttribute(k, v) { this[k] = v; }
    addEventListener(ev, fn) { this.listeners[ev] = fn; }
    remove() { if (this.parent)
      this.parent.children = this.parent.children.filter((c) => c !== this); }
    findAll(tag, out = []) {
      for (const c of this.children) {
        if (c.tagName === tag) out.push(c);
        if (c.findAll) c.findAll(tag, out);
      }
      return out;
    }
  }
  const byId = {};
  for (const id of ['loading-view', 'login-view', 'panel-view', 'list',
    'loading-msg', 'retry-btn', 'login-error', 'toggle-pass', 'password',
    'username', 'login-btn', 'login-form', 'logout-btn',
    'tab-pending', 'tab-celebrities', 'tab-all', 'pending-section',
    'celebrities-section', 'celebrities-count', 'celebrities-list', 'all-section',
    'detail-section', 'detail', 'back-btn', 'search-input', 'field-filter',
    'status-filter', 'sort-select', 'count-line', 'all-list', 'tab-message',
    'message-section', 'announcement-text', 'announcement-enabled',
    'announcement-send', 'announcement-save', 'announcement-msg', 'network-alert']) {
    byId[id] = new Node('div');
    byId[id].options = [{}];
  }
  // حالة الخادم: تبدأ بلا صورة، والحفظ يحدّثها، والتحديث يعيد ازدواجاً قديماً
  const serverChar = { slug: 'x', name: 'محمد نعيم سعد', field: 'acting',
    alive: true, male: true, era: 'mid', region: 'central', traits: [],
    sources: [], status: 'pending', photoUrl: null, photoCandidates: [] };
  const saves = [];
  const sandbox = {
    document: { getElementById: (id) => byId[id],
      createElement: (t) => new Node(t),
      createTextNode: (t) => { const n = new Node('#text'); n.textContent = t; return n; } },
    fetch: async (url, opts = {}) => {
      if (url === '/api/admin/announcement')
        return { status: 200, ok: true, json: async () =>
          ({ announcement: { id: 'x', text: 'مرحبا', enabled: true } }) };
      if (url === '/api/admin/characters')
        return { status: 200, ok: true, json: async () =>
          ({ pending: [serverChar], characters: [serverChar] }) };
      if (url === '/api/admin/verify-photo') {
        const given = JSON.parse(opts.body).url;
        return { status: 200, ok: true, json: async () => ({ ok: true, url: given }) };
      }
      if (url.endsWith('/photo')) {
        const chosen = JSON.parse(opts.body).photoUrl;
        saves.push(chosen);
        serverChar.photoUrl = chosen;
        serverChar.photoCandidates = [...new Set([...serverChar.photoCandidates, chosen])];
        return { status: 200, ok: true, json: async () =>
          ({ ok: true, character: { ...serverChar } }) };
      }
      throw new Error('unexpected fetch ' + url);
    },
    alert: () => {}, console, setTimeout, clearTimeout, AbortController,
    window: { scrollTo: () => {} },
  };
  vm.createContext(sandbox);
  vm.runInContext(script, sandbox);
  const flush = () => new Promise((r) => setTimeout(r, 30));
  await flush();
  const options = () => byId.list.findAll('button')
    .filter((b) => b.classList.contains('photo-option'));
  const selected = () => options().filter((b) => b.classList.contains('selected'));
  const byUrl = (u) => options().find((b) => b.dataset.url === u);

  // افتراضية وحدها: واحدة مختارة
  assert.strictEqual(options().length, 1);
  assert.strictEqual(selected().length, 1);
  assert.strictEqual(selected()[0].dataset.url, DEFAULT);

  // إضافة صورة حقيقية يدوياً: الافتراضية تخرج بعلامتها، واحدة فقط مختارة
  const manualInput = byId.list.findAll('input')
    .find((i) => i.placeholder && i.placeholder.includes('رابط'));
  const manualBtn = byId.list.findAll('button')
    .find((b) => b.textContent === 'تحقق وأضف');
  manualInput.value = A;
  await manualBtn.listeners.click();
  await flush();
  assert.ok(!byUrl(DEFAULT), 'الافتراضية خرجت من الشبكة');
  assert.strictEqual(selected().length, 1, 'واحدة فقط بعد الإضافة');
  assert.strictEqual(selected()[0].dataset.url, A);

  // إضافة ثانية ثم اختيار متتالٍ سريع B -> A -> B: واحدة في كل لحظة
  manualInput.value = B;
  await manualBtn.listeners.click();
  await flush();
  assert.strictEqual(selected().length, 1);
  assert.strictEqual(selected()[0].dataset.url, B);
  byUrl(A).listeners.click();
  assert.strictEqual(selected().length, 1, 'واحدة فور الضغط');
  assert.strictEqual(selected()[0].dataset.url, A);
  byUrl(B).listeners.click();
  assert.strictEqual(selected().length, 1, 'واحدة فور الضغط الثاني');
  assert.strictEqual(selected()[0].dataset.url, B);
  await flush();
  assert.deepStrictEqual(saves, [A, B, A, B], 'الحفظ بترتيب الضغط نفسه');
  assert.strictEqual(serverChar.photoUrl, B, 'الأخير وحده في القاعدة');
  assert.strictEqual(selected().length, 1);

  // تحديث البطاقة ببيانات قديمة فيها ازدواج: واحدة فقط هي المحفوظة فعلياً
  serverChar.photoCandidates = [DEFAULT, A, B];
  await sandbox.__load();
  await flush();
  assert.ok(!byUrl(DEFAULT), 'لا افتراضية بعد التحديث');
  assert.strictEqual(selected().length, 1, 'واحدة فقط بعد تحديث البطاقة');
  assert.strictEqual(selected()[0].dataset.url, B, 'المحفوظة فعلياً هي المختارة');
});
