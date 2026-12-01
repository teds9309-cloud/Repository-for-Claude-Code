import type { BodyPart, LoadMode } from './types';

export const BODY_PARTS: BodyPart[] = ['chest', 'back', 'legs', 'shoulders', 'biceps', 'triceps', 'abs'];

/** 홈 주간 그래프에 표시하는 부위 */
export const CHART_PARTS: BodyPart[] = ['chest', 'back', 'legs', 'biceps', 'triceps'];

export const BODY_PART_LABEL: Record<BodyPart, string> = {
  chest: '가슴',
  back: '등',
  legs: '하체',
  shoulders: '어깨',
  biceps: '이두',
  triceps: '삼두',
  abs: '복부',
};

const LABEL_TO_PART: Record<string, BodyPart> = Object.fromEntries(
  Object.entries(BODY_PART_LABEL).map(([k, v]) => [v, k as BodyPart]),
);

export function parseBodyPart(value: string): BodyPart | null {
  const v = value.trim();
  if ((BODY_PARTS as string[]).includes(v)) return v as BodyPart;
  return LABEL_TO_PART[v] ?? null;
}

export const LOAD_MODES: LoadMode[] = ['total', 'per_side', 'bodyweight'];

export const LOAD_MODE_LABEL: Record<LoadMode, string> = {
  total: '총중량',
  per_side: '한쪽 기준 ×2',
  bodyweight: '맨몸 + 추가중량',
};

export function parseLoadMode(value: string): LoadMode | null {
  const v = value.trim();
  return (LOAD_MODES as string[]).includes(v) ? (v as LoadMode) : null;
}
