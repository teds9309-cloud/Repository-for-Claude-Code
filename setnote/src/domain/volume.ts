import type { LoadMode } from './types';

export const MAX_WEIGHT = 1000;
export const MAX_REPS = 999;

/** 볼륨(kg): 세트 1개 */
export function setVolume(loadMode: LoadMode, weight: number, reps: number): number {
  if (!(weight >= 0) || !(reps > 0)) return 0;
  const base = weight * reps;
  return loadMode === 'per_side' ? base * 2 : base;
}

export interface ParsedField<T> {
  value: T | null;
  error: string | null;
}

/** 중량 입력 해석. 빈칸은 0kg로 본다(맨몸 등). 쉼표 소수점 허용. */
export function parseWeight(raw: string): ParsedField<number> {
  const s = raw.trim().replace(',', '.');
  if (s === '') return { value: 0, error: null };
  if (!/^-?\d*\.?\d+$|^-?\d+\.$/.test(s)) return { value: null, error: '숫자를 입력하세요' };
  const n = Number(s);
  if (!Number.isFinite(n)) return { value: null, error: '숫자를 입력하세요' };
  if (n < 0) return { value: null, error: '음수 중량은 입력할 수 없어요' };
  if (n > MAX_WEIGHT) return { value: null, error: `${MAX_WEIGHT}kg 이하로 입력하세요` };
  return { value: Math.round(n * 100) / 100, error: null };
}

/** 반복 수 해석. 정수 0~999. 빈칸은 0. */
export function parseReps(raw: string): ParsedField<number> {
  const s = raw.trim();
  if (s === '') return { value: 0, error: null };
  if (!/^-?\d+$/.test(s)) return { value: null, error: '반복 수는 정수로 입력하세요' };
  const n = Number(s);
  if (n < 0) return { value: null, error: '반복 수는 0 이상이어야 해요' };
  if (n > MAX_REPS) return { value: null, error: `${MAX_REPS}회 이하로 입력하세요` };
  return { value: n, error: null };
}

/** 완료 체크가 가능한지. 반복 수 0이면 완료 불가 */
export function completionBlocker(weight: number | null, reps: number | null): string | null {
  if (weight === null) return '중량을 확인하세요';
  if (reps === null) return '반복 수를 확인하세요';
  if (reps <= 0) return '반복 수가 0이면 완료할 수 없어요';
  return null;
}

export function formatWeight(n: number): string {
  if (Number.isInteger(n)) return String(n);
  return String(Math.round(n * 100) / 100);
}

export function formatVolume(n: number): string {
  const r = Math.round(n);
  return r.toLocaleString('ko-KR');
}

/** 축 라벨용 축약: 12,300 → 12.3k */
export function formatCompact(n: number): string {
  if (n >= 10000) return `${Math.round(n / 1000)}k`;
  if (n >= 1000) return `${(Math.round(n / 100) / 10).toString()}k`;
  return String(Math.round(n));
}
