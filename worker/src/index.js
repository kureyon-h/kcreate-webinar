// ウェビナー申込・事後アンケート 一括管理（Cloudflare Worker + D1）2026-12-09
// 公開: GET /api/sessions（受付中の開催回）・POST /api/apply（申込）・POST /api/survey（アンケート）
// 管理（ヘッダー X-Admin-Key = secret ADMIN_KEY）: GET /api/admin/data ・ POST /api/admin/session ・ POST /api/admin/update ・ POST /api/admin/delete
export const NONE = 'none'; // 「参加希望だが今回は日程が合わない」
export const NONE_LABEL = '参加希望だが今回は日程が合わない';
export const APP_FIELDS = ['created_at', 'referrer', 'session_id', 'email', 'company', 'industry', 'employees', 'name', 'title', 'phone', 'wish', 'sales', 'memo'];
export const SURVEY_FIELDS = ['created_at', 'email', 'company', 'name', 'referrer', 'satisfaction', 'useful', 'ai_intent', 'next_step', 'consult', 'contact_method', 'sales', 'memo', 'app_id'];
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
  var h = { 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type,X-Admin-Key,X-Mail-Key,X-Partner-Key', 'Access-Control-Max-Age': '86400', 'Vary': 'Origin' };
  if (ok.indexOf(o) >= 0) h['Access-Control-Allow-Origin'] = o;
  return h;
}
function json(data, status, h) { return new Response(JSON.stringify(data), { status: status || 200, headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }, h || {}) }); }
function safeEq(a, b) { a = String(a || ''); b = String(b || ''); if (!a || !b || a.length !== b.length) return false; var r = 0; for (var i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; }
class Bad extends Error {}

// ---- 自動返信（設定は settings、送るメールは mails に積む。voice@ の Google スクリプトが X-Mail-Key で取りに来て送る） ----
export const DEFAULTS = {
  autoreply: "on",
  from_name: "中小企業AI活用 無料ウェビナー 事務局",
  subject: "【お申し込み受付】中小企業AI活用 無料ウェビナー",
  body: "{会社名}\n{氏名} 様\n\nこのたびは「中小企業AI活用 無料ウェビナー」にお申し込みいただき、誠にありがとうございます。\n以下の内容でお申し込みを受け付けました。\n\n■ご参加日程：{日程}\n■貴社名：{会社名}\n■ご参加者名：{氏名}\n\n当日の参加URLは、開催日が近づきましたらこのメールアドレスへご案内いたします。\nご不明な点がございましたら、このメールにご返信ください。\n\n――――――――――――――――\n中小企業AI活用 無料ウェビナー 事務局\n――――――――――――――――",
  remind: "on",
  remind_time: "10:00",
  remind_subject: "【本日開催】中小企業AI活用 無料ウェビナーのご案内",
  remind_body: "{会社名}\n{氏名} 様\n\n本日は「中小企業AI活用 無料ウェビナー」の開催日です。\n下記のURLからご参加ください。\n\n■日時：{日程}\n■参加URL：{参加URL}\n\n開始5分前を目安にご入室ください。\nお会いできることを楽しみにしております。\n\n――――――――――――――――\n中小企業AI活用 無料ウェビナー 事務局\n――――――――――――――――",
  body_none: "{会社名}\n{氏名} 様\n\nこのたびは「中小企業AI活用 無料ウェビナー」にご関心をお寄せいただき、誠にありがとうございます。\n今回は日程が合わないとのこと、承知いたしました。\n次回の日程が決まりましたら、このメールアドレスへご案内いたします。\n\n――――――――――――――――\n中小企業AI活用 無料ウェビナー 事務局\n――――――――――――――――"
};
export const SETTING_KEYS = Object.keys(DEFAULTS);
export async function getSettings(env) {
  var r = await env.DB.prepare("SELECT key,value FROM settings").all(), o = Object.assign({}, DEFAULTS);
  (r.results || []).forEach(function (x) { if (SETTING_KEYS.indexOf(x.key) >= 0) o[x.key] = x.value; });
  return o;
}
export function fillTemplate(t, a) {
  var m = { "会社名": a.company, "氏名": a.name, "日程": a.session_label, "メールアドレス": a.email, "業種": a.industry, "お役職": a.title, "参加URL": a.zoom_url, "開始時刻": a.start };
  return String(t || "").replace(/\{(会社名|氏名|日程|メールアドレス|業種|お役職|参加URL|開始時刻)\}/g, function (_, k) { return m[k] || ""; });
}
async function queueMail(env, a, st, kind) {
  var id = uid(), rm = kind === "remind" || kind === "remind_test";
  await env.DB.prepare("INSERT INTO mails (id,app_id,to_addr,subject,body,from_name,kind,status,created_at) VALUES (?,?,?,?,?,?,?,?,?)")
    .bind(id, a.id || "", a.email, fillTemplate(rm ? st.remind_subject : st.subject, a), fillTemplate(rm ? st.remind_body : a.session_id === NONE ? st.body_none : st.body, a), st.from_name, kind || "auto", "queued", nowIso()).run();
  return id;
}
export async function saveSettings(env, b) {
  for (var i = 0; i < SETTING_KEYS.length; i++) { var k = SETTING_KEYS[i]; if (b[k] == null) continue;
    var v = (k === "autoreply" || k === "remind") ? (b[k] === "off" ? "off" : "on") : clean(b[k], /body/.test(k) ? 5000 : 200);
    if (k === "remind_time" && !/^\d{1,2}:\d{2}$/.test(v)) throw new Bad("リマインドの時刻は 10:00 の形で入れてください");
    await env.DB.prepare("INSERT INTO settings (key,value,updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at").bind(k, v, nowIso()).run(); }
  return { ok: true, settings: await getSettings(env) };
}
export async function adminSettings(env) {
  var m = await env.DB.prepare("SELECT id,app_id,to_addr,subject,kind,status,error,created_at,sent_at FROM mails ORDER BY created_at DESC LIMIT 100").all();
  return { settings: await getSettings(env), mails: m.results || [] };
}
// テスト送信（見本の内容で好きなアドレスへ）・再送（その申込の内容で）
export async function mailTest(env, b) {
  var to = normEmail(b.to); if (!EMAIL_RE.test(to)) throw new Bad("送り先のメールアドレスを確認してください");
  var st = await getSettings(env); ["subject", "body", "body_none", "from_name"].forEach(function (k) { if (b[k] != null) st[k] = clean(b[k], 5000); });
  var a = { email: to, company: "株式会社サンプル", name: "見本 太郎", session_label: "2026年12月24日(木) 17:00〜18:00", session_id: b.none ? NONE : "x" };
  return { ok: true, id: await queueMail(env, a, st, "test") };
}
export async function mailResend(env, b) {
  var a = await env.DB.prepare("SELECT * FROM applications WHERE id=? AND deleted=0").bind(clean(b.app_id, 40)).first(); if (!a) throw new Bad("この申込は見つかりません");
  if (!EMAIL_RE.test(a.email)) throw new Bad("この申込のメールアドレスが正しくありません");
  return { ok: true, id: await queueMail(env, a, await getSettings(env), "resend") };
}
// ---- 開催日のリマインド（Cloudflare の定期実行が5分ごとに見る） ----
function jstNow(now) { var d = new Date((now || new Date()).getTime() + 9 * 3600e3).toISOString(); return { date: d.slice(0, 10), hm: d.slice(11, 16) }; }
function hm(t) { var m = /^(\d{1,2}):(\d{2})$/.exec(t || ""); return m ? ("0" + m[1]).slice(-2) + ":" + m[2] : ""; }
export async function remindSession(env, s, st, kind) {
  var r = await env.DB.prepare("SELECT * FROM applications WHERE session_id=? AND deleted=0 ORDER BY created_at").bind(s.id).all(), seen = {}, n = 0;
  s.label = sessionLabel(s);
  for (var i = 0; i < (r.results || []).length; i++) { var a = r.results[i], e = normEmail(a.email);
    if (!EMAIL_RE.test(e) || seen[e]) continue; seen[e] = 1;
    await queueMail(env, Object.assign({}, a, { session_label: s.label, zoom_url: s.zoom_url, start: s.start }), st, kind || "remind"); n++; }
  await env.DB.prepare("UPDATE sessions SET reminded_at=?,remind_count=? WHERE id=?").bind(nowIso(), n, s.id).run();
  return n;
}
export async function runReminders(env, now) {
  var st = await getSettings(env); if (st.remind === "off") return { sent: 0 };
  var t = jstNow(now), r = await env.DB.prepare("SELECT * FROM sessions WHERE date=? AND deleted=0 AND (reminded_at IS NULL OR reminded_at='')").bind(t.date).all(), done = [];
  for (var i = 0; i < (r.results || []).length; i++) { var s = r.results[i], at = hm(s.remind_time) || hm(st.remind_time) || "10:00";
    if (t.hm < at) continue;
    if (hm(s.end) && t.hm >= hm(s.end)) { await env.DB.prepare("UPDATE sessions SET reminded_at=?,remind_count=0 WHERE id=?").bind("skip:" + nowIso(), s.id).run(); continue; } // 終わってから送らない
    done.push({ id: s.id, n: await remindSession(env, s, st) }); }
  return { sent: done.length, sessions: done };
}
export async function remindNow(env, b) {
  var s = await env.DB.prepare("SELECT * FROM sessions WHERE id=? AND deleted=0").bind(clean(b.session_id, 40)).first(); if (!s) throw new Bad("この開催回は見つかりません");
  return { ok: true, n: await remindSession(env, s, await getSettings(env)) };
}
export async function remindTest(env, b) {
  var to = normEmail(b.to); if (!EMAIL_RE.test(to)) throw new Bad("送り先のメールアドレスを確認してください");
  var st = await getSettings(env); ["remind_subject", "remind_body", "from_name"].forEach(function (k) { if (b[k] != null) st[k] = clean(b[k], 5000); });
  var s = b.session_id ? await env.DB.prepare("SELECT * FROM sessions WHERE id=? AND deleted=0").bind(clean(b.session_id, 40)).first() : null;
  var a = { email: to, company: "株式会社サンプル", name: "見本 太郎", session_label: s ? sessionLabel(s) : "2026年12月24日(木) 17:00〜18:00", zoom_url: s && s.zoom_url ? s.zoom_url : "https://zoom.us/j/0000000000（見本）", start: s ? s.start : "17:00" };
  return { ok: true, id: await queueMail(env, a, st, "remind_test") };
}

export async function mailQueue(env) {
  var r = await env.DB.prepare("SELECT id,to_addr,subject,body,from_name FROM mails WHERE status='queued' ORDER BY created_at LIMIT 30").all();
  // 返信さがし用: 最近送ったメールの件名（この件名のスレッドに届いたものだけを返信として拾う・2026-12-10）
  var since = new Date(Date.now() - 180 * 864e5).toISOString();
  var s = await env.DB.prepare("SELECT DISTINCT subject FROM mails WHERE status='sent' AND sent_at>=? AND length(subject)>0 LIMIT 300").bind(since).all();
  return { mails: r.results || [], subjects: (s.results || []).map(function (x) { return x.subject; }) };
}
// ---- voice@ に届いた返信（2026-12-10）。Google スクリプトが見つけて送る → 管理画面の左上にお知らせ ----
async function setRaw(env, k, v) { await env.DB.prepare("INSERT INTO settings (key,value,updated_at) VALUES (?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at").bind(k, v, nowIso()).run(); }
export async function mailReplies(env, b) {
  var list = Array.isArray(b.replies) ? b.replies.slice(0, 50) : [], n = 0;
  for (var i = 0; i < list.length; i++) { var x = list[i] || {}, id = clean(x.id, 64); if (!id) continue;
    var from = normEmail(x.from_addr), at = new Date(x.received_at || Date.now()); if (isNaN(at)) at = new Date();
    var a = from ? await env.DB.prepare("SELECT id FROM applications WHERE email=? AND deleted=0 ORDER BY created_at DESC").bind(from).first() : null;
    var r = await env.DB.prepare("INSERT OR IGNORE INTO replies (id,thread_id,from_addr,from_name,subject,body,received_at,app_id,status,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .bind(id, clean(x.thread_id, 64), from, clean(x.from_name, 100), clean(x.subject, 300), clean(x.body, 8000), at.toISOString(), a ? a.id : "", "new", nowIso()).run();
    if (r.meta && r.meta.changes) n++; }
  await setRaw(env, "reply_checked_at", nowIso()); await setRaw(env, "reply_error", clean(b.error, 300));
  return { ok: true, n: n };
}
export async function adminReplies(env) {
  var r = await env.DB.prepare("SELECT * FROM replies ORDER BY CASE status WHEN 'new' THEN 0 ELSE 1 END, received_at DESC LIMIT 100").all();
  var c = await env.DB.prepare("SELECT count(*) AS n FROM replies WHERE status='new'").first();
  var st = await env.DB.prepare("SELECT key,value FROM settings WHERE key IN ('reply_checked_at','reply_error')").all(), o = {};
  (st.results || []).forEach(function (x) { o[x.key] = x.value; });
  return { replies: r.results || [], new_count: c ? Number(c.n) : 0, checked_at: o.reply_checked_at || "", error: o.reply_error || "" };
}
export async function replyDone(env, b) {
  var done = b.done !== false, r = await env.DB.prepare("UPDATE replies SET status=?,done_at=?,done_by=? WHERE id=?").bind(done ? "done" : "new", done ? nowIso() : "", done ? clean(b.by, 40) : "", clean(b.id, 64)).run();
  if (!r.meta || !r.meta.changes) throw new Bad("この返信は見つかりません");
  return Object.assign({ ok: true }, await adminReplies(env));
}
export async function mailDone(env, b) {
  var list = Array.isArray(b.results) ? b.results.slice(0, 50) : [];
  for (var i = 0; i < list.length; i++) { var x = list[i];
    await env.DB.prepare("UPDATE mails SET status=?,error=?,sent_at=? WHERE id=?").bind(x.ok ? "sent" : "error", clean(x.error, 300), nowIso(), clean(x.id, 40)).run(); }
  return { ok: true, n: list.length };
}

async function openSessions(env) {
  var r = await env.DB.prepare("SELECT id,date,start,end,label,status FROM sessions WHERE status='open' AND deleted=0 ORDER BY date,start").all();
  return (r.results || []).map(function (s) { return { id: s.id, label: sessionLabel(s) }; });
}

export async function apply(env, b) {
  if (b.website) return { ok: true }; // 見えない欄（ロボット対策）に何か入っていたら保存しない
  var email = normEmail(b.email), sid = clean(b.session_id, 40);
  if (!sid) throw new Bad('ご参加希望日程を選んでください');
  if (!EMAIL_RE.test(email)) throw new Bad('メールアドレスを確認してください');
  var label = NONE_LABEL, s = null;
  if (sid !== NONE) {
    s = await env.DB.prepare("SELECT * FROM sessions WHERE id=? AND deleted=0").bind(sid).first();
    if (!s || s.status !== 'open') throw new Bad('選んだ日程は受付を終了しました。ページを読み込み直してください');
    label = sessionLabel(s);
  }
  var f = { company: clean(b.company), name: clean(b.name), referrer: clean(b.referrer, 40) };
  if (!f.referrer) throw new Bad('紹介元の会社を選んでください');
  if (!f.company) throw new Bad('貴社名を入力してください');
  if (!f.name) throw new Bad('ご参加者名を入力してください');
  // 同じメールアドレスの申込があるとき（2026-12-09 オーナー決定）
  //  ・前に「日程が合わない」で申し込んでいた → その行を新しい内容に更新（行を増やさない）
  //  ・同じ回にもう一度 → 二重送信とみなしてその行を更新
  //  ・別の回に参加済み（2回目の参加）→ 前の行はそのまま、新しい行を追加
  var g = { industry: clean(b.industry, 60), employees: clean(b.employees, 40), title: clean(b.title, 100), phone: clean(b.phone, 40), wish: clean(b.wish, MAX.wish) };
  var ex = (await env.DB.prepare('SELECT * FROM applications WHERE email=? AND deleted=0 ORDER BY created_at DESC').bind(email).all()).results || [];
  var prev = ex.filter(function (x) { return x.session_id === NONE; })[0] || (sid !== NONE ? ex.filter(function (x) { return x.session_id === sid; })[0] : null);
  var id, updated = false;
  if (prev) {
    id = prev.id; updated = true;
    var keep = function (k) { return g[k] || prev[k] || ''; }, d = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, '/');
    var note = prev.session_id === NONE && sid !== NONE ? d + ' 日程が合わない → ' + label + ' に申込（自動で更新）' : d + ' もう一度申込（自動で更新）';
    await env.DB.prepare('UPDATE applications SET created_at=?,session_id=?,session_label=?,referrer=?,company=?,industry=?,employees=?,name=?,title=?,phone=?,wish=?,memo=?,updated_at=? WHERE id=?')
      .bind(nowIso(), sid, label, f.referrer, f.company, keep('industry'), keep('employees'), f.name, keep('title'), keep('phone'), keep('wish'), (prev.memo ? prev.memo + '\n' : '') + note, nowIso(), id).run();
  } else {
    id = uid();
    await env.DB.prepare('INSERT INTO applications (id,created_at,session_id,session_label,referrer,email,company,industry,employees,name,title,phone,wish,source) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(id, nowIso(), sid, label, f.referrer, email, f.company, g.industry, g.employees, f.name, g.title, g.phone, g.wish, 'form').run();
  }
  var st = await getSettings(env), mailed = false;
  if (st.autoreply !== 'off') { try { await queueMail(env, { id: id, email: email, company: f.company, name: f.name, session_label: label, session_id: sid, industry: clean(b.industry, 60), title: clean(b.title, 100), zoom_url: s ? s.zoom_url : "", start: s ? s.start : "" }, st); mailed = true; } catch (e) { console.error('queueMail', e); } }
  return { ok: true, id: id, session: label, mailed: mailed, updated: updated };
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
  var ml = await env.DB.prepare('SELECT id,app_id,status,error,kind,created_at,sent_at FROM mails WHERE length(app_id)>0 ORDER BY created_at').all();
  return { sessions: (s.results || []).map(function (x) { x.label = sessionLabel(x); return x; }), applications: a.results || [], surveys: v.results || [], mails: ml.results || [], at: nowIso() };
}

export async function saveSession(env, b) {
  var date = clean(b.date, 10), start = clean(b.start, 5), end = clean(b.end, 5), status = b.status === 'closed' ? 'closed' : 'open', label = clean(b.label, 100), zoom = clean(b.zoom_url, 500), rt = clean(b.remind_time, 5);
  if (zoom && !/^https?:\/\//.test(zoom)) throw new Bad('参加URLは https:// から入れてください');
  if (rt && !/^\d{1,2}:\d{2}$/.test(rt)) throw new Bad('リマインドの時刻は 10:00 の形で入れてください');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Bad('開催日を入れてください');
  if (start && !/^\d{1,2}:\d{2}$/.test(start)) throw new Bad('開始時刻の形が正しくありません');
  if (end && !/^\d{1,2}:\d{2}$/.test(end)) throw new Bad('終了時刻の形が正しくありません');
  if (b.id) {
    var old = await env.DB.prepare('SELECT date FROM sessions WHERE id=? AND deleted=0').bind(clean(b.id, 40)).first(); if (!old) throw new Bad('この開催回は見つかりません');
    var r = await env.DB.prepare('UPDATE sessions SET date=?,start=?,end=?,label=?,status=?,zoom_url=?,remind_time=?,reminded_at=CASE WHEN date<>? THEN ? ELSE reminded_at END,updated_at=? WHERE id=? AND deleted=0').bind(date, start, end, label, status, zoom, rt, date, "", nowIso(), clean(b.id, 40)).run();
    if (!r.meta || !r.meta.changes) throw new Bad('この開催回は見つかりません');
    var lab = sessionLabel({ date: date, start: start, end: end, label: label });
    await env.DB.prepare('UPDATE applications SET session_label=? WHERE session_id=?').bind(lab, clean(b.id, 40)).run(); // 表示名を合わせる
    return { ok: true, id: b.id };
  }
  var id = uid();
  await env.DB.prepare('INSERT INTO sessions (id,date,start,end,label,status,zoom_url,remind_time,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)').bind(id, date, start, end, label, status, zoom, rt, nowIso(), nowIso()).run();
  return { ok: true, id: id };
}

export async function update(env, b) {
  var table = b.table === 'surveys' ? 'surveys' : b.table === 'applications' ? 'applications' : '', fields = table === 'surveys' ? SURVEY_FIELDS : APP_FIELDS;
  if (!table) throw new Bad('table が正しくありません');
  var field = String(b.field || ''); if (fields.indexOf(field) < 0) throw new Bad('この項目は直せません');
  var val = field === 'email' ? normEmail(b.value) : clean(b.value, MAX[field] || 300), id = clean(b.id, 40);
  if (field === 'created_at') { // 日付（YYYY-MM-DD・日本時間）だけ変える。時刻は元のまま
    if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) throw new Bad('日付は 2026-12-09 の形で入れてください');
    var cur = await env.DB.prepare('SELECT created_at FROM ' + table + ' WHERE id=? AND deleted=0').bind(id).first(); if (!cur) throw new Bad('この行は見つかりません');
    var jt = new Date(new Date(cur.created_at).getTime() + 9 * 3600e3).toISOString().slice(10, 19); // Thh:mm:ss（日本時間）
    var nd = new Date(val + jt + '+09:00'); if (isNaN(nd)) throw new Bad('日付が正しくありません');
    val = nd.toISOString();
  }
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
  return { ok: true, value: val };
}
// 「申込なし」のアンケートから申込を作って紐づける（一覧の開催回で選んだとき・2026-12-09）
export async function appFromSurvey(env, b) {
  var sv = await env.DB.prepare('SELECT * FROM surveys WHERE id=? AND deleted=0').bind(clean(b.survey_id, 40)).first(); if (!sv) throw new Bad('このアンケートは見つかりません');
  var sid = clean(b.session_id, 40), label = NONE_LABEL; if (!sid) throw new Bad('開催回を選んでください');
  if (sid !== NONE) { var s = await env.DB.prepare('SELECT * FROM sessions WHERE id=? AND deleted=0').bind(sid).first(); if (!s) throw new Bad('この開催回は見つかりません'); label = sessionLabel(s); }
  var id = uid();
  await env.DB.prepare('INSERT INTO applications (id,created_at,session_id,session_label,referrer,email,company,name,sales,memo,source,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
    .bind(id, sv.created_at, sid, label, sv.referrer || '', sv.email || '', sv.company || '', sv.name || '', sv.sales || '', 'アンケートから手で作成', 'manual', nowIso()).run();
  await env.DB.prepare('UPDATE surveys SET app_id=?,updated_at=? WHERE id=?').bind(id, nowIso(), sv.id).run();
  return { ok: true, id: id };
}
// 空白の欄に入力したとき: 申込しかない行ならアンケートを、アンケートしかない行なら申込を作って紐づけ、その欄を入れる（2026-12-09）
export async function createAndSet(env, b) {
  var from = clean(b.from_id, 40), id = uid(), now = nowIso();
  if (b.kind === 'survey') {
    if (SURVEY_FIELDS.indexOf(b.field) < 0) throw new Bad('この項目は直せません');
    var a = await env.DB.prepare('SELECT * FROM applications WHERE id=? AND deleted=0').bind(from).first(); if (!a) throw new Bad('この申込は見つかりません');
    await env.DB.prepare('INSERT INTO surveys (id,created_at,email,company,name,referrer,app_id,memo,source,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .bind(id, now, a.email || '', a.company || '', a.name || '', a.referrer || '', a.id, '一覧から手で作成', 'manual', now).run();
    return Object.assign(await update(env, { table: 'surveys', id: id, field: b.field, value: b.value }), { id: id });
  }
  if (b.kind === 'application') {
    if (APP_FIELDS.indexOf(b.field) < 0) throw new Bad('この項目は直せません');
    var sv = await env.DB.prepare('SELECT * FROM surveys WHERE id=? AND deleted=0').bind(from).first(); if (!sv) throw new Bad('このアンケートは見つかりません');
    await env.DB.prepare('INSERT INTO applications (id,created_at,session_id,session_label,referrer,email,company,name,sales,memo,source,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(id, sv.created_at, '', '', sv.referrer || '', sv.email || '', sv.company || '', sv.name || '', sv.sales || '', 'アンケートから手で作成', 'manual', now).run();
    await env.DB.prepare('UPDATE surveys SET app_id=?,updated_at=? WHERE id=?').bind(id, now, sv.id).run();
    return Object.assign(await update(env, { table: 'applications', id: id, field: b.field, value: b.value }), { id: id });
  }
  throw new Bad('kind が正しくありません');
}
// 削除は「ごみ箱」扱い（deleted=1）。restore で戻せる
export async function del(env, b) {
  var table = { applications: 1, surveys: 1, sessions: 1 }[b.table] ? b.table : ''; if (!table) throw new Bad('table が正しくありません');
  var r = await env.DB.prepare('UPDATE ' + table + ' SET deleted=?,updated_at=? WHERE id=?').bind(b.restore ? 0 : 1, nowIso(), clean(b.id, 40)).run();
  if (!r.meta || !r.meta.changes) throw new Bad('この行は見つかりません');
  return { ok: true };
}

// ---- 紹介元の会社用の申込一覧（2026-12-12）: 関西ぱど・中広がそれぞれ自分の紹介分だけ見る。直せるのは営業担当とメモだけ ----
// 鍵は会社ごと（secret PARTNER_KEY_KANSAIPADO / PARTNER_KEY_CHUCO）。管理画面の鍵とは別
export const PARTNERS = [{ id: 'kansaipado', ref: '関西ぱど', secret: 'PARTNER_KEY_KANSAIPADO' }, { id: 'chuco', ref: '中広', secret: 'PARTNER_KEY_CHUCO' }];
export const PARTNER_APP_FIELDS = ['id', 'created_at', 'session_id', 'session_label', 'company', 'name', 'industry', 'employees', 'title', 'phone', 'email', 'wish', 'sales', 'memo'];
export function partnerOf(env, key) { return PARTNERS.filter(function (x) { return safeEq(key, env[x.secret]); })[0] || null; }
export async function partnerData(env, pt) {
  var s = await env.DB.prepare('SELECT id,date,start,end,label FROM sessions WHERE deleted=0 ORDER BY date,start').all();
  var a = await env.DB.prepare('SELECT ' + PARTNER_APP_FIELDS.join(',') + ' FROM applications WHERE deleted=0 AND referrer=? ORDER BY created_at').bind(pt.ref).all();
  return { company: pt.ref, sessions: (s.results || []).map(function (x) { return { id: x.id, date: x.date, label: sessionLabel(x) }; }), applications: a.results || [], at: nowIso() };
}
export async function partnerUpdate(env, pt, b) {
  var field = String(b.field || ''); if (field !== 'sales' && field !== 'memo') throw new Bad('この項目は直せません');
  var id = clean(b.id, 40), val = clean(b.value, MAX[field] || 300);
  var r = await env.DB.prepare('UPDATE applications SET ' + field + '=?,updated_at=? WHERE id=? AND deleted=0 AND referrer=?').bind(val, nowIso(), id, pt.ref).run();
  if (!r.meta || !r.meta.changes) throw new Bad('この申込は見つかりません（紹介元が変わったか、削除されたかもしれません）');
  return { ok: true, value: val };
}

export default {
  async scheduled(event, env, ctx) { ctx.waitUntil(runReminders(env, new Date(event.scheduledTime || Date.now())).catch(function (e) { console.error("remind", e && e.stack || e); })); },
  async fetch(req, env) {
    var h = cors(req, env), url = new URL(req.url), p = url.pathname.replace(/\/+$/, '');
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    try {
      if (req.method === 'GET' && p === '/api/sessions') return json({ sessions: await openSessions(env), noneLabel: NONE_LABEL }, 200, h);
      if (p.indexOf('/api/mail/') === 0) { // voice@ の Google スクリプト用
        if (!safeEq(req.headers.get('X-Mail-Key'), env.MAIL_KEY)) return json({ error: 'mail key' }, 401, h);
        if (req.method === 'GET' && p === '/api/mail/queue') return json(await mailQueue(env), 200, h);
        if (req.method === 'POST' && p === '/api/mail/done') return json(await mailDone(env, await req.json()), 200, h);
        if (req.method === 'POST' && p === '/api/mail/replies') return json(await mailReplies(env, await req.json()), 200, h);
        return json({ error: 'not found' }, 404, h);
      }
      if (p.indexOf('/api/partner/') === 0) {
        var pt = partnerOf(env, req.headers.get('X-Partner-Key'));
        if (!pt) return json({ error: 'この一覧のリンクが正しくありません。共有されたリンクを開き直してください' }, 401, h);
        if (req.method === 'GET' && p === '/api/partner/data') return json(await partnerData(env, pt), 200, h);
        if (req.method === 'POST' && p === '/api/partner/update') { var pb; try { pb = await req.json(); } catch (e) { throw new Bad('送られた内容が読めません'); } return json(await partnerUpdate(env, pt, pb || {}), 200, h); }
        return json({ error: 'not found' }, 404, h);
      }
      var isAdmin = p.indexOf('/api/admin/') === 0;
      if (isAdmin && !safeEq(req.headers.get('X-Admin-Key'), env.ADMIN_KEY)) return json({ error: '管理画面のリンクが正しくありません。共有されたリンクを開き直してください' }, 401, h);
      if (isAdmin && req.method === 'GET' && p === '/api/admin/data') return json(await adminData(env), 200, h);
      if (isAdmin && req.method === 'GET' && p === '/api/admin/settings') return json(await adminSettings(env), 200, h);
      if (isAdmin && req.method === 'GET' && p === '/api/admin/replies') return json(await adminReplies(env), 200, h);
      if (req.method !== 'POST') return json({ error: 'not found' }, 404, h);
      var b; try { b = await req.json(); } catch (e) { throw new Bad('送られた内容が読めません'); }
      if (!b || typeof b !== 'object') throw new Bad('送られた内容が読めません');
      if (!isAdmin) { var o = req.headers.get('Origin') || ''; if (!h['Access-Control-Allow-Origin'] && o) return json({ error: 'このページからは送れません' }, 403, h); }
      var fn = { '/api/apply': apply, '/api/survey': survey, '/api/admin/session': saveSession, '/api/admin/update': update, '/api/admin/delete': del, '/api/admin/app-from-survey': appFromSurvey, '/api/admin/create-and-set': createAndSet, '/api/admin/settings': saveSettings, '/api/admin/mail/test': mailTest, '/api/admin/mail/resend': mailResend, '/api/admin/remind/send': remindNow, '/api/admin/remind/test': remindTest, '/api/admin/reply/done': replyDone }[p];
      if (!fn) return json({ error: 'not found' }, 404, h);
      return json(await fn(env, b), 200, h);
    } catch (e) {
      if (e instanceof Bad) return json({ error: e.message }, 400, h);
      console.error(e && e.stack || e);
      return json({ error: 'サーバーで問題が起きました。少し待ってからもう一度お試しください' }, 500, h);
    }
  }
};
