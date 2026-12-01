import { BUILTIN_EXERCISES } from '../domain/catalog';
import type { Db } from './db';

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

export async function migrate(db: Db): Promise<void> {
  await db.exec('PRAGMA foreign_keys = ON');
  const row = await db.first<{ user_version: number }>('PRAGMA user_version');
  const version = row?.user_version ?? 0;
  if (version < 1) {
    await db.transaction(async (tx) => {
      await tx.exec(V1);
      await tx.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
    });
  }
  await seedBuiltins(db);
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
