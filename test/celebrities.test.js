'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { FileStore } = require('../src/store');
const { characters, CELEBRITY_NAMES } = require('../src/seed-data');
const celebrityPhotos = require('../src/celebrity-photos.json');
const { genderizeText } = require('../src/gender');

test('المشاهير الاثنا عشر: بذرة وصور حقيقية مختارة ثابتة في القاعدة وقسم إدارة', async () => {
  assert.strictEqual(CELEBRITY_NAMES.length, 12);
  const celebs = characters.filter((c) => c.celebrity);
  assert.strictEqual(celebs.length, 12);
  for (const c of celebs) {
    assert.ok(c.male && c.alive, c.name);
    assert.ok(c.sigs.length >= 1, c.name);
    assert.ok(c.sources.length >= 1, c.name);
    const entry = celebrityPhotos[c.name];
    assert.ok(entry, c.name);
    assert.strictEqual(c.photoUrl, '/api/photos/' + entry.id);
    const bytes = Buffer.from(entry.data, 'base64');
    assert.ok(bytes.length > 5000, c.name);
    assert.strictEqual(bytes[0], 0xff); assert.strictEqual(bytes[1], 0xd8); // JPEG
    for (const q of c.sigs) {
      const male = genderizeText(q, true);
      assert.ok(!/حسابها|أخيها|طوّرت|صُنّفت/.test(male), c.name + ': ' + male);
    }
    assert.ok(!JSON.stringify(c.facts).match(/\+?\d{9,}/), c.name + ' بلا أرقام هواتف');
  }
  const hayyan = celebs.find((c) => c.name === 'حيان محمد');
  assert.ok(hayyan.traits.includes('medical_student'));
  assert.ok(hayyan.traits.includes('academy_founder'));
  assert.ok(hayyan.sigs.some((q) => q.includes('منو ده؟')));
  assert.ok(JSON.stringify(hayyan.facts).includes('hyyan55'));
  assert.ok(JSON.stringify(hayyan.facts).includes('hyyan404'));

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'manuda-celeb-'));
  const file = path.join(dir, 'db.json');
  const store = new FileStore(file);
  await store.init(characters);
  const all = await store.listCharacters('approved');
  assert.strictEqual(all.length, 190);
  for (const c of all.filter((x) => x.celebrity)) {
    assert.strictEqual(c.photoSelected, true, c.name);
    assert.ok(c.photoUrl.startsWith('/api/photos/'), c.name);
    assert.deepStrictEqual(c.photoCandidates, [c.photoUrl], c.name);
    const photo = await store.getCharacterPhoto(c.photoUrl.split('/').pop());
    assert.ok(photo && photo.data.length > 5000, c.name);
    assert.strictEqual(photo.mime, 'image/jpeg');
  }
  // اختيار المشرف صورة أخرى لا يمسحه إعادة زرع البذرة
  const target = all.find((x) => x.name === 'مطر');
  await store.updateCharacter(target.slug,
    { photoUrl: 'https://example.com/other.jpg', photoCandidates: ['https://example.com/other.jpg'], photoSelected: true });
  const store2 = new FileStore(file);
  await store2.init(characters);
  const after = (await store2.listCharacters('approved')).find((x) => x.name === 'مطر');
  assert.strictEqual(after.photoUrl, 'https://example.com/other.jpg');
  assert.strictEqual(after.photoSelected, true);

  const admin = fs.readFileSync(path.join(__dirname, '..', 'public', 'admin.html'), 'utf8');
  assert.ok(admin.includes('id="tab-celebrities"'));
  assert.ok(admin.includes('المشاهير'));
  assert.ok(admin.includes('renderCelebrities'));
  assert.ok(admin.includes('c.celebrity'));
});
