// API のテスト（node test/run.mjs）。D1 は node:sqlite でまねる
import path from 'node:path'; import { fileURLToPath } from 'node:url';
import worker, { normEmail, sessionLabel, NONE } from '../worker/src/index.js';
import { makeDB } from './d1shim.mjs';
const dir = path.dirname(fileURLToPath(import.meta.url));
const env = { DB: makeDB(':memory:', path.join(dir, '../worker/schema.sql')), ADMIN_KEY: 'k'.repeat(40), ALLOWED_ORIGINS: 'http://localhost:8797' };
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
r = await call('POST', '/api/apply', { session_id: sid, email: 'Taro@Example.com', company: '株式会社テスト', name: '山田太郎', industry: '製造' });
check(r.status === 200 && r.body.ok, '申込できる');
check((await call('POST', '/api/apply', { session_id: sid, email: 'bad', company: 'a', name: 'b' })).status === 400, 'メールの形が違うと断る');
check((await call('POST', '/api/apply', { session_id: '', email: 'a@b.jp', company: 'a', name: 'b' })).status === 400, '日程なしは断る');
check((await call('POST', '/api/apply', { session_id: NONE, email: 'c@d.jp', company: 'C社', name: '佐藤' })).status === 200, '「日程が合わない」も申込できる');
check((await call('POST', '/api/apply', { session_id: sid, email: 'x@y.jp', company: 'a', name: 'b' }, { Origin: 'https://evil.example' })).status === 403, 'ほかのサイトからは送れない');
r = await call('POST', '/api/apply', { session_id: sid, email: 'r@b.jp', company: 'a', name: 'b', website: 'spam' }); check(r.status === 200, 'ロボット欄に入力があっても成功に見せる');
r = await call('POST', '/api/survey', { referrer: '中広', email: 'taro@example.com', company: '株式会社テスト', name: '山田太郎', satisfaction: '満足', next_step: '現時点では特になし' });
check(r.status === 200, 'アンケートを送れる');
check((await call('POST', '/api/survey', { referrer: '中広', email: 'a@b.jp', company: 'a', name: 'b', satisfaction: '' , next_step: 'x' })).status === 400, 'アンケートの必須を確かめる');
r = await call('GET', '/api/admin/data', null, A);
check(r.body.applications.length === 2 && r.body.surveys.length === 1 && r.body.sessions.length === 2, '管理データ（ロボットの申込は保存されない）');
const app = r.body.applications.find((x) => x.email === 'taro@example.com');
check(app && app.session_label === '2026年12月20日(日) 17:00〜18:00', '申込に開催回の名前が入る');
check((await call('POST', '/api/admin/update', { table: 'applications', id: app.id, field: 'sales', value: '平山' }, A)).status === 200, '営業担当を書ける');
check((await call('POST', '/api/admin/update', { table: 'applications', id: app.id, field: 'created_at', value: 'x' }, A)).status === 400, '直せない項目は断る');
check((await call('POST', '/api/admin/update', { table: 'applications', id: app.id, field: 'session_id', value: NONE }, A)).status === 200, '開催回を付け替え');
await call('POST', '/api/admin/session', { id: sid, date: '2026-12-21', start: '10:00', end: '11:00' }, A);
r = await call('GET', '/api/admin/data', null, A);
check(r.body.applications.find((x) => x.id === app.id).sales === '平山' && r.body.applications.find((x) => x.id === app.id).session_label.indexOf('日程が合わない') > 0, '書いた内容が残る');
check((await call('POST', '/api/admin/delete', { table: 'applications', id: app.id }, A)).status === 200, '削除（ごみ箱）');
r = await call('GET', '/api/admin/data', null, A); check(r.body.applications.length === 1, '削除した行は出ない');
await call('POST', '/api/admin/delete', { table: 'applications', id: app.id, restore: true }, A);
r = await call('GET', '/api/admin/data', null, A); check(r.body.applications.length === 2, '戻せる');
console.log(ok + ' OK / ' + ng + ' NG'); process.exit(ng ? 1 : 0);
