import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { newId } from '../db/db';
import type { Repo } from '../db/repo';
import { remainingSeconds, restTimerReducer } from '../domain/restTimer';
import type { WorkoutDetail, WorkoutSet } from '../domain/types';
import { completionBlocker, formatWeight, parseReps, parseWeight } from '../domain/volume';
import { type SaveOp, SaveQueue, type SaveStatus } from './saveQueue';

export interface Draft {
  weight: string;
  reps: string;
}

/** E2E/수동 검증용: globalThis.__SETNOTE_FAIL_SAVES = n 이면 다음 n번 저장을 실패시킨다 */
function maybeInjectFailure() {
  const g = globalThis as { __SETNOTE_FAIL_SAVES?: number };
  if (g.__SETNOTE_FAIL_SAVES && g.__SETNOTE_FAIL_SAVES > 0) {
    g.__SETNOTE_FAIL_SAVES -= 1;
    throw new Error('저장소에 쓰지 못했어요');
  }
}

function draftOf(set: WorkoutSet): Draft {
  return { weight: set.weight === 0 ? '' : formatWeight(set.weight), reps: set.reps === 0 ? '' : String(set.reps) };
}

export function useWorkoutEditor(repo: Repo, workoutId: string, onDataChanged: () => void) {
  const [detail, setDetail] = useState<WorkoutDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedTick, setSavedTick] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [timer, dispatchTimer] = useReducer(restTimerReducer, null);
  const [now, setNow] = useState(() => Date.now());
  const detailRef = useRef<WorkoutDetail | null>(null);
  useEffect(() => {
    detailRef.current = detail;
  }, [detail]);

  const [queue] = useState(
    () =>
      new SaveQueue((status, error) => {
        setSaveStatus(status);
        setSaveError(error);
        if (status === 'idle') setSavedTick((t) => t + 1);
      }),
  );

  // 저장이 끝날 때마다 다른 화면(홈·추세)이 다시 읽도록 알림
  useEffect(() => {
    if (savedTick > 0) onDataChanged();
  }, [savedTick, onDataChanged]);

  /** 타이머 이벤트 + 현재 시각 갱신 (이벤트 핸들러에서만 호출) */
  const timerEvent = useCallback((ev: Parameters<typeof restTimerReducer>[1]) => {
    setNow(Date.now());
    dispatchTimer(ev);
  }, []);

  const enqueue = useCallback(
    (label: string, run: () => Promise<void>) => {
      const op: SaveOp = {
        label,
        run: async () => {
          maybeInjectFailure();
          await run();
        },
      };
      queue.push(op);
    },
    [queue],
  );

  const applyDetail = useCallback((d: WorkoutDetail | null) => {
    if (!d) {
      setLoadError('운동을 찾을 수 없어요');
      return;
    }
    detailRef.current = d;
    setDetail(d);
    setDrafts((prev) => {
      const next: Record<string, Draft> = {};
      for (const e of d.exercises) for (const s of e.sets) next[s.id] = prev[s.id] ?? draftOf(s);
      return next;
    });
  }, []);

  const reload = useCallback(
    () =>
      repo.getWorkout(workoutId).then(applyDetail, (e: unknown) => setLoadError(e instanceof Error ? e.message : String(e))),
    [repo, workoutId, applyDetail],
  );

  useEffect(() => {
    let alive = true;
    repo.getWorkout(workoutId).then(
      (d) => alive && applyDetail(d),
      (e: unknown) => alive && setLoadError(e instanceof Error ? e.message : String(e)),
    );
    return () => {
      alive = false;
    };
  }, [repo, workoutId, applyDetail]);

  // 타이머: 종료 시각 기준으로 남은 시간 계산. 앱 복귀(화면 잠금 해제·앱 전환) 시 즉시 갱신.
  useEffect(() => {
    if (!timer) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') setNow(Date.now());
    });
    return () => {
      clearInterval(id);
      sub.remove();
    };
  }, [timer]);

  const isLive = detail?.status === 'active';

  const patchSet = useCallback((setId: string, patch: Partial<WorkoutSet>) => {
    setDetail((d) =>
      d
        ? {
            ...d,
            exercises: d.exercises.map((e) => ({
              ...e,
              sets: e.sets.map((s) => (s.id === setId ? { ...s, ...patch } : s)),
            })),
          }
        : d,
    );
  }, []);

  const findSet = (setId: string) => {
    for (const e of detailRef.current?.exercises ?? []) {
      const s = e.sets.find((x) => x.id === setId);
      if (s) return { entry: e, set: s };
    }
    return null;
  };

  const fieldErrors = useCallback(
    (setId: string) => {
      const d = drafts[setId];
      if (!d) return { weight: null, reps: null };
      return { weight: parseWeight(d.weight).error, reps: parseReps(d.reps).error };
    },
    [drafts],
  );

  const changeField = useCallback(
    (setId: string, field: keyof Draft, raw: string) => {
      setDrafts((p) => ({ ...p, [setId]: { ...(p[setId] ?? { weight: '', reps: '' }), [field]: raw } }));
      const found = findSet(setId);
      if (!found) return;
      const parsed = field === 'weight' ? parseWeight(raw) : parseReps(raw);
      if (parsed.value === null) return; // 잘못된 값은 저장하지 않고 표시만
      const value = parsed.value;
      if (field === 'weight') {
        if (found.set.weight === value) return;
        patchSet(setId, { weight: value });
        enqueue('중량 저장', () => repo.updateSet(setId, { weight: value }));
      } else {
        if (found.set.reps === value) return;
        // 반복 0이 되면 완료 해제
        const undone = value === 0 && found.set.isDone;
        patchSet(setId, undone ? { reps: value, isDone: false } : { reps: value });
        enqueue('반복 수 저장', () => repo.updateSet(setId, undone ? { reps: value, isDone: false } : { reps: value }));
        if (undone) {
          timerEvent({ type: 'setUncompleted', setId });
          setNotice('반복 수가 0이라 완료를 해제했어요');
        }
      }
    },
    [enqueue, patchSet, repo, timerEvent],
  );

  const toggleDone = useCallback(
    (setId: string) => {
      const found = findSet(setId);
      if (!found) return;
      const { set } = found;
      if (!set.isDone) {
        const d = drafts[setId] ?? draftOf(set);
        const w = parseWeight(d.weight);
        const r = parseReps(d.reps);
        const blocker = completionBlocker(w.value, r.value);
        if (blocker) {
          setNotice(blocker);
          return;
        }
        patchSet(setId, { isDone: true, weight: w.value!, reps: r.value! });
        enqueue('완료 저장', () => repo.updateSet(setId, { isDone: true, weight: w.value!, reps: r.value! }));
        timerEvent({
          type: 'setCompleted',
          setId,
          isWarmup: set.isWarmup,
          isLiveWorkout: detailRef.current?.status === 'active',
          now: Date.now(),
        });
      } else {
        patchSet(setId, { isDone: false });
        enqueue('완료 취소 저장', () => repo.updateSet(setId, { isDone: false }));
        timerEvent({ type: 'setUncompleted', setId });
      }
    },
    [drafts, enqueue, patchSet, repo, timerEvent],
  );

  const toggleWarmup = useCallback(
    (setId: string) => {
      const found = findSet(setId);
      if (!found) return;
      const v = !found.set.isWarmup;
      patchSet(setId, { isWarmup: v });
      enqueue('워밍업 저장', () => repo.updateSet(setId, { isWarmup: v }));
    },
    [enqueue, patchSet, repo],
  );

  const deleteSet = useCallback(
    (setId: string) => {
      setDetail((d) =>
        d ? { ...d, exercises: d.exercises.map((e) => ({ ...e, sets: e.sets.filter((s) => s.id !== setId) })) } : d,
      );
      enqueue('세트 삭제', () => repo.deleteSet(setId));
      timerEvent({ type: 'setDeleted', setId });
    },
    [enqueue, repo, timerEvent],
  );

  /** 바로 앞 세트의 중량·반복 복사 */
  const addSet = useCallback(
    (entryId: string) => {
      const entry = detailRef.current?.exercises.find((e) => e.id === entryId);
      if (!entry) return;
      const last = entry.sets[entry.sets.length - 1];
      const lastDraft = last ? drafts[last.id] : undefined;
      const w = lastDraft ? parseWeight(lastDraft.weight).value : null;
      const r = lastDraft ? parseReps(lastDraft.reps).value : null;
      const set: WorkoutSet = {
        id: newId('set'),
        workoutExerciseId: entryId,
        position: last ? last.position + 1 : 0,
        weight: w ?? last?.weight ?? 0,
        reps: r ?? last?.reps ?? 0,
        isWarmup: false,
        isDone: false,
      };
      setDetail((d) =>
        d ? { ...d, exercises: d.exercises.map((e) => (e.id === entryId ? { ...e, sets: [...e.sets, set] } : e)) } : d,
      );
      setDrafts((p) => ({ ...p, [set.id]: draftOf(set) }));
      enqueue('세트 추가', () => repo.insertSet(set));
    },
    [drafts, enqueue, repo],
  );

  const addExercise = useCallback(
    async (exerciseId: string) => {
      try {
        await queue.flush();
        maybeInjectFailure();
        await repo.addEntry(workoutId, exerciseId);
        await reload();
        onDataChanged();
      } catch (e) {
        setNotice(`종목을 추가하지 못했어요: ${e instanceof Error ? e.message : String(e)}`);
      }
    },
    [queue, repo, reload, workoutId, onDataChanged],
  );

  const removeExercise = useCallback(
    (entryId: string) => {
      const entry = detailRef.current?.exercises.find((e) => e.id === entryId);
      if (!entry) return;
      setDetail((d) => (d ? { ...d, exercises: d.exercises.filter((e) => e.id !== entryId) } : d));
      for (const s of entry.sets) timerEvent({ type: 'setDeleted', setId: s.id });
      enqueue('종목 삭제', () => repo.removeEntry(entryId));
    },
    [enqueue, repo, timerEvent],
  );

  const changeDate = useCallback(
    (date: string) => {
      setDetail((d) => (d ? { ...d, date } : d));
      enqueue('날짜 저장', () => repo.updateWorkoutDate(workoutId, date));
    },
    [enqueue, repo, workoutId],
  );

  const finish = useCallback(async () => {
    await queue.flush();
    maybeInjectFailure();
    await repo.finishWorkout(workoutId);
    timerEvent({ type: 'workoutFinished' });
    onDataChanged();
  }, [queue, repo, workoutId, onDataChanged, timerEvent]);

  const remove = useCallback(async () => {
    await queue.flush().catch(() => undefined);
    await repo.deleteWorkout(workoutId);
    timerEvent({ type: 'workoutFinished' });
    onDataChanged();
  }, [queue, repo, workoutId, onDataChanged, timerEvent]);

  const timerView = timer
    ? { remaining: remainingSeconds(timer, now), setId: timer.setId, done: remainingSeconds(timer, now) === 0 }
    : null;

  return {
    detail,
    loadError,
    drafts,
    fieldErrors,
    saveStatus,
    saveError,
    retrySave: () => queue.retry(),
    notice,
    clearNotice: () => setNotice(null),
    isLive,
    timer: timerView,
    extendTimer: () => timerEvent({ type: 'extend', now: Date.now() }),
    dismissTimer: () => timerEvent({ type: 'dismiss' }),
    changeField,
    toggleDone,
    toggleWarmup,
    deleteSet,
    addSet,
    addExercise,
    removeExercise,
    changeDate,
    finish,
    remove,
  };
}
