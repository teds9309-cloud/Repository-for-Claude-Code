import type { BodyPart, Exercise, LoadMode } from './types';

type Def = [id: string, name: string, part: BodyPart, mode: LoadMode];

const DEFS: Def[] = [
  ['ex-bench-press', '벤치프레스', 'chest', 'total'],
  ['ex-incline-bench', '인클라인 벤치프레스', 'chest', 'total'],
  ['ex-db-bench', '덤벨 벤치프레스', 'chest', 'per_side'],
  ['ex-incline-db-press', '인클라인 덤벨프레스', 'chest', 'per_side'],
  ['ex-chest-press', '체스트 프레스 머신', 'chest', 'total'],
  ['ex-pec-deck', '펙덱 플라이', 'chest', 'total'],
  ['ex-cable-crossover', '케이블 크로스오버', 'chest', 'total'],
  ['ex-dips', '딥스', 'chest', 'bodyweight'],
  ['ex-pushup', '푸시업', 'chest', 'bodyweight'],

  ['ex-deadlift', '데드리프트', 'back', 'total'],
  ['ex-barbell-row', '바벨 로우', 'back', 'total'],
  ['ex-lat-pulldown', '랫풀다운', 'back', 'total'],
  ['ex-seated-row', '시티드 케이블 로우', 'back', 'total'],
  ['ex-one-arm-row', '원암 덤벨 로우', 'back', 'per_side'],
  ['ex-tbar-row', 'T바 로우', 'back', 'total'],
  ['ex-pullup', '풀업', 'back', 'bodyweight'],
  ['ex-chinup', '친업', 'back', 'bodyweight'],

  ['ex-squat', '스쿼트', 'legs', 'total'],
  ['ex-leg-press', '레그 프레스', 'legs', 'total'],
  ['ex-rdl', '루마니안 데드리프트', 'legs', 'total'],
  ['ex-leg-extension', '레그 익스텐션', 'legs', 'total'],
  ['ex-leg-curl', '레그 컬', 'legs', 'total'],
  ['ex-bulgarian-split', '불가리안 스플릿 스쿼트', 'legs', 'per_side'],
  ['ex-lunge', '덤벨 런지', 'legs', 'per_side'],
  ['ex-hip-thrust', '힙 쓰러스트', 'legs', 'total'],
  ['ex-calf-raise', '카프 레이즈', 'legs', 'total'],

  ['ex-ohp', '오버헤드 프레스', 'shoulders', 'total'],
  ['ex-db-shoulder-press', '덤벨 숄더 프레스', 'shoulders', 'per_side'],
  ['ex-lateral-raise', '사이드 레터럴 레이즈', 'shoulders', 'per_side'],
  ['ex-rear-delt-fly', '리어 델트 플라이', 'shoulders', 'per_side'],
  ['ex-face-pull', '페이스 풀', 'shoulders', 'total'],

  ['ex-barbell-curl', '바벨 컬', 'biceps', 'total'],
  ['ex-db-curl', '덤벨 컬', 'biceps', 'per_side'],
  ['ex-hammer-curl', '해머 컬', 'biceps', 'per_side'],
  ['ex-cable-curl', '케이블 컬', 'biceps', 'total'],
  ['ex-preacher-curl', '프리처 컬', 'biceps', 'total'],

  ['ex-pushdown', '케이블 푸시다운', 'triceps', 'total'],
  ['ex-overhead-ext', '오버헤드 트라이셉스 익스텐션', 'triceps', 'total'],
  ['ex-skullcrusher', '라잉 트라이셉스 익스텐션', 'triceps', 'total'],
  ['ex-close-grip-bench', '클로즈그립 벤치프레스', 'triceps', 'total'],
  ['ex-bench-dips', '벤치 딥스', 'triceps', 'bodyweight'],

  ['ex-crunch', '크런치', 'abs', 'bodyweight'],
  ['ex-hanging-leg-raise', '행잉 레그 레이즈', 'abs', 'bodyweight'],
  ['ex-cable-crunch', '케이블 크런치', 'abs', 'total'],
  ['ex-ab-rollout', '앱 롤아웃', 'abs', 'bodyweight'],
];

export const BUILTIN_EXERCISES: Exercise[] = DEFS.map(([id, name, bodyPart, loadMode]) => ({
  id,
  name,
  bodyPart,
  loadMode,
  isCustom: false,
}));

export function normalizeName(name: string): string {
  return name.replace(/\s+/g, '').toLowerCase();
}

/** 한글 이름 검색: 공백 무시, 부분 일치 */
export function searchExercises(list: Exercise[], query: string, part?: BodyPart | null): Exercise[] {
  const q = normalizeName(query);
  return list
    .filter((e) => (part ? e.bodyPart === part : true))
    .filter((e) => (q ? normalizeName(e.name).includes(q) : true))
    .sort((a, b) => {
      if (q) {
        const as = normalizeName(a.name).startsWith(q) ? 0 : 1;
        const bs = normalizeName(b.name).startsWith(q) ? 0 : 1;
        if (as !== bs) return as - bs;
      }
      return a.name.localeCompare(b.name, 'ko');
    });
}
