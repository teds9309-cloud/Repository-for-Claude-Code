export type SqlParam = string | number | null;

export interface SqlExecutor {
  exec(sql: string): Promise<void>;
  run(sql: string, params?: SqlParam[]): Promise<{ changes: number }>;
  all<T>(sql: string, params?: SqlParam[]): Promise<T[]>;
  first<T>(sql: string, params?: SqlParam[]): Promise<T | null>;
}

export interface Db extends SqlExecutor {
  /** 한 트랜잭션. 실패하면 전부 롤백된다. */
  transaction<T>(fn: (tx: SqlExecutor) => Promise<T>): Promise<T>;
}

/**
 * 드라이버 위에 직렬화(mutex)를 얹는다. 모든 쿼리가 순서대로 실행되므로
 * 트랜잭션 도중 다른 화면의 쿼리가 끼어들지 않는다(웹 포함).
 */
export function createDb(raw: SqlExecutor): Db {
  let chain: Promise<unknown> = Promise.resolve();
  function lock<T>(task: () => Promise<T>): Promise<T> {
    const next = chain.then(task, task);
    chain = next.catch(() => undefined);
    return next;
  }
  return {
    exec: (sql) => lock(() => raw.exec(sql)),
    run: (sql, params) => lock(() => raw.run(sql, params)),
    all: <T>(sql: string, params?: SqlParam[]) => lock(() => raw.all<T>(sql, params)),
    first: <T>(sql: string, params?: SqlParam[]) => lock(() => raw.first<T>(sql, params)),
    transaction: <T>(fn: (tx: SqlExecutor) => Promise<T>) =>
      lock(async () => {
        await raw.exec('BEGIN');
        try {
          const result = await fn(raw);
          await raw.exec('COMMIT');
          return result;
        } catch (e) {
          try {
            await raw.exec('ROLLBACK');
          } catch {
            // 이미 롤백됨
          }
          throw e;
        }
      }),
  };
}

let counter = 0;
/** 충돌 가능성이 매우 낮은 ID (시간 + 카운터 + 난수) */
export function newId(prefix: string): string {
  counter = (counter + 1) % 1679616;
  const rand = Math.floor(Math.random() * 2176782336).toString(36);
  return `${prefix}_${Date.now().toString(36)}${counter.toString(36).padStart(4, '0')}${rand}`;
}
