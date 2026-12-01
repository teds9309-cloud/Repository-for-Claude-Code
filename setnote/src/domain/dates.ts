/**
 * 날짜는 모두 사용자 현지 날짜 문자열(YYYY-MM-DD)로 다룬다.
 * 계산은 UTC 자정 기준 정수 일수로 해서 서머타임·시간대 영향이 없게 한다.
 */

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/** 기기 현지 시간 기준 오늘 날짜 */
export function localDateString(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function isValidDate(s: string): boolean {
  const m = DATE_RE.exec(s);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (y < 1900 || y > 2999 || mo < 1 || mo > 12 || d < 1) return false;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

function toDayNumber(s: string): number {
  const m = DATE_RE.exec(s);
  if (!m) throw new Error(`잘못된 날짜: ${s}`);
  return Math.round(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000);
}

function fromDayNumber(n: number): string {
  const d = new Date(n * 86400000);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

export function addDays(s: string, days: number): string {
  return fromDayNumber(toDayNumber(s) + days);
}

export function diffDays(a: string, b: string): number {
  return toDayNumber(a) - toDayNumber(b);
}

/** 0=월 … 6=일 */
export function weekdayMon0(s: string): number {
  const dow = new Date(toDayNumber(s) * 86400000).getUTCDay(); // 0=일
  return (dow + 6) % 7;
}

export function startOfWeek(s: string): string {
  return addDays(s, -weekdayMon0(s));
}

export function startOfMonth(s: string): string {
  return `${s.slice(0, 7)}-01`;
}

export function addMonths(s: string, months: number): string {
  const y = Number(s.slice(0, 4));
  const m = Number(s.slice(5, 7)) - 1 + months;
  const ny = y + Math.floor(m / 12);
  const nm = ((m % 12) + 12) % 12;
  return `${ny}-${pad2(nm + 1)}-01`;
}

const WEEKDAY_KO = ['월', '화', '수', '목', '금', '토', '일'];

export function formatKoreanDate(s: string): string {
  if (!isValidDate(s)) return s;
  return `${Number(s.slice(5, 7))}월 ${Number(s.slice(8, 10))}일 (${WEEKDAY_KO[weekdayMon0(s)]})`;
}

export function formatShortDate(s: string): string {
  return `${Number(s.slice(5, 7))}/${Number(s.slice(8, 10))}`;
}

export function relativeDayLabel(s: string, today: string): string {
  const d = diffDays(today, s);
  if (d === 0) return '오늘';
  if (d === 1) return '어제';
  if (d > 1 && d < 7) return `${d}일 전`;
  return formatShortDate(s);
}
