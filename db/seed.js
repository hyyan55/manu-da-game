'use strict';
// زرع البذرة يدوياً (يحدث أيضاً تلقائياً عند إقلاع السيرفر، وبشكل idempotent)
const { createStore } = require('../src/store');
const { characters } = require('../src/seed-data');

(async () => {
  const store = createStore();
  await store.init(characters);
  const approved = await store.listCharacters('approved');
  console.log(`تم زرع ${approved.length} شخصية معتمدة (${approved.filter((c) => c.photoUrl).length} بصورة، ${approved.filter((c) => !c.photoUrl).length} بصورة افتراضية)`);
  await store.close();
})().catch((e) => { console.error(e); process.exit(1); });
