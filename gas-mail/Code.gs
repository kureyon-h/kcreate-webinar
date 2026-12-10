// ウェビナー申込の自動返信 — voice@k-create.co.jp のアカウントで動かす（2026-12-09）
// Worker（kcreate-webinar）の順番待ちを5分ごとに取りに行き、MailApp で送って結果を返す。送信元は「開始する」を押したアカウント
// 開始・停止: voice@ でこのウェブアプリを開いて「開始する」。鍵（MAIL_KEY）は Secret.gs（GitHub には上げない）
var API = 'https://kcreate-webinar.k-create.workers.dev';

function doGet(e) {
  var a = (e && e.parameter && e.parameter.a) || '', msg = '';
  if (a === 'start') { startMail(); msg = '開始しました（5分ごとに送信）'; }
  if (a === 'stop') { stopMail(); msg = '停止しました'; }
  var on = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'sendQueued'; });
  var me = Session.getActiveUser().getEmail(), url = ScriptApp.getService().getUrl(), left = MailApp.getRemainingDailyQuota();
  return HtmlService.createHtmlOutput('<meta name="viewport" content="width=device-width"><div style="font:16px sans-serif;padding:20px;line-height:1.9">' +
    '<h2 style="font-size:20px">ウェビナー申込 自動返信の送信</h2><p>実行アカウント（送信元）: <b>' + me + '</b>' + (me !== 'voice@k-create.co.jp' ? '<br><span style="color:#b42318">※ voice@k-create.co.jp で開いてください。このまま開始するとこのアカウントから送られます</span>' : '') + '</p>' +
    '<p>状態: <b>' + (on ? '送信中（5分ごと）' : '停止中') + '</b>　今日あと ' + left + ' 通送れます</p>' + (msg ? '<p style="color:#067647"><b>' + msg + '</b></p>' : '') +
    '<p><a href="' + url + '?a=start" target="_top">開始する</a>　｜　<a href="' + url + '?a=stop" target="_top">停止する</a></p></div>').setTitle('自動返信の送信');
}
function startMail() { stopMail(); ScriptApp.newTrigger('sendQueued').timeBased().everyMinutes(5).create(); sendQueued(); }
function stopMail() { ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'sendQueued') ScriptApp.deleteTrigger(t); }); }

function sendQueued() {
  var lock = LockService.getScriptLock(); if (!lock.tryLock(1000)) return 0;
  try {
    var h = { 'X-Mail-Key': MAIL_KEY };
    var r = UrlFetchApp.fetch(API + '/api/mail/queue', { headers: h, muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) throw new Error('順番待ちを読めません: ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 200));
    var mails = JSON.parse(r.getContentText()).mails || [], results = [];
    mails.forEach(function (m) {
      try { MailApp.sendEmail({ to: m.to_addr, subject: m.subject, body: m.body, name: m.from_name || undefined }); results.push({ id: m.id, ok: true }); }
      catch (x) { results.push({ id: m.id, ok: false, error: String(x && x.message || x).slice(0, 300) }); }
    });
    if (results.length) UrlFetchApp.fetch(API + '/api/mail/done', { method: 'post', contentType: 'application/json', headers: h, payload: JSON.stringify({ results: results }), muteHttpExceptions: true });
    reportReplies(h, JSON.parse(r.getContentText()).subjects || []); // 送信のあとに返信さがし（失敗しても送信には影響しない）
    return results.length;
  } finally { lock.releaseLock(); }
}

// ---- 返信さがし（2026-12-10）: voice@ の受信トレイから、送ったメール（件名で判定）への返信を見つけて管理画面へ ----
// Gmail は読むだけ（既読にしない・ラベルも付けない）。高度なサービス Gmail（gmail.readonly）を使う
function reportReplies(h, subjects) {
  var out = [], err = '';
  try { out = findReplies(subjects); } catch (x) { err = String(x && x.message || x).slice(0, 300); }
  try { UrlFetchApp.fetch(API + '/api/mail/replies', { method: 'post', contentType: 'application/json', headers: h, payload: JSON.stringify({ replies: out, error: err }), muteHttpExceptions: true }); } catch (x) {}
  return out.length;
}
function normSubject(s) { return String(s || '').replace(/^\s*((re|fw|fwd|aw|tr|返信|転送|自動応答|自動返信)\s*(\[\d+\])?\s*[:：]\s*)+/i, '').replace(/\s+/g, ' ').trim(); }
function matchSubject(s, subjects) { var n = normSubject(s); return !!n && subjects.some(function (k) { k = normSubject(k); return !!k && n.indexOf(k) >= 0; }); }
function header(part, name) { var h = ((part && part.headers) || []).filter(function (x) { return String(x.name).toLowerCase() === name; })[0]; return h ? h.value : ''; }
function findReplies(subjects) {
  if (!subjects.length) return [];
  var props = PropertiesService.getScriptProperties(), seen = JSON.parse(props.getProperty('seenReplies') || '[]'), out = [], threads = {};
  var list = Gmail.Users.Messages.list('me', { q: 'in:inbox -from:me newer_than:3d', maxResults: 50 });
  (list.messages || []).forEach(function (m) {
    if (seen.indexOf(m.id) >= 0) return;
    if (!(m.threadId in threads)) { // そのスレッドに voice@ から送った「ウェビナーのメール」があるか
      var t = Gmail.Users.Threads.get('me', m.threadId, { format: 'metadata', metadataHeaders: ['Subject'] });
      threads[m.threadId] = (t.messages || []).some(function (x) { return (x.labelIds || []).indexOf('SENT') >= 0 && matchSubject(header(x.payload, 'subject'), subjects); });
    }
    if (threads[m.threadId]) {
      var g = Gmail.Users.Messages.get('me', m.id, { format: 'full' }), from = header(g.payload, 'from'), mm = /^\s*"?([^"<]*?)"?\s*<([^>]+)>/.exec(from);
      out.push({ id: g.id, thread_id: g.threadId, from_addr: mm ? mm[2] : from, from_name: mm ? mm[1] : '', subject: header(g.payload, 'subject'), body: trimQuote(bodyText(g.payload) || g.snippet || ''), received_at: new Date(Number(g.internalDate)).toISOString() });
    }
    seen.push(m.id);
  });
  props.setProperty('seenReplies', JSON.stringify(seen.slice(-800)));
  return out;
}
// 本文（text/plain を優先。なければ HTML から文字だけ）。日本語メールの文字コード（ISO-2022-JP など）にも対応
function bodyText(part) {
  var plain = '', html = '';
  (function walk(p) {
    var mt = String(p.mimeType || '').toLowerCase();
    if (p.parts && p.parts.length) { p.parts.forEach(walk); return; }
    if (!p.body || !p.body.data || /attachment/i.test(header(p, 'content-disposition'))) return;
    var cs = (/charset="?([^";\s]+)/i.exec(header(p, 'content-type')) || [])[1] || 'UTF-8', d = p.body.data.replace(/-/g, '+').replace(/_/g, '/');
    while (d.length % 4) d += '=';
    var bytes = Utilities.base64Decode(d), txt;
    try { txt = Utilities.newBlob(bytes).getDataAsString(cs); } catch (e) { txt = Utilities.newBlob(bytes).getDataAsString('UTF-8'); }
    if (mt === 'text/plain' && !plain) plain = txt; else if (mt === 'text/html' && !html) html = txt;
  })(part);
  if (plain) return plain;
  return html.replace(/<(style|script)[\s\S]*?<\/\1>/gi, '').replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&').replace(/\n{3,}/g, '\n\n');
}
// 引用（元のメール）より上だけを残す。消しすぎて空になるときは全文
function trimQuote(s) {
  var lines = String(s).replace(/\r\n?/g, '\n').split('\n'), cut = lines.length;
  for (var i = 0; i < lines.length; i++) { var l = lines[i].trim();
    if (/^>/.test(l) || /^-{2,}\s*(original message|元のメッセージ)/i.test(l) || /^On .+wrote:$/.test(l) || /^\d{4}年\d{1,2}月\d{1,2}日.*[:：]$/.test(l) || (i > 0 && /^(From|差出人|送信者)\s*[:：]/.test(l))) { cut = i; break; } }
  var t = lines.slice(0, cut).join('\n').trim(); return (t || String(s).trim()).slice(0, 8000);
}
