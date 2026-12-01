import { BODY_PART_LABEL, parseBodyPart, parseLoadMode } from './bodyParts';
import { normalizeName } from './catalog';
import { isValidDate } from './dates';
import type { Exercise, WorkoutStatus } from './types';
import { MAX_REPS, MAX_WEIGHT } from './volume';

/**
 * CSV 형식
 *
 * 현재 형식(v2) — 내보내기는 항상 이 형식:
 *   workout_id,date,status,started_at,ended_at,is_sample,exercise_id,exercise_name,body_part,
 *   load_mode,is_custom,entry_id,entry_order,set_id,set_order,weight_kg,reps,is_warmup,is_done
 *   - 한 행 = 한 세트. 세트가 없는 종목은 set_id가 빈 행, 종목이 없는 운동은 exercise_id가 빈 행.
 *   - 불리언은 1/0 (true/false도 허용).
 *
 * 구형 형식(v1, 한국어 헤더):
 *   날짜,운동ID,종목,부위,세트,중량(kg),반복,워밍업,완료
 *   - 모두 종료된 실제 운동으로 가져온다.
 *   - 종목은 이름으로 기본/사용자 종목과 매칭하고, 없으면 사용자 종목(총중량)으로 만든다.
 *   - ID는 운동ID·종목·세트 번호로 결정적으로 만들어 다시 가져와도 같은 행을 갱신한다.
 */

export const CURRENT_HEADER = [
  'workout_id',
  'date',
  'status',
  'started_at',
  'ended_at',
  'is_sample',
  'exercise_id',
  'exercise_name',
  'body_part',
  'load_mode',
  'is_custom',
  'entry_id',
  'entry_order',
  'set_id',
  'set_order',
  'weight_kg',
  'reps',
  'is_warmup',
  'is_done',
] as const;

export const LEGACY_HEADER = ['날짜', '운동ID', '종목', '부위', '세트', '중량(kg)', '반복', '워밍업', '완료'] as const;

export type CsvFormat = 'current' | 'legacy';

// ---------- 저수준 CSV ----------

export function parseCsv(text: string): string[][] {
  let s = text;
  if (s.charCodeAt(0) === 0xfeff) s = s.slice(1);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (inQuotes) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      field += c;
      i++;
      continue;
    }
    if (c === '"') {
      if (field.length > 0) throw new CsvSyntaxError(rows.length + 1, '따옴표 위치가 잘못되었어요');
      inQuotes = true;
      i++;
    } else if (c === ',') {
      row.push(field);
      field = '';
      i++;
    } else if (c === '\r' || c === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      if (c === '\r' && s[i + 1] === '\n') i++;
      i++;
    } else {
      field += c;
      i++;
    }
  }
  if (inQuotes) throw new CsvSyntaxError(rows.length + 1, '닫히지 않은 따옴표가 있어요');
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  // 완전히 빈 줄 제거
  return rows.filter((r) => !(r.length === 1 && r[0].trim() === ''));
}

export class CsvSyntaxError extends Error {
  constructor(
    public line: number,
    message: string,
  ) {
    super(message);
  }
}

function escapeField(v: string): string {
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export function toCsv(rows: (string | number)[][]): string {
  return rows.map((r) => r.map((v) => escapeField(String(v))).join(',')).join('\r\n') + '\r\n';
}

// ---------- 가져오기 계획 ----------

export type ImportExercise = Exercise;

export interface ImportWorkout {
  id: string;
  date: string;
  status: WorkoutStatus;
  startedAt: string;
  endedAt: string | null;
  isSample: boolean;
}

export interface ImportEntry {
  id: string;
  workoutId: string;
  exerciseId: string;
  position: number;
}

export interface ImportSet {
  id: string;
  entryId: string;
  position: number;
  weight: number;
  reps: number;
  isWarmup: boolean;
  isDone: boolean;
}

export interface ImportPlan {
  format: CsvFormat;
  exercises: ImportExercise[];
  workouts: ImportWorkout[];
  entries: ImportEntry[];
  sets: ImportSet[];
}

export interface ImportIssue {
  line: number;
  message: string;
}

export type ValidationResult = { ok: true; plan: ImportPlan } | { ok: false; errors: ImportIssue[] };

export function detectFormat(header: string[]): CsvFormat | null {
  const h = header.map((x) => x.trim());
  const same = (expected: readonly string[]) =>
    h.length === expected.length && expected.every((e, i) => e === h[i]);
  if (same(CURRENT_HEADER)) return 'current';
  if (same(LEGACY_HEADER)) return 'legacy';
  return null;
}

function parseBool(v: string): boolean | null {
  const s = v.trim().toLowerCase();
  if (['1', 'true', 'y', 'yes', 'o', '예'].includes(s)) return true;
  if (['0', 'false', 'n', 'no', 'x', '아니오', ''].includes(s)) return false;
  return null;
}

function parseNum(v: string): number | null {
  const s = v.trim();
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}

function parseInt0(v: string): number | null {
  const s = v.trim();
  if (!/^-?\d+$/.test(s)) return null;
  return Number(s);
}

const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/;

const MAX_ERRORS = 50;

/**
 * 파일 전체를 검증해 가져오기 계획을 만든다. 오류가 하나라도 있으면 계획은 없다.
 * @param known 이미 있는 종목(기본+사용자). 구형 형식 이름 매칭에 쓴다.
 */
export function validateCsv(text: string, known: Exercise[]): ValidationResult {
  let rows: string[][];
  try {
    rows = parseCsv(text);
  } catch (e) {
    if (e instanceof CsvSyntaxError) return { ok: false, errors: [{ line: e.line, message: e.message }] };
    throw e;
  }
  if (rows.length === 0) return { ok: false, errors: [{ line: 1, message: '빈 파일이에요' }] };
  const format = detectFormat(rows[0]);
  if (!format) {
    return {
      ok: false,
      errors: [{ line: 1, message: 'SetNote CSV 헤더가 아니에요. 내보낸 파일을 그대로 선택하세요.' }],
    };
  }
  if (rows.length === 1) return { ok: false, errors: [{ line: 2, message: '기록 행이 없어요' }] };
  return format === 'current' ? validateCurrent(rows) : validateLegacy(rows, known);
}

function validateCurrent(rows: string[][]): ValidationResult {
  const errors: ImportIssue[] = [];
  const err = (line: number, message: string) => {
    if (errors.length < MAX_ERRORS) errors.push({ line, message });
  };
  const workouts = new Map<string, ImportWorkout & { line: number }>();
  const exercises = new Map<string, ImportExercise & { line: number }>();
  const entries = new Map<string, ImportEntry & { line: number }>();
  const sets = new Map<string, ImportSet>();
  const ncol = CURRENT_HEADER.length;

  for (let i = 1; i < rows.length; i++) {
    const line = i + 1;
    const r = rows[i];
    if (r.length !== ncol) {
      err(line, `열 개수가 ${ncol}개가 아니에요 (${r.length}개)`);
      continue;
    }
    const [
      workoutId,
      date,
      status,
      startedAt,
      endedAt,
      isSampleRaw,
      exerciseId,
      exerciseName,
      bodyPartRaw,
      loadModeRaw,
      isCustomRaw,
      entryId,
      entryOrderRaw,
      setId,
      setOrderRaw,
      weightRaw,
      repsRaw,
      warmRaw,
      doneRaw,
    ] = r.map((x) => x.trim());

    // 운동
    if (!workoutId) err(line, 'workout_id가 비어 있어요');
    if (!isValidDate(date)) err(line, `날짜 형식이 잘못되었어요: "${date}" (YYYY-MM-DD)`);
    if (status !== 'active' && status !== 'finished') err(line, `status는 active 또는 finished여야 해요: "${status}"`);
    if (!ISO_RE.test(startedAt)) err(line, `started_at 형식이 잘못되었어요: "${startedAt}"`);
    if (endedAt && !ISO_RE.test(endedAt)) err(line, `ended_at 형식이 잘못되었어요: "${endedAt}"`);
    if (status === 'finished' && !endedAt) err(line, '종료된 운동에는 ended_at이 필요해요');
    const isSample = parseBool(isSampleRaw);
    if (isSample === null) err(line, `is_sample 값이 잘못되었어요: "${isSampleRaw}"`);
    if (workoutId) {
      const w: ImportWorkout & { line: number } = {
        id: workoutId,
        date,
        status: status as WorkoutStatus,
        startedAt,
        endedAt: endedAt || null,
        isSample: !!isSample,
        line,
      };
      const prev = workouts.get(workoutId);
      if (prev) {
        if (
          prev.date !== w.date ||
          prev.status !== w.status ||
          prev.startedAt !== w.startedAt ||
          prev.endedAt !== w.endedAt ||
          prev.isSample !== w.isSample
        ) {
          err(line, `운동 ${workoutId}의 날짜/상태 정보가 ${prev.line}행과 달라요`);
        }
      } else workouts.set(workoutId, w);
    }

    if (!exerciseId) {
      if (entryId || setId) err(line, 'exercise_id 없이 entry_id/set_id가 있어요');
      continue;
    }

    // 종목
    const bodyPart = parseBodyPart(bodyPartRaw);
    const loadMode = parseLoadMode(loadModeRaw);
    const isCustom = parseBool(isCustomRaw);
    if (!exerciseName) err(line, '종목 이름이 비어 있어요');
    if (!bodyPart) err(line, `부위 값이 잘못되었어요: "${bodyPartRaw}"`);
    if (!loadMode) err(line, `load_mode 값이 잘못되었어요: "${loadModeRaw}"`);
    if (isCustom === null) err(line, `is_custom 값이 잘못되었어요: "${isCustomRaw}"`);
    if (bodyPart && loadMode && exerciseName && isCustom !== null) {
      const prevEx = exercises.get(exerciseId);
      if (prevEx) {
        if (prevEx.name !== exerciseName || prevEx.bodyPart !== bodyPart || prevEx.loadMode !== loadMode) {
          err(line, `종목 ${exerciseId}의 정보가 ${prevEx.line}행과 달라요`);
        }
      } else {
        exercises.set(exerciseId, { id: exerciseId, name: exerciseName, bodyPart, loadMode, isCustom, line });
      }
    }

    // 운동 안의 종목 순서
    const entryOrder = parseInt0(entryOrderRaw);
    if (!entryId) err(line, 'entry_id가 비어 있어요');
    if (entryOrder === null || entryOrder < 0) err(line, `entry_order 값이 잘못되었어요: "${entryOrderRaw}"`);
    if (entryId && entryOrder !== null) {
      const prevEn = entries.get(entryId);
      if (prevEn) {
        if (prevEn.workoutId !== workoutId || prevEn.exerciseId !== exerciseId || prevEn.position !== entryOrder) {
          err(line, `entry ${entryId}의 운동/종목 정보가 ${prevEn.line}행과 달라요`);
        }
      } else entries.set(entryId, { id: entryId, workoutId, exerciseId, position: entryOrder, line });
    }

    if (!setId) continue;

    // 세트
    const setOrder = parseInt0(setOrderRaw);
    const weight = parseNum(weightRaw);
    const reps = parseInt0(repsRaw);
    const isWarmup = parseBool(warmRaw);
    const isDone = parseBool(doneRaw);
    if (setOrder === null || setOrder < 0) err(line, `set_order 값이 잘못되었어요: "${setOrderRaw}"`);
    if (weight === null) err(line, `중량이 숫자가 아니에요: "${weightRaw}"`);
    else if (weight < 0) err(line, `음수 중량은 가져올 수 없어요: ${weight}`);
    else if (weight > MAX_WEIGHT) err(line, `중량이 너무 커요: ${weight}`);
    if (reps === null) err(line, `반복 수가 정수가 아니에요: "${repsRaw}"`);
    else if (reps < 0 || reps > MAX_REPS) err(line, `반복 수 범위를 벗어났어요: ${reps}`);
    if (isWarmup === null) err(line, `is_warmup 값이 잘못되었어요: "${warmRaw}"`);
    if (isDone === null) err(line, `is_done 값이 잘못되었어요: "${doneRaw}"`);
    if (isDone && reps === 0) err(line, '반복 수 0인 세트는 완료로 가져올 수 없어요');
    if (sets.has(setId)) err(line, `set_id가 중복되었어요: ${setId}`);
    else if (setOrder !== null && weight !== null && reps !== null && isWarmup !== null && isDone !== null) {
      sets.set(setId, { id: setId, entryId, position: setOrder, weight, reps, isWarmup, isDone });
    }
  }

  const active = [...workouts.values()].filter((w) => w.status === 'active');
  if (active.length > 1) err(active[1].line, '진행 중 운동은 하나만 있을 수 있어요');

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    plan: {
      format: 'current',
      workouts: [...workouts.values()].map(({ line: _l, ...w }) => w),
      exercises: [...exercises.values()].map(({ line: _l, ...e }) => e),
      entries: [...entries.values()].map(({ line: _l, ...e }) => e),
      sets: [...sets.values()],
    },
  };
}

function slug(s: string): string {
  // 이름 기반 결정적 ID (한글 그대로 쓰면 SQLite에서 문제는 없지만 짧게 해시)
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

function validateLegacy(rows: string[][], known: Exercise[]): ValidationResult {
  const errors: ImportIssue[] = [];
  const err = (line: number, message: string) => {
    if (errors.length < MAX_ERRORS) errors.push({ line, message });
  };
  const byName = new Map(known.map((e) => [normalizeName(e.name), e]));
  const workouts = new Map<string, ImportWorkout & { line: number }>();
  const exercises = new Map<string, ImportExercise>();
  const entries = new Map<string, ImportEntry>();
  const sets = new Map<string, ImportSet>();
  const entryCount = new Map<string, number>();
  const ncol = LEGACY_HEADER.length;

  for (let i = 1; i < rows.length; i++) {
    const line = i + 1;
    const r = rows[i];
    if (r.length !== ncol) {
      err(line, `열 개수가 ${ncol}개가 아니에요 (${r.length}개)`);
      continue;
    }
    const [date, wid, name, partRaw, setNoRaw, weightRaw, repsRaw, warmRaw, doneRaw] = r.map((x) => x.trim());
    if (!isValidDate(date)) err(line, `날짜 형식이 잘못되었어요: "${date}" (YYYY-MM-DD)`);
    if (!wid) err(line, '운동ID가 비어 있어요');
    if (!name) err(line, '종목 이름이 비어 있어요');
    const part = parseBodyPart(partRaw);
    if (!part) err(line, `부위 값이 잘못되었어요: "${partRaw}" (${Object.values(BODY_PART_LABEL).join('/')})`);
    const setNo = parseInt0(setNoRaw);
    if (setNo === null || setNo < 1) err(line, `세트 번호가 잘못되었어요: "${setNoRaw}"`);
    const weight = parseNum(weightRaw);
    if (weight === null) err(line, `중량이 숫자가 아니에요: "${weightRaw}"`);
    else if (weight < 0) err(line, `음수 중량은 가져올 수 없어요: ${weight}`);
    else if (weight > MAX_WEIGHT) err(line, `중량이 너무 커요: ${weight}`);
    const reps = parseInt0(repsRaw);
    if (reps === null) err(line, `반복 수가 정수가 아니에요: "${repsRaw}"`);
    else if (reps < 0 || reps > MAX_REPS) err(line, `반복 수 범위를 벗어났어요: ${reps}`);
    const warm = parseBool(warmRaw);
    const done = parseBool(doneRaw);
    if (warm === null) err(line, `워밍업 값이 잘못되었어요: "${warmRaw}"`);
    if (done === null) err(line, `완료 값이 잘못되었어요: "${doneRaw}"`);
    if (done && reps === 0) err(line, '반복 수 0인 세트는 완료로 가져올 수 없어요');

    if (!wid || !isValidDate(date) || !name || !part || setNo === null || weight === null || reps === null) continue;
    if (warm === null || done === null) continue;

    const workoutId = `legacy-${wid}`;
    const prev = workouts.get(workoutId);
    if (prev && prev.date !== date) err(line, `운동ID ${wid}의 날짜가 ${prev.line}행과 달라요`);
    if (!prev) {
      workouts.set(workoutId, {
        id: workoutId,
        date,
        status: 'finished',
        startedAt: `${date}T00:00:00`,
        endedAt: `${date}T00:00:00`,
        isSample: false,
        line,
      });
    }

    let ex = byName.get(normalizeName(name)) ?? exercises.get(`custom-legacy-${slug(normalizeName(name))}`);
    if (!ex) {
      ex = { id: `custom-legacy-${slug(normalizeName(name))}`, name, bodyPart: part, loadMode: 'total', isCustom: true };
    }
    if (ex.isCustom) exercises.set(ex.id, ex);

    const entryId = `${workoutId}-${ex.id}`;
    if (!entries.has(entryId)) {
      const pos = entryCount.get(workoutId) ?? 0;
      entryCount.set(workoutId, pos + 1);
      entries.set(entryId, { id: entryId, workoutId, exerciseId: ex.id, position: pos });
    }
    const setId = `${entryId}-${setNo}`;
    if (sets.has(setId)) {
      err(line, `같은 운동·종목에 세트 ${setNo}번이 중복되었어요`);
      continue;
    }
    sets.set(setId, { id: setId, entryId, position: setNo - 1, weight, reps, isWarmup: warm, isDone: done });
  }

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    plan: {
      format: 'legacy',
      workouts: [...workouts.values()].map(({ line: _l, ...w }) => w),
      exercises: [...exercises.values()],
      entries: [...entries.values()],
      sets: [...sets.values()],
    },
  };
}

// ---------- 내보내기 ----------

export interface ExportRow {
  workoutId: string;
  date: string;
  status: WorkoutStatus;
  startedAt: string;
  endedAt: string | null;
  isSample: boolean;
  exerciseId: string | null;
  exerciseName: string | null;
  bodyPart: string | null;
  loadMode: string | null;
  isCustom: boolean | null;
  entryId: string | null;
  entryOrder: number | null;
  setId: string | null;
  setOrder: number | null;
  weight: number | null;
  reps: number | null;
  isWarmup: boolean | null;
  isDone: boolean | null;
}

const b = (v: boolean | null) => (v === null ? '' : v ? '1' : '0');
const n = (v: number | null) => (v === null ? '' : String(v));

export function buildCurrentCsv(rows: ExportRow[], withBom = true): string {
  const body = toCsv([
    [...CURRENT_HEADER],
    ...rows.map((r) => [
      r.workoutId,
      r.date,
      r.status,
      r.startedAt,
      r.endedAt ?? '',
      b(r.isSample),
      r.exerciseId ?? '',
      r.exerciseName ?? '',
      r.bodyPart ?? '',
      r.loadMode ?? '',
      b(r.isCustom),
      r.entryId ?? '',
      n(r.entryOrder),
      r.setId ?? '',
      n(r.setOrder),
      n(r.weight),
      n(r.reps),
      b(r.isWarmup),
      b(r.isDone),
    ]),
  ]);
  return withBom ? `﻿${body}` : body;
}
