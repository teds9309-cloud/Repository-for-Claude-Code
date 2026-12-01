// 테스트 전용: Node 내장 SQLite(node:sqlite)로 같은 SQL을 실제 실행한다.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { DatabaseSync } = require('node:sqlite');
import { createDb, type Db, type SqlExecutor } from '../src/db/db';
import { migrate } from '../src/db/schema';
import { createRepo } from '../src/db/repo';

export function openNodeDb(): Db {
  const d = new DatabaseSync(':memory:');
  const raw: SqlExecutor = {
    exec: async (sql) => {
      d.exec(sql);
    },
    run: async (sql, params = []) => {
      const r = d.prepare(sql).run(...params);
      return { changes: Number(r.changes) };
    },
    all: async (sql, params = []) => d.prepare(sql).all(...params),
    first: async (sql, params = []) => d.prepare(sql).get(...params) ?? null,
  };
  return createDb(raw);
}

export async function openRepo() {
  const db = openNodeDb();
  await migrate(db);
  return createRepo(db);
}
