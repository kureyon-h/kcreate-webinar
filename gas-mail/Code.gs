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
    return results.length;
  } finally { lock.releaseLock(); }
}
