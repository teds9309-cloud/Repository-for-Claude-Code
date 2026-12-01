import { readFileSync } from 'fs';
import { join } from 'path';
import { buildCurrentCsv, parseCsv, validateCsv } from '../src/domain/csv';
import { openRepo } from './nodeDb';

const fixture = (name: string) => readFileSync(join(__dirname, 'fixtures', name), 'utf8');

async function importText(repo: Awaited<ReturnType<typeof openRepo>>, text: string) {
  const v = validateCsv(text, await repo.listExercises());
  if (!v.ok) return v;
  await repo.applyImport(v.plan);
  return v;
}

describe('CSV 파서', () => {
  test('따옴표·쉼표·줄바꿈·BOM·CRLF', () => {
    expect(parseCsv('﻿a,b\r\n"x, ""y""","줄\n바꿈"\r\n')).toEqual([
      ['a', 'b'],
      ['x, "y"', '줄\n바꿈'],
    ]);
  });
});

describe('CSV 가져오기/내보내기', () => {
  test('현재 형식 가져오기', async () => {
    const repo = await openRepo();
    const v = await importText(repo, fixture('current.csv'));
    expect(v.ok).toBe(true);
    const list = await repo.listWorkouts();
    expect(list).toHaveLength(3);
    const w1 = (await repo.getWorkout('w-0001'))!;
    expect(w1.exercises.map((e) => e.exercise.name)).toEqual(['벤치프레스', '덤벨 컬', '랜드마인 프레스, 한팔']);
    expect(w1.exercises[0].sets.map((s) => [s.weight, s.reps, s.isWarmup, s.isDone])).toEqual([
      [40, 10, true, true],
      [70, 8, false, true],
      [70, 7, false, true],
      [70, 6, false, false],
    ]);
    const w2 = (await repo.getWorkout('w-0002'))!;
    expect(w2.exercises[1].sets).toHaveLength(0); // 세트 없는 종목도 보존
    // 집계: 예시(w-0003)·워밍업·미완료 제외
    const rows = await repo.statRows();
    expect(rows).toHaveLength(6);
  });

  test('왕복: 내보내기 → 새 DB로 가져오기 → 다시 내보내기 동일', async () => {
    const a = await openRepo();
    await importText(a, fixture('current.csv'));
    await importText(a, fixture('legacy.csv'));
    const id = await a.createWorkout('2026-12-01', [{ exerciseId: 'ex-squat', sets: [{ weight: 100, reps: 5, isWarmup: false }] }]);
    expect(id).toBeTruthy();
    const csv1 = buildCurrentCsv(await a.exportRows());

    const b = await openRepo();
    const v = await importText(b, csv1);
    expect(v.ok).toBe(true);
    const csv2 = buildCurrentCsv(await b.exportRows());
    expect(csv2).toBe(csv1);
    expect(await b.getActiveWorkoutId()).toBe(id);
  });

  test('구형 형식: 이름 매칭, 사용자 종목 생성, 재가져오기 시 같은 행 갱신', async () => {
    const repo = await openRepo();
    const v = await importText(repo, fixture('legacy.csv'));
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    expect(v.plan.format).toBe('legacy');
    const w = (await repo.getWorkout('legacy-101'))!;
    expect(w.status).toBe('finished');
    expect(w.exercises[0].exercise.id).toBe('ex-bench-press');
    expect(w.exercises[0].sets[0].isWarmup).toBe(true);
    const w2 = (await repo.getWorkout('legacy-102'))!;
    expect(w2.exercises[1].exercise.isCustom).toBe(true);
    expect(w2.exercises[1].exercise.name).toBe('벨트 스쿼트');
    const before = await repo.counts();
    await importText(repo, fixture('legacy.csv'));
    expect(await repo.counts()).toEqual(before);
  });

  test('같은 ID는 갱신, 다른 기록은 보존', async () => {
    const repo = await openRepo();
    await importText(repo, fixture('current.csv'));
    const mine = await repo.createWorkout('2026-12-01', [{ exerciseId: 'ex-squat', sets: [{ weight: 90, reps: 5, isWarmup: false }] }]);
    const edited = fixture('current.csv').replace(',s-0002,1,70,8,0,1', ',s-0002,1,75,8,0,1');
    const v = await importText(repo, edited);
    expect(v.ok).toBe(true);
    const w1 = (await repo.getWorkout('w-0001'))!;
    expect(w1.exercises[0].sets[1].weight).toBe(75);
    expect(await repo.getWorkout(mine)).not.toBeNull();
  });

  test('잘못된 파일은 전부 거부(부분 반영 없음)', async () => {
    const repo = await openRepo();
    await importText(repo, fixture('current.csv'));
    const before = buildCurrentCsv(await repo.exportRows());

    const neg = await importText(repo, fixture('invalid-negative.csv'));
    expect(neg.ok).toBe(false);
    if (!neg.ok) expect(neg.errors[0]).toMatchObject({ line: 3 });

    const mixed = validateCsv(fixture('invalid-mixed.csv'), await repo.listExercises());
    expect(mixed.ok).toBe(false);
    if (!mixed.ok) {
      expect(mixed.errors.map((e) => e.line)).toEqual([2, 3, 4, 4]);
    }
    const leg = validateCsv(fixture('invalid-legacy.csv'), await repo.listExercises());
    expect(leg.ok).toBe(false);
    const hdr = validateCsv(fixture('invalid-header.csv'), []);
    expect(hdr.ok).toBe(false);
    expect(validateCsv('', []).ok).toBe(false);
    expect(validateCsv('a,"b\n', []).ok).toBe(false);

    expect(buildCurrentCsv(await repo.exportRows())).toBe(before);
  });

  test('DB 단계에서 실패해도 트랜잭션 롤백', async () => {
    const repo = await openRepo();
    await repo.createWorkout('2026-12-01', []);
    // 파일 안의 진행 중 운동이 기존 진행 중 운동과 충돌 → 앞서 넣은 행까지 롤백
    const text = fixture('current.csv').trimEnd() + '\n' +
      'w-active,2026-12-01,active,2026-12-01T10:00:00.000Z,,0,,,,,,,,,,,,,\n';
    const v = validateCsv(text, await repo.listExercises());
    expect(v.ok).toBe(true);
    if (!v.ok) return;
    await expect(repo.applyImport(v.plan)).rejects.toThrow('진행 중');
    expect((await repo.counts()).workouts).toBe(1);
  });
});
