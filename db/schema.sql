-- مخطط قاعدة بيانات «منو ده؟» — Postgres (Supabase)
CREATE TABLE IF NOT EXISTS characters (
  id SERIAL PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  normalized_name TEXT NOT NULL,
  field TEXT NOT NULL,
  male BOOLEAN NOT NULL DEFAULT TRUE,
  alive BOOLEAN NOT NULL DEFAULT TRUE,
  era TEXT NOT NULL DEFAULT 'new',
  region TEXT NOT NULL DEFAULT 'unknown',
  traits JSONB NOT NULL DEFAULT '[]',
  sig TEXT,
  photo_url TEXT,
  photo_candidates JSONB NOT NULL DEFAULT '[]',
  photo_selected BOOLEAN NOT NULL DEFAULT FALSE, -- اختيار المشرف الصريح: لا يبدّله النظام أبداً
  status TEXT NOT NULL DEFAULT 'pending', -- approved | pending | rejected
  source TEXT NOT NULL DEFAULT 'seed',    -- seed | learned
  sources JSONB NOT NULL DEFAULT '[]',
  confidence REAL,
  summary TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_characters_status ON characters(status);
CREATE INDEX IF NOT EXISTS idx_characters_normalized ON characters(normalized_name);

CREATE TABLE IF NOT EXISTS sessions (
  id UUID PRIMARY KEY,
  state JSONB NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'playing', -- playing | announced | gave_up
  announced_slug TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS answers (
  id SERIAL PRIMARY KEY,
  session_id UUID NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL,
  answer TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_answers_session ON answers(session_id);

ALTER TABLE characters ADD COLUMN IF NOT EXISTS photo_candidates JSONB NOT NULL DEFAULT '[]';
ALTER TABLE characters ADD COLUMN IF NOT EXISTS photo_selected BOOLEAN NOT NULL DEFAULT FALSE;
-- معلومات غنية: حقائق منظمة وعدة أسئلة مميزة لكل شخصية
ALTER TABLE characters ADD COLUMN IF NOT EXISTS facts JSONB NOT NULL DEFAULT '{}';
ALTER TABLE characters ADD COLUMN IF NOT EXISTS sigs JSONB NOT NULL DEFAULT '[]';

-- إحصاءات كل شخصية: صح/غلط/مرات البحث وآخر مرة
ALTER TABLE characters ADD COLUMN IF NOT EXISTS correct_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE characters ADD COLUMN IF NOT EXISTS wrong_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE characters ADD COLUMN IF NOT EXISTS search_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE characters ADD COLUMN IF NOT EXISTS last_searched_at TIMESTAMPTZ;
ALTER TABLE characters ADD COLUMN IF NOT EXISTS last_announced_at TIMESTAMPTZ;

-- صور معرض المشرف: البايتات نفسها في قاعدة Neon، فتبقى ثابتة مختارة
-- عبر إعادة النشر وفتح الأدمن، ولا تتغير إلا باختيار المشرف صورة أخرى
CREATE TABLE IF NOT EXISTS character_photos (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL,
  mime TEXT NOT NULL,
  data BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_character_photos_slug ON character_photos(slug);

-- إعدادات عامة من الإدارة (رسالة المستخدمين مرة واحدة وغيرها):
-- قيمة JSON لكل مفتاح، فتُحرر الرسالة من اللوحة بلا نشر كود جديد
CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL DEFAULT '{}',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
