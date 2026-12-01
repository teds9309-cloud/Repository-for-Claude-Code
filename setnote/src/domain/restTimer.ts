/**
 * 세트 완료 연동 휴식 타이머.
 * 종료 시각(endsAt) 기준으로 남은 시간을 계산하므로 화면 잠금/앱 전환 후에도
 * 실제 경과 시간이 반영된다.
 */

export const REST_SECONDS = 60;
export const EXTEND_SECONDS = 30;

export interface RestTimerState {
  /** 타이머를 시작한 세트 */
  setId: string;
  /** epoch ms */
  endsAt: number;
}

export type RestTimerEvent =
  | { type: 'setCompleted'; setId: string; isWarmup: boolean; isLiveWorkout: boolean; now: number }
  | { type: 'setUncompleted'; setId: string }
  | { type: 'setDeleted'; setId: string }
  | { type: 'extend'; now: number }
  | { type: 'dismiss' }
  | { type: 'workoutFinished' };

export function restTimerReducer(state: RestTimerState | null, ev: RestTimerEvent): RestTimerState | null {
  switch (ev.type) {
    case 'setCompleted':
      // 워밍업이나 과거 기록 편집에서는 시작하지 않는다
      if (ev.isWarmup || !ev.isLiveWorkout) return state;
      return { setId: ev.setId, endsAt: ev.now + REST_SECONDS * 1000 };
    case 'setUncompleted':
    case 'setDeleted':
      return state && state.setId === ev.setId ? null : state;
    case 'extend':
      if (!state) return state;
      // 이미 끝났으면 지금부터 30초
      return { ...state, endsAt: Math.max(state.endsAt, ev.now) + EXTEND_SECONDS * 1000 };
    case 'dismiss':
    case 'workoutFinished':
      return null;
    default:
      return state;
  }
}

export function remainingSeconds(state: RestTimerState, now: number): number {
  return Math.max(0, Math.ceil((state.endsAt - now) / 1000));
}

export function formatClock(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}
