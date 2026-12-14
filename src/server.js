'use strict';
const { createStore } = require('./store');
const { createApp } = require('./app');
const { Gemini } = require('./gemini');
const { Wiki } = require('./wiki');
const { characters } = require('./seed-data');

async function main() {
  const store = createStore();
  await store.init(characters);
  const gemini = new Gemini();
  const app = createApp({ store, gemini, wiki: new Wiki() });
  const port = process.env.PORT || 3000;
  app.listen(port, () => {
    console.log(`منو ده؟ يعمل على المنفذ ${port} | قاعدة البيانات: ${process.env.DATABASE_URL ? 'Postgres' : 'محلية'} | الذكاء الاصطناعي: ${gemini.available ? 'مفعّل' : 'غير مفعّل (بديل حتمي)'}`);
  });
}

if (require.main === module) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
module.exports = { main };
