// voice@ の送信スクリプト（gas-mail/Code.gs）を、Google の部品をまねて動かすテスト
import fs from 'node:fs'; import vm from 'node:vm'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const dir = path.dirname(fileURLToPath(import.meta.url));
let ok = 0, ng = 0; const check = (c, m) => { console.log((c ? 'OK ' : 'NG ') + m); c ? ok++ : ng++; };
const sent = [], posted = [];
const queue = [{ id: 'a', to_addr: 'x@y.jp', subject: 'S', body: 'B', from_name: '事務局' }, { id: 'b', to_addr: 'bad', subject: 'S2', body: 'B2', from_name: '' }];
const ctx = {
  MAIL_KEY: 'k',
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
  UrlFetchApp: { fetch(url, o) { if (/queue$/.test(url)) { if (o.headers['X-Mail-Key'] !== 'k') throw new Error('key'); return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ mails: queue }) }; } posted.push(JSON.parse(o.payload)); return { getResponseCode: () => 200 }; } },
  MailApp: { sendEmail(m) { if (m.to === 'bad') throw new Error('Invalid email: bad'); sent.push(m); } }
};
vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(dir, '../gas-mail/Code.gs'), 'utf8'), ctx);
check(ctx.sendQueued() === 2, '順番待ちの2通を処理');
check(sent.length === 1 && sent[0].to === 'x@y.jp' && sent[0].name === '事務局' && sent[0].subject === 'S', '差出人名・件名つきで送る');
const res = posted[0].results; check(res.length === 2 && res[0].ok && !res[1].ok && /Invalid/.test(res[1].error), '送れなかったものはエラーとして返す');
console.log(ok + ' OK / ' + ng + ' NG'); process.exit(ng ? 1 : 0);
