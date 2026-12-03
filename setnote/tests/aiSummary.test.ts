import { buildAiSummary, estimate1RM, formatSets, plateauWeeks } from '../src/domain/aiSummary';
import type { BodyPart, LoadMode, WorkoutDetail, WorkoutExercise, WorkoutSet } from '../src/domain/types';

let seq = 0;
const st = (weight: number, reps: number, isDone = true, isWarmup = false): WorkoutSet => {
  seq += 1;
  return { id: `s${seq}`, workoutExerciseId: 'we', position: seq, weight, reps, isDone, isWarmup };
};
const ex = (name: string, bodyPart: BodyPart, loadMode: LoadMode, sets: WorkoutSet[]): WorkoutExercise => {
  seq += 1;
  return {
    id: `we${seq}`, workoutId: 'w', exerciseId: `ex-${name}`, position: seq,
    exercise: { id: `ex-${name}`, name, bodyPart, loadMode, isCustom: false }, sets,
  };
};
const workout = (id: string, date: string, exercises: WorkoutExercise[], extra: Partial<WorkoutDetail> = {}): WorkoutDetail => ({
  id, date, status: 'finished', startedAt: `${date}T10:00:00Z`, endedAt: `${date}T11:00:00Z`,
  isSample: false, exercises, ...extra,
});

describe('AI 분석용 요약', () => {
  test('추정 1RM은 맨몸·12회 초과·무게 0을 제외', () => {
    expect(estimate1RM('total', 60, 6)).toBe(72);
    expect(estimate1RM('total', 60, 13)).toBeNull();
    expect(estimate1RM('bodyweight', 10, 8)).toBeNull();
    expect(estimate1RM('total', 0, 5)).toBeNull();
  });

  test('같은 무게 세트를 묶고 맨몸은 맨몸/+추가중량으로 표시', () => {
    expect(formatSets('total', [st(70, 6), st(70, 6), st(70, 5), st(65, 8)])).toBe('70kg×6,6,5 / 65kg×8');
    expect(formatSets('bodyweight', [st(0, 15), st(0, 15), st(10, 8)])).toBe('맨몸×15,15 / +10kg×8');
  });

  test('정체 주 수는 ±1% 이내 연속 주만 센다', () => {
    expect(plateauWeeks([100, 105, 105, 105.5])).toBe(3);
    expect(plateauWeeks([105, null, 105, 105])).toBe(2);
    expect(plateauWeeks([null, null])).toBe(0);
  });

  test('워밍업·미완료·진행 중·예시 운동 제외, 맨몸은 횟수 추이', () => {
    const ws = [
      workout('a', '2026-11-06', [
        ex('벤치프레스', 'chest', 'total', [st(40, 10, true, true), st(60, 6), st(60, 6), st(60, 5, false)]),
        ex('푸시업', 'chest', 'bodyweight', [st(0, 15), st(0, 15)]),
      ]),
      workout('b', '2026-12-03', [
        ex('벤치프레스', 'chest', 'total', [st(70, 6), st(70, 6)]),
        ex('푸시업', 'chest', 'bodyweight', [st(0, 15), st(0, 15), st(0, 15), st(0, 15)]),
        ex('원암로우', 'back', 'per_side', [st(20, 10)]),
      ]),
      workout('c', '2026-12-02', [ex('스쿼트', 'legs', 'total', [st(200, 5)])], { status: 'active' }),
      workout('d', '2026-12-01', [ex('데드리프트', 'back', 'total', [st(300, 1)])], { isSample: true }),
    ];
    const text = buildAiSummary(ws, { today: '2026-12-03', periodWeeks: 4 });
    expect(text).toContain('2026-11-06 ~ 2026-12-03, 최근 4주');
    expect(text).toContain('운동 2회');
    expect(text).toContain('| 벤치프레스 | 가슴 | 70kg×6 | 추정 1RM 72 → 84kg (+16.7%) | 2 → 2 |');
    expect(text).toContain('| 푸시업 (맨몸, 무게=추가 중량) | 가슴 | 맨몸×15 | 주간 총 횟수 30 → 60회 |');
    expect(text).toContain('추정 1RM(한쪽) 27kg');
    expect(text).toMatch(/^- 벤치프레스 60kg×6,6$/m);
    expect(text).not.toMatch(/스쿼트|데드리프트/);
    expect(text).toContain('12/3 (목) 가슴·등');
    expect(text).toContain('## 4. 요청');
  });

  test('기록이 없으면 안내 문구', () => {
    expect(buildAiSummary([], { today: '2026-12-03', periodWeeks: 1 })).toContain('완료한 본세트 기록이 없습니다');
  });
});
