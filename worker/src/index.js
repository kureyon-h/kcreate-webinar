// ウェビナー申込・事後アンケート 一括管理（Cloudflare Worker + D1）2026-12-09
// 公開: GET /api/sessions（受付中の開催回）・POST /api/apply（申込）・POST /api/survey（アンケート）
// 管理（ヘッダー X-Admin-Key = secret ADMIN_KEY）: GET /api/admin/data ・ POST /api/admin/session ・ POST /api/admin/update ・ POST /api/admin/delete
export const NONE = 'none'; // 「参加希望だが今回は日程が合わない」
export const NONE_LABEL = '参加希望だが今回は日程が合わない';
export const APP_FIELDS = ['session_id', 'email', 'company', 'industry', 'employees', 'name', 'title', 'phone', 'wish', 'sales', 'memo'];
export const SURVEY_FIELDS = ['email', 'company', 'name', 'referrer', 'satisfaction', 'useful', 'ai_intent', 'next_step', 'consult', 'contact_method', 'sales', 'memo', 'app_id'];
const MAX = { wish: 2000, useful: 2000, consult: 2000, memo: 2000 };

export function normEmail(s) { return String(s || '').normalize('NFKC').trim().toLowerCase(); }
export function clean(s, max) { return String(s == null ? '' : s).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max || 200); }
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const WD = ['日', '月', '火', '水', '木', '金', '土'];
export function sessionLabel(s) {
  if (s.label) return s.label;
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.date || ''); if (!m) return s.date || '';
  var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return m[1] + '年' + (+m[2]) + '月' + (+m[3]) + '日(' + WD[d.getUTCDay()] + ') ' + (s.start || '') + (s.end ? '〜' + s.end : (s.start ? '〜' : ''));
}
function nowIso() { return new Date().toISOString(); }
function uid() { return crypto.randomUUID().replace(/-/g, '').slice(0, 20); }

function cors(req, env) {
  var o = req.headers.get('Origin') || '', ok = String(env.ALLOWED_ORIGINS || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean);
  var h = { 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type,X-Admin-Key', 'Access-Control-Max-Age': '86400', 'Vary': 'Origin' };
  if (ok.indexOf(o) >= 0) h['Access-Control-Allow-Origin'] = o;
  return h;
}
function json(data, status, h) { return new Response(JSON.stringify(data), { status: status || 200, headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, h || {}) }); }
function safeEq(a, b) { a = String(a || ''); b = String(b || ''); if (!a || !b || a.length !== b.length) return false; var r = 0; for (var i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; }
class Bad extends Error {}

async function openSessions(env) {
  var r = await env.DB.prepare("SELECT id,date,start,end,label,status FROM sessions WHERE status='open' AND deleted=0 ORDER BY date,start").all();
  return (r.results || []).map(function (s) { return { id: s.id, label: sessionLabel(s) }; });
}

export async function apply(env, b) {
  if (b.website) return { ok: true }; // 見えない欄（ロボット対策）に何か入っていたら保存しない
  var email = normEmail(b.email), sid = clean(b.session_id, 40);
  if (!sid) throw new Bad('ご参加希望日程を選んでください');
  if (!EMAIL_RE.test(email)) throw new Bad('メールアドレスを確認してください');
  var label = NONE_LABEL;
  if (sid !== NONE) {
    var s = await env.DB.prepare("SELECT * FROM sessions WHERE id=? AND deleted=0").bind(sid).first();
    if (!s || s.status !== 'open') throw new Bad('選んだ日程は受付を終了しました。ページを読み込み直してください');
    label = sessionLabel(s);
  }
  var f = { company: clean(b.company), name: clean(b.name) };
  if (!f.company) throw new Bad('貴社名を入力してください');
  if (!f.name) throw new Bad('ご参加者名を入力してください');
  var id = uid();
  await env.DB.prepare('INSERT INTO applications (id,created_at,session_id,session_label,email,company,industry,employees,name,title,phone,wish,source) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .bind(id, nowIso(), sid, label, email, f.company, clean(b.industry, 60), clean(b.employees, 40), f.name, clean(b.title, 100), clean(b.phone, 40), clean(b.wish, MAX.wish), 'form').run();
  return { ok: true, id: id, session: label };
}

export async function survey(env, b) {
  if (b.website) return { ok: true };
  var email = normEmail(b.email);
  if (!clean(b.referrer)) throw new Bad('紹介元の会社を選んでください');
  if (!EMAIL_RE.test(email)) throw new Bad('メールアドレスを確認してください');
  var f = { company: clean(b.company), name: clean(b.name), satisfaction: clean(b.satisfaction, 40), next_step: clean(b.next_step, 100) };
  if (!f.company) throw new Bad('貴社名を入力してください');
  if (!f.name) throw new Bad('ご参加者名を入力してください');
  if (!f.satisfaction) throw new Bad('本日のウェビナーの感想を選んでください');
  if (!f.next_step) throw new Bad('今後について選んでください');
  var id = uid();
  await env.DB.prepare('INSERT INTO surveys (id,created_at,email,company,name,referrer,satisfaction,useful,ai_intent,next_step,consult,contact_method,source) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .bind(id, nowIso(), email, f.company, f.name, clean(b.referrer, 40), f.satisfaction, clean(b.useful, MAX.useful), clean(b.ai_intent, 40), f.next_step, clean(b.consult, MAX.consult), clean(b.contact_method, 40), 'form').run();
  return { ok: true, id: id };
}

export async function adminData(env) {
  var s = await env.DB.prepare('SELECT * FROM sessions WHERE deleted=0 ORDER BY date,start').all();
  var a = await env.DB.prepare('SELECT * FROM applications WHERE deleted=0 ORDER BY created_at').all();
  var v = await env.DB.prepare('SELECT * FROM surveys WHERE deleted=0 ORDER BY created_at').all();
  return { sessions: (s.results || []).map(function (x) { x.label = sessionLabel(x); return x; }), applications: a.results || [], surveys: v.results || [], at: nowIso() };
}

export async function saveSession(env, b) {
  var date = clean(b.date, 10), start = clean(b.start, 5), end = clean(b.end, 5), status = b.status === 'closed' ? 'closed' : 'open', label = clean(b.label, 100);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Bad('開催日を入れてください');
  if (start && !/^\d{1,2}:\d{2}$/.test(start)) throw new Bad('開始時刻の形が正しくありません');
  if (end && !/^\d{1,2}:\d{2}$/.test(end)) throw new Bad('終了時刻の形が正しくありません');
  if (b.id) {
    var r = await env.DB.prepare('UPDATE sessions SET date=?,start=?,end=?,label=?,status=?,updated_at=? WHERE id=? AND deleted=0').bind(date, start, end, label, status, nowIso(), clean(b.id, 40)).run();
    if (!r.meta || !r.meta.changes) throw new Bad('この開催回は見つかりません');
    var lab = sessionLabel({ date: date, start: start, end: end, label: label });
    await env.DB.prepare('UPDATE applications SET session_label=? WHERE session_id=?').bind(lab, clean(b.id, 40)).run(); // 表示名を合わせる
    return { ok: true, id: b.id };
  }
  var id = uid();
  await env.DB.prepare('INSERT INTO sessions (id,date,start,end,label,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)').bind(id, date, start, end, label, status, nowIso(), nowIso()).run();
  return { ok: true, id: id };
}

export async function update(env, b) {
  var table = b.table === 'surveys' ? 'surveys' : b.table === 'applications' ? 'applications' : '', fields = table === 'surveys' ? SURVEY_FIELDS : APP_FIELDS;
  if (!table) throw new Bad('table が正しくありません');
  var field = String(b.field || ''); if (fields.indexOf(field) < 0) throw new Bad('この項目は直せません');
  var val = field === 'email' ? normEmail(b.value) : clean(b.value, MAX[field] || 300), id = clean(b.id, 40);
  if (field === 'email' && val && !EMAIL_RE.test(val)) throw new Bad('メールアドレスの形が正しくありません');
  var extra = '', args = [val];
  if (table === 'applications' && field === 'session_id') {
    var lab = NONE_LABEL;
    if (val !== NONE) { var s = await env.DB.prepare('SELECT * FROM sessions WHERE id=? AND deleted=0').bind(val).first(); if (!s) throw new Bad('この開催回は見つかりません'); lab = sessionLabel(s); }
    extra = ',session_label=?'; args.push(lab);
  }
  args.push(nowIso(), id);
  var st = env.DB.prepare('UPDATE ' + table + ' SET ' + field + '=?' + extra + ',updated_at=? WHERE id=? AND deleted=0');
  var r = await st.bind.apply(st, args).run();
  if (!r.meta || !r.meta.changes) throw new Bad('この行は見つかりません（ほかの人が削除したかもしれません）');
  return { ok: true };
}
// 削除は「ごみ箱」扱い（deleted=1）。restore で戻せる
export async function del(env, b) {
  var table = { applications: 1, surveys: 1, sessions: 1 }[b.table] ? b.table : ''; if (!table) throw new Bad('table が正しくありません');
  var r = await env.DB.prepare('UPDATE ' + table + ' SET deleted=?,updated_at=? WHERE id=?').bind(b.restore ? 0 : 1, nowIso(), clean(b.id, 40)).run();
  if (!r.meta || !r.meta.changes) throw new Bad('この行は見つかりません');
  return { ok: true };
}

export default {
  async fetch(req, env) {
    var h = cors(req, env), url = new URL(req.url), p = url.pathname.replace(/\/+$/, '');
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    try {
      if (req.method === 'GET' && p === '/api/sessions') return json({ sessions: await openSessions(env), noneLabel: NONE_LABEL }, 200, h);
      var isAdmin = p.indexOf('/api/admin/') === 0;
      if (isAdmin && !safeEq(req.headers.get('X-Admin-Key'), env.ADMIN_KEY)) return json({ error: '管理画面のリンクが正しくありません。共有されたリンクを開き直してください' }, 401, h);
      if (isAdmin && req.method === 'GET' && p === '/api/admin/data') return json(await adminData(env), 200, h);
      if (req.method !== 'POST') return json({ error: 'not found' }, 404, h);
      var b; try { b = await req.json(); } catch (e) { throw new Bad('送られた内容が読めません'); }
      if (!b || typeof b !== 'object') throw new Bad('送られた内容が読めません');
      if (!isAdmin) { var o = req.headers.get('Origin') || ''; if (!h['Access-Control-Allow-Origin'] && o) return json({ error: 'このページからは送れません' }, 403, h); }
      var fn = { '/api/apply': apply, '/api/survey': survey, '/api/admin/session': saveSession, '/api/admin/update': update, '/api/admin/delete': del }[p];
      if (!fn) return json({ error: 'not found' }, 404, h);
      return json(await fn(env, b), 200, h);
    } catch (e) {
      if (e instanceof Bad) return json({ error: e.message }, 400, h);
      console.error(e && e.stack || e);
      return json({ error: 'サーバーで問題が起きました。少し待ってからもう一度お試しください' }, 500, h);
    }
  }
};
