'use strict';
// طبقة بيانات موحدة: Postgres عند وجود DATABASE_URL (إنتاج Render+Neon)،
// وملف JSON محلي عند غيابه (تطوير واختبار بلا خادم قاعدة بيانات).
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { normalizeName } = require('./normalize');
const { normalizePhotoChoice } = require('./photo-choice');
const { sanitizeTraits } = require('./question-policy');
// صور المشاهير الجدد الحقيقية من حساباتهم الرسمية (بايتات مضمّنة نصياً
// لأن روابط CDN تيك توك موقّعة وتنتهي): تُزرع في character_photos عند
// الإقلاع وتُختار ثابتة، ولا تُستبدل أبداً بعد اختيار المشرف صورة أخرى
// رسالة المستخدمين الافتراضية عند أول إقلاع فقط: بعدها تحكمها الإدارة
// من اللوحة، وإعادة النشر لا تعيد تفعيلها ولا تمسح تعديل المشرف
const DEFAULT_ANNOUNCEMENT = {
  id: 'new-characters-2026-12-16',
  text: 'تمت إضافة شخصيات جديدة 🎉\nافولي والتش واولاد حيدر وكارتا وعلي بطة وكبريتيد وغيرهم — جرّب تخمّنهم!',
  enabled: false, // أُلغيت بأمر المستخدم 2026-12-16: لا تظهر لأحد
};
let celebrityPhotos = {};
try { celebrityPhotos = require('./celebrity-photos.json'); } catch { celebrityPhotos = {}; }

function toCharacter(row) {
  if (!row) return null;
  // تنظيف ازدواج قديم عند العرض: مختارة واحدة فقط هي المحفوظة فعلياً،
  // والافتراضية لا تبقى بين المرشحات إن وُجدت صورة حقيقية
  const photo = normalizePhotoChoice({
    photoUrl: row.photo_url ?? row.photoUrl ?? null,
    photoCandidates: row.photo_candidates ?? row.photoCandidates ?? [],
  });
  return {
    slug: row.slug, name: row.name, field: row.field,
    male: !!row.male, alive: !!row.alive, era: row.era, region: row.region,
    // لا معلومات مباشرة: الأسئلة المميزة محذوفة والصفات معمّمة عند القراءة
    // مهما بقي في القاعدة، فلا يصل سؤال مباشر إلى اللاعب أبداً
    traits: sanitizeTraits(row.traits || []), sig: null,
    sigs: [], facts: row.facts || {},
    photoUrl: photo.photoUrl,
    photoCandidates: photo.photoCandidates,
    photoSelected: !!(row.photo_selected ?? row.photoSelected),
    status: row.status, source: row.source,
    celebrity: !!(row.celebrity || celebrityPhotos[row.name]),
    sources: row.sources || [], confidence: row.confidence ?? null,
    summary: row.summary || null,
    stats: {
      correct: row.correct_count ?? row.stats?.correct ?? 0,
      wrong: row.wrong_count ?? row.stats?.wrong ?? 0,
      searches: row.search_count ?? row.stats?.searches ?? 0,
      lastSearchedAt: row.last_searched_at ?? row.stats?.lastSearchedAt ?? null,
      lastAnnouncedAt: row.last_announced_at ?? row.stats?.lastAnnouncedAt ?? null,
    },
  };
}

class FileStore {
  constructor(file) {
    this.kind = 'local';
    this.file = file || process.env.LOCAL_DB_FILE ||
      path.join(__dirname, '..', 'data', 'local-db.json');
    this.data = { characters: [], sessions: [], photos: [], announcement: null };
  }
  async init(seed) {
    if (fs.existsSync(this.file)) {
      try { this.data = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { /* ابدأ فارغاً */ }
    }
    this.data.photos = this.data.photos || [];
    if (!this.data.announcement) this.data.announcement = { ...DEFAULT_ANNOUNCEMENT };
    // إلغاء الرسالة الحالية بأمر المستخدم: تُعطَّل أينما زُرعت مفعّلة
    if (this.data.announcement.id === DEFAULT_ANNOUNCEMENT.id)
      this.data.announcement.enabled = false;
    for (const c of seed) {
      const i = this.data.characters.findIndex((x) => x.slug === c.slug);
      const row = { ...c, photo_url: c.photoUrl, normalized_name: normalizeName(c.name) };
      if (i >= 0) {
        const cur = this.data.characters[i];
        if (cur.source === 'seed') {
          // دمج آمن: تحديث البذرة لا يمسح اختيار صورة المشرف أبداً
          this.data.characters[i] = { ...cur, ...row,
            photoUrl: cur.photoSelected ? cur.photoUrl : row.photoUrl,
            photo_url: cur.photoSelected ? (cur.photo_url ?? cur.photoUrl) : row.photo_url,
            photoCandidates: cur.photoCandidates, photoSelected: cur.photoSelected,
            status: cur.status };
        }
      }
      else this.data.characters.push(row);
    }
    for (const row of this.data.characters) { row.sig = null; row.sigs = []; }
    for (const c of seed) {
      const entry = celebrityPhotos[c.name];
      if (!entry) continue;
      if (!this.data.photos.some((x) => x.id === entry.id)) {
        this.data.photos.push({ id: entry.id, slug: c.slug, mime: entry.mime, data: entry.data });
      }
      const row = this.data.characters.find((x) => x.slug === c.slug);
      if (row && !row.photoSelected) {
        const url = '/api/photos/' + entry.id;
        row.photoUrl = url; row.photo_url = url;
        row.photoCandidates = [url]; row.photoSelected = true;
      }
    }
    this.save();
  }
  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(this.data));
  }
  async listCharacters(status) {
    return this.data.characters.filter((c) => !status || c.status === status).map(toCharacter);
  }
  async findByNormalized(norm) {
    return toCharacter(this.data.characters.find((c) => normalizeName(c.name) === norm));
  }
  async insertCharacter(c) {
    const photo = normalizePhotoChoice(c);
    const row = { ...c, ...photo, photo_url: photo.photoUrl, normalized_name: normalizeName(c.name) };
    this.data.characters.push(row); this.save();
    return toCharacter(row);
  }
  async updateCharacter(slug, patch) {
    const row = this.data.characters.find((c) => c.slug === slug);
    if (!row) return null;
    Object.assign(row, patch);
    if (patch.photoUrl !== undefined || patch.photoCandidates !== undefined ||
        patch.photoSelected !== undefined) {
      // اختيار جديد يلغي السابق في القاعدة: واحدة فقط، بلا افتراضية مكررة
      const photo = normalizePhotoChoice({
        photoUrl: row.photoUrl ?? row.photo_url ?? null,
        photoCandidates: row.photoCandidates || [],
      });
      row.photoUrl = photo.photoUrl;
      row.photoCandidates = photo.photoCandidates;
      row.photo_url = photo.photoUrl;
    }
    this.save();
    return toCharacter(row);
  }
  async recordCharacterEvent(slug, type) {
    const row = this.data.characters.find((c) => c.slug === slug);
    if (!row) return null;
    row.stats = row.stats || { correct: 0, wrong: 0, searches: 0, lastSearchedAt: null, lastAnnouncedAt: null };
    const now = new Date().toISOString();
    if (type === 'correct') { row.stats.correct++; row.stats.lastAnnouncedAt = now; }
    else if (type === 'wrong') { row.stats.wrong++; row.stats.lastAnnouncedAt = now; }
    else if (type === 'announced') { row.stats.lastAnnouncedAt = now; }
    else if (type === 'searched') { row.stats.searches++; row.stats.lastSearchedAt = now; }
    else return null;
    this.save();
    return toCharacter(row);
  }
  // صورة معرض المشرف: البايتات في قاعدة البيانات نفسها، ثابتة عبر إعادة
  // التشغيل/النشر، والرابط /api/photos/<id> هو ما يُحفظ مختاراً في الشخصية
  async saveCharacterPhoto(slug, mime, buffer) {
    const id = crypto.randomUUID();
    this.data.photos = this.data.photos || [];
    this.data.photos.push({ id, slug, mime, data: Buffer.from(buffer).toString('base64') });
    this.save();
    return id;
  }
  async getCharacterPhoto(id) {
    const row = (this.data.photos || []).find((x) => x.id === id);
    if (!row) return null;
    return { id: row.id, slug: row.slug, mime: row.mime,
      data: Buffer.from(row.data, 'base64') };
  }
  async createSession(state) {
    const s = { id: crypto.randomUUID(), state, status: 'playing', announced_slug: null };
    this.data.sessions.push(s); this.save();
    return s;
  }
  async getSession(id) { return this.data.sessions.find((s) => s.id === id) || null; }
  async updateSession(id, patch) {
    const s = this.data.sessions.find((x) => x.id === id);
    if (!s) return null;
    Object.assign(s, patch); this.save();
    return s;
  }
  async getAnnouncement() {
    return this.data.announcement ? { ...this.data.announcement } : { ...DEFAULT_ANNOUNCEMENT };
  }
  async setAnnouncement(announcement) {
    this.data.announcement = { ...announcement };
    this.save();
    return { ...this.data.announcement };
  }
  async close() {}
}

class PgStore {
  constructor(url) {
    this.kind = 'postgres';
    const { Pool } = require('pg');
    this.pool = new Pool({
      connectionString: url,
      ssl: /neon|supabase|render/.test(url) ? { rejectUnauthorized: false } : undefined,
    });
  }
  async init(seed) {
    const schema = fs.readFileSync(path.join(__dirname, '..', 'db', 'schema.sql'), 'utf8');
    await this.pool.query(schema);
    for (const c of seed) {
      await this.pool.query(
        `INSERT INTO characters (slug,name,normalized_name,field,male,alive,era,region,traits,sig,sigs,facts,photo_url,sources,status,source)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'approved','seed')
         ON CONFLICT (slug) DO UPDATE SET name=EXCLUDED.name, field=EXCLUDED.field, male=EXCLUDED.male,
           alive=EXCLUDED.alive, era=EXCLUDED.era, region=EXCLUDED.region, traits=EXCLUDED.traits,
           sig=EXCLUDED.sig, sigs=EXCLUDED.sigs, facts=EXCLUDED.facts,
           -- دمج آمن: اختيار صورة المشرف لا يمسحه تحديث البذرة أبداً،
           -- والشخصيات المتعلمة المعتمدة لا تُمس أصلاً (شرط source='seed')
           photo_url=CASE WHEN characters.photo_selected THEN characters.photo_url ELSE EXCLUDED.photo_url END,
           sources=CASE WHEN EXCLUDED.sources <> '[]'::jsonb THEN EXCLUDED.sources ELSE characters.sources END,
           updated_at=now()
         WHERE characters.source='seed'`,
        [c.slug, c.name, normalizeName(c.name), c.field, c.male, c.alive, c.era, c.region,
         JSON.stringify(c.traits), c.sig, JSON.stringify(c.sigs || []),
         JSON.stringify(c.facts || {}), c.photoUrl, JSON.stringify(c.sources || [])]);
    }
    // تنظيف القاعدة الحية كلها (بذرة ومتعلمة): حذف الأسئلة المميزة
    // المباشرة نهائياً من كل الشخصيات الـ191
    await this.pool.query(
      "UPDATE characters SET sig=NULL, sigs='[]'::jsonb, updated_at=now() WHERE sig IS NOT NULL OR sigs <> '[]'::jsonb");
    for (const c of seed) {
      const entry = celebrityPhotos[c.name];
      if (!entry) continue;
      await this.pool.query(
        `INSERT INTO character_photos (id,slug,mime,data) VALUES ($1,$2,$3,$4)
         ON CONFLICT (id) DO NOTHING`,
        [entry.id, c.slug, entry.mime, Buffer.from(entry.data, 'base64')]);
      // رسالة المستخدمين الافتراضية تُزرع مرة واحدة فقط (DO NOTHING):
      // تعديل/إيقاف المشرف من اللوحة يبقى عبر كل إعادة نشر
      await this.pool.query(
        `INSERT INTO app_settings (key,value) VALUES ('announcement',$1::jsonb)
         ON CONFLICT (key) DO NOTHING`,
        [JSON.stringify(DEFAULT_ANNOUNCEMENT)]);
      await this.pool.query(
        `UPDATE app_settings
         SET value=jsonb_set(value,'{enabled}','false'::jsonb), updated_at=now()
         WHERE key='announcement' AND value->>'id'=$1
           AND value->>'enabled'='true'`,
        [DEFAULT_ANNOUNCEMENT.id]);
      // تُختار ثابتة مرة واحدة؛ اختيار المشرف اللاحق لا يمسحه أي نشر
      await this.pool.query(
        `UPDATE characters SET photo_url=$2, photo_candidates=$3::jsonb,
           photo_selected=true, updated_at=now()
         WHERE slug=$1 AND source='seed' AND NOT photo_selected`,
        [c.slug, '/api/photos/' + entry.id,
         JSON.stringify(['/api/photos/' + entry.id])]);
    }
  }
  async listCharacters(status) {
    const q = status ? 'SELECT * FROM characters WHERE status=$1 ORDER BY name' : 'SELECT * FROM characters ORDER BY name';
    const { rows } = await this.pool.query(q, status ? [status] : []);
    return rows.map(toCharacter);
  }
  async findByNormalized(norm) {
    const { rows } = await this.pool.query('SELECT * FROM characters WHERE normalized_name=$1 LIMIT 1', [norm]);
    return toCharacter(rows[0]);
  }
  async insertCharacter(c) {
    c = { ...c, ...normalizePhotoChoice(c) };
    const { rows } = await this.pool.query(
      `INSERT INTO characters (slug,name,normalized_name,field,male,alive,era,region,traits,sig,sigs,facts,photo_url,photo_candidates,status,source,sources,confidence,summary,search_count,last_searched_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21) RETURNING *`,
      [c.slug, c.name, normalizeName(c.name), c.field, c.male, c.alive, c.era, c.region,
       JSON.stringify(c.traits || []), c.sig || null, JSON.stringify(c.sigs || []),
       JSON.stringify(c.facts || {}), c.photoUrl || null,
       JSON.stringify(c.photoCandidates || []), c.status || 'pending', c.source || 'learned', JSON.stringify(c.sources || []), c.confidence ?? null, c.summary || null,
       c.stats?.searches ?? 0, c.stats?.lastSearchedAt ?? null]);
    return toCharacter(rows[0]);
  }
  async updateCharacter(slug, patch) {
    if (patch.photoUrl !== undefined || patch.photoCandidates !== undefined ||
        patch.photoSelected !== undefined) {
      // دمج مع الحالي ثم تنظيف: اختيار جديد واحد فقط يُكتب في القاعدة،
      // وأي افتراضية/ازدواج قديم في المرشحات يُحذف عند هذا التحديث
      const { rows: cur } = await this.pool.query(
        'SELECT photo_url, photo_candidates FROM characters WHERE slug=$1', [slug]);
      if (!cur[0]) return null;
      const photo = normalizePhotoChoice({
        photoUrl: patch.photoUrl !== undefined ? patch.photoUrl : cur[0].photo_url,
        photoCandidates: patch.photoCandidates !== undefined
          ? patch.photoCandidates : (cur[0].photo_candidates || []),
      });
      patch = { ...patch, photoUrl: photo.photoUrl, photoCandidates: photo.photoCandidates };
    }
    const allowed = { status: 'status', field: 'field', male: 'male', alive: 'alive', era: 'era',
      region: 'region', traits: 'traits', sig: 'sig', photoUrl: 'photo_url', name: 'name',
      sources: 'sources', summary: 'summary', confidence: 'confidence',
      photoCandidates: 'photo_candidates', photoSelected: 'photo_selected',
      sigs: 'sigs', facts: 'facts' };
    const sets = [], vals = [];
    for (const [k, col] of Object.entries(allowed)) {
      if (patch[k] !== undefined) {
        vals.push(['traits', 'sources', 'photoCandidates', 'sigs', 'facts'].includes(k) ? JSON.stringify(patch[k]) : patch[k]);
        sets.push(`${col}=$${vals.length}`);
      }
    }
    if (!sets.length) return null;
    vals.push(slug);
    const { rows } = await this.pool.query(
      `UPDATE characters SET ${sets.join(',')}, updated_at=now() WHERE slug=$${vals.length} RETURNING *`, vals);
    return toCharacter(rows[0]);
  }
  async recordCharacterEvent(slug, type) {
    const sets = {
      correct: 'correct_count=correct_count+1, last_announced_at=now()',
      wrong: 'wrong_count=wrong_count+1, last_announced_at=now()',
      announced: 'last_announced_at=now()',
      searched: 'search_count=search_count+1, last_searched_at=now()',
    }[type];
    if (!sets) return null;
    const { rows } = await this.pool.query(
      `UPDATE characters SET ${sets}, updated_at=now() WHERE slug=$1 RETURNING *`, [slug]);
    return toCharacter(rows[0]);
  }
  async saveCharacterPhoto(slug, mime, buffer) {
    const id = crypto.randomUUID();
    await this.pool.query(
      'INSERT INTO character_photos (id,slug,mime,data) VALUES ($1,$2,$3,$4)',
      [id, slug, mime, buffer]);
    return id;
  }
  async getCharacterPhoto(id) {
    const { rows } = await this.pool.query(
      'SELECT id,slug,mime,data FROM character_photos WHERE id=$1', [id]);
    if (!rows[0]) return null;
    return { id: rows[0].id, slug: rows[0].slug, mime: rows[0].mime, data: rows[0].data };
  }
  async createSession(state) {
    const id = crypto.randomUUID();
    await this.pool.query('INSERT INTO sessions (id,state) VALUES ($1,$2)', [id, JSON.stringify(state)]);
    return { id, state, status: 'playing', announced_slug: null };
  }
  async getSession(id) {
    const { rows } = await this.pool.query('SELECT * FROM sessions WHERE id=$1', [id]);
    return rows[0] || null;
  }
  async updateSession(id, patch) {
    const sets = [], vals = [];
    if (patch.state !== undefined) { vals.push(JSON.stringify(patch.state)); sets.push(`state=$${vals.length}`); }
    if (patch.status !== undefined) { vals.push(patch.status); sets.push(`status=$${vals.length}`); }
    if (patch.announced_slug !== undefined) { vals.push(patch.announced_slug); sets.push(`announced_slug=$${vals.length}`); }
    if (!sets.length) return null;
    vals.push(id);
    const idParam = vals.length;
    // استعلام واحد بدل حذف ثم إدخال كل إجابة على حدة (رحلات شبكة متسلسلة إلى Neon
    // كانت تطيل كل ضغطة): تحديث الجلسة واستبدال سجل إجاباتها في جملة واحدة
    if (patch.state && Array.isArray(patch.state.answers)) {
      vals.push(patch.state.answers.map((a) => a.questionId));
      const qParam = vals.length;
      vals.push(patch.state.answers.map((a) => a.answer));
      const aParam = vals.length;
      const { rows } = await this.pool.query(
        `WITH u AS (UPDATE sessions SET ${sets.join(',')}, updated_at=now() WHERE id=$${idParam} RETURNING *),
              d AS (DELETE FROM answers WHERE session_id=$${idParam} RETURNING 1),
              i AS (INSERT INTO answers (session_id,question_id,answer)
                    SELECT $${idParam}, q, a FROM unnest($${qParam}::text[], $${aParam}::text[]) AS t(q,a)
                    RETURNING 1)
         SELECT * FROM u`, vals);
      return rows[0] || null;
    }
    const { rows } = await this.pool.query(
      `UPDATE sessions SET ${sets.join(',')}, updated_at=now() WHERE id=$${idParam} RETURNING *`, vals);
    return rows[0] || null;
  }
  async getAnnouncement() {
    const { rows } = await this.pool.query(
      "SELECT value FROM app_settings WHERE key='announcement'");
    return rows[0] ? rows[0].value : { ...DEFAULT_ANNOUNCEMENT };
  }
  async setAnnouncement(announcement) {
    const { rows } = await this.pool.query(
      `INSERT INTO app_settings (key,value) VALUES ('announcement',$1::jsonb)
       ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()
       RETURNING value`,
      [JSON.stringify(announcement)]);
    return rows[0].value;
  }
  async close() { await this.pool.end(); }
}

function createStore() {
  return process.env.DATABASE_URL ? new PgStore(process.env.DATABASE_URL) : new FileStore();
}

module.exports = { createStore, FileStore, PgStore, toCharacter, DEFAULT_ANNOUNCEMENT };
