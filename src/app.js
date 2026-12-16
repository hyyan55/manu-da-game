'use strict';
const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const engine = require('./engine');
const { FIELDS } = require('./questions');
const { genderizeText } = require('./gender');
const { TRAIT_LABELS } = require('./trait-labels');
const { learnCharacter, refreshPendingCharacter } = require('./learn');
const { sourceLabels, verifyPhoto, resolvePhotoLink } = require('./sources');
const { notifyPendingCharacter, handleTelegramUpdate } = require('./telegram');
const { parseUploadedImage } = require('./upload-photo');

const ANSWERS = ['yes', 'probably_yes', 'dont_know', 'probably_no', 'no'];

function rateLimiter({ windowMs, max }) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    const key = req.ip;
    const arr = (hits.get(key) || []).filter((t) => now - t < windowMs);
    if (arr.length >= max) return res.status(429).json({ error: 'rate_limited' });
    arr.push(now); hits.set(key, arr);
    next();
  };
}

function createApp({ store, gemini, wiki, notify = notifyPendingCharacter }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use('/api/admin/characters', express.json({ limit: '2mb' }));
  app.use(express.json({ limit: '32kb' }));
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    // صفحتا الإعلان استثناء: شبكة Adsterra تتحقق من نطاق الصفحة
    // المعتمد عبر Referer/Origin، وحجبه بـno-referrer قد يمنع الملء.
    const isAdPage = req.path === '/ad-banner.html' || req.path === '/ad-interstitial.html';
    res.set('Referrer-Policy', isAdPage ? 'strict-origin-when-cross-origin' : 'no-referrer');
    next();
  });
  app.use(express.static(path.join(__dirname, '..', 'public'), {
    setHeaders(res, filePath) {
      // HTML لا يُخزَّن أبداً: هاتف المستخدم قد يفتح نسخة قديمة من الصفحة
      // بأصول قديمة فلا تصل إليه الرسائل/التحديثات الجديدة
      if (filePath.endsWith('.html')) res.set('Cache-Control', 'no-store');
    },
  }));

  const playLimit = rateLimiter({ windowMs: 60_000, max: 360 }); // يتسع لإعادة تشغيل جلسة مسترجعة
  const learnLimit = rateLimiter({ windowMs: 3600_000, max: 10 });

  // ذاكرة مؤقتة للشخصيات المعتمدة: جلب 178 صفاً من Neon في كل ضغطة كان
  // جزءاً من التأخير. تُبطل فوراً عند اعتماد/رفض/اختيار صورة من المشرف.
  let charactersCache = null;
  let charactersCacheAt = 0;
  async function approvedCharacters() {
    if (charactersCache && Date.now() - charactersCacheAt < 60_000) return charactersCache;
    charactersCache = await store.listCharacters('approved');
    charactersCacheAt = Date.now();
    return charactersCache;
  }
  function invalidateCharacters() { charactersCache = null; }

  // خطوة تالية: المحرك يقرر، والذكاء يختار/يصيغ من المرشحين فقط عند توفره
  async function advance(session, knownCharacters) {
    const characters = knownCharacters || await approvedCharacters();
    const state = session.state;
    const step = engine.nextStep(characters, state);
    if (step.type === 'announce') {
      await store.updateSession(session.id, { state, status: 'announced', announced_slug: step.character.slug });
      // إحصاء آخر إعلان دون إبطاء الضغطة
      store.recordCharacterEvent?.(step.character.slug, 'announced')?.catch(() => {});
      const c = step.character;
      return {
        type: 'announce',
        message: `الشخصية هي ${c.name}`,
        character: { name: c.name, field: FIELDS[c.field] || c.field, photoUrl: c.photoUrl || null },
      };
    }
    if (step.type === 'give_up') {
      await store.updateSession(session.id, { state, status: 'gave_up' });
      return { type: 'give_up', message: 'غلبتني المرة دي' };
    }
    let question = step.question;
    let text = question.text;
    // صياغة الجنس بحسب ما أجابه اللاعب عن «هل الشخصية رجل؟»:
    // مذكر للرجل ومؤنث للمرأة، وقبل معرفته تبقى صيغة «الشخصية»
    const maleAnswer = state.answers.find((a) => a.questionId === 'male');
    const knownMale = !maleAnswer ? null
      : ['yes', 'probably_yes'].includes(maleAnswer.answer) ? true
      : ['no', 'probably_no'].includes(maleAnswer.answer) ? false : null;
    const genderizeQuestion = (q) => (q.id.startsWith('trait_') || q.id.startsWith('era_'))
      ? genderizeText(q.text, knownMale) : q.text;
    text = genderizeQuestion(question);
    if (gemini && gemini.available && !step.question.id.startsWith('sig:')) {
      const summary = state.answers.map((a) => `${a.questionId}=${a.answer}`).join(', ');
      // لا انتظار طويلاً في المسار الحرج: إن تأخر الذكاء عن 800ms تظهر الصياغة الحتمية
      const picked = await Promise.race([
        gemini.chooseQuestion(step.candidates.map((q) => ({ ...q, text: genderizeQuestion(q) })), summary).catch(() => null),
        new Promise((resolve) => setTimeout(() => resolve(null), 800)),
      ]);
      if (picked) { question = picked.question; text = genderizeText(picked.text, knownMale); }
    }
    state.pendingQuestionId = question.id;
    state.pendingConfirmationFor = step.confirmation ? step.confirmationFor : null;
    await store.updateSession(session.id, { state, status: 'playing' });
    return { type: 'question', questionNumber: state.answers.length + 1, text };
  }

  // صورة معرض محفوظة بايتاتها في قاعدة البيانات نفسها (Neon): ثابتة عبر
  // إعادة النشر، وتُعرض في المرشحات وشاشة الإعلان من هذا المسار
  app.get('/api/photos/:id', async (req, res, next) => {
    try {
      if (!/^[0-9a-f-]{36}$/i.test(req.params.id) || !store.getCharacterPhoto)
        return res.status(404).json({ error: 'not_found' });
      const photo = await store.getCharacterPhoto(req.params.id);
      if (!photo) return res.status(404).json({ error: 'not_found' });
      res.set('Content-Type', photo.mime);
      res.set('Cache-Control', 'public, max-age=31536000, immutable');
      res.send(photo.data);
    } catch (e) { next(e); }
  });

  app.get('/api/health', async (req, res) => {
    const characters = await approvedCharacters();
    // مؤشر وضع القاعدة فقط، دون أي تفاصيل اتصال
    const db = store.kind || (process.env.DATABASE_URL ? 'postgres' : 'local');
    res.json({ ok: true, characters: characters.length, ai: !!(gemini && gemini.available), db });
  });

  // رسالة المستخدمين مرة واحدة: الموقع والتطبيق يجلبانها عند الفتح،
  // ويعرضانها إن لم يرَ المستخدم معرّفها من قبل (حفظ محلي عنده)
  app.get('/api/announcement', async (req, res, next) => {
    try {
      const a = store.getAnnouncement ? await store.getAnnouncement() : null;
      res.set('Cache-Control', 'no-store');
      res.json({ announcement: a && a.enabled && a.text ? { id: a.id, text: a.text } : null });
    } catch (e) { next(e); }
  });

  app.post('/api/sessions', playLimit, async (req, res, next) => {
    try {
      const state = { answers: [], confirmationFor: null, confirmationMatches: 0, sigConfirmedFor: null, excludedSlugs: [] };
      const session = await store.createSession(state);
      const step = await advance({ ...session, state });
      res.json({ sessionId: session.id, ...step });
    } catch (e) { next(e); }
  });

  app.post('/api/sessions/:id/answer', playLimit, async (req, res, next) => {
    try {
      const { answer } = req.body || {};
      if (!ANSWERS.includes(answer)) return res.status(400).json({ error: 'invalid_answer' });
      const [session, characters] = await Promise.all([
        store.getSession(req.params.id), approvedCharacters()]);
      if (!session) return res.status(404).json({ error: 'session_not_found' });
      if (session.status !== 'playing' || !session.state.pendingQuestionId) {
        return res.status(404).json({ error: 'session_not_playing' });
      }
      const state = engine.applyAnswer(
        characters, session.state, session.state.pendingQuestionId, answer);
      // نحفظ علامة التأكيد مع الإجابة لإعادة البناء عند التراجع
      state.answers[state.answers.length - 1].confirmationFor =
        session.state.pendingConfirmationFor || null;
      const step = await advance({ ...session, state }, characters);
      res.json({ sessionId: session.id, ...step });
    } catch (e) { next(e); }
  });

  app.post('/api/sessions/:id/undo', playLimit, async (req, res, next) => {
    try {
      const session = await store.getSession(req.params.id);
      if (!session) return res.status(404).json({ error: 'session_not_found' });
      if (!session.state.answers.length) {
        return res.status(404).json({ error: 'nothing_to_undo' });
      }
      const characters = await approvedCharacters();
      let state = { answers: [], confirmationFor: null, confirmationMatches: 0, sigConfirmedFor: null,
        excludedSlugs: session.state.excludedSlugs || [], lastRejectAt: session.state.lastRejectAt || 0 };
      for (const a of session.state.answers.slice(0, -1)) {
        state.pendingConfirmationFor = a.confirmationFor || null;
        state = engine.applyAnswer(characters, state, a.questionId, a.answer);
        state.answers[state.answers.length - 1].confirmationFor = a.confirmationFor || null;
      }
      const step = await advance({ ...session, state }, characters);
      res.json({ sessionId: session.id, ...step });
    } catch (e) { next(e); }
  });

  // «صح!»: اللاعب أكّد الإعلان، تنتهي الجولة
  app.post('/api/sessions/:id/confirm-announce', playLimit, async (req, res, next) => {
    try {
      const session = await store.getSession(req.params.id);
      if (!session) return res.status(404).json({ error: 'session_not_found' });
      if (session.status !== 'announced') {
        return res.status(404).json({ error: 'no_announcement' });
      }
      await store.updateSession(session.id, { status: 'finished' });
      if (session.announced_slug)
        await store.recordCharacterEvent?.(session.announced_slug, 'correct').catch(() => {});
      res.json({ ok: true, type: 'confirmed' });
    } catch (e) { next(e); }
  });

  // «غلط، كمّل»: استبعد الشخصية المعلنة وواصل الأسئلة من حيث توقفنا
  app.post('/api/sessions/:id/reject-announce', playLimit, async (req, res, next) => {
    try {
      const session = await store.getSession(req.params.id);
      if (!session) return res.status(404).json({ error: 'session_not_found' });
      if (session.status !== 'announced' || !session.announced_slug) {
        return res.status(404).json({ error: 'no_announcement' });
      }
      await store.recordCharacterEvent?.(session.announced_slug, 'wrong').catch(() => {});
      const state = engine.rejectAnnouncement(session.state, session.announced_slug);
      const step = await advance({ ...session, state });
      res.json({ sessionId: session.id, continued: true, ...step });
    } catch (e) { next(e); }
  });

  // التعلم: اللاعب يكتب الاسم بعد «غلبتني» فيبحث النظام ويحفظ pending للمراجعة
  app.post('/api/learn', learnLimit, async (req, res, next) => {
    try {
      const result = await learnCharacter({ store, wiki, gemini }, req.body?.name);
      if (result.status === 'pending_review' && result.character) {
        // إشعار تيليجرام لمعرّف المشرف وحده؛ فشله لا يكسر التعلم
        const adminUrl = (process.env.PUBLIC_URL ||
          `${req.protocol}://${req.get('host')}`) + '/admin';
        await notify({ character: result.character, adminUrl }).catch(() => {});
      }
      const messages = {
        invalid_name: 'الاسم غير صالح',
        already_known: result.character
          ? `الشخصية دي موجودة عندي أصلاً: ${result.character.name}`
          : 'الشخصية دي موجودة عندي أصلاً',
        not_found: 'ما لقيت شخصية سودانية موثقة بالاسم ده، واللعبة للسودانيين فقط',
        pending_review: 'شكراً! حأتعلم الشخصية دي وأضيفها بعد المراجعة',
      };
      res.json({ status: result.status, message: messages[result.status] });
    } catch (e) { next(e); }
  });

  // ويبهوك تيليجرام اختياري: لا يعمل إلا بسر مضبوط، وأي تحديث من غير
  // معرّف المشرف الوحيد (TELEGRAM_CHAT_ID) يُتجاهل تماماً
  app.post('/api/telegram/webhook', async (req, res) => {
    const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
    if (!secret || req.get('x-telegram-bot-api-secret-token') !== secret) {
      return res.status(404).json({ error: 'not_found' });
    }
    await handleTelegramUpdate(req.body).catch(() => {});
    res.json({ ok: true });
  });

  // ===== لوحة مراجعة المشرف: دخول داخل الموقع بجلسة موقعة، بلا Basic Auth =====
  const ADMIN_COOKIE = 'manu_admin';
  const SESSION_MS = 7 * 24 * 3600_000;
  const adminUsername = () => process.env.ADMIN_USERNAME || 'admin';
  const safeEqual = (a, b) => crypto.timingSafeEqual(
    crypto.createHash('sha256').update(String(a)).digest(),
    crypto.createHash('sha256').update(String(b)).digest());
  const sessionKey = (password) =>
    crypto.createHash('sha256').update('manu-da-admin-session:' + password).digest();
  function makeSessionToken(username, password) {
    const payload = Buffer.from(JSON.stringify({ u: username, exp: Date.now() + SESSION_MS }))
      .toString('base64url');
    const sig = crypto.createHmac('sha256', sessionKey(password)).update(payload).digest('base64url');
    return payload + '.' + sig;
  }
  function validSession(req) {
    const password = process.env.ADMIN_PASSWORD;
    if (!password) return false;
    const cookies = Object.fromEntries((req.headers.cookie || '').split(';')
      .map((c) => c.trim().split(/=(.*)/s).slice(0, 2)).filter((c) => c[0]));
    const token = cookies[ADMIN_COOKIE] || '';
    const [payload, sig] = token.split('.');
    if (!payload || !sig) return false;
    const expected = crypto.createHmac('sha256', sessionKey(password)).update(payload).digest('base64url');
    if (!safeEqual(sig, expected)) return false;
    try {
      const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
      return data.u === adminUsername() && data.exp > Date.now();
    } catch { return false; }
  }
  function sessionCookie(req, value, maxAgeSec) {
    const secure = req.secure || req.headers['x-forwarded-proto'] === 'https';
    return `${ADMIN_COOKIE}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAgeSec}` +
      (secure ? '; Secure' : '');
  }
  function adminAuth(req, res, next) {
    if (!process.env.ADMIN_PASSWORD) {
      return res.status(503).json({ error: 'admin_disabled', message: 'لوحة المشرف غير مفعلة حالياً' });
    }
    if (!validSession(req)) {
      return res.status(401).json({ error: 'unauthorized', message: 'سجّل الدخول أولاً' });
    }
    next();
  }

  // تحديد محاولات الدخول الفاشلة: 10 لكل IP خلال 15 دقيقة
  const loginFails = new Map();
  app.post('/api/admin/login', (req, res) => {
    const password = process.env.ADMIN_PASSWORD;
    if (!password) {
      return res.status(503).json({ error: 'admin_disabled', message: 'لوحة المشرف غير مفعلة حالياً' });
    }
    const now = Date.now();
    const fails = (loginFails.get(req.ip) || []).filter((t) => now - t < 15 * 60_000);
    if (fails.length >= 10) {
      return res.status(429).json({ error: 'rate_limited', message: 'محاولات كثيرة، انتظر 15 دقيقة ثم حاول مجدداً' });
    }
    const { username, password: given } = req.body || {};
    const okUser = safeEqual(username || '', adminUsername());
    const okPass = safeEqual(given || '', password);
    if (!okUser || !okPass) {
      fails.push(now); loginFails.set(req.ip, fails);
      return res.status(401).json({ error: 'invalid_credentials', message: 'اسم المستخدم أو كلمة السر غير صحيحة' });
    }
    loginFails.delete(req.ip);
    res.set('Set-Cookie', sessionCookie(req, makeSessionToken(adminUsername(), password), SESSION_MS / 1000));
    res.json({ ok: true });
  });
  app.post('/api/admin/logout', (req, res) => {
    res.set('Set-Cookie', sessionCookie(req, '', 0));
    res.json({ ok: true });
  });

  app.get('/admin', (req, res) => {
    // بلا كاش: نسخة قديمة محفوظة على الهاتف أبقت واجهة قديمة ظاهرة رغم الإصلاح
    res.set('Cache-Control', 'no-store');
    res.sendFile(path.join(__dirname, '..', 'public', 'admin.html'));
  });
  // التحقق من رابط يلصقه المشرف يدوياً: صورة مباشرة أو رابط مشاركة/صفحة
  // (share.google ونحوه) يُحلّ بأمان وتُستخرج صورته الرئيسية قبل قبوله مرشحة
  app.post('/api/admin/verify-photo', adminAuth, async (req, res) => {
    const url = String(req.body?.url || '').trim();
    const fetchFn = (wiki && wiki.fetch) || fetch;
    const result = await resolvePhotoLink(fetchFn, url);
    res.json({ ok: result.ok, url: result.url, message: result.message });
  });
  async function refreshedPending() {
    // عند فتح الأدمن: تنظيف المصادر الميتة وجلب صورة للمنتظرين بلا صورة
    // تحديث المنتظرين بمهلة قصوى: بطء مصدر خارجي لا يعلّق اللوحة فارغة
    const withTimeout = (promise, fallback, ms = 12000) => Promise.race([
      promise.catch(() => fallback),
      new Promise((resolve) => setTimeout(() => resolve(fallback), ms)),
    ]);
    return Promise.all(
      (await store.listCharacters('pending')).map(async (c) => {
        const fresh = await withTimeout(refreshPendingCharacter({ store, wiki }, c), c);
        return { ...fresh, sources: sourceLabels(fresh.sources || []) };
      }));
  }
  // عرض الأدمن بصيغة جنس الشخصية: صفات وأسئلة مميزة مذكرة للرجل ومؤنثة للمرأة
  function presentCharacter(c) {
    return { ...c,
      sig: c.sig ? genderizeText(c.sig, c.male) : c.sig,
      sigs: (c.sigs || []).map((q) => genderizeText(q, c.male)),
      traitLabels: (c.traits || []).filter((t) => TRAIT_LABELS[t])
        .map((t) => genderizeText(TRAIT_LABELS[t], c.male)),
    };
  }
  // تحرير رسالة المستخدمين من اللوحة: «إرسال» بمعرّف جديد فتظهر مرة
  // واحدة لكل مستخدم من جديد، و«حفظ/إيقاف» بنفس المعرّف فلا تتكرر
  app.get('/api/admin/announcement', adminAuth, async (req, res, next) => {
    try { res.json({ announcement: await store.getAnnouncement() }); }
    catch (e) { next(e); }
  });
  app.post('/api/admin/announcement', adminAuth, async (req, res, next) => {
    try {
      const text = String(req.body?.text || '').trim().slice(0, 500);
      const enabled = req.body?.enabled !== false;
      if (enabled && !text)
        return res.status(400).json({ error: 'invalid_text', message: 'اكتب نص الرسالة أولاً' });
      const current = await store.getAnnouncement();
      const renew = req.body?.renew === true;
      const announcement = {
        id: renew ? 'msg-' + Date.now().toString(36) + '-' +
          crypto.randomBytes(3).toString('hex') : (current?.id || 'msg-' + Date.now().toString(36)),
        text: text || current?.text || '',
        enabled,
      };
      res.json({ ok: true, announcement: await store.setAnnouncement(announcement),
        message: renew ? 'أُرسلت الرسالة، ستظهر مرة واحدة لكل مستخدم ✓'
          : 'حُفظت الرسالة ✓' });
    } catch (e) { next(e); }
  });
  app.get('/api/admin/pending', adminAuth, async (req, res, next) => {
    try { res.json({ pending: (await refreshedPending()).map(presentCharacter) }); }
    catch (e) { next(e); }
  });
  // كل الشخصيات الموجودة: المعتمدة في اللعب + المنتظرة (+ المرفوضة للتصفية)
  // مع إحصاءات صح/غلط/بحث وآخر مرة، والمنتظرة محدّثة كقسم القبول
  app.get('/api/admin/characters', adminAuth, async (req, res, next) => {
    try {
      const [all, pending] = await Promise.all([store.listCharacters(), refreshedPending()]);
      const freshBySlug = new Map(pending.map((c) => [c.slug, c]));
      const characters = all.map((c) => freshBySlug.get(c.slug) ||
        { ...c, sources: sourceLabels(c.sources || []) });
      res.json({ characters: characters.map(presentCharacter), pending: pending.map(presentCharacter) });
    } catch (e) { next(e); }
  });
  // اختيار المشرف للصورة يُحفظ فور الضغط في القاعدة لا عند الاعتماد فقط،
  // ويبقى ثابتاً بعد إغلاق الصفحة ولا يبدّله تحديث البطاقة أبداً
  app.post('/api/admin/characters/:slug/photo', adminAuth, async (req, res, next) => {
    try {
      const url = String(req.body?.photoUrl || '').trim();
      const current = (await store.listCharacters()).find((c) => c.slug === req.params.slug);
      if (!current) return res.status(404).json({ error: 'not_found' });
      const known = [current.photoUrl, ...(current.photoCandidates || [])].filter(Boolean);
      let chosen = url;
      if (!known.includes(url)) {
        // صورة جديدة (يدوية/رابط مشاركة): تُحلّ وتُفحص قبل أن تصبح اختياراً
        const fetchFn = (wiki && wiki.fetch) || fetch;
        const result = await resolvePhotoLink(fetchFn, url);
        if (!result.ok) return res.status(400).json({ error: 'invalid_photo', message: result.message });
        chosen = result.url;
      }
      const photoCandidates = [...(current.photoCandidates || [])];
      if (!photoCandidates.includes(chosen)) photoCandidates.push(chosen);
      const c = await store.updateCharacter(req.params.slug,
        { photoUrl: chosen, photoSelected: true, photoCandidates });
      invalidateCharacters();
      res.json({ ok: true, character: c, message: 'حُفظ اختيارك ✓' });
    } catch (e) { next(e); }
  });
  // اختيار صورة من معرض هاتف المشرف: مضغوطة في المتصفح، متحقق من
  // بايتاتها خادمياً، محفوظة في قاعدة البيانات نفسها ومختارة فوراً ثابتة
  // لا تتغير بتحديث النظام ولا بإعادة النشر ولا بفتح الأدمن
  app.post('/api/admin/characters/:slug/photo-upload', adminAuth, async (req, res, next) => {
    try {
      const current = (await store.listCharacters()).find((c) => c.slug === req.params.slug);
      if (!current) return res.status(404).json({ error: 'not_found' });
      const parsed = parseUploadedImage(req.body?.imageData);
      if (!parsed.ok)
        return res.status(400).json({ error: 'invalid_photo', message: parsed.message });
      const id = await store.saveCharacterPhoto(req.params.slug, parsed.mime, parsed.buffer);
      const chosen = `/api/photos/${id}`;
      const photoCandidates = [...(current.photoCandidates || [])];
      if (!photoCandidates.includes(chosen)) photoCandidates.push(chosen);
      const c = await store.updateCharacter(req.params.slug,
        { photoUrl: chosen, photoSelected: true, photoCandidates });
      invalidateCharacters();
      res.json({ ok: true, character: c, url: chosen,
        message: 'حُفظت صورة المعرض في قاعدة البيانات ✓ ولن تتغير إلا بإرادتك' });
    } catch (e) { next(e); }
  });
  app.post('/api/admin/characters/:slug/approve', adminAuth, async (req, res, next) => {
    try {
      const patch = { status: 'approved' };
      const edit = req.body?.edit;
      if (edit && edit.photoUrl) {
        const current = (await store.listCharacters()).find((c) => c.slug === req.params.slug);
        // المختارة المحفوظة لا تُعاد محاكمتها عند الاعتماد: لا تتغير إلا بإرادة المشرف
        const alreadyChosen = current && current.photoSelected &&
          current.photoUrl === edit.photoUrl;
        if (!alreadyChosen) {
          const fetchFn = (wiki && wiki.fetch) || fetch;
          if (!(await verifyPhoto(fetchFn, edit.photoUrl))) {
            return res.status(400).json({ error: 'invalid_photo', message: 'الصورة المختارة غير صالحة' });
          }
          patch.photoSelected = true;
        }
      }
      if (edit && typeof edit === 'object') {
        for (const k of ['field', 'male', 'alive', 'era', 'region', 'traits', 'sig', 'sigs', 'facts', 'photoUrl', 'name']) {
          if (edit[k] !== undefined) patch[k] = edit[k];
        }
      }
      const c = await store.updateCharacter(req.params.slug, patch);
      invalidateCharacters();
      if (!c) return res.status(404).json({ error: 'not_found' });
      res.json({ ok: true, character: c });
    } catch (e) { next(e); }
  });
  app.post('/api/admin/characters/:slug/reject', adminAuth, async (req, res, next) => {
    try {
      const c = await store.updateCharacter(req.params.slug, { status: 'rejected' });
      invalidateCharacters();
      if (!c) return res.status(404).json({ error: 'not_found' });
      res.json({ ok: true });
    } catch (e) { next(e); }
  });

  app.use((err, req, res, next) => {
    console.error(err);
    res.status(500).json({ error: 'server_error' });
  });

  return app;
}

module.exports = { createApp, rateLimiter };
