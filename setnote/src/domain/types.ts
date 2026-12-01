export type BodyPart = 'chest' | 'back' | 'legs' | 'shoulders' | 'biceps' | 'triceps' | 'abs';

/**
 * total: 총중량 입력 → 중량 × 반복
 * per_side: 양손 덤벨/한쪽씩 → 한쪽 입력값 × 반복 × 2
 * bodyweight: 맨몸 → 추가 중량 × 반복
 */
export type LoadMode = 'total' | 'per_side' | 'bodyweight';

export type WorkoutStatus = 'active' | 'finished';

export interface Exercise {
  id: string;
  name: string;
  bodyPart: BodyPart;
  loadMode: LoadMode;
  isCustom: boolean;
}

export interface WorkoutSet {
  id: string;
  workoutExerciseId: string;
  position: number;
  weight: number;
  reps: number;
  isWarmup: boolean;
  isDone: boolean;
}

export interface WorkoutExercise {
  id: string;
  workoutId: string;
  exerciseId: string;
  position: number;
  exercise: Exercise;
  sets: WorkoutSet[];
}

export interface Workout {
  id: string;
  /** 사용자 현지 날짜 YYYY-MM-DD */
  date: string;
  status: WorkoutStatus;
  startedAt: string;
  endedAt: string | null;
  isSample: boolean;
}

export interface WorkoutDetail extends Workout {
  exercises: WorkoutExercise[];
}

/** 집계 대상(종료·실제 운동·완료·본세트)의 한 세트 */
export interface StatRow {
  date: string;
  exerciseId: string;
  bodyPart: BodyPart;
  loadMode: LoadMode;
  weight: number;
  reps: number;
}
