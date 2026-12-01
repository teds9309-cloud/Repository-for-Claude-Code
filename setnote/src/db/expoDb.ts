import type { SQLiteDatabase } from 'expo-sqlite';
import { createDb, type Db, type SqlExecutor } from './db';

export function wrapExpoDatabase(sqlite: SQLiteDatabase): Db {
  const raw: SqlExecutor = {
    exec: (sql) => sqlite.execAsync(sql),
    run: async (sql, params = []) => {
      const r = await sqlite.runAsync(sql, params);
      return { changes: r.changes };
    },
    all: <T>(sql: string, params: (string | number | null)[] = []) => sqlite.getAllAsync<T>(sql, params),
    first: <T>(sql: string, params: (string | number | null)[] = []) => sqlite.getFirstAsync<T>(sql, params),
  };
  return createDb(raw);
}
