import { BODY_PARTS } from '../domain/bodyParts';
import type { ExportRow, ImportPlan } from '../domain/csv';
import { addDays } from '../domain/dates';
import type {
  BodyPart,
  Exercise,
  LoadMode,
  StatRow,
  Workout,
  WorkoutDetail,
  WorkoutExercise,
  WorkoutSet,
  WorkoutStatus,
} from '../domain/types';
import { type Db, newId, type SqlExecutor } from './db';

// ---------- 행 매핑 ----------

interface ExerciseRow {
  id: string;
  name: string;
  body_part: BodyPart;
  load_mode: LoadMode;
  is_custom: number;
}
interface WorkoutRow {
  id: string;
  date: string;
  status: WorkoutStatus;
  started_at: string;
  ended_at: string | null;
  is_sample: number;
}
interface SetRow {
  id: string;
  workout_exercise_id: string;
  position: number;
  weight: number;
  reps: number;
  is_warmup: number;
  is_done: number;
}

const toExercise = (r: ExerciseRow): Exercise => ({
  id: r.id,
  name: r.name,
  bodyPart: r.body_part,
  loadMode: r.load_mode,
  isCustom: !!r.is_custom,
});
const toWorkout = (r: WorkoutRow): Workout => ({
  id: r.id,
  date: r.date,
  status: r.status,
  startedAt: r.started_at,
  endedAt: r.ended_at,
  isSample: !!r.is_sample,
});
const toSet = (r: SetRow): WorkoutSet => ({
  id: r.id,
  workoutExerciseId: r.workout_exercise_id,
  position: r.position,
  weight: r.weight,
  reps: r.reps,
  isWarmup: !!r.is_warmup,
  isDone: !!r.is_done,
});

const bool = (v: boolean) => (v ? 1 : 0);

export class ActiveWorkoutExistsError extends Error {
  constructor(public activeId: string) {
    super('진행 중인 운동이 이미 있어요');
  }
}

export interface PlannedSet {
  weight: number;
  reps: number;
  isWarmup: boolean;
}

export interface PlannedEntry {
  exercise: Exercise;
  sets: PlannedSet[];
}

export interface PartPlan {
  part: BodyPart;
  /** 불러온 운동 날짜 (없으면 null) */
  sourceDate: string | null;
  sourceWorkoutId: string | null;
  entries: PlannedEntry[];
}

export interface WorkoutListItem extends Workout {
  doneSets: number;
  totalSets: number;
  volume: number;
  parts: BodyPart[];
  exerciseNames: string[];
}

// ---------- 저장소 ----------

export function createRepo(db: Db) {
  async function loadDetail(ex: SqlExecutor, id: string): Promise<WorkoutDetail | null> {
    const w = await ex.first<WorkoutRow>('SELECT * FROM workouts WHERE id = ?', [id]);
    if (!w) return null;
    const entries = await ex.all<
      { id: string; workout_id: string; exercise_id: string; position: number } & {
        e_name: string;
        e_body_part: BodyPart;
        e_load_mode: LoadMode;
        e_is_custom: number;
      }
    >(
      `SELECT we.*, e.name AS e_name, e.body_part AS e_body_part, e.load_mode AS e_load_mode, e.is_custom AS e_is_custom
       FROM workout_exercises we JOIN exercises e ON e.id = we.exercise_id
       WHERE we.workout_id = ? ORDER BY we.position, we.id`,
      [id],
    );
    const sets = await ex.all<SetRow>(
      `SELECT s.* FROM sets s JOIN workout_exercises we ON we.id = s.workout_exercise_id
       WHERE we.workout_id = ? ORDER BY s.position, s.id`,
      [id],
    );
    const byEntry = new Map<string, WorkoutSet[]>();
    for (const s of sets) {
      const list = byEntry.get(s.workout_exercise_id) ?? [];
      list.push(toSet(s));
      byEntry.set(s.workout_exercise_id, list);
    }
    return {
      ...toWorkout(w),
      exercises: entries.map(
        (e): WorkoutExercise => ({
          id: e.id,
          workoutId: e.workout_id,
          exerciseId: e.exercise_id,
          position: e.position,
          exercise: {
            id: e.exercise_id,
            name: e.e_name,
            bodyPart: e.e_body_part,
            loadMode: e.e_load_mode,
            isCustom: !!e.e_is_custom,
          },
          sets: byEntry.get(e.id) ?? [],
        }),
      ),
    };
  }

  async function insertEntry(
    tx: SqlExecutor,
    workoutId: string,
    exerciseId: string,
    position: number,
    sets: PlannedSet[],
  ): Promise<string> {
    const entryId = newId('we');
    await tx.run('INSERT INTO workout_exercises (id, workout_id, exercise_id, position) VALUES (?, ?, ?, ?)', [
      entryId,
      workoutId,
      exerciseId,
      position,
    ]);
    let i = 0;
    for (const s of sets) {
      await tx.run(
        'INSERT INTO sets (id, workout_exercise_id, position, weight, reps, is_warmup, is_done) VALUES (?, ?, ?, ?, ?, ?, 0)',
        [newId('set'), entryId, i++, s.weight, s.reps, bool(s.isWarmup)],
      );
    }
    return entryId;
  }

  /** 종목의 가장 최근(종료된 실제 운동) 완료 세트 */
  async function latestDoneSets(
    ex: SqlExecutor,
    exerciseId: string,
  ): Promise<{ date: string; sets: PlannedSet[] } | null> {
    const src = await ex.first<{ entry_id: string; date: string }>(
      `SELECT we.id AS entry_id, w.date AS date
       FROM workout_exercises we JOIN workouts w ON w.id = we.workout_id
       WHERE we.exercise_id = ? AND w.status = 'finished' AND w.is_sample = 0
         AND EXISTS (SELECT 1 FROM sets s WHERE s.workout_exercise_id = we.id AND s.is_done = 1)
       ORDER BY w.date DESC, w.ended_at DESC, w.started_at DESC LIMIT 1`,
      [exerciseId],
    );
    if (!src) return null;
    const rows = await ex.all<SetRow>(
      'SELECT * FROM sets WHERE workout_exercise_id = ? AND is_done = 1 ORDER BY position, id',
      [src.entry_id],
    );
    return {
      date: src.date,
      sets: rows.map((r) => ({ weight: r.weight, reps: r.reps, isWarmup: !!r.is_warmup })),
    };
  }

  return {
    db,

    async listExercises(): Promise<Exercise[]> {
      const rows = await db.all<ExerciseRow>('SELECT * FROM exercises ORDER BY name');
      return rows.map(toExercise);
    },

    async addCustomExercise(name: string, bodyPart: BodyPart, loadMode: LoadMode): Promise<Exercise> {
      const trimmed = name.trim();
      if (!trimmed) throw new Error('종목 이름을 입력하세요');
      const dup = await db.first<ExerciseRow>(
        "SELECT * FROM exercises WHERE REPLACE(LOWER(name), ' ', '') = REPLACE(LOWER(?), ' ', '')",
        [trimmed],
      );
      if (dup) throw new Error(`이미 있는 종목이에요: ${dup.name}`);
      const e: Exercise = { id: newId('custom'), name: trimmed, bodyPart, loadMode, isCustom: true };
      await db.run('INSERT INTO exercises (id, name, body_part, load_mode, is_custom) VALUES (?, ?, ?, ?, 1)', [
        e.id,
        e.name,
        e.bodyPart,
        e.loadMode,
      ]);
      return e;
    },

    async getWorkout(id: string): Promise<WorkoutDetail | null> {
      return db.transaction((tx) => loadDetail(tx, id));
    },

    async getActiveWorkoutId(): Promise<string | null> {
      const r = await db.first<{ id: string }>("SELECT id FROM workouts WHERE status = 'active' LIMIT 1");
      return r?.id ?? null;
    },

    async listWorkouts(): Promise<WorkoutListItem[]> {
      const ws = await db.all<WorkoutRow>('SELECT * FROM workouts ORDER BY date DESC, started_at DESC');
      const agg = await db.all<{
        workout_id: string;
        body_part: BodyPart;
        load_mode: LoadMode;
        name: string;
        position: number;
        done: number;
        total: number;
        vol: number;
      }>(
        `SELECT we.workout_id, e.body_part, e.load_mode, e.name, we.position,
           SUM(CASE WHEN s.is_done = 1 AND s.is_warmup = 0 THEN 1 ELSE 0 END) AS done,
           COUNT(s.id) AS total,
           SUM(CASE WHEN s.is_done = 1 AND s.is_warmup = 0 THEN s.weight * s.reps * (CASE WHEN e.load_mode = 'per_side' THEN 2 ELSE 1 END) ELSE 0 END) AS vol
         FROM workout_exercises we JOIN exercises e ON e.id = we.exercise_id
         LEFT JOIN sets s ON s.workout_exercise_id = we.id
         GROUP BY we.id ORDER BY we.position`,
      );
      const map = new Map<string, WorkoutListItem>();
      for (const w of ws) {
        map.set(w.id, { ...toWorkout(w), doneSets: 0, totalSets: 0, volume: 0, parts: [], exerciseNames: [] });
      }
      for (const a of agg) {
        const item = map.get(a.workout_id);
        if (!item) continue;
        item.doneSets += a.done ?? 0;
        item.totalSets += a.total ?? 0;
        item.volume += a.vol ?? 0;
        if (!item.parts.includes(a.body_part)) item.parts.push(a.body_part);
        item.exerciseNames.push(a.name);
      }
      return [...map.values()];
    },

    /** 집계 대상: 종료된 실제 운동의 완료 본세트 */
    async statRows(): Promise<StatRow[]> {
      const rows = await db.all<{
        date: string;
        exercise_id: string;
        body_part: BodyPart;
        load_mode: LoadMode;
        weight: number;
        reps: number;
      }>(
        `SELECT w.date, we.exercise_id, e.body_part, e.load_mode, s.weight, s.reps
         FROM sets s
         JOIN workout_exercises we ON we.id = s.workout_exercise_id
         JOIN workouts w ON w.id = we.workout_id
         JOIN exercises e ON e.id = we.exercise_id
         WHERE w.status = 'finished' AND w.is_sample = 0 AND s.is_done = 1 AND s.is_warmup = 0 AND s.reps > 0`,
      );
      return rows.map((r) => ({
        date: r.date,
        exerciseId: r.exercise_id,
        bodyPart: r.body_part,
        loadMode: r.load_mode,
        weight: r.weight,
        reps: r.reps,
      }));
    },

    /**
     * 선택한 부위마다 그 부위 종목이 들어 있는 가장 최근 종료 운동의 완료 세트를 계획으로 불러온다.
     * 부위마다 출처 운동(날짜)이 다를 수 있다.
     */
    async planForParts(parts: BodyPart[]): Promise<PartPlan[]> {
      return db.transaction(async (tx) => {
        const out: PartPlan[] = [];
        for (const part of parts) {
          const src = await tx.first<{ id: string; date: string }>(
            `SELECT w.id, w.date FROM workouts w
             WHERE w.status = 'finished' AND w.is_sample = 0 AND EXISTS (
               SELECT 1 FROM workout_exercises we JOIN exercises e ON e.id = we.exercise_id
               JOIN sets s ON s.workout_exercise_id = we.id
               WHERE we.workout_id = w.id AND e.body_part = ? AND s.is_done = 1)
             ORDER BY w.date DESC, w.ended_at DESC, w.started_at DESC LIMIT 1`,
            [part],
          );
          if (!src) {
            out.push({ part, sourceDate: null, sourceWorkoutId: null, entries: [] });
            continue;
          }
          const detail = await loadDetail(tx, src.id);
          const entries: PlannedEntry[] = (detail?.exercises ?? [])
            .filter((e) => e.exercise.bodyPart === part)
            .map((e) => ({
              exercise: e.exercise,
              sets: e.sets.filter((s) => s.isDone).map((s) => ({ weight: s.weight, reps: s.reps, isWarmup: s.isWarmup })),
            }))
            .filter((e) => e.sets.length > 0);
          out.push({ part, sourceDate: src.date, sourceWorkoutId: src.id, entries });
        }
        return out;
      });
    },

    async latestDoneSets(exerciseId: string) {
      return db.transaction((tx) => latestDoneSets(tx, exerciseId));
    },

    /** 새 진행 중 운동. 이미 있으면 ActiveWorkoutExistsError */
    async createWorkout(date: string, entries: { exerciseId: string; sets: PlannedSet[] }[], now = new Date()) {
      return db.transaction(async (tx) => {
        const active = await tx.first<{ id: string }>("SELECT id FROM workouts WHERE status = 'active' LIMIT 1");
        if (active) throw new ActiveWorkoutExistsError(active.id);
        const id = newId('w');
        await tx.run(
          "INSERT INTO workouts (id, date, status, started_at, ended_at, is_sample) VALUES (?, ?, 'active', ?, NULL, 0)",
          [id, date, now.toISOString()],
        );
        let pos = 0;
        for (const e of entries) await insertEntry(tx, id, e.exerciseId, pos++, e.sets);
        return id;
      });
    },

    /** 종료된 운동을 그대로 다시: 완료 세트만 미완료로 복사 */
    async repeatWorkout(sourceId: string, date: string, now = new Date()) {
      const src = await this.getWorkout(sourceId);
      if (!src) throw new Error('운동을 찾을 수 없어요');
      const entries = src.exercises
        .map((e) => ({
          exerciseId: e.exerciseId,
          sets: e.sets.filter((s) => s.isDone).map((s) => ({ weight: s.weight, reps: s.reps, isWarmup: s.isWarmup })),
        }))
        .filter((e) => e.sets.length > 0);
      return this.createWorkout(date, entries, now);
    },

    /** 운동에 종목 추가: 최근 완료 세트를 채우고, 없으면 빈 세트 1개 */
    async addEntry(workoutId: string, exerciseId: string): Promise<string> {
      return db.transaction(async (tx) => {
        const latest = await latestDoneSets(tx, exerciseId);
        const max = await tx.first<{ m: number | null }>(
          'SELECT MAX(position) AS m FROM workout_exercises WHERE workout_id = ?',
          [workoutId],
        );
        const sets = latest?.sets.length ? latest.sets : [{ weight: 0, reps: 0, isWarmup: false }];
        return insertEntry(tx, workoutId, exerciseId, (max?.m ?? -1) + 1, sets);
      });
    },

    async removeEntry(entryId: string) {
      await db.run('DELETE FROM workout_exercises WHERE id = ?', [entryId]);
    },

    async insertSet(set: WorkoutSet) {
      await db.run(
        'INSERT INTO sets (id, workout_exercise_id, position, weight, reps, is_warmup, is_done) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [set.id, set.workoutExerciseId, set.position, set.weight, set.reps, bool(set.isWarmup), bool(set.isDone)],
      );
    },

    async updateSet(id: string, patch: Partial<Pick<WorkoutSet, 'weight' | 'reps' | 'isWarmup' | 'isDone'>>) {
      const cols: string[] = [];
      const vals: (string | number)[] = [];
      const add = (col: string, v: string | number) => {
        cols.push(`${col} = ?`);
        vals.push(v);
      };
      if (patch.weight !== undefined) add('weight', patch.weight);
      if (patch.reps !== undefined) add('reps', patch.reps);
      if (patch.isWarmup !== undefined) add('is_warmup', bool(patch.isWarmup));
      if (patch.isDone !== undefined) add('is_done', bool(patch.isDone));
      if (!cols.length) return;
      await db.run(`UPDATE sets SET ${cols.join(', ')} WHERE id = ?`, [...vals, id]);
    },

    async deleteSet(id: string) {
      await db.run('DELETE FROM sets WHERE id = ?', [id]);
    },

    async finishWorkout(id: string, now = new Date()) {
      await db.run("UPDATE workouts SET status = 'finished', ended_at = ? WHERE id = ?", [now.toISOString(), id]);
    },

    async deleteWorkout(id: string) {
      await db.run('DELETE FROM workouts WHERE id = ?', [id]);
    },

    async updateWorkoutDate(id: string, date: string) {
      await db.run('UPDATE workouts SET date = ? WHERE id = ?', [date, id]);
    },

    // ---------- CSV ----------

    async exportRows(): Promise<ExportRow[]> {
      const rows = await db.all<{
        w_id: string;
        date: string;
        status: WorkoutStatus;
        started_at: string;
        ended_at: string | null;
        is_sample: number;
        e_id: string | null;
        e_name: string | null;
        body_part: string | null;
        load_mode: string | null;
        is_custom: number | null;
        we_id: string | null;
        we_pos: number | null;
        s_id: string | null;
        s_pos: number | null;
        weight: number | null;
        reps: number | null;
        is_warmup: number | null;
        is_done: number | null;
      }>(
        `SELECT w.id AS w_id, w.date, w.status, w.started_at, w.ended_at, w.is_sample,
           e.id AS e_id, e.name AS e_name, e.body_part, e.load_mode, e.is_custom,
           we.id AS we_id, we.position AS we_pos,
           s.id AS s_id, s.position AS s_pos, s.weight, s.reps, s.is_warmup, s.is_done
         FROM workouts w
         LEFT JOIN workout_exercises we ON we.workout_id = w.id
         LEFT JOIN exercises e ON e.id = we.exercise_id
         LEFT JOIN sets s ON s.workout_exercise_id = we.id
         ORDER BY w.date, w.started_at, w.id, we.position, we.id, s.position, s.id`,
      );
      const nb = (v: number | null) => (v === null ? null : !!v);
      return rows.map((r) => ({
        workoutId: r.w_id,
        date: r.date,
        status: r.status,
        startedAt: r.started_at,
        endedAt: r.ended_at,
        isSample: !!r.is_sample,
        exerciseId: r.e_id,
        exerciseName: r.e_name,
        bodyPart: r.body_part,
        loadMode: r.load_mode,
        isCustom: nb(r.is_custom),
        entryId: r.we_id,
        entryOrder: r.we_pos,
        setId: r.s_id,
        setOrder: r.s_pos,
        weight: r.weight,
        reps: r.reps,
        isWarmup: nb(r.is_warmup),
        isDone: nb(r.is_done),
      }));
    },

    /**
     * 검증된 계획을 한 트랜잭션으로 반영. 같은 ID는 갱신, 다른 기록은 보존.
     * 실패하면 아무것도 바뀌지 않는다.
     */
    async applyImport(plan: ImportPlan) {
      return db.transaction(async (tx) => {
        const active = await tx.first<{ id: string }>("SELECT id FROM workouts WHERE status = 'active' LIMIT 1");
        const incomingActive = plan.workouts.find((w) => w.status === 'active');
        if (active && incomingActive && incomingActive.id !== active.id) {
          throw new Error('진행 중인 운동이 이미 있어요. 먼저 종료하거나 삭제한 뒤 가져오세요.');
        }
        for (const e of plan.exercises) {
          if (e.isCustom) {
            await tx.run(
              `INSERT INTO exercises (id, name, body_part, load_mode, is_custom) VALUES (?, ?, ?, ?, 1)
               ON CONFLICT(id) DO UPDATE SET name = excluded.name, body_part = excluded.body_part, load_mode = excluded.load_mode`,
              [e.id, e.name, e.bodyPart, e.loadMode],
            );
          } else {
            await tx.run(
              'INSERT OR IGNORE INTO exercises (id, name, body_part, load_mode, is_custom) VALUES (?, ?, ?, ?, 0)',
              [e.id, e.name, e.bodyPart, e.loadMode],
            );
          }
        }
        for (const w of plan.workouts) {
          await tx.run(
            `INSERT INTO workouts (id, date, status, started_at, ended_at, is_sample) VALUES (?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET date = excluded.date, status = excluded.status, started_at = excluded.started_at,
               ended_at = excluded.ended_at, is_sample = excluded.is_sample`,
            [w.id, w.date, w.status, w.startedAt, w.endedAt, bool(w.isSample)],
          );
        }
        for (const en of plan.entries) {
          await tx.run(
            `INSERT INTO workout_exercises (id, workout_id, exercise_id, position) VALUES (?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET workout_id = excluded.workout_id, exercise_id = excluded.exercise_id, position = excluded.position`,
            [en.id, en.workoutId, en.exerciseId, en.position],
          );
        }
        for (const s of plan.sets) {
          await tx.run(
            `INSERT INTO sets (id, workout_exercise_id, position, weight, reps, is_warmup, is_done) VALUES (?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET workout_exercise_id = excluded.workout_exercise_id, position = excluded.position,
               weight = excluded.weight, reps = excluded.reps, is_warmup = excluded.is_warmup, is_done = excluded.is_done`,
            [s.id, s.entryId, s.position, s.weight, s.reps, bool(s.isWarmup), bool(s.isDone)],
          );
        }
        return {
          workouts: plan.workouts.length,
          sets: plan.sets.length,
          exercises: plan.exercises.filter((e) => e.isCustom).length,
        };
      });
    },

    // ---------- 예시 기록 ----------

    async insertSampleData(today: string) {
      await db.transaction(async (tx) => {
        const plan: [number, [string, PlannedSet[]][]][] = [
          [
            -3,
            [
              ['ex-bench-press', [{ weight: 60, reps: 10, isWarmup: false }, { weight: 60, reps: 8, isWarmup: false }]],
              ['ex-pushdown', [{ weight: 25, reps: 12, isWarmup: false }]],
            ],
          ],
          [
            -1,
            [
              ['ex-squat', [{ weight: 80, reps: 8, isWarmup: false }, { weight: 80, reps: 8, isWarmup: false }]],
              ['ex-db-curl', [{ weight: 12, reps: 10, isWarmup: false }]],
            ],
          ],
        ];
        for (const [offset, entries] of plan) {
          const id = newId('sample');
          const date = addDays(today, offset);
          await tx.run(
            "INSERT INTO workouts (id, date, status, started_at, ended_at, is_sample) VALUES (?, ?, 'finished', ?, ?, 1)",
            [id, date, `${date}T00:00:00`, `${date}T01:00:00`],
          );
          let pos = 0;
          for (const [exId, sets] of entries) {
            const entryId = await insertEntry(tx, id, exId, pos++, sets);
            await tx.run('UPDATE sets SET is_done = 1 WHERE workout_exercise_id = ?', [entryId]);
          }
        }
      });
    },

    async deleteSampleData() {
      await db.run('DELETE FROM workouts WHERE is_sample = 1');
    },

    async counts() {
      const r = await db.first<{ workouts: number; sets: number }>(
        'SELECT (SELECT COUNT(*) FROM workouts) AS workouts, (SELECT COUNT(*) FROM sets) AS sets',
      );
      return r ?? { workouts: 0, sets: 0 };
    },
  };
}

export type Repo = ReturnType<typeof createRepo>;

export { BODY_PARTS };
