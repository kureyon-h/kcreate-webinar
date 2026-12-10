// voice@ の送信スクリプト（gas-mail/Code.gs）を、Google の部品をまねて動かすテスト
import fs from 'node:fs'; import vm from 'node:vm'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const dir = path.dirname(fileURLToPath(import.meta.url));
let ok = 0, ng = 0; const check = (c, m) => { console.log((c ? 'OK ' : 'NG ') + m); c ? ok++ : ng++; };
const sent = [], posted = [], replyPosts = [];
const queue = [{ id: 'a', to_addr: 'x@y.jp', subject: 'S', body: 'B', from_name: '事務局' }, { id: 'b', to_addr: 'bad', subject: 'S2', body: 'B2', from_name: '' }];
const SUBJ = '【お申し込み受付】中小企業AI活用 無料ウェビナー';
// Gmail（高度なサービス）のまね
const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const iso2022 = Buffer.from('1b24422422246a242c24482426243424362424245e24391b2842', 'hex'); // ISO-2022-JP の「ありがとうございます」
const msgs = {
  m1: { id: 'm1', threadId: 't1', internalDate: String(Date.parse('2026-12-10T03:00:00Z')), snippet: 'snip', payload: { mimeType: 'multipart/alternative', headers: [{ name: 'From', value: '"山田 太郎" <Yamada@Example.co.jp>' }, { name: 'Subject', value: 'Re: ' + SUBJ }],
    parts: [{ mimeType: 'text/plain', headers: [{ name: 'Content-Type', value: 'text/plain; charset="UTF-8"' }], body: { data: b64url('当日は2名で参加します。\nよろしくお願いします。\n\n2026年12月9日(水) 10:00 事務局 <voice@k-create.co.jp>:\n> 山田 様\n> このたびは') } },
      { mimeType: 'text/html', headers: [], body: { data: b64url('<p>html</p>') } }] } },
  m2: { id: 'm2', threadId: 't2', internalDate: '0', payload: { headers: [{ name: 'From', value: 'other@x.jp' }, { name: 'Subject', value: '別件のお問い合わせ' }] } },
  m3: { id: 'm3', threadId: 't3', internalDate: String(Date.parse('2026-12-10T04:00:00Z')), payload: { mimeType: 'text/plain', headers: [{ name: 'From', value: 'sato@x.jp' }, { name: 'Subject', value: '参加について' }, { name: 'Content-Type', value: 'text/plain; charset=ISO-2022-JP' }], body: { data: b64url(iso2022) } } },
  m4: { id: 'm4', threadId: 't4', internalDate: String(Date.parse('2026-12-10T05:00:00Z')), payload: { mimeType: 'text/html', headers: [{ name: 'From', value: 'Kato <kato@x.jp>' }, { name: 'Subject', value: 'RE: ' + SUBJ }, { name: 'Content-Type', value: 'text/html; charset=utf-8' }], body: { data: b64url('<div>承知しました&amp;ありがとうございます</div><br>加藤') } } }
};
const threads = { // t1: こちらから送った申込受付のスレッド／t2: 別件（返信ではない）／t3: 件名を変えて返信／t4: HTML だけの返信
  t1: [{ labelIds: ['SENT'], payload: { headers: [{ name: 'Subject', value: SUBJ }] } }, { labelIds: ['INBOX'], payload: { headers: [{ name: 'Subject', value: 'Re: ' + SUBJ }] } }],
  t2: [{ labelIds: ['INBOX'], payload: { headers: [{ name: 'Subject', value: '別件のお問い合わせ' }] } }],
  t3: [{ labelIds: ['SENT'], payload: { headers: [{ name: 'Subject', value: SUBJ }] } }, { labelIds: ['INBOX'], payload: { headers: [{ name: 'Subject', value: '参加について' }] } }],
  t4: [{ labelIds: ['SENT'], payload: { headers: [{ name: 'Subject', value: SUBJ }] } }]
};
let gmailCalls = 0, gmailFail = false;
const props = {};
const ctx = {
  MAIL_KEY: 'k',
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
  UrlFetchApp: { fetch(url, o) {
    if (/queue$/.test(url)) { if (o.headers['X-Mail-Key'] !== 'k') throw new Error('key'); return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ mails: queue, subjects: [SUBJ] }) }; }
    if (/replies$/.test(url)) { replyPosts.push(JSON.parse(o.payload)); return { getResponseCode: () => 200 }; }
    posted.push(JSON.parse(o.payload)); return { getResponseCode: () => 200 }; } },
  MailApp: { sendEmail(m) { if (m.to === 'bad') throw new Error('Invalid email: bad'); sent.push(m); } },
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
  Utilities: { base64Decode: (s) => [...Buffer.from(s, 'base64')], newBlob: (bytes) => ({ getDataAsString: (cs) => new TextDecoder(cs || 'utf-8').decode(Uint8Array.from(bytes)) }) },
  Gmail: { Users: {
    Messages: { list: (u, o) => { gmailCalls++; if (gmailFail) throw new Error('Gmail の許可がありません'); return { messages: Object.values(msgs).map((m) => ({ id: m.id, threadId: m.threadId })) }; }, get: (u, id) => { gmailCalls++; return msgs[id]; } },
    Threads: { get: (u, id) => { gmailCalls++; return { messages: threads[id] }; } } } }
};
vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(dir, '../gas-mail/Code.gs'), 'utf8'), ctx);
check(ctx.sendQueued() === 2, '順番待ちの2通を処理');
check(sent.length === 1 && sent[0].to === 'x@y.jp' && sent[0].name === '事務局' && sent[0].subject === 'S', '差出人名・件名つきで送る');
const res = posted[0].results; check(res.length === 2 && res[0].ok && !res[1].ok && /Invalid/.test(res[1].error), '送れなかったものはエラーとして返す');
// 返信さがし
const rp = replyPosts[0]; check(rp && !rp.error && rp.replies.length === 3, '送ったメールのスレッドへの返信だけ3件見つける（別件は拾わない）');
const y = rp.replies.find((x) => x.id === 'm1');
check(y.from_addr === 'Yamada@Example.co.jp' && y.from_name === '山田 太郎' && y.thread_id === 't1' && y.received_at === '2026-12-10T03:00:00.000Z', '差出人・スレッド・受信日時');
check(y.body === '当日は2名で参加します。\nよろしくお願いします。', '本文は引用（元のメール）より上だけ');
const s3 = rp.replies.find((x) => x.id === 'm3'); check(s3 && s3.body === new TextDecoder('iso-2022-jp').decode(iso2022) && s3.body === 'ありがとうございます', '件名を変えた返信も拾い、ISO-2022-JP の本文も読める（' + (s3 && s3.body) + '）');
const k4 = rp.replies.find((x) => x.id === 'm4'); check(k4 && /^承知しました&ありがとうございます\n+加藤$/.test(k4.body) && k4.from_name === 'Kato', 'HTML だけのメールは文字だけにする');
const before = gmailCalls; queue.length = 0; ctx.sendQueued(); check(replyPosts[1].replies.length === 0 && gmailCalls - before === 1, '一度見たメールはもう一度読まない（二重に知らせない）');
gmailFail = true; ctx.sendQueued(); check(/許可/.test(replyPosts[2].error), 'Gmail が読めないときはエラーを管理画面へ返す（送信は止めない）');
check(ctx.normSubject('Re: RE:Fwd： ' + SUBJ) === SUBJ && ctx.matchSubject('返信: ' + SUBJ, [SUBJ]) && !ctx.matchSubject('別件', [SUBJ]), '件名の Re:/Fwd:/返信: を外して比べる');
console.log(ok + ' OK / ' + ng + ' NG'); process.exit(ng ? 1 : 0);
