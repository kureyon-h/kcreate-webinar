// 手元確認用（node test/serve.mjs [port]）: docs/ を配り、/api/* は Worker を node:sqlite の DB（test/out/local.db）で動かす
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import worker from '../worker/src/index.js'; import { makeDB } from './d1shim.mjs';
const dir = path.dirname(fileURLToPath(import.meta.url)), docs = path.join(dir, '../docs'), port = Number(process.argv[2] || 8797);
fs.mkdirSync(path.join(dir, 'out'), { recursive: true });
const dbFile = process.env.DBFILE || path.join(dir, 'out', 'local.db');
const env = { PARTNER_KEY_KANSAIPADO: 'kpkey_' + 'p'.repeat(34), PARTNER_KEY_CHUCO: 'chkey_' + 'q'.repeat(34), MAIL_KEY: 'mailkey_' + 'y'.repeat(30), DB: makeDB(dbFile, path.join(dir, '../worker/schema.sql')), ADMIN_KEY: 'testkey_' + 'x'.repeat(32), ALLOWED_ORIGINS: 'http://localhost:' + port + ',http://127.0.0.1:' + port };
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' };
http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://localhost:' + port);
  if (u.pathname.startsWith('/api/')) {
    const body = req.method === 'POST' ? await new Promise((ok) => { let s = ''; req.on('data', (c) => s += c); req.on('end', () => ok(s)); }) : undefined;
    const r = await worker.fetch(new Request(u.href, { method: req.method, headers: req.headers, body }), env);
    res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(await r.text()); return;
  }
  // 紹介元の会社用の一覧（本番は kureyon-h/kansaipado-webinar・chuco-webinar）: /kansaipado-webinar/ ・ /chuco-webinar/ で partner/ を出す（assets は docs のもの）
  const pm = /^\/(kansaipado|chuco)-webinar(\/.*)?$/.exec(u.pathname);
  if (pm) { const rest = pm[2] || '/'; const pf = rest.startsWith('/assets/') ? path.join(docs, rest) : path.join(dir, '../partner/index.html'); if (!fs.existsSync(pf)) { res.writeHead(404); res.end('not found'); return; } res.writeHead(200, { 'Content-Type': TYPES[path.extname(pf)] || 'application/octet-stream' }); fs.createReadStream(pf).pipe(res); return; }
  let f = path.join(docs, decodeURIComponent(u.pathname)); if (f.endsWith(path.sep) || f === docs) f = path.join(f, 'index.html');
  if (!f.startsWith(docs) || !fs.existsSync(f)) { res.writeHead(404); res.end('not found'); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
}).listen(port, () => console.log('http://localhost:' + port + '/  admin: http://localhost:' + port + '/admin.html#k=' + env.ADMIN_KEY));
