// AI 분석용 요약 텍스트. 기록을 Claude·ChatGPT에 붙여넣기 좋은 형태로 만든다.
// 계산(추정 1RM·세트 수·정체 판정)은 여기서 끝내고, AI에게는 해석만 맡긴다.
// 화면·저장소와 무관한 순수 함수다.

import { BODY_PART_LABEL } from './bodyParts';
import { addDays, diffDays, formatShortDate, localDateString, weekdayMon0 } from './dates';
import type { BodyPart, LoadMode, WorkoutDetail, WorkoutSet } from './types';

const WEEKDAY_KO = ['월', '화', '수', '목', '금', '토', '일'];

export const SUMMARY_PERIODS = [1, 4, 12] as const;
export type SummaryPeriod = (typeof SUMMARY_PERIODS)[number];

export interface SummaryOptions {
  /** 오늘 포함 최근 N주(7일 단위). 기본 4 */
  periodWeeks?: SummaryPeriod;
  /** 기간 마지막 날 'YYYY-MM-DD'. 기본은 기기 현지 날짜 오늘 */
  today?: string;
  /** 마지막 '요청' 문단. 없으면 기본 요청문 */
  prompt?: string;
}

export const DEFAULT_SUMMARY_PROMPT = [
  '위 기록을 보고 다음을 알려줘.',
  '1) 잘되고 있는 점 2가지',
  '2) 정체되거나 불균형한 부분과 원인 추정',
  '3) 다음 주에 바꿀 구체적인 무게·세트 조정 3가지',
  '답은 한국어로, 표 1개 이하로 짧게.',
].join('\n');

/** 종목 이름 옆에 붙이는 입력 기준. 덤벨·한팔은 한쪽 무게라는 점을 AI가 알도록 한다. */
const MODE_NOTE: Record<LoadMode, string> = {
  total: '',
  per_side: ' (덤벨·한쪽씩, 무게=한쪽)',
  bodyweight: ' (맨몸, 무게=추가 중량)',
};

function num(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10);
}

function weightLabel(mode: LoadMode, w: number): string {
  if (mode === 'bodyweight') return w > 0 ? `+${num(w)}kg` : '맨몸';
  return `${num(w)}kg`;
}

/** Epley 추정 1RM. 맨몸·무게 0·12회 초과 세트는 제외 */
export function estimate1RM(mode: LoadMode, weight: number, reps: number): number | null {
  if (mode === 'bodyweight' || weight <= 0 || reps < 1 || reps > 12) return null;
  return weight * (1 + reps / 30);
}

/** 같은 무게가 이어지면 묶는다: 70kg×6,6,5 / 65kg×8 */
export function formatSets(mode: LoadMode, sets: WorkoutSet[]): string {
  const groups: { w: number; reps: number[] }[] = [];
  for (const s of sets) {
    const last = groups[groups.length - 1];
    if (last && last.w === s.weight) last.reps.push(s.reps);
    else groups.push({ w: s.weight, reps: [s.reps] });
  }
  return groups.map((g) => `${weightLabel(mode, g.w)}×${g.reps.join(',')}`).join(' / ');
}

/** 마지막 기록 주부터 거슬러 올라가며 ±1% 이내로 머문 연속 주 수 (기록 없는 주에서 끊김) */
export function plateauWeeks(weekly: (number | null)[]): number {
  let i = weekly.length - 1;
  while (i >= 0 && weekly[i] === null) i--;
  if (i < 0) return 0;
  const ref = weekly[i] as number;
  let count = 0;
  for (; i >= 0; i--) {
    const v = weekly[i];
    if (v === null || Math.abs(v - ref) / ref > 0.01) break;
    count++;
  }
  return count;
}

interface ExStats {
  name: string;
  muscle: BodyPart;
  mode: LoadMode;
  totalSets: number;
  weeklySets: number[];
  /** 무게 종목: 주별 최고 추정 1RM / 맨몸: 주별 총 횟수 */
  weekly: (number | null)[];
  best: WorkoutSet | null;
  bestScore: number;
}

function bestScore(mode: LoadMode, s: WorkoutSet): number {
  if (mode === 'bodyweight') return s.weight * 1000 + s.reps; // 추가 중량 우선, 같으면 횟수
  return estimate1RM(mode, s.weight, s.reps) ?? s.weight; // 12회 초과는 무게로만 비교
}

function isUsable(s: WorkoutSet): boolean {
  return s.isDone && !s.isWarmup && s.reps > 0;
}

export function buildAiSummary(workouts: WorkoutDetail[], opts: SummaryOptions = {}): string {
  const weeks = opts.periodWeeks ?? 4;
  const end = opts.today ?? localDateString();
  const start = addDays(end, -(weeks * 7 - 1));
  const weekOf = (d: string) => Math.floor(diffDays(d, start) / 7);

  // 종료된 실제 세션의 본세트만, 최근 순
  const list = workouts
    .filter((s) => s.status === 'finished' && !s.isSample && s.date >= start && s.date <= end)
    .map((s) => ({
      ...s,
      exercises: s.exercises
        .map((e) => ({ ...e, sets: [...e.sets].sort((a, b) => a.position - b.position).filter(isUsable) }))
        .sort((a, b) => a.position - b.position)
        .filter((e) => e.sets.length > 0),
    }))
    .filter((s) => s.exercises.length > 0)
    .sort((a, b) => b.date.localeCompare(a.date) || b.startedAt.localeCompare(a.startedAt));

  const out: string[] = [];
  out.push(`# 세트노트 운동 기록 (${start} ~ ${end}, 최근 ${weeks}주)`);
  out.push(`운동 ${list.length}회 (주 평균 ${(list.length / weeks).toFixed(1)}회)`);

  if (list.length === 0) {
    out.push('', '이 기간에 완료한 본세트 기록이 없습니다.');
    return out.join('\n');
  }

  // 종목별 집계 (종목 ID 기준, 이름은 가장 최근 기록의 이름)
  const stats = new Map<string, ExStats>();
  for (const s of list) {
    const w = weekOf(s.date);
    for (const e of s.exercises) {
      let st = stats.get(e.exerciseId);
      if (!st) {
        st = {
          name: e.exercise.name,
          muscle: e.exercise.bodyPart,
          mode: e.exercise.loadMode,
          totalSets: 0,
          weeklySets: Array<number>(weeks).fill(0),
          weekly: Array<number | null>(weeks).fill(null),
          best: null,
          bestScore: -Infinity,
        };
        stats.set(e.exerciseId, st);
      }
      for (const set of e.sets) {
        st.totalSets += 1;
        st.weeklySets[w] += 1;
        const mode = e.exercise.loadMode;
        const sc = bestScore(mode, set);
        if (sc > st.bestScore) {
          st.bestScore = sc;
          st.best = set;
        }
        if (mode === 'bodyweight') {
          st.weekly[w] = (st.weekly[w] ?? 0) + set.reps;
        } else {
          const v = estimate1RM(mode, set.weight, set.reps);
          if (v !== null) st.weekly[w] = Math.max(st.weekly[w] ?? 0, v);
        }
      }
    }
  }

  // 1. 종목별 추세
  out.push('', '## 1. 종목별 추세');
  out.push('| 종목 | 부위 | 최고 세트 | 추이 | 주간 세트 수 |');
  out.push('|---|---|---|---|---|');
  for (const st of [...stats.values()].sort((a, b) => b.totalSets - a.totalSets)) {
    const best = st.best ? `${weightLabel(st.mode, st.best.weight)}×${st.best.reps}` : '-';
    const vals = st.weekly.filter((v): v is number => v !== null);
    let trend = '-';
    if (vals.length > 0) {
      const a = vals[0];
      const b = vals[vals.length - 1];
      if (st.mode === 'bodyweight') {
        trend = weeks === 1 || a === b ? `주간 총 ${a}회` : `주간 총 횟수 ${a} → ${b}회`;
      } else {
        const side = st.mode === 'total' ? '' : '(한쪽)';
        const pct = ((b - a) / a) * 100;
        trend =
          weeks === 1 || Math.round(a) === Math.round(b)
            ? `추정 1RM${side} ${Math.round(b)}kg`
            : `추정 1RM${side} ${Math.round(a)} → ${Math.round(b)}kg (${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%)`;
        const pw = plateauWeeks(st.weekly);
        if (weeks > 1 && pw >= 3) trend += `, 정체 ${pw}주`;
      }
    }
    const ws = weeks === 1 ? String(st.weeklySets[0]) : `${st.weeklySets[0]} → ${st.weeklySets[weeks - 1]}`;
    out.push(`| ${st.name}${MODE_NOTE[st.mode]} | ${BODY_PART_LABEL[st.muscle]} | ${best} | ${trend} | ${ws} |`);
  }

  // 2. 부위별 주간 세트 수
  const byMuscle = new Map<BodyPart, number>();
  for (const st of stats.values()) byMuscle.set(st.muscle, (byMuscle.get(st.muscle) ?? 0) + st.totalSets);
  const partLine = [...byMuscle.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([m, n]) => `${BODY_PART_LABEL[m]} ${num(n / weeks)}`)
    .join(' / ');
  out.push('', `## 2. 부위별 주간 세트 수${weeks > 1 ? ` (${weeks}주 평균)` : ''}`, partLine);

  // 3. 세션 기록 (12주는 최근 4주만 자세히)
  const detailFrom = weeks > 4 ? addDays(end, -27) : start;
  out.push('', `## 3. 세션 기록${weeks > 4 ? ' (최근 4주. 그 이전은 1번 표에만 반영)' : ''}`);
  for (const s of list) {
    if (s.date < detailFrom) continue;
    const parts = [...new Set(s.exercises.map((e) => BODY_PART_LABEL[e.exercise.bodyPart]))].join('·');
    out.push(`${formatShortDate(s.date)} (${WEEKDAY_KO[weekdayMon0(s.date)]}) ${parts}`);
    for (const e of s.exercises) {
      out.push(`- ${e.exercise.name}${MODE_NOTE[e.exercise.loadMode]} ${formatSets(e.exercise.loadMode, e.sets)}`);
    }
  }

  // 4. 요청
  out.push('', '## 4. 요청', opts.prompt?.trim() || DEFAULT_SUMMARY_PROMPT);
  return out.join('\n');
}
