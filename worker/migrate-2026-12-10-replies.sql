-- 2026-12-10 voice@ に届いた返信（voice@ の Google スクリプトが5分ごとに見つけて送ってくる）
CREATE TABLE IF NOT EXISTS replies (
  id TEXT PRIMARY KEY, thread_id TEXT DEFAULT '', from_addr TEXT DEFAULT '', from_name TEXT DEFAULT '', subject TEXT DEFAULT '', body TEXT DEFAULT '',
  received_at TEXT, app_id TEXT DEFAULT '', status TEXT DEFAULT 'new', done_at TEXT DEFAULT '', done_by TEXT DEFAULT '', created_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_reply_status ON replies(status);
