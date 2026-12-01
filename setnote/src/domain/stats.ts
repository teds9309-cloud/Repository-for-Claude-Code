import { BODY_PARTS } from './bodyParts';
import { addDays, addMonths, diffDays, formatShortDate, startOfMonth, startOfWeek, weekdayMon0 } from './dates';
import type { BodyPart, StatRow } from './types';
import { setVolume } from './volume';

export interface PartTotals {
  sets: number;
  volume: number;
}

function emptyParts(): Record<BodyPart, PartTotals> {
  return Object.fromEntries(BODY_PARTS.map((p) => [p, { sets: 0, volume: 0 }])) as Record<BodyPart, PartTotals>;
}

function sumRange(rows: StatRow[], from: string, to: string) {
  const parts = emptyParts();
  let sets = 0;
  let volume = 0;
  for (const r of rows) {
    if (r.date < from || r.date > to) continue;
    if (!(r.reps > 0)) continue;
    const v = setVolume(r.loadMode, r.weight, r.reps);
    parts[r.bodyPart].sets += 1;
    parts[r.bodyPart].volume += v;
    sets += 1;
    volume += v;
  }
  return { parts, sets, volume };
}

export interface WeekSummary {
  weekStart: string;
  today: string;
  parts: Record<BodyPart, PartTotals>;
  totalSets: number;
  totalVolume: number;
}

/** 이번 주 월요일~오늘 부위별 본세트·볼륨 */
export function weekSummary(rows: StatRow[], today: string): WeekSummary {
  const weekStart = startOfWeek(today);
  const r = sumRange(rows, weekStart, today);
  return { weekStart, today, parts: r.parts, totalSets: r.sets, totalVolume: r.volume };
}

export type EncouragementKind =
  | 'first' // 기록이 하나도 없음
  | 'building' // 이번 주가 첫 기록 주: 기준을 쌓는 중
  | 'resumed' // 지난주 공백 후 다시 시작
  | 'rest_prompt' // 이번 주 아직 0, 지난주 이맘때는 있었음
  | 'comeback_prompt' // 이번 주도 지난주도 0, 예전 기록은 있음
  | 'ahead'
  | 'even'
  | 'behind';

export interface Encouragement {
  kind: EncouragementKind;
  thisWeekSets: number;
  lastWeekSets: number;
  title: string;
  message: string;
}

/**
 * 이번 주 월요일~오늘 vs 지난주 월요일~지난주 같은 요일 완료 본세트 비교
 */
export function encouragement(rows: StatRow[], today: string): Encouragement {
  const weekStart = startOfWeek(today);
  const lastStart = addDays(weekStart, -7);
  const lastSameDay = addDays(lastStart, weekdayMon0(today));
  const lastEnd = addDays(weekStart, -1);
  const valid = rows.filter((r) => r.reps > 0 && r.date <= today);

  const thisWeek = valid.filter((r) => r.date >= weekStart).length;
  const lastToDate = valid.filter((r) => r.date >= lastStart && r.date <= lastSameDay).length;
  const lastFull = valid.filter((r) => r.date >= lastStart && r.date <= lastEnd).length;
  const before = valid.filter((r) => r.date < weekStart).length;
  const olderThanLastWeek = valid.filter((r) => r.date < lastStart).length;

  const base = { thisWeekSets: thisWeek, lastWeekSets: lastToDate };

  if (valid.length === 0) {
    return {
      ...base,
      kind: 'first',
      title: '첫 기록을 남겨볼까요?',
      message: '부위를 고르고 세트를 체크하면 이번 주 운동량이 여기에 쌓여요.',
    };
  }
  if (thisWeek > 0 && before === 0) {
    return {
      ...base,
      kind: 'building',
      title: `이번 주 ${thisWeek}세트, 기준을 쌓는 중`,
      message: '다음 주부터 지난주 같은 요일까지와 비교해 드릴게요.',
    };
  }
  if (thisWeek > 0 && lastFull === 0 && olderThanLastWeek > 0) {
    return {
      ...base,
      kind: 'resumed',
      title: `운동 재개! 이번 주 ${thisWeek}세트`,
      message: '지난주는 쉬어갔어요. 다시 시작한 것만으로도 충분히 잘하고 있어요.',
    };
  }
  if (thisWeek === 0) {
    if (lastToDate > 0) {
      return {
        ...base,
        kind: 'rest_prompt',
        title: '이번 주 첫 세트를 기다리는 중',
        message: `지난주 이맘때는 ${lastToDate}세트를 했어요. 가볍게 시작해 볼까요?`,
      };
    }
    return {
      ...base,
      kind: 'comeback_prompt',
      title: '다시 시작하기 좋은 날',
      message: '쉬어간 만큼 가볍게, 지난 운동을 불러와 이어가 보세요.',
    };
  }
  const diff = thisWeek - lastToDate;
  if (diff > 0) {
    return {
      ...base,
      kind: 'ahead',
      title: `지난주보다 ${diff}세트 앞서는 중`,
      message: `이번 주 ${thisWeek}세트 · 지난주 같은 요일까지 ${lastToDate}세트`,
    };
  }
  if (diff === 0) {
    return {
      ...base,
      kind: 'even',
      title: '지난주와 같은 페이스',
      message: `이번 주 ${thisWeek}세트 · 지난주 같은 요일까지 ${lastToDate}세트`,
    };
  }
  return {
    ...base,
    kind: 'behind',
    title: `지난주보다 ${-diff}세트 적어요`,
    message: `이번 주 ${thisWeek}세트 · 지난주 같은 요일까지 ${lastToDate}세트. 한 세션이면 따라잡아요.`,
  };
}

export type TrendPeriod = 'week8' | 'month6';

export interface TrendFilter {
  period: TrendPeriod;
  part?: BodyPart | null;
  exerciseId?: string | null;
}

export interface TrendBucket {
  start: string;
  end: string;
  label: string;
  sets: number;
  volume: number;
  inProgress: boolean;
  deltaSets: number | null;
  deltaVolume: number | null;
}

export interface TrendResult {
  buckets: TrendBucket[];
  totalSets: number;
  totalVolume: number;
  prevTotalSets: number;
  prevTotalVolume: number;
  /** 현재 주/월이 끝나지 않았으면 true */
  currentInProgress: boolean;
}

export function trend(rows: StatRow[], filter: TrendFilter, today: string): TrendResult {
  const filtered = rows.filter(
    (r) =>
      r.reps > 0 &&
      (!filter.part || r.bodyPart === filter.part) &&
      (!filter.exerciseId || r.exerciseId === filter.exerciseId),
  );
  const count = filter.period === 'week8' ? 8 : 6;
  // 이전 기간 비교를 위해 2배 길이로 버킷을 만든다
  const ranges: { start: string; end: string; label: string }[] = [];
  if (filter.period === 'week8') {
    const cur = startOfWeek(today);
    for (let i = count * 2 - 1; i >= 0; i--) {
      const start = addDays(cur, -7 * i);
      ranges.push({ start, end: addDays(start, 6), label: formatShortDate(start) });
    }
  } else {
    const cur = startOfMonth(today);
    for (let i = count * 2 - 1; i >= 0; i--) {
      const start = addMonths(cur, -i);
      const end = addDays(addMonths(start, 1), -1);
      ranges.push({ start, end, label: `${Number(start.slice(5, 7))}월` });
    }
  }
  const all = ranges.map((rg) => {
    const s = sumRange(filtered, rg.start, rg.end);
    return {
      ...rg,
      sets: s.sets,
      volume: s.volume,
      inProgress: today >= rg.start && today < rg.end,
      deltaSets: null as number | null,
      deltaVolume: null as number | null,
    };
  });
  for (let i = 1; i < all.length; i++) {
    all[i].deltaSets = all[i].sets - all[i - 1].sets;
    all[i].deltaVolume = all[i].volume - all[i - 1].volume;
  }
  const prev = all.slice(0, count);
  const buckets = all.slice(count);
  return {
    buckets,
    totalSets: buckets.reduce((a, b) => a + b.sets, 0),
    totalVolume: buckets.reduce((a, b) => a + b.volume, 0),
    prevTotalSets: prev.reduce((a, b) => a + b.sets, 0),
    prevTotalVolume: prev.reduce((a, b) => a + b.volume, 0),
    currentInProgress: buckets[buckets.length - 1].inProgress,
  };
}

export function percentChange(cur: number, prev: number): number | null {
  if (prev === 0) return null;
  return Math.round(((cur - prev) / prev) * 100);
}

export { diffDays };
