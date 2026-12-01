import { addDays, isValidDate, startOfWeek, weekdayMon0 } from '../src/domain/dates';
import { encouragement, trend, weekSummary } from '../src/domain/stats';
import type { StatRow } from '../src/domain/types';
import { completionBlocker, parseReps, parseWeight, setVolume } from '../src/domain/volume';
import { restTimerReducer, remainingSeconds } from '../src/domain/restTimer';

const row = (date: string, part: StatRow['bodyPart'], weight = 50, reps = 10, mode: StatRow['loadMode'] = 'total'): StatRow => ({
  date,
  exerciseId: `ex-${part}`,
  bodyPart: part,
  loadMode: mode,
  weight,
  reps,
});

describe('볼륨·입력 검증', () => {
  test('총중량/한쪽×2/맨몸 추가중량', () => {
    expect(setVolume('total', 100, 5)).toBe(500);
    expect(setVolume('per_side', 20, 10)).toBe(400);
    expect(setVolume('bodyweight', 10, 8)).toBe(80);
    expect(setVolume('bodyweight', 0, 12)).toBe(0);
    expect(setVolume('total', 100, 0)).toBe(0);
  });
  test('중량 파싱', () => {
    expect(parseWeight('62.5')).toEqual({ value: 62.5, error: null });
    expect(parseWeight('62,5').value).toBe(62.5);
    expect(parseWeight('').value).toBe(0);
    expect(parseWeight('-5').error).toMatch('음수');
    expect(parseWeight('abc').error).not.toBeNull();
    expect(parseWeight('2000').error).not.toBeNull();
  });
  test('반복 수 파싱', () => {
    expect(parseReps('8')).toEqual({ value: 8, error: null });
    expect(parseReps('8.5').error).toMatch('정수');
    expect(parseReps('-1').error).not.toBeNull();
    expect(parseReps('1000').error).not.toBeNull();
  });
  test('반복 0이면 완료 불가', () => {
    expect(completionBlocker(60, 0)).toMatch('0');
    expect(completionBlocker(null, 5)).not.toBeNull();
    expect(completionBlocker(60, 5)).toBeNull();
  });
});

describe('날짜', () => {
  test('월요일 시작 주', () => {
    expect(weekdayMon0('2026-12-01')).toBe(1); // 화
    expect(startOfWeek('2026-12-01')).toBe('2026-11-30');
    expect(startOfWeek('2026-12-06')).toBe('2026-11-30'); // 일요일
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(isValidDate('2026-02-29')).toBe(false);
    expect(isValidDate('2028-02-29')).toBe(true);
  });
});

describe('홈 집계와 응원 문구', () => {
  const today = '2026-12-02'; // 수요일
  test('이번 주 월~오늘, 7개 부위 합계', () => {
    const rows = [
      row('2026-11-30', 'chest'),
      row('2026-12-02', 'shoulders', 10, 10, 'per_side'),
      row('2026-12-01', 'abs', 0, 20, 'bodyweight'),
      row('2026-11-29', 'chest'), // 지난주 일요일 → 제외
    ];
    const s = weekSummary(rows, today);
    expect(s.totalSets).toBe(3);
    expect(s.parts.chest).toEqual({ sets: 1, volume: 500 });
    expect(s.parts.shoulders.volume).toBe(200);
    expect(s.totalVolume).toBe(700);
  });
  test('첫 기록', () => {
    expect(encouragement([], today).kind).toBe('first');
  });
  test('기준을 쌓는 중', () => {
    expect(encouragement([row('2026-12-01', 'back')], today).kind).toBe('building');
  });
  test('운동 재개', () => {
    const e = encouragement([row('2026-11-10', 'back'), row('2026-12-01', 'back')], today);
    expect(e.kind).toBe('resumed');
  });
  test('지난주 같은 요일까지와 비교', () => {
    const rows = [
      row('2026-11-23', 'back'), // 지난주 월
      row('2026-11-25', 'back'), // 지난주 수 (포함)
      row('2026-11-27', 'back'), // 지난주 금 (같은 요일 이후 → 제외)
      row('2026-11-30', 'chest'),
      row('2026-12-01', 'chest'),
      row('2026-12-02', 'chest'),
    ];
    const e = encouragement(rows, today);
    expect(e.thisWeekSets).toBe(3);
    expect(e.lastWeekSets).toBe(2);
    expect(e.kind).toBe('ahead');
    expect(encouragement(rows.slice(0, 4), today).kind).toBe('behind');
    expect(encouragement(rows.slice(0, 5), today).kind).toBe('even');
  });
  test('이번 주 0세트', () => {
    expect(encouragement([row('2026-11-24', 'back')], today).kind).toBe('rest_prompt');
    expect(encouragement([row('2026-11-01', 'back')], today).kind).toBe('comeback_prompt');
  });
});

describe('추세', () => {
  test('최근 8주 + 이전 8주 비교 + 진행 중', () => {
    const today = '2026-12-02';
    const rows = [row('2026-12-01', 'chest'), row('2026-11-24', 'chest'), row('2026-11-24', 'back'), row('2026-09-01', 'chest')];
    const t = trend(rows, { period: 'week8', part: 'chest' }, today);
    expect(t.buckets).toHaveLength(8);
    expect(t.buckets[7].start).toBe('2026-11-30');
    expect(t.buckets[7].sets).toBe(1);
    expect(t.buckets[7].inProgress).toBe(true);
    expect(t.buckets[6].sets).toBe(1);
    expect(t.totalSets).toBe(2);
    expect(t.prevTotalSets).toBe(1);
    expect(t.currentInProgress).toBe(true);
  });
  test('6개월, 종목 필터', () => {
    const rows = [row('2026-12-01', 'chest'), { ...row('2026-07-15', 'chest'), exerciseId: 'other' }];
    const t = trend(rows, { period: 'month6', exerciseId: 'ex-chest' }, '2026-12-01');
    expect(t.buckets.map((b) => b.label)).toEqual(['7월', '8월', '9월', '10월', '11월', '12월']);
    expect(t.totalSets).toBe(1);
  });
});

describe('휴식 타이머', () => {
  const now = 1_000_000;
  test('본세트 완료 시 60초, 워밍업·과거 편집은 시작 안 함', () => {
    expect(restTimerReducer(null, { type: 'setCompleted', setId: 'a', isWarmup: true, isLiveWorkout: true, now })).toBeNull();
    expect(restTimerReducer(null, { type: 'setCompleted', setId: 'a', isWarmup: false, isLiveWorkout: false, now })).toBeNull();
    const s = restTimerReducer(null, { type: 'setCompleted', setId: 'a', isWarmup: false, isLiveWorkout: true, now })!;
    expect(remainingSeconds(s, now)).toBe(60);
    // 잠금 후 45초 경과
    expect(remainingSeconds(s, now + 45_000)).toBe(15);
    expect(remainingSeconds(s, now + 90_000)).toBe(0);
  });
  test('+30초, 끝난 뒤 +30초는 지금부터', () => {
    let s = restTimerReducer(null, { type: 'setCompleted', setId: 'a', isWarmup: false, isLiveWorkout: true, now })!;
    s = restTimerReducer(s, { type: 'extend', now: now + 10_000 })!;
    expect(remainingSeconds(s, now + 10_000)).toBe(80);
    s = restTimerReducer(s, { type: 'extend', now: now + 200_000 })!;
    expect(remainingSeconds(s, now + 200_000)).toBe(30);
  });
  test('다음 본세트 완료 시 60초부터 다시, 취소/삭제/종료 시 닫힘', () => {
    let s = restTimerReducer(null, { type: 'setCompleted', setId: 'a', isWarmup: false, isLiveWorkout: true, now });
    s = restTimerReducer(s, { type: 'setCompleted', setId: 'b', isWarmup: false, isLiveWorkout: true, now: now + 70_000 });
    expect(s!.setId).toBe('b');
    expect(remainingSeconds(s!, now + 70_000)).toBe(60);
    expect(restTimerReducer(s, { type: 'setUncompleted', setId: 'a' })).toBe(s); // 다른 세트 취소는 영향 없음
    expect(restTimerReducer(s, { type: 'setUncompleted', setId: 'b' })).toBeNull();
    expect(restTimerReducer(s, { type: 'setDeleted', setId: 'b' })).toBeNull();
    expect(restTimerReducer(s, { type: 'workoutFinished' })).toBeNull();
    expect(restTimerReducer(s, { type: 'dismiss' })).toBeNull();
  });
});
