-- 申込フォームにも紹介元（本番の applications に列を足す・1回だけ）
ALTER TABLE applications ADD COLUMN referrer TEXT DEFAULT '';
