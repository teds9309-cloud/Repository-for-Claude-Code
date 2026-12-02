import { BUILTIN_EXERCISES } from '../domain/catalog';
import type { Db, SqlExecutor } from './db';

export const SCHEMA_VERSION = 1;

const V1 = `
CREATE TABLE IF NOT EXISTS exercises (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  body_part TEXT NOT NULL CHECK (body_part IN ('chest','back','legs','shoulders','biceps','triceps','abs')),
  load_mode TEXT NOT NULL CHECK (load_mode IN ('total','per_side','bodyweight')),
  is_custom INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS workouts (
  id TEXT PRIMARY KEY NOT NULL,
  date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active','finished')),
  started_at TEXT NOT NULL,
  ended_at TEXT,
  is_sample INTEGER NOT NULL DEFAULT 0
);
-- 진행 중 운동은 한 개만
CREATE UNIQUE INDEX IF NOT EXISTS workouts_one_active ON workouts(status) WHERE status = 'active';
CREATE INDEX IF NOT EXISTS workouts_date ON workouts(date);

CREATE TABLE IF NOT EXISTS workout_exercises (
  id TEXT PRIMARY KEY NOT NULL,
  workout_id TEXT NOT NULL REFERENCES workouts(id) ON DELETE CASCADE,
  exercise_id TEXT NOT NULL REFERENCES exercises(id),
  position INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS we_workout ON workout_exercises(workout_id);
CREATE INDEX IF NOT EXISTS we_exercise ON workout_exercises(exercise_id);

CREATE TABLE IF NOT EXISTS sets (
  id TEXT PRIMARY KEY NOT NULL,
  workout_exercise_id TEXT NOT NULL REFERENCES workout_exercises(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  weight REAL NOT NULL DEFAULT 0 CHECK (weight >= 0),
  reps INTEGER NOT NULL DEFAULT 0 CHECK (reps >= 0),
  is_warmup INTEGER NOT NULL DEFAULT 0,
  is_done INTEGER NOT NULL DEFAULT 0,
  CHECK (is_done = 0 OR reps > 0)
);
CREATE INDEX IF NOT EXISTS sets_we ON sets(workout_exercise_id);
`;

/** 이 앱이 쓰는 표와 반드시 있어야 하는 열 */
export const REQUIRED_COLUMNS: Record<string, string[]> = {
  exercises: ['id', 'name', 'body_part', 'load_mode', 'is_custom'],
  workouts: ['id', 'date', 'status', 'started_at', 'ended_at', 'is_sample'],
  workout_exercises: ['id', 'workout_id', 'exercise_id', 'position'],
  sets: ['id', 'workout_exercise_id', 'position', 'weight', 'reps', 'is_warmup', 'is_done'],
};

const OUR_INDEXES = ['workouts_one_active', 'workouts_date', 'we_workout', 'we_exercise', 'sets_we'];

function stamp(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/**
 * 같은 이름이지만 열 구성이 다른 표(예: 이전 버전 앱이 만든 표)를 찾는다.
 */
async function incompatibleTables(tx: SqlExecutor): Promise<string[]> {
  const out: string[] = [];
  for (const [table, cols] of Object.entries(REQUIRED_COLUMNS)) {
    const info = await tx.all<{ name: string }>(`PRAGMA table_info(${table})`);
    if (info.length === 0) continue; // 없음 → 새로 만든다
    const have = new Set(info.map((c) => c.name));
    if (cols.some((c) => !have.has(c))) out.push(table);
  }
  return out;
}

/**
 * 스키마 보장. user_version 값에 의존하지 않고 매번 실제 표 구조를 확인한다.
 * 호환되지 않는 기존 표는 지우지 않고 legacy_<표>_<시각> 으로 이름을 바꿔 보관한다.
 * @returns 보관한 표 이름 목록
 */
export async function migrate(db: Db): Promise<string[]> {
  // 이름 변경 중 외래 키 참조가 꼬이지 않도록 잠시 끈다 (트랜잭션 밖에서만 바꿀 수 있음)
  await db.exec('PRAGMA foreign_keys = OFF');
  const preserved: string[] = [];
  try {
    await db.transaction(async (tx) => {
      const bad = await incompatibleTables(tx);
      if (bad.length > 0) {
        // 하나라도 다르면 다른 스키마로 보고, 기존 표를 모두 함께 보관한다
        // (표 이름을 바꾸면 외래 키 참조도 따라 바뀌므로 일부만 옮기면 새 표가 옛 표를 가리키게 됨)
        const existing: string[] = [];
        for (const t of Object.keys(REQUIRED_COLUMNS)) {
          const info = await tx.all<{ name: string }>(`PRAGMA table_info(${t})`);
          if (info.length > 0) existing.push(t);
        }
        const suffix = stamp();
        for (const idx of OUR_INDEXES) await tx.exec(`DROP INDEX IF EXISTS ${idx}`);
        for (const t of existing) {
          const backup = `legacy_${t}_${suffix}`;
          await tx.exec(`ALTER TABLE ${t} RENAME TO ${backup}`);
          preserved.push(backup);
        }
      }
      await tx.exec(V1);
      await tx.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
    });
  } finally {
    await db.exec('PRAGMA foreign_keys = ON');
  }
  await seedBuiltins(db);
  return preserved;
}

export async function seedBuiltins(db: Db): Promise<void> {
  await db.transaction(async (tx) => {
    for (const e of BUILTIN_EXERCISES) {
      await tx.run(
        `INSERT INTO exercises (id, name, body_part, load_mode, is_custom) VALUES (?, ?, ?, ?, 0)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, body_part = excluded.body_part, load_mode = excluded.load_mode
         WHERE exercises.is_custom = 0`,
        [e.id, e.name, e.bodyPart, e.loadMode],
      );
    }
  });
}
