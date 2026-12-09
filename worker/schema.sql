-- ウェビナー申込・事後アンケート（D1 kcreate-webinar）
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, date TEXT NOT NULL, start TEXT DEFAULT '', end TEXT DEFAULT '', label TEXT DEFAULT '',
  status TEXT DEFAULT 'open', deleted INTEGER DEFAULT 0, created_at TEXT, updated_at TEXT
);
CREATE TABLE IF NOT EXISTS applications (
  id TEXT PRIMARY KEY, created_at TEXT NOT NULL, session_id TEXT DEFAULT '', session_label TEXT DEFAULT '',
  email TEXT DEFAULT '', company TEXT DEFAULT '', industry TEXT DEFAULT '', employees TEXT DEFAULT '', name TEXT DEFAULT '',
  title TEXT DEFAULT '', phone TEXT DEFAULT '', wish TEXT DEFAULT '', sales TEXT DEFAULT '', memo TEXT DEFAULT '',
  source TEXT DEFAULT 'form', deleted INTEGER DEFAULT 0, updated_at TEXT
);
CREATE TABLE IF NOT EXISTS surveys (
  id TEXT PRIMARY KEY, created_at TEXT NOT NULL, email TEXT DEFAULT '', company TEXT DEFAULT '', name TEXT DEFAULT '',
  referrer TEXT DEFAULT '', satisfaction TEXT DEFAULT '', useful TEXT DEFAULT '', ai_intent TEXT DEFAULT '', next_step TEXT DEFAULT '',
  consult TEXT DEFAULT '', contact_method TEXT DEFAULT '', sales TEXT DEFAULT '', memo TEXT DEFAULT '',
  app_id TEXT DEFAULT '', source TEXT DEFAULT 'form', deleted INTEGER DEFAULT 0, updated_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_app_email ON applications(email);
CREATE INDEX IF NOT EXISTS idx_sv_email ON surveys(email);
