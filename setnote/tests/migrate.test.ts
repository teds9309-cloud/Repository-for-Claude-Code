import { createRepo } from '../src/db/repo';
import { migrate } from '../src/db/schema';
import { openNodeDb } from './nodeDb';

describe('마이그레이션: 이전 버전 앱이 만든 DB', () => {
  test('열 구성이 다른 exercises 표가 있어도 실패하지 않고, 기존 데이터는 legacy_ 표로 보관', async () => {
    const db = openNodeDb();
    // 휴대폰에서 실제로 난 상황 재현: 같은 이름의 표, 다른 열, user_version 이미 설정
    await db.exec(`
      CREATE TABLE exercises (id TEXT PRIMARY KEY, name TEXT NOT NULL, part TEXT);
      INSERT INTO exercises VALUES ('old-1', '옛 벤치', 'chest');
      CREATE TABLE workouts (id TEXT PRIMARY KEY, date TEXT, status TEXT, started_at TEXT, ended_at TEXT, is_sample INTEGER);
      INSERT INTO workouts VALUES ('old-w', '2026-11-01', 'finished', 'x', 'y', 0);
      CREATE TABLE workout_exercises (id TEXT PRIMARY KEY, workout_id TEXT REFERENCES workouts(id), exercise_id TEXT REFERENCES exercises(id), position INTEGER);
      CREATE INDEX we_workout ON workout_exercises(workout_id);
      PRAGMA user_version = 3;
    `);

    const preserved = await migrate(db);
    expect(preserved.map((t) => t.replace(/_\d{14}$/, ''))).toEqual([
      'legacy_exercises',
      'legacy_workouts',
      'legacy_workout_exercises',
    ]);

    // 옛 데이터 보존
    const old = await db.first<{ name: string }>(`SELECT name FROM ${preserved[0]} WHERE id = 'old-1'`);
    expect(old?.name).toBe('옛 벤치');
    const oldW = await db.first<{ id: string }>(`SELECT id FROM ${preserved[1]}`);
    expect(oldW?.id).toBe('old-w');

    // 새 스키마로 정상 동작 + 새 표는 새 표를 참조
    const repo = createRepo(db);
    expect((await repo.listExercises()).length).toBeGreaterThan(40);
    const id = await repo.createWorkout('2026-12-02', [{ exerciseId: 'ex-squat', sets: [{ weight: 100, reps: 5, isWarmup: false }] }]);
    expect((await repo.getWorkout(id))!.exercises[0].exercise.name).toBe('스쿼트');
    expect((await repo.listWorkouts()).map((w) => w.id)).toEqual([id]);
    const fk = await db.all<{ table: string }>('PRAGMA foreign_key_list(workout_exercises)');
    expect(fk.map((f) => f.table).sort()).toEqual(['exercises', 'workouts']);
  });

  test('호환되는 기존 DB는 그대로 두고 다시 실행해도 안전', async () => {
    const db = openNodeDb();
    await migrate(db);
    const repo = createRepo(db);
    const id = await repo.createWorkout('2026-12-02', []);
    expect(await migrate(db)).toEqual([]);
    expect(await repo.getWorkout(id)).not.toBeNull();
  });
});
