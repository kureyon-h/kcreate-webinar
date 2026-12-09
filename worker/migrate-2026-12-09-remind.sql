-- 開催日のリマインド（本番の sessions に列を足す・1回だけ）
ALTER TABLE sessions ADD COLUMN zoom_url TEXT DEFAULT '';
ALTER TABLE sessions ADD COLUMN remind_time TEXT DEFAULT '';
ALTER TABLE sessions ADD COLUMN reminded_at TEXT DEFAULT '';
ALTER TABLE sessions ADD COLUMN remind_count INTEGER DEFAULT 0;
