'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { FileStore } = require('../src/store');
const { createApp } = require('../src/app');
const { characters } = require('../src/seed-data');
const { Gemini } = require('../src/gemini');

test('الصحة تبين وضع القاعدة فقط: local محلياً وpostgres مع مخزن Postgres', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'manuda-health-'));
  const store = new FileStore(path.join(dir, 'db.json'));
  await store.init(characters);
  const app = createApp({ store, gemini: new Gemini({}), wiki: { lookup: async () => null } });
  const server = app.listen(0);
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const local = await (await fetch(base + '/api/health')).json();
  assert.deepStrictEqual(local, { ok: true, characters: 178, ai: false, db: 'local' });

  const pgLike = { kind: 'postgres', listCharacters: async () => characters };
  const app2 = createApp({ store: pgLike, gemini: new Gemini({}), wiki: { lookup: async () => null } });
  const server2 = app2.listen(0);
  t.after(() => server2.close());
  const pg = await (await fetch(`http://127.0.0.1:${server2.address().port}/api/health`)).json();
  assert.strictEqual(pg.db, 'postgres');
  assert.strictEqual(pg.characters, 178);
});
