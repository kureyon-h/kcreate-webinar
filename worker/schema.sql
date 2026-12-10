-- ウェビナー申込・事後アンケート（D1 kcreate-webinar）
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, date TEXT NOT NULL, start TEXT DEFAULT '', end TEXT DEFAULT '', label TEXT DEFAULT '',
  status TEXT DEFAULT 'open', deleted INTEGER DEFAULT 0, created_at TEXT, updated_at TEXT,
  zoom_url TEXT DEFAULT '', remind_time TEXT DEFAULT '', reminded_at TEXT DEFAULT '', remind_count INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS applications (
  id TEXT PRIMARY KEY, created_at TEXT NOT NULL, session_id TEXT DEFAULT '', session_label TEXT DEFAULT '',
  email TEXT DEFAULT '', company TEXT DEFAULT '', industry TEXT DEFAULT '', employees TEXT DEFAULT '', name TEXT DEFAULT '',
  title TEXT DEFAULT '', phone TEXT DEFAULT '', wish TEXT DEFAULT '', sales TEXT DEFAULT '', memo TEXT DEFAULT '', referrer TEXT DEFAULT '',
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
-- 2026-12-09 自動返信（voice@ の Google スクリプトが1分ごとに取りに来て送る）
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT DEFAULT '', updated_at TEXT);
CREATE TABLE IF NOT EXISTS mails (
  id TEXT PRIMARY KEY, app_id TEXT DEFAULT '', to_addr TEXT NOT NULL, subject TEXT DEFAULT '', body TEXT DEFAULT '', from_name TEXT DEFAULT '',
  kind TEXT DEFAULT 'auto', status TEXT DEFAULT 'queued', error TEXT DEFAULT '', created_at TEXT, sent_at TEXT DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_mail_status ON mails(status);
-- 2026-12-10 voice@ に届いた返信（voice@ の Google スクリプトが5分ごとに見つけて送ってくる）
CREATE TABLE IF NOT EXISTS replies (
  id TEXT PRIMARY KEY, thread_id TEXT DEFAULT '', from_addr TEXT DEFAULT '', from_name TEXT DEFAULT '', subject TEXT DEFAULT '', body TEXT DEFAULT '',
  received_at TEXT, app_id TEXT DEFAULT '', status TEXT DEFAULT 'new', done_at TEXT DEFAULT '', done_by TEXT DEFAULT '', created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_reply_status ON replies(status);
