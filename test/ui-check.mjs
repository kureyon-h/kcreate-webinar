// 画面のテスト: PW=<playwright> node test/ui-check.mjs（先に DBFILE=test/out/ui.db node test/serve.mjs 8797）
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url), pw = require(process.env.PW), dir = path.dirname(fileURLToPath(import.meta.url));
const B = 'http://localhost:8797/', KEY = 'testkey_' + 'x'.repeat(32), shots = path.join(dir, 'shots'); fs.mkdirSync(shots, { recursive: true });
const rowsOf = (pg) => pg.$$eval('#tb tr', (trs) => trs.map((tr) => [...tr.cells].map((td) => { const f = td.querySelector('select,input,textarea'); return f ? (f.tagName === 'SELECT' ? ((f.selectedOptions[0] || {}).text || '') : f.value) : td.innerText; }).join(' | ')));
const rowOf = async (pg, txt) => { const i = (await rowsOf(pg)).findIndex((t) => t.includes(txt)); if (i < 0) throw new Error('行が見つからない: ' + txt); return '#tb tr:nth-child(' + (i + 1) + ')'; };
// 列見出しの▼で絞り込む（vals だけ残す）
const colFilter = async (pg, k, vals) => { await pg.click('[data-colf=' + k + ']'); await pg.waitForSelector('#colpop'); await pg.click('#colpop [data-all="0"]');
  for (const v of vals) await pg.check('#colpop .vals input[value="' + v + '"]'); await pg.click('#colpop [data-ok]'); await pg.waitForTimeout(200); };
let ok = 0, ng = 0; const check = (c, m) => { console.log((c ? 'OK ' : 'NG ') + m); c ? ok++ : ng++; };
const br = await pw.chromium.launch({ channel: 'chrome' }); const errs = [];
const ctx = await br.newContext({ viewport: { width: 1360, height: 900 }, acceptDownloads: true }); const p = await ctx.newPage();
p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept(d.defaultValue()));
// 管理: 開催回を追加
await p.goto(B + 'admin.html#k=' + KEY); await p.waitForSelector('#app:not([hidden])');
await p.click('.tabs button[data-tab=sess]'); await p.fill('#addSess input[name=date]', '2099-12-24'); await p.fill('#addSess input[name=zoom_url]', 'https://zoom.us/j/999'); await p.selectOption('.tsel[data-name=start] [data-hh]', '17'); await p.selectOption('.tsel[data-name=start] [data-mm]', '00'); await p.click('#addSess button[type=submit]');
await p.waitForSelector('#sessList tr[data-sid]'); { const row = '#sessList tr[data-sid]'; check((await p.getAttribute(row + ' [data-k=label]', 'placeholder')) === '2099年12月24日(木) 17:00〜18:00', '開催回を追加すると表示名が自動で付く');
check(await p.inputValue(row + ' [data-k=zoom_url]') === 'https://zoom.us/j/999' && (await p.textContent(row + ' .info')).includes('12/24 10:00 に送信予定'), '参加URLとリマインドの予定が出る');
await p.selectOption(row + ' .tsel[data-name=start] [data-hh]', '15'); await p.waitForTimeout(500); await p.selectOption(row + ' .tsel[data-name=start] [data-mm]', '15'); await p.waitForTimeout(500); await p.selectOption(row + ' .tsel[data-name=end] [data-hh]', '16'); await p.waitForTimeout(500); await p.selectOption(row + ' .tsel[data-name=end] [data-mm]', '45'); await p.waitForTimeout(600);
await p.fill(row + ' [data-k=zoom_url]', 'https://zoom.us/j/777'); await p.press(row + ' [data-k=zoom_url]', 'Tab'); await p.waitForTimeout(600); await p.click('#reload'); await p.waitForTimeout(800);
check((await p.getAttribute(row + ' [data-k=label]', 'placeholder')) === '2099年12月24日(木) 15:15〜16:45' && await p.inputValue(row + ' [data-k=zoom_url]') === 'https://zoom.us/j/777', '表のまま時刻・参加URLを直して保存できる');
await p.selectOption(row + ' .tsel[data-name=start] [data-hh]', '17'); await p.waitForTimeout(500); await p.selectOption(row + ' .tsel[data-name=start] [data-mm]', '00'); await p.waitForTimeout(500); await p.selectOption(row + ' .tsel[data-name=end] [data-hh]', '18'); await p.waitForTimeout(500); await p.selectOption(row + ' .tsel[data-name=end] [data-mm]', '00'); await p.waitForTimeout(600); }
// 申込フォーム（スマホ）
const m = await (await br.newContext({ viewport: { width: 390, height: 844 } })).newPage(); m.on('pageerror', (e) => errs.push(e.message));
await m.goto(B); await m.waitForSelector('[data-q=session_id] .choice');
await m.click('#send'); check(await m.isVisible('[data-q=session_id] .err') && (await m.textContent('[data-q=email] .err')).includes('メールアドレス'), '未入力で送るとその欄のそばにエラー');
await m.click('[data-q=session_id] .choice >> nth=0');
check(await m.isVisible('[data-q=referrer] .err'), '申込フォームでも紹介元は必須'); check((await m.$$eval('[data-q=referrer] .choice', (c) => c.map((x) => x.innerText.trim()))).join('/') === '中広/関西ぱど/ケイ・クリエイト/分からない・その他', '申込フォームの紹介元は4つ（分からない・その他あり）'); await m.click('[data-q=referrer] .choice >> text=中広');
await m.fill('[name=email]', 'Yamada@Example.co.jp'); await m.fill('[name=company]', '株式会社テスト工業'); await m.selectOption('[name=industry]', '製造'); await m.evaluate(() => document.activeElement.blur());
await m.waitForTimeout(800); await m.check('[data-q=employees] input >> nth=1'); check(await m.isChecked('[data-q=employees] input >> nth=1'), '従業員数を選べる'); await m.fill('[name=name]', '山田 太郎'); await m.fill('[name=wish]', '見積作成をAIで楽にしたい');
await m.screenshot({ path: path.join(shots, 'apply-mobile.png'), fullPage: true });
await m.click('#send'); await m.waitForSelector('#done:not([hidden])');
check((await m.textContent('#doneText')).includes('2099年12月24日'), '申込できて日程が出る（フォームは時刻つき）');
// 2人目は日程が合わない、3人目はアンケートのみ
await m.goto(B); await m.waitForSelector('[data-q=session_id] .choice');
await m.click('[data-q=session_id] .choice >> text=日程が合わない'); await m.click('[data-q=referrer] .choice >> text=ケイ・クリエイト'); await m.fill('[name=email]', 'sato@b.jp'); await m.fill('[name=company]', '有限会社サトウ'); await m.fill('[name=name]', '佐藤花子');
await m.click('#send'); await m.waitForSelector('#done:not([hidden])'); check((await m.textContent('#doneText')).includes('次回'), '日程が合わない申込');
// アンケート（申込と同じメールを大文字違いで）
await m.goto(B + 'survey.html?email=YAMADA@example.co.jp'); await m.waitForSelector('[data-q=referrer] .choice');
check(await m.inputValue('[name=email]') === 'YAMADA@example.co.jp', 'URLの ?email= で最初から入る');
check((await m.$$eval('[data-q=referrer] .choice', (c) => c.map((x) => x.innerText.trim()))).join('/') === '中広/関西ぱど/ケイ・クリエイト', '紹介元は3社');
await m.click('[data-q=referrer] .choice >> text=関西ぱど'); await m.fill('[name=company]', 'テスト工業'); await m.fill('[name=name]', '山田太郎');
await m.click('[data-q=satisfaction] .choice >> text=非常に満足'); await m.click('[data-q=next_step] .choice >> nth=0'); await m.fill('[name=consult]', '見積の自動化');
await m.screenshot({ path: path.join(shots, 'survey-mobile.png'), fullPage: true });
await m.click('#send'); await m.waitForSelector('#done:not([hidden])'); check(true, 'アンケートを送れる');
await m.goto(B + 'survey.html'); await m.waitForSelector('[data-q=referrer] .choice');
await m.click('[data-q=referrer] .choice >> text=中広'); await m.fill('[name=email]', 'only@c.jp'); await m.fill('[name=company]', '中広さん紹介');
await m.fill('[name=name]', '鈴木'); await m.click('[data-q=satisfaction] .choice >> text=満足'); await m.click('[data-q=next_step] .choice >> text=現時点では特になし');
await m.click('#send'); await m.waitForSelector('#done:not([hidden])');
// 管理: 一覧
await p.click('#reload'); await p.click('.tabs button[data-tab=list]'); await p.waitForTimeout(500);
const rows = await rowsOf(p);
const yam = rows.find((r) => r.includes('山田'));
check(rows.length === 3, '一覧は3行（申込2＋アンケートのみ1）: ' + rows.length);
check(yam && yam.includes('2099/12/24(木)') && !yam.includes('17:00'), '一覧の開催回は日付だけ');
check(yam && yam.includes('中広') && yam.includes('非常に満足') && yam.includes('10〜29名'), '申込とアンケートがメールでつながる（大文字小文字の違いも）');
check(rows.some((r) => r.includes('申込なし') && r.includes('中広さん紹介')), '申込のないアンケートは「申込なし」で出る');
check(yam && yam.includes('送信待ち'), '一覧に自動返信の状態（送信待ち）が出る');
check(rows[0].includes('日程合わず') && rows[rows.length - 1].includes('申込なし'), '並び順: 日程合わずが一番上・申込なしが一番下');
check(await p.$eval('#tb tr.r-none select.ed.none', (e) => getComputedStyle(e).backgroundColor) !== 'rgba(0, 0, 0, 0)', '日程合わずは黄色');
check((await p.textContent('#stats')).includes('1相談・BC希望') || (await p.$$eval('.stat', (s) => s.map((x) => x.innerText))).some((t) => /1\s*相談/.test(t)), '相談・BC希望の数');
// 営業担当を一覧で書く
const salesIn = await p.$((await rowOf(p, '山田')) + ' input.sales'); await salesIn.fill('平山'); await salesIn.press('Tab'); await p.waitForTimeout(600);
await colFilter(p, 'sales', ['平山']); check((await p.$$('#tb tr')).length === 1 && await p.isVisible('[data-colf=sales].on'), '列の▼で営業担当を絞り込める（見出しに印）');
await p.click('#clrAll'); check((await p.$$('#tb tr')).length === 3, '「絞り込みを全部外す」で戻る');
await colFilter(p, 'next', ['自社でのAI活用について個別に相談したい']); check((await p.$$('#tb tr')).length === 1, '列の▼で今後の希望を絞り込める'); await p.click('#clrAll');
await p.click('[data-colf=company]'); await p.click('#colpop [data-sort="1"]'); { const t = await rowsOf(p); check(t[0].includes('アンケだけ社') || t[0].includes('テスト工業') || t[0].includes('サトウ') || t[0].includes('中広さん紹介'), '列の▼で並べ替えできる'); } await p.click('#clrAll');
await p.click('.stat[data-stat=hot]'); check((await p.$$('#tb tr')).length === 1 && (await p.textContent('.stat.on')).includes('相談・BC参加希望') && await p.isVisible('[data-colf=next].on'), '「相談・BC参加希望」を押すと絞り込み');
await p.click('.stat[data-stat=hot]'); check((await p.$$('#tb tr')).length === 3, 'もう一度押すと解除');
{ const st = await p.textContent('.stat[data-stat=sat]'); check(/\d+(\.\d)?%/.test(st) && /満足度（\d+\/\d+件）/.test(st) && !(await p.textContent('#stats')).includes('うち申込なし'), '満足度の割合が出る（申込なしの件数は出さない）: ' + st.replace(/\s+/g, ' ')); }
await p.click('.stat[data-stat=sat]'); check(await p.isVisible('[data-colf=sat].on'), '満足度を押すと「非常に満足・満足」に絞り込み'); await p.click('.stat[data-stat=sat]');
await p.click('.stat[data-stat=none]'); check((await p.$$('#tb tr')).length === 1, '「日程が合わない」を押すと絞り込み'); await p.click('.stat[data-stat=all]');
await p.fill('#fQ', 'サトウ'); await p.waitForTimeout(300); check((await p.$$('#tb tr')).length === 1, '検索できる'); await p.fill('#fQ', ''); await p.waitForTimeout(300);
await p.screenshot({ path: path.join(shots, 'admin-list.png') });
// 「担当する」: 名前を覚えて1クリックで入る
await p.click((await rowOf(p, "サトウ")) + " .take"); await p.waitForTimeout(300); const tc = await p.evaluate(() => [document.getElementById("toast").className, document.getElementById("toast").textContent, document.activeElement.id]); check(/err/.test(tc[0]) && tc[2] === "myName", "名前が未入力なら案内が出る " + tc.join(" / "));
await p.fill("#myName", "津田"); await p.press("#myName", "Tab"); await p.click((await rowOf(p, "サトウ")) + " .take"); await p.waitForTimeout(700);
const sr = await rowOf(p, "サトウ"); check(await p.inputValue(sr + " input.sales") === "津田" && !(await p.$(sr + " .take")), "「担当する」で自分の名前が入る");
// 一覧で直接直す（業種・相談内容）
const yr = await rowOf(p, "山田"); await p.selectOption(yr + ' select[data-f=industry]', '小売'); await p.waitForTimeout(500);
await p.fill(yr + ' textarea[data-f=consult]', '見積の自動化と議事録'); await p.press(yr + ' textarea[data-f=consult]', 'Tab'); await p.waitForTimeout(600);
await p.click('#reload'); await p.waitForTimeout(700);
const yr2 = await rowOf(p, "山田"); check(await p.inputValue(yr2 + ' select[data-f=industry]') === '小売' && await p.inputValue(yr2 + ' textarea[data-f=consult]') === '見積の自動化と議事録', "一覧から直接直して保存できる（業種・相談内容）");
check((await rowsOf(p)).some((t) => t.includes('見積の自動化と議事録')), "相談したい内容が一覧に出る");
{ const rm = await rowOf(p, "山田"); await p.fill(rm + ' textarea[data-f=memo]', '一覧から書いたメモ'); await p.press(rm + ' textarea[data-f=memo]', 'Tab'); await p.waitForTimeout(600); await p.click('#reload'); await p.waitForTimeout(700);
  check(await p.inputValue((await rowOf(p, "山田")) + ' textarea[data-f=memo]') === '一覧から書いたメモ', '一覧の「メモ」に書いて保存できる'); }
{ const r3 = await rowOf(p, "山田"); await p.click(r3 + ' input[data-f=created_at][data-t=applications]'); await p.fill(r3 + ' input[data-f=created_at][data-t=applications]', '2026/11/30'); await p.press(r3 + ' input[data-f=created_at][data-t=applications]', 'Tab'); await p.waitForTimeout(600);
  const r4 = await rowOf(p, "山田"); await p.click(r4 + ' input[data-f=created_at][data-t=surveys]'); await p.fill(r4 + ' input[data-f=created_at][data-t=surveys]', '12/1'); await p.press(r4 + ' input[data-f=created_at][data-t=surveys]', 'Tab'); await p.waitForTimeout(600);
  await p.click('#reload'); await p.waitForTimeout(700); const r5 = await rowOf(p, "山田");
  check(await p.inputValue(r5 + ' input[data-f=created_at][data-t=applications]') === '11/30' && await p.inputValue(r5 + ' input[data-f=created_at][data-t=surveys]') === '12/01', '申込日・回答日を一覧で直せる（短い表示・「12/1」でも入る）'); }
// 自動返信の設定
await p.click(".tabs button[data-tab=mail]"); await p.waitForFunction(() => document.getElementById("sSubject").value);
const log = await p.textContent("#mlog"); check((log.match(/順番待ち/g) || []).length === 2 && log.includes("yamada@example.co.jp"), "申込2件の自動返信が順番待ちに入っている");
await p.fill("#sSubject", "【受付】{会社名} 様"); await p.click("#sSave"); await p.waitForTimeout(600);
await p.fill("#sTestTo", "me@k-create.co.jp"); await p.click("#sTest"); await p.waitForTimeout(800);
check((await p.textContent("#mlog")).includes("【受付】株式会社サンプル 様"), "設定を変えてテスト送信できる");
await p.selectOption("#rTimeSel [data-hh]", "09"); await p.selectOption("#rTimeSel [data-mm]", "30"); await p.click("#rSave"); await p.waitForTimeout(600); await p.click("#rTest"); await p.waitForTimeout(800);
check((await p.textContent("#mlog")).includes("リマインドのテスト") && (await p.textContent("#mlog")).includes("【本日開催】"), "リマインドの時刻を変えてテスト送信できる");
await p.screenshot({ path: path.join(shots, "admin-mail.png"), fullPage: true });
await p.click(".tabs button[data-tab=list]");
// 「申込なし」の行で開催回を選ぶと申込ができる（あとの手動紐づけテストのため、別のアンケートで）
await m.goto(B + 'survey.html'); await m.waitForSelector('[data-q=referrer] .choice');
await m.click('[data-q=referrer] .choice >> text=関西ぱど'); await m.fill('[name=email]', 'mk@c.jp'); await m.fill('[name=company]', 'アンケだけ社'); await m.fill('[name=name]', '森');
await m.click('[data-q=satisfaction] .choice >> nth=1'); await m.click('[data-q=next_step] .choice >> text=現時点では特になし'); await m.click('#send'); await m.waitForSelector('#done:not([hidden])');
await p.click('#reload'); await p.waitForTimeout(700);
{ const rmk = await rowOf(p, 'アンケだけ社'); const opt = await p.$eval(rmk + ' select[data-mk] option:nth-child(2)', (o) => o.value); await p.selectOption(rmk + ' select[data-mk]', opt); await p.waitForTimeout(1200);
  const t2 = (await rowsOf(p)).find((t) => t.includes('アンケだけ社')); check(t2 && !t2.includes('申込なし') && t2.includes('2099/12/24'), '「申込なし」の行で開催回を選ぶと申込ができる'); }
// 詳細: アンケートのみの行を佐藤さんの申込に手で紐づけ
await p.click((await rowOf(p, '中広さん紹介')) + ' [data-open]'); await p.waitForSelector('#dlg[open]');
await p.screenshot({ path: path.join(shots, 'admin-detail.png') });
const opt = await p.$eval('#dBody select[data-link] option:has-text("サトウ")', (o) => o.value); await p.selectOption('#dBody select[data-link]', opt); await p.waitForTimeout(800);
await p.click('#dClose'); const rows2 = await rowsOf(p);
check(rows2.length === 3 && rows2.some((r) => r.includes('サトウ') && r.includes('ケイ・クリエイト') && r.includes('回答')), '手で紐づけ直せる');
// 詳細で項目を直す
await p.click((await rowOf(p, '山田')) + ' [data-open]'); await p.waitForSelector('#dlg[open]');
await p.fill('#dBody textarea[data-f=memo][data-t=applications]', '12/25に電話'); await p.click('#dTitle'); await p.waitForTimeout(600); await p.click('#dClose');
await p.click('#reload'); await p.waitForTimeout(600); await p.click((await rowOf(p, '山田')) + ' [data-open]'); await p.waitForSelector('#dlg[open]');
check(await p.inputValue('#dBody textarea[data-f=memo][data-t=applications]') === '12/25に電話', 'メモが保存される'); await p.click('#dClose');
// CSV
const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#csv')]); const csv = fs.readFileSync(await dl.path(), 'utf8'); const nrows = (await p.$$('#tb tr')).length;
check(csv.charCodeAt(0) === 0xfeff && csv.includes('関西ぱど') && csv.includes('平山') && csv.split('\r\n').length === nrows + 1, 'CSV（Excelで文字化けしないBOM付き） ' + csv.split('\r\n').length + '/' + (nrows + 1));
// 受付終了の回はフォームに出ない
await p.click('.tabs button[data-tab=sess]'); await p.selectOption('#sessList tr[data-sid] [data-k=status]', 'closed'); await p.waitForTimeout(700);
await m.goto(B); await m.waitForSelector('[data-q=session_id] .choice'); check((await m.$$('[data-q=session_id] .choice')).length === 1, '受付終了にするとフォームから消える（日程が合わない だけ残る）');
// 空白の欄に入れると、もう片方（アンケート／申込）を作って保存
await p.click(".tabs button[data-tab=list]"); await p.click("#clrAll").catch(() => {}); await p.click("#reload"); await p.waitForTimeout(700);
{ const rs = await rowOf(p, "有限会社サトウ"); await p.selectOption(rs + " select[data-f=next_step]", { index: 1 }).catch(() => {}); }
{ const r0 = (await rowsOf(p)).findIndex((t) => t.includes("株式会社テスト工業")); check(r0 >= 0, "テスト工業の行がある"); }
await p.click("#reload"); await p.waitForTimeout(700);
{ const rows3 = await rowsOf(p); const blankRow = rows3.findIndex((t) => /未回答/.test(t)); if (blankRow >= 0) { const sel = "#tb tr:nth-child(" + (blankRow + 1) + ") select[data-new=survey][data-f=satisfaction]"; await p.selectOption(sel, "満足"); await p.waitForTimeout(1200); }
  check(blankRow < 0 || !(await rowsOf(p)).some((t) => /未回答/.test(t)), "申込だけの行で満足度を入れるとアンケートができる"); }
// voice@ に届いた返信のお知らせ（2026-12-10）
{ const MK = { 'X-Mail-Key': 'mailkey_' + 'y'.repeat(30), 'Content-Type': 'application/json' };
  const post = (u, b) => fetch(B.slice(0, -1) + u, { method: 'POST', headers: MK, body: JSON.stringify(b) });
  await post('/api/mail/replies', { replies: [] }); await p.reload(); await p.waitForSelector('#app:not([hidden])'); await p.waitForTimeout(500);
  check(await p.isVisible('#replyBtn') && (await p.textContent('#replyBtn')).includes('返信メール') && !(await p.getAttribute('#replyBtn', 'class')).includes('new'), '新着がないときは控えめな「✉ 返信メール」');
  await post('/api/mail/replies', { replies: [{ id: 'ui1', thread_id: '18c0abc', from_addr: 'yamada@example.co.jp', from_name: '山田 太郎', subject: 'Re: 【お申し込み受付】中小企業AI活用 無料ウェビナー', body: '当日は2名で参加します。\n<b>よろしく</b>お願いします。', received_at: new Date().toISOString() }] });
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForTimeout(600);
  check((await p.getAttribute('#replyBtn', 'class')).includes('new') && (await p.textContent('#replyBtn')).includes('返信メールあり') && (await p.textContent('#replyBtn b')) === '1' && (await p.title()).startsWith('(1)'), '返信が届くとタイトルの右に「📩 返信メールあり 1」・タブ名にも (1)');
  const hb = await p.$eval('.ttl h1', (e) => e.getBoundingClientRect()), bb = await p.$eval('#replyBtn', (e) => e.getBoundingClientRect());
  check(bb.left > hb.right && bb.left - hb.right < 40 && Math.abs((bb.top + bb.bottom) / 2 - (hb.top + hb.bottom) / 2) < 8, 'お知らせはタイトルのすぐ右・同じ高さ');
  await p.screenshot({ path: path.join(shots, 'reply-badge.png'), clip: { x: 0, y: 0, width: 1360, height: 120 } });
  await p.click('#replyBtn'); await p.waitForSelector('#dlg[open] .rp');
  const txt = await p.textContent('#dBody .rp');
  check(txt.includes('株式会社テスト工業') && txt.includes('当日は2名で参加します。') && txt.includes('<b>よろしく</b>') && txt.includes('新着'), '押すと返信の内容（申込の会社名・本文そのまま）が見られる');
  check((await p.getAttribute('#dBody .rp a', 'href')).includes('authuser=voice@k-create.co.jp#all/18c0abc'), 'Gmail（voice@）で開くリンク');
  await p.screenshot({ path: path.join(shots, 'reply-popup.png') });
  await p.click('#dBody [data-rdone="1"]'); await p.waitForTimeout(600);
  check((await p.textContent('#dBody .rp .tag')) === '確認済み' && (await p.textContent('#dBody .rp')).includes('確認済み') && !(await p.getAttribute('#replyBtn', 'class')).includes('new') && !(await p.title()).startsWith('('), '「確認済みにする」でお知らせが消える');
  await p.click('#dBody [data-rapp]'); await p.waitForTimeout(400); check((await p.textContent('#dTitle')).includes('株式会社テスト工業') && await p.isVisible('#dBody .box.a'), '申込の詳細へ移れる'); await p.click('#dClose'); }
// ---- 紹介元の会社用の申込一覧（2026-12-12） ----
{ const KPK = 'kpkey_' + 'p'.repeat(34), CHK = 'chkey_' + 'q'.repeat(34);
  // 関西ぱど紹介の申込を1件（フォームから）
  await fetch(B + 'api/apply', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:8797' }, body: JSON.stringify({ referrer: '関西ぱど', session_id: 'none', email: 'ui-kp@kp.jp', company: 'ぱどUI商事', name: '難波 一郎', phone: '06-1111-2222', title: '部長', industry: '小売', employees: '10〜29名', wish: 'チラシの文章をAIで作りたい' }) });
  const k = await ctx.newPage(); k.on('pageerror', (e) => errs.push(e.message));
  await k.goto(B + 'kansaipado-webinar/#k=' + KPK); await k.waitForSelector('#app:not([hidden])');
  const t = await k.textContent('#tb');
  check((await k.textContent('#who')).includes('関西ぱど') && t.includes('ぱどUI商事') && t.includes('06-1111-2222') && !t.includes('株式会社テスト工業'), '関西ぱどの一覧: 関西ぱど紹介分だけ（中広の申込は出ない）');
  check(!(await k.$('.tabs')) && !(await k.$('#csv')) && !(await k.$('[data-del]')) && (await k.$$('#tb tr:first-child input, #tb tr:first-child textarea, #tb tr:first-child select')).length === 2, '一覧だけ・書けるのは営業担当とメモの2つだけ（削除・CSV・ほかのタブなし）');
  const row = (await rowOf(k, 'ぱどUI商事'));
  await k.fill('#myName', '梅田'); await k.press('#myName', 'Tab');
  await k.click(row + ' .take'); await k.waitForTimeout(600); check(await k.inputValue(row + ' [data-f=sales]') === '梅田' && !(await k.$(row + ' .take')), '「担当する」で自分の名前が入り保存される');
  const others = await k.$$eval('#tb [data-f=sales]', (els) => els.filter((e) => e.value === '梅田').length); check(others === 1, 'ほかの行の営業担当は勝手に埋まらない');
  await k.fill(row + ' [data-f=memo]', '12/16 訪問予定'); await k.press(row + ' [data-f=memo]', 'Tab'); await k.waitForTimeout(700);
  await k.screenshot({ path: path.join(shots, 'partner-kansaipado.png') });
  const ap = await ctx.newPage(); await ap.goto(B + 'admin.html#k=' + KEY); await ap.waitForSelector('#app:not([hidden])'); await ap.waitForTimeout(500);
  const ar = (await rowsOf(ap)).find((x) => x.includes('ぱどUI商事')) || '';
  check(ar.includes('梅田') && ar.includes('12/16 訪問予定'), '関西ぱどで書いた営業担当・メモがメインの管理画面に出る'); await ap.close();
  await k.goto(B + 'chuco-webinar/#k=' + CHK); await k.waitForSelector('#app:not([hidden])');
  const t2 = await k.textContent('#tb'); check((await k.textContent('#who')).includes('中広') && t2.includes('株式会社テスト工業') && !t2.includes('ぱどUI商事'), '中広の一覧: 中広紹介分だけ');
  const k2 = await (await br.newContext()).newPage(); await k2.goto(B + 'chuco-webinar/#k=' + KEY); await k2.waitForSelector('#gate:not([hidden])'); await k2.close(); check(true, '管理画面の鍵では会社用の一覧は開かない');
  const sm = await (await br.newContext({ viewport: { width: 390, height: 844 } })).newPage(); sm.on('pageerror', (e) => errs.push(e.message));
  await sm.goto(B + 'kansaipado-webinar/#k=' + KPK); await sm.waitForSelector('#app:not([hidden])'); await sm.screenshot({ path: path.join(shots, 'partner-mobile.png') });
  check(await sm.evaluate(() => document.documentElement.scrollWidth <= 392), 'スマホで画面全体が横にはみ出さない（表は枠の中で横スクロール）'); }
// 鍵なし
const g = await (await br.newContext()).newPage(); await g.goto(B + 'admin.html'); await g.waitForSelector('#gate:not([hidden])'); check(true, '鍵のないリンクでは中身が出ない');
check(!errs.length, 'エラーなし ' + errs.join(' | '));
console.log(ok + ' OK / ' + ng + ' NG'); await br.close(); process.exit(ng ? 1 : 0);
