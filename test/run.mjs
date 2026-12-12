// API のテスト（node test/run.mjs）。D1 は node:sqlite でまねる
import path from 'node:path'; import { fileURLToPath } from 'node:url';
import worker, { normEmail, sessionLabel, NONE, runReminders } from '../worker/src/index.js';
import { makeDB } from './d1shim.mjs';
const dir = path.dirname(fileURLToPath(import.meta.url));
const env = { PARTNER_KEY_KANSAIPADO: 'p'.repeat(40), PARTNER_KEY_CHUCO: 'q'.repeat(40), MAIL_KEY: 'm'.repeat(30), DB: makeDB(':memory:', path.join(dir, '../worker/schema.sql')), ADMIN_KEY: 'k'.repeat(40), ALLOWED_ORIGINS: 'http://localhost:8797' };
let ok = 0, ng = 0; function check(c, m) { if (c) { ok++; console.log('OK', m); } else { ng++; console.log('NG', m); } }
async function call(method, p, body, headers) {
  const r = await worker.fetch(new Request('http://x' + p, { method, headers: Object.assign({ 'Content-Type': 'application/json', Origin: 'http://localhost:8797' }, headers || {}), body: body ? JSON.stringify(body) : undefined }), env);
  return { status: r.status, body: await r.json() };
}
const A = { 'X-Admin-Key': env.ADMIN_KEY };
check(normEmail(' ＡＢＣ@Example.com ') === 'abc@example.com', 'メールは全角→半角・小文字・前後空白なし');
check(sessionLabel({ date: '2026-11-10', start: '17:00', end: '18:00' }) === '2026年11月10日(火) 17:00〜18:00', '開催回の表示名');
check((await call('GET', '/api/admin/data')).status === 401, '鍵なしは管理データを読めない');
check((await call('GET', '/api/admin/data', null, { 'X-Admin-Key': 'x' })).status === 401, '違う鍵も読めない');
let r = await call('POST', '/api/admin/session', { date: '2026-12-20', start: '17:00', end: '18:00' }, A); const sid = r.body.id;
check(r.status === 200 && sid, '開催回を追加');
await call('POST', '/api/admin/session', { date: '2026-11-01', start: '10:00', end: '11:00', status: 'closed' }, A);
r = await call('GET', '/api/sessions'); check(r.body.sessions.length === 1 && r.body.sessions[0].id === sid, '受付中の回だけフォームに出る');
r = await call('POST', '/api/apply', { referrer: '中広', session_id: sid, email: 'Taro@Example.com', company: '株式会社テスト', name: '山田太郎', industry: '製造' });
check(r.status === 200 && r.body.ok, '申込できる');
check((await call('POST', '/api/apply', { referrer: '中広', session_id: sid, email: 'bad', company: 'a', name: 'b' })).status === 400, 'メールの形が違うと断る');
check((await call('POST', '/api/apply', { referrer: '中広', session_id: '', email: 'a@b.jp', company: 'a', name: 'b' })).status === 400, '日程なしは断る');
check((await call('POST', '/api/apply', { session_id: NONE, email: 'nr@b.jp', company: 'a', name: 'b' })).status === 400, '申込でも紹介元は必須');
check((await call('POST', '/api/apply', { referrer: '中広', session_id: NONE, email: 'c@d.jp', company: 'C社', name: '佐藤' })).status === 200, '「日程が合わない」も申込できる');
check((await call('POST', '/api/apply', { referrer: '中広', session_id: sid, email: 'x@y.jp', company: 'a', name: 'b' }, { Origin: 'https://evil.example' })).status === 403, 'ほかのサイトからは送れない');
r = await call('POST', '/api/apply', { referrer: '中広', session_id: sid, email: 'r@b.jp', company: 'a', name: 'b', website: 'spam' }); check(r.status === 200, 'ロボット欄に入力があっても成功に見せる');
r = await call('POST', '/api/survey', { referrer: '中広', email: 'taro@example.com', company: '株式会社テスト', name: '山田太郎', satisfaction: '満足', next_step: '現時点では特になし' });
check(r.status === 200, 'アンケートを送れる');
check((await call('POST', '/api/survey', { referrer: '中広', email: 'a@b.jp', company: 'a', name: 'b', satisfaction: '' , next_step: 'x' })).status === 400, 'アンケートの必須を確かめる');
r = await call('GET', '/api/admin/data', null, A);
check(r.body.applications.length === 2 && r.body.surveys.length === 1 && r.body.sessions.length === 2, '管理データ（ロボットの申込は保存されない）');
const app = r.body.applications.find((x) => x.email === 'taro@example.com');
check(app && app.session_label === '2026年12月20日(日) 17:00〜18:00', '申込に開催回の名前が入る');
check((await call('POST', '/api/admin/update', { table: 'applications', id: app.id, field: 'sales', value: '平山' }, A)).status === 200, '営業担当を書ける');
check((await call('POST', '/api/admin/update', { table: 'applications', id: app.id, field: 'source', value: 'x' }, A)).status === 400, '直せない項目は断る');
check((await call('POST', '/api/admin/update', { table: 'applications', id: app.id, field: 'created_at', value: '12/1' }, A)).status === 400, '申込日の形が違うと断る');
{ const before = (await call('GET', '/api/admin/data', null, A)).body.applications.find((x) => x.id === app.id).created_at;
  const rr = await call('POST', '/api/admin/update', { table: 'applications', id: app.id, field: 'created_at', value: '2026-11-30' }, A);
  const jst = (iso) => new Date(new Date(iso).getTime() + 9 * 3600e3).toISOString();
  check(rr.status === 200 && jst(rr.body.value).slice(0, 10) === '2026-11-30' && jst(rr.body.value).slice(11, 19) === jst(before).slice(11, 19), '申込日を直せる（日本時間の日付・時刻は元のまま）'); }
check((await call('POST', '/api/admin/update', { table: 'applications', id: app.id, field: 'session_id', value: NONE }, A)).status === 200, '開催回を付け替え');
await call('POST', '/api/admin/session', { id: sid, date: '2026-12-21', start: '10:00', end: '11:00' }, A);
r = await call('GET', '/api/admin/data', null, A);
check(r.body.applications.find((x) => x.id === app.id).sales === '平山' && r.body.applications.find((x) => x.id === app.id).session_label.indexOf('日程が合わない') > 0, '書いた内容が残る');
check((await call('POST', '/api/admin/delete', { table: 'applications', id: app.id }, A)).status === 200, '削除（ごみ箱）');
r = await call('GET', '/api/admin/data', null, A); check(r.body.applications.length === 1, '削除した行は出ない');
await call('POST', '/api/admin/delete', { table: 'applications', id: app.id, restore: true }, A);
r = await call('GET', '/api/admin/data', null, A); check(r.body.applications.length === 2, '戻せる');
// ---- 自動返信 ----
const M = { "X-Mail-Key": env.MAIL_KEY };
r = await call("GET", "/api/mail/queue", null, M); const q1 = r.body.mails;
check(q1.length === 2 && q1.some((m) => m.to_addr === "taro@example.com" && m.body.includes("山田太郎 様") && m.body.includes("2026年12月20日")), "申込のたびに自動返信が順番待ちに入る（宛名・日程が差し込まれる）");
check(q1.some((m) => m.to_addr === "c@d.jp" && m.body.includes("次回の日程")), "日程が合わない人には別の文面");
check((await call("GET", "/api/mail/queue")).status === 401, "鍵なしでは順番待ちを読めない");
await call("POST", "/api/mail/done", { results: q1.map((m) => ({ id: m.id, ok: true })) }, M);
check((await call("GET", "/api/mail/queue", null, M)).body.mails.length === 0, "送った分は順番待ちから消える");
r = await call("POST", "/api/admin/settings", { subject: "受付 {会社名}", body: "{氏名}様 {日程}", autoreply: "on" }, A); check(r.status === 200, "設定を保存");
r = await call("GET", "/api/admin/settings", null, A); check(r.body.settings.subject === "受付 {会社名}" && r.body.mails.length === 2 && r.body.mails.every((m) => m.status === "sent"), "設定と送信の記録を読める");
await call("POST", "/api/apply", { referrer: '中広', session_id: sid, email: "n@e.jp", company: "N社", name: "中村" });
r = await call("GET", "/api/mail/queue", null, M); check(r.body.mails.length === 1 && r.body.mails[0].subject === "受付 N社" && r.body.mails[0].body.startsWith("中村様 2026年12月21日"), "変えた文面で送られる");
await call("POST", "/api/mail/done", { results: [{ id: r.body.mails[0].id, ok: false, error: "quota" }] }, M);
r = await call("GET", "/api/admin/data", null, A); check(r.body.mails.some((m) => m.status === "error"), "失敗も記録される");
const nk = r.body.applications.find((x) => x.email === "n@e.jp"); check((await call("POST", "/api/admin/mail/resend", { app_id: nk.id }, A)).status === 200 && (await call("GET", "/api/mail/queue", null, M)).body.mails.length === 1, "再送できる");
check((await call("POST", "/api/admin/mail/test", { to: "me@k.jp" }, A)).status === 200, "テスト送信");
await call("POST", "/api/admin/settings", { autoreply: "off" }, A); const before = (await call("GET", "/api/mail/queue", null, M)).body.mails.length;
await call("POST", "/api/apply", { referrer: '中広', session_id: sid, email: "o@e.jp", company: "O社", name: "大野" }); check((await call("GET", "/api/mail/queue", null, M)).body.mails.length === before, "自動返信を止めると送らない");
// ---- 同じ人の2回目の申込 ----
{
  const cnt = async (e) => (await call('GET', '/api/admin/data', null, A)).body.applications.filter((x) => x.email === e);
  await call('POST', '/api/apply', { referrer: '中広', session_id: NONE, email: 'again@a.jp', company: '旧社名', name: '再田', phone: '0586-1', industry: '製造' });
  r = await call('POST', '/api/apply', { referrer: '中広', session_id: sid, email: 'Again@A.jp', company: '新社名', name: '再田' });
  let L = await cnt('again@a.jp'); check(r.body.updated && L.length === 1 && L[0].session_id === sid && L[0].company === '新社名' && L[0].phone === '0586-1' && L[0].industry === '製造' && /日程が合わない →/.test(L[0].memo), '日程が合わない人が次の回に申し込むと、その行を更新（空欄の項目は前の値を残す・メモに記録）');
  await call('POST', '/api/apply', { referrer: '中広', session_id: sid, email: 'again@a.jp', company: '新社名', name: '再田', title: '部長' });
  L = await cnt('again@a.jp'); check(L.length === 1 && L[0].title === '部長', '同じ回にもう一度申し込んでも行は増えない（更新）');
  const s9 = (await call('POST', '/api/admin/session', { date: '2027-03-01', start: '17:00', end: '18:00' }, A)).body.id;
  r = await call('POST', '/api/apply', { referrer: '中広', session_id: s9, email: 'again@a.jp', company: '新社名', name: '再田' });
  L = await cnt('again@a.jp'); check(!r.body.updated && L.length === 2 && L.some((x) => x.session_id === sid) && L.some((x) => x.session_id === s9), '別の回への2回目の参加は、前の行を残して追加');
  await call('POST', '/api/apply', { referrer: '中広', session_id: NONE, email: 'again2@a.jp', company: 'X', name: 'Y' }); await call('POST', '/api/apply', { referrer: '中広', session_id: NONE, email: 'again2@a.jp', company: 'X', name: 'Y' });
  check((await cnt('again2@a.jp')).length === 1, '日程が合わないを2回送っても1行');
}
// ---- 申込なしのアンケートから申込を作る ----
{
  await call('POST', '/api/survey', { referrer: '関西ぱど', email: 'svonly@a.jp', company: 'S社', name: '須藤', satisfaction: '満足', next_step: '現時点では特になし' });
  const d0 = (await call('GET', '/api/admin/data', null, A)).body, sv = d0.surveys.find((x) => x.email === 'svonly@a.jp');
  const rr = await call('POST', '/api/admin/app-from-survey', { survey_id: sv.id, session_id: sid }, A);
  const d1 = (await call('GET', '/api/admin/data', null, A)).body, ap = d1.applications.find((x) => x.id === rr.body.id);
  check(rr.status === 200 && ap && ap.company === 'S社' && ap.referrer === '関西ぱど' && ap.session_id === sid && ap.created_at === sv.created_at && d1.surveys.find((x) => x.id === sv.id).app_id === ap.id, '申込なしのアンケートから申込を作って紐づける');
}
// ---- 空白の欄に入力 ----
{
  const d0 = (await call('GET', '/api/admin/data', null, A)).body, a0 = d0.applications.find((x) => x.email === 'n@e.jp');
  const r1 = await call('POST', '/api/admin/create-and-set', { kind: 'survey', from_id: a0.id, field: 'satisfaction', value: '満足' }, A);
  const d1 = (await call('GET', '/api/admin/data', null, A)).body, s1 = d1.surveys.find((x) => x.id === r1.body.id);
  check(r1.status === 200 && s1 && s1.app_id === a0.id && s1.satisfaction === '満足' && s1.company === a0.company, '申込だけの行でアンケートの欄に入れると、アンケートを作って紐づける');
  await call('POST', '/api/survey', { referrer: '中広', email: 'blank@a.jp', company: 'B社', name: '坂', satisfaction: '満足', next_step: '現時点では特になし' });
  const sv = (await call('GET', '/api/admin/data', null, A)).body.surveys.find((x) => x.email === 'blank@a.jp');
  const r2 = await call('POST', '/api/admin/create-and-set', { kind: 'application', from_id: sv.id, field: 'industry', value: '製造' }, A);
  const d2 = (await call('GET', '/api/admin/data', null, A)).body, a2 = d2.applications.find((x) => x.id === r2.body.id);
  check(r2.status === 200 && a2 && a2.industry === '製造' && a2.company === 'B社' && d2.surveys.find((x) => x.id === sv.id).app_id === a2.id, 'アンケートだけの行で申込の欄に入れると、申込を作って紐づける');
  check((await call('POST', '/api/admin/create-and-set', { kind: 'survey', from_id: a0.id, field: 'deleted', value: '1' }, A)).status === 400, '直せない項目は断る');
}
// ---- 開催日のリマインド ----
await call("POST", "/api/admin/settings", { autoreply: "off", remind: "on", remind_time: "10:00", remind_subject: "本日 {日程}", remind_body: "{氏名} 様 {参加URL} {開始時刻}" }, A);
const drain = async () => { const q = (await call("GET", "/api/mail/queue", null, M)).body.mails; if (q.length) await call("POST", "/api/mail/done", { results: q.map((m) => ({ id: m.id, ok: true })) }, M); return q; };
await drain();
r = await call("POST", "/api/admin/session", { date: "2027-01-15", start: "17:00", end: "18:00", zoom_url: "https://zoom.us/j/123" }, A); const s2 = r.body.id;
check((await call("POST", "/api/admin/session", { date: "2027-01-15", zoom_url: "zoom.us/x" }, A)).status === 400, "参加URLは https:// から");
for (const [e, n] of [["p@a.jp", "P"], ["q@a.jp", "Q"], ["P@A.jp", "P2"]]) await call("POST", "/api/apply", { referrer: '中広', session_id: s2, email: e, company: "X", name: n });
await call("POST", "/api/apply", { referrer: '中広', session_id: NONE, email: "z@a.jp", company: "X", name: "Z" });
const T = (d, t) => new Date(d + "T" + t + ":00+09:00");
await runReminders(env, T("2027-01-15", "09:55")); check((await drain()).length === 0, "10時より前は送らない");
await runReminders(env, T("2027-01-14", "10:30")); check((await drain()).length === 0, "前の日は送らない");
await runReminders(env, T("2027-01-15", "10:00")); let rq = await drain();
check(rq.length === 2 && rq.every((m) => m.subject === "本日 2027年1月15日(金) 17:00〜18:00" && m.body.includes("https://zoom.us/j/123") && m.body.includes("17:00")), "開催日の10時に参加予定者へ（同じメールは1通・日程が合わない人には送らない・URL差し込み）: " + rq.length);
await runReminders(env, T("2027-01-15", "10:05")); check((await drain()).length === 0, "同じ回に二度は送らない");
r = await call("POST", "/api/admin/session", { date: "2027-01-20", start: "10:00", end: "11:00", remind_time: "08:30" }, A); const s3 = r.body.id;
await call("POST", "/api/apply", { referrer: '中広', session_id: s3, email: "m@a.jp", company: "X", name: "M" });
await runReminders(env, T("2027-01-20", "08:30")); check((await drain()).length === 1, "回ごとに送る時刻を変えられる（10時開始の回は8:30など）");
r = await call("POST", "/api/admin/session", { date: "2027-01-22", start: "09:00", end: "09:30" }, A); await call("POST", "/api/apply", { referrer: '中広', session_id: r.body.id, email: "k@a.jp", company: "X", name: "K" });
await runReminders(env, T("2027-01-22", "10:00")); check((await drain()).length === 0, "終わった回には送らない");
check((await call("POST", "/api/admin/remind/send", { session_id: s2 }, A)).body.n === 2 && (await drain()).length === 2, "手動で今すぐ送れる");
r = await call("POST", "/api/admin/remind/test", { to: "me@k.jp", session_id: s2 }, A); rq = await drain(); check(rq.length === 1 && rq[0].to_addr === "me@k.jp" && rq[0].body.includes("見本 太郎"), "リマインドのテスト送信");
await call("POST", "/api/admin/settings", { remind: "off" }, A); r = await call("POST", "/api/admin/session", { date: "2027-02-01", start: "17:00" }, A); await call("POST", "/api/apply", { referrer: '中広', session_id: r.body.id, email: "w@a.jp", company: "X", name: "W" });
await runReminders(env, T("2027-02-01", "12:00")); check((await drain()).length === 0, "リマインドを止めると送らない");
// ---- voice@ に届いた返信（2026-12-10） ----
{ const M2 = { "X-Mail-Key": env.MAIL_KEY };
  let q = await call("GET", "/api/mail/queue", null, M2); check(Array.isArray(q.body.subjects) && q.body.subjects.includes("受付 N社"), "順番待ちと一緒に、送った件名の一覧を返す（返信さがし用）");
  check((await call("POST", "/api/mail/replies", { replies: [] })).status === 401, "鍵なしでは返信を登録できない");
  const rp = { id: "g1", thread_id: "t1", from_addr: "N@E.jp", from_name: "中村", subject: "Re: 受付 N社", body: "当日は2名で参加します", received_at: "2026-12-10T01:00:00Z" };
  let r2 = await call("POST", "/api/mail/replies", { replies: [rp, { id: "g2", from_addr: "zz@x.jp", subject: "Re: 受付", body: "x" }] }, M2); check(r2.body.n === 2, "返信を2件登録");
  r2 = await call("POST", "/api/mail/replies", { replies: [rp] }, M2); check(r2.body.n === 0, "同じ返信は二重に登録しない");
  check((await call("GET", "/api/admin/replies")).status === 401, "鍵なしでは返信を読めない");
  r2 = await call("GET", "/api/admin/replies", null, A); const g1 = r2.body.replies.find((x) => x.id === "g1");
  check(r2.body.new_count === 2 && g1.from_addr === "n@e.jp" && g1.app_id && g1.body === "当日は2名で参加します" && r2.body.checked_at, "管理画面で新着2件・申込と紐づく・最終確認の時刻");
  r2 = await call("POST", "/api/admin/reply/done", { id: "g1", by: "平山" }, A); check(r2.body.new_count === 1 && r2.body.replies.find((x) => x.id === "g1").done_by === "平山" && r2.body.replies[0].id === "g2", "確認済みにすると新着から外れ、下に並ぶ");
  r2 = await call("POST", "/api/admin/reply/done", { id: "g1", done: false }, A); check(r2.body.new_count === 2, "未確認に戻せる");
  check((await call("POST", "/api/admin/reply/done", { id: "nope" }, A)).status === 400, "ない返信はエラー");
  await call("POST", "/api/mail/replies", { replies: [], error: "Gmail の許可がありません" }, M2); check((await call("GET", "/api/admin/replies", null, A)).body.error === "Gmail の許可がありません", "スクリプト側のエラーを管理画面に出せる"); }
// ---- 紹介元の会社用の申込一覧（2026-12-12） ----
{ const KP = { 'X-Partner-Key': 'p'.repeat(40) }, CH = { 'X-Partner-Key': 'q'.repeat(40) };
  check((await call('GET', '/api/partner/data')).status === 401 && (await call('GET', '/api/partner/data', null, A)).status === 401, '会社の鍵なし・管理画面の鍵では一覧を読めない');
  check((await call('GET', '/api/admin/data', null, KP)).status === 401, '会社の鍵では管理データを読めない');
  await call('POST', '/api/apply', { referrer: '関西ぱど', session_id: sid, email: 'kp1@kp.jp', company: 'ぱど商事', name: '大阪一郎', phone: '06-0000-0000', wish: 'AIで日報' });
  await call('POST', '/api/apply', { referrer: 'ケイ・クリエイト', session_id: sid, email: 'kc1@kc.jp', company: 'K社', name: '一宮花子' });
  let pd = await call('GET', '/api/partner/data', null, KP), kp = pd.body.applications.find((a) => a.email === 'kp1@kp.jp');
  check(pd.body.company === '関西ぱど' && pd.body.applications.length >= 1 && pd.body.applications.every((a) => a.id && a.company !== 'K社') && kp && kp.phone === '06-0000-0000' && kp.wish === 'AIで日報', '関西ぱどは関西ぱど紹介の申込だけ（連絡先・知りたいことも）');
  check(kp && kp.referrer === undefined && pd.body.surveys === undefined && pd.body.mails === undefined, 'アンケート・自動返信・紹介元の中身は返さない');
  const ch = await call('GET', '/api/partner/data', null, CH); check(ch.body.company === '中広' && ch.body.applications.every((a) => a.email !== 'kp1@kp.jp') && ch.body.applications.some((a) => a.email === 'taro@example.com'), '中広は中広紹介の申込だけ');
  r = await call('POST', '/api/partner/update', { id: kp.id, field: 'sales', value: '  田中 ' }, KP); check(r.status === 200 && r.body.value === '田中', '営業担当を書ける');
  r = await call('POST', '/api/partner/update', { id: kp.id, field: 'memo', value: '12/15 電話済み' }, KP); check(r.status === 200, 'メモを書ける');
  const ad = await call('GET', '/api/admin/data', null, A), adr = ad.body.applications.find((a) => a.id === kp.id);
  check(adr.sales === '田中' && adr.memo === '12/15 電話済み', '書いた営業担当・メモがメインの管理画面にも出る');
  check((await call('POST', '/api/partner/update', { id: kp.id, field: 'company', value: 'x' }, KP)).status === 400, '会社名など他の項目は直せない');
  check((await call('POST', '/api/partner/update', { id: kp.id, field: 'sales', value: 'x' }, CH)).status === 400, 'ほかの会社の紹介分は直せない');
  check((await call('POST', '/api/partner/delete', { id: kp.id }, KP)).status === 404 && (await call('POST', '/api/admin/delete', { table: 'applications', id: kp.id }, KP)).status === 401, '削除はできない');
  await call('POST', '/api/admin/update', { table: 'applications', id: kp.id, field: 'referrer', value: '中広' }, A);
  check(!(await call('GET', '/api/partner/data', null, KP)).body.applications.some((a) => a.id === kp.id) && (await call('GET', '/api/partner/data', null, CH)).body.applications.some((a) => a.id === kp.id), '管理画面で紹介元を直すと、その会社の一覧に移る'); }
console.log(ok + " OK / " + ng + " NG"); process.exit(ng ? 1 : 0);
