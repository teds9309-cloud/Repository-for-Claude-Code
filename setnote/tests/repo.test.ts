import { ActiveWorkoutExistsError } from '../src/db/repo';
import { openRepo } from './nodeDb';

async function finishedWorkout(
  repo: Awaited<ReturnType<typeof openRepo>>,
  date: string,
  entries: { exerciseId: string; sets: { weight: number; reps: number; isWarmup?: boolean; done?: boolean }[] }[],
) {
  const id = await repo.createWorkout(
    date,
    entries.map((e) => ({ exerciseId: e.exerciseId, sets: e.sets.map((s) => ({ weight: s.weight, reps: s.reps, isWarmup: !!s.isWarmup })) })),
  );
  const d = (await repo.getWorkout(id))!;
  for (const [i, we] of d.exercises.entries()) {
    for (const [j, s] of we.sets.entries()) {
      if (entries[i].sets[j].done !== false) await repo.updateSet(s.id, { isDone: true });
    }
  }
  await repo.finishWorkout(id, new Date(`${date}T12:00:00Z`));
  return id;
}

describe('저장소', () => {
  test('진행 중 운동은 하나만', async () => {
    const repo = await openRepo();
    const id = await repo.createWorkout('2026-12-01', []);
    await expect(repo.createWorkout('2026-12-01', [])).rejects.toBeInstanceOf(ActiveWorkoutExistsError);
    expect(await repo.getActiveWorkoutId()).toBe(id);
    await repo.finishWorkout(id);
    expect(await repo.getActiveWorkoutId()).toBeNull();
  });

  test('부위별로 가장 최근 운동의 완료 세트를 계획으로 (출처 날짜가 다를 수 있음)', async () => {
    const repo = await openRepo();
    await finishedWorkout(repo, '2026-11-20', [
      { exerciseId: 'ex-bench-press', sets: [{ weight: 40, reps: 10, isWarmup: true }, { weight: 60, reps: 8 }, { weight: 60, reps: 6, done: false }] },
      { exerciseId: 'ex-squat', sets: [{ weight: 100, reps: 5 }] },
    ]);
    await finishedWorkout(repo, '2026-11-25', [{ exerciseId: 'ex-lat-pulldown', sets: [{ weight: 50, reps: 12 }] }]);
    await finishedWorkout(repo, '2026-11-27', [{ exerciseId: 'ex-squat', sets: [{ weight: 110, reps: 5 }] }]);

    const plans = await repo.planForParts(['chest', 'legs', 'back', 'abs']);
    const chest = plans.find((p) => p.part === 'chest')!;
    expect(chest.sourceDate).toBe('2026-11-20');
    expect(chest.entries[0].sets).toEqual([
      { weight: 40, reps: 10, isWarmup: true },
      { weight: 60, reps: 8, isWarmup: false },
    ]);
    expect(plans.find((p) => p.part === 'legs')!.sourceDate).toBe('2026-11-27');
    expect(plans.find((p) => p.part === 'legs')!.entries[0].sets[0].weight).toBe(110);
    expect(plans.find((p) => p.part === 'back')!.sourceDate).toBe('2026-11-25');
    expect(plans.find((p) => p.part === 'abs')!.sourceDate).toBeNull();

    // 계획으로 시작하면 모두 미완료
    const id = await repo.createWorkout(
      '2026-12-01',
      plans.flatMap((p) => p.entries.map((e) => ({ exerciseId: e.exercise.id, sets: e.sets }))),
    );
    const d = (await repo.getWorkout(id))!;
    expect(d.exercises.map((e) => e.exercise.name)).toEqual(['벤치프레스', '스쿼트', '랫풀다운']);
    expect(d.exercises.flatMap((e) => e.sets).every((s) => !s.isDone)).toBe(true);
  });

  test('기존 종목 추가 시 최근 완료 세트, 없으면 빈 세트', async () => {
    const repo = await openRepo();
    await finishedWorkout(repo, '2026-11-20', [{ exerciseId: 'ex-db-curl', sets: [{ weight: 12, reps: 10 }, { weight: 14, reps: 8 }] }]);
    const id = await repo.createWorkout('2026-12-01', []);
    await repo.addEntry(id, 'ex-db-curl');
    await repo.addEntry(id, 'ex-hammer-curl');
    const d = (await repo.getWorkout(id))!;
    expect(d.exercises[0].sets.map((s) => [s.weight, s.reps, s.isDone])).toEqual([
      [12, 10, false],
      [14, 8, false],
    ]);
    expect(d.exercises[1].sets).toHaveLength(1);
    expect(d.exercises[1].sets[0].reps).toBe(0);
  });

  test('집계: 종료된 실제 운동의 완료 본세트만', async () => {
    const repo = await openRepo();
    await finishedWorkout(repo, '2026-11-30', [
      { exerciseId: 'ex-bench-press', sets: [{ weight: 40, reps: 10, isWarmup: true }, { weight: 60, reps: 8 }, { weight: 60, reps: 8, done: false }] },
    ]);
    await repo.insertSampleData('2026-12-01');
    const active = await repo.createWorkout('2026-12-01', [{ exerciseId: 'ex-squat', sets: [{ weight: 100, reps: 5, isWarmup: false }] }]);
    const d = (await repo.getWorkout(active))!;
    await repo.updateSet(d.exercises[0].sets[0].id, { isDone: true });
    const rows = await repo.statRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ exerciseId: 'ex-bench-press', weight: 60, reps: 8 });
  });

  test('반복 0 완료는 DB 제약으로도 거부', async () => {
    const repo = await openRepo();
    const id = await repo.createWorkout('2026-12-01', [{ exerciseId: 'ex-squat', sets: [{ weight: 100, reps: 0, isWarmup: false }] }]);
    const d = (await repo.getWorkout(id))!;
    await expect(repo.updateSet(d.exercises[0].sets[0].id, { isDone: true })).rejects.toThrow();
  });

  test('과거 운동 날짜 수정·삭제, 지난 운동 다시 하기', async () => {
    const repo = await openRepo();
    const id = await finishedWorkout(repo, '2026-11-20', [{ exerciseId: 'ex-squat', sets: [{ weight: 100, reps: 5 }, { weight: 100, reps: 3, done: false }] }]);
    await repo.updateWorkoutDate(id, '2026-11-19');
    expect((await repo.getWorkout(id))!.date).toBe('2026-11-19');
    const again = await repo.repeatWorkout(id, '2026-12-01');
    const d = (await repo.getWorkout(again))!;
    expect(d.status).toBe('active');
    expect(d.exercises[0].sets).toHaveLength(1);
    expect(d.exercises[0].sets[0].isDone).toBe(false);
    await repo.deleteWorkout(id);
    expect(await repo.getWorkout(id)).toBeNull();
    expect((await repo.listWorkouts()).map((w) => w.id)).toEqual([again]);
  });

  test('사용자 종목 추가와 중복 방지', async () => {
    const repo = await openRepo();
    const e = await repo.addCustomExercise('랜드마인 프레스', 'shoulders', 'per_side');
    expect(e.isCustom).toBe(true);
    await expect(repo.addCustomExercise('랜드마인프레스', 'shoulders', 'total')).rejects.toThrow('이미');
    await expect(repo.addCustomExercise('벤치 프레스', 'chest', 'total')).rejects.toThrow('이미');
  });
});
