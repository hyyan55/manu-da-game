'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { resolvePhotoLink, verifyPhoto, pinimgSmaller } = require('../src/sources');

function jpegHead(width, height) {
  const head = Buffer.alloc(21);
  head[0] = 0xff; head[1] = 0xd8; head[2] = 0xff; head[3] = 0xc0;
  head.writeUInt16BE(17, 4); head[6] = 8;
  head.writeUInt16BE(height, 7); head.writeUInt16BE(width, 9);
  return head;
}
// جسم بثّي: قطع كثيرة دون تخصيص الحجم الكلي فعلياً في الاختبار
function streamRes(ct, chunks) {
  let i = 0;
  return { ok: true, status: 200,
    headers: { get: (h) => h.toLowerCase() === 'content-type' ? ct : null },
    body: { getReader: () => ({
      read: async () => i < chunks.length
        ? { done: false, value: chunks[i++] } : { done: true },
      cancel: async () => { i = chunks.length; },
    }) } };
}
const publicLookup = async () => [{ address: '93.184.216.34', family: 4 }];
const MB = 1024 * 1024;

test('صورة حقيقية كبيرة (25MB) تُقبل بفحص بثّي جزئي لا تُرفض لكبرها', async () => {
  const chunks = [jpegHead(3000, 4000),
    ...Array.from({ length: 25 }, () => Buffer.alloc(MB, 0x5a))];
  const fetchFn = async () => streamRes('image/jpeg', chunks);
  const out = await resolvePhotoLink(fetchFn, 'https://cdn.example/big.jpg',
    { lookup: publicLookup });
  assert.strictEqual(out.ok, true, out.message);
  assert.strictEqual(await verifyPhoto(fetchFn, 'https://cdn.example/big.jpg'), true);
});

test('صفحة Pinterest أكبر من 1MB: يُقرأ رأسها وتُستخرج الصورة', async () => {
  const head = Buffer.from('<meta property="og:image" content="https://i.pinimg.com/originals/ab/soulja.jpg">');
  const filler = Array.from({ length: 6 }, () => Buffer.alloc(MB, 0x20));
  const img = Buffer.concat([jpegHead(736, 1102), Buffer.alloc(150000, 0x5a)]);
  const fetchFn = async (url) => {
    if (url.includes('pin.it')) return { ok: false, status: 302,
      headers: { get: (h) => h === 'location' ? 'https://www.pinterest.example/pin/1/' : null } };
    if (url.includes('pinterest.example')) return streamRes('text/html', [head, ...filler]);
    if (url.includes('/736x/')) return streamRes('image/jpeg', [img]);
    if (url.includes('/originals/')) return streamRes('image/jpeg',
      [jpegHead(3000, 4500), ...Array.from({ length: 20 }, () => Buffer.alloc(MB, 0x5a))]);
    return { ok: false, status: 404, headers: { get: () => null } };
  };
  const out = await resolvePhotoLink(fetchFn, 'https://pin.it/abc',
    { lookup: publicLookup });
  assert.strictEqual(out.ok, true, out.message);
  // النسخة الأصغر من نفس الصورة تُفضّل على الأصلية العملاقة
  assert.strictEqual(out.url, 'https://i.pinimg.com/736x/ab/soulja.jpg');
});

test('pinimgSmaller: originals وكبير فقط', () => {
  assert.strictEqual(pinimgSmaller('https://i.pinimg.com/originals/a/b.jpg'),
    'https://i.pinimg.com/736x/a/b.jpg');
  assert.strictEqual(pinimgSmaller('https://i.pinimg.com/736x/a/b.jpg'), null);
  assert.strictEqual(pinimgSmaller('https://cdn.example/originals/a.jpg'), null);
});

// محاكاة DOM: رسم بطاقة الأدمن فعلياً وفحص غياب تعديل JSON نهائياً
test('أدمن: لا زر ولا حاوية تعديل JSON بعد رسم البطاقة', async () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'admin.html'), 'utf8');
  const script = html.match(/<script>([\s\S]*)<\/script>/)[1];
  class Node {
    constructor(tag) {
      this.tagName = tag; this.children = []; this.dataset = {};
      this.style = {}; this.hidden = false; this.className = '';
      this._text = ''; this.listeners = {}; this.parent = null;
      this.classList = { _s: new Set(),
        add: (c) => this.classList._s.add(c),
        toggle: (c, force) => { const on = force ?? !this.classList._s.has(c);
          on ? this.classList._s.add(c) : this.classList._s.delete(c); return on; },
        contains: (c) => this.classList._s.has(c) };
    }
    set textContent(v) { this._text = v; }
    get textContent() { return this._text; }
    set innerHTML(v) { if (!v) this.children = []; }
    append(...ns) { for (const n of ns) this.appendChild(n); }
    appendChild(n) { n.parent = this; this.children.push(n); return n; }
    after(n) { const i = this.parent.children.indexOf(this);
      n.parent = this.parent; this.parent.children.splice(i + 1, 0, n); }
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
    byId[id].value = '';
    byId[id].options = [{}];
  }
  const pending = [{ slug: 'soulja', name: 'أسامة أشرف «سولجا»', field: 'singer',
    alive: true, male: true, era: 'new', region: 'unknown', confidence: 0.95,
    traits: ['nickname'], summary: 'رابر سوداني', sources: [], status: 'pending',
    photoUrl: 'https://cdn.example/a.jpg',
    photoCandidates: ['https://cdn.example/a.jpg'] }];
  const sandbox = {
    document: { getElementById: (id) => byId[id],
      createElement: (t) => new Node(t),
      createTextNode: (t) => { const n = new Node('#text'); n.textContent = t; return n; } },
    fetch: async () => ({ status: 200, ok: true,
      json: async () => ({ pending, characters: pending }) }),
    alert: () => {}, console, setTimeout, clearTimeout, AbortController,
  };
  vm.createContext(sandbox);
  vm.runInContext(script, sandbox);
  await new Promise((r) => setTimeout(r, 30));
  const list = byId.list;
  assert.strictEqual(list.findAll('textarea').length, 0,
    'لا textarea في DOM أبداً');
  assert.ok(!list.findAll('button')
    .some((b) => b.textContent.includes('تعديل متقدم')),
    'لا زر تعديل متقدم في البطاقة');
  assert.ok(list.findAll('button')
    .some((b) => b.textContent === 'اعتماد'), 'زر الاعتماد موجود');
});
