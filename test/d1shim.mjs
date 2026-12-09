// テスト用: Node の node:sqlite で Cloudflare D1 の使い方（prepare/bind/all/first/run）をまねる
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
export function makeDB(file, schemaPath) {
  const db = new DatabaseSync(file || ':memory:');
  if (schemaPath) db.exec(fs.readFileSync(schemaPath, 'utf8'));
  function stmt(sql, args) {
    return {
      bind(...a) { return stmt(sql, a); },
      async all() { return { results: db.prepare(sql).all(...(args || [])) }; },
      async first() { return db.prepare(sql).get(...(args || [])) || null; },
      async run() { const r = db.prepare(sql).run(...(args || [])); return { meta: { changes: Number(r.changes) } }; }
    };
  }
  return { prepare: (sql) => stmt(sql, []), exec: (s) => db.exec(s), raw: db };
}
