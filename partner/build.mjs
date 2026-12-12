// 紹介元の会社用 申込一覧を公開用フォルダに書き出す（node partner/build.mjs）
// 書き出し先: C:\Users\c114059\webinar-partner-sites\<kansaipado|chuco>-webinar（それぞれ kureyon-h の同名リポジトリ・GitHub Pages）
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const dir = path.dirname(fileURLToPath(import.meta.url)), out = path.resolve(dir, '../../webinar-partner-sites');
for (const site of ['kansaipado-webinar', 'chuco-webinar']) {
  const d = path.join(out, site); fs.mkdirSync(path.join(d, 'assets'), { recursive: true });
  fs.copyFileSync(path.join(dir, 'index.html'), path.join(d, 'index.html'));
  fs.copyFileSync(path.join(dir, '../docs/assets/style.css'), path.join(d, 'assets/style.css'));
  fs.writeFileSync(path.join(d, '.nojekyll'), '');
  console.log('書き出し', d);
}
