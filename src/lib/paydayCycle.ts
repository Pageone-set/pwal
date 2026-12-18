/**
 * Smart Payday Cycle — pure functions, no React / SQLite / native imports (unit-testable).
 *
 * Rules (CLAUDE.md → "Payday cycle"):
 * - A cycle starts on `paydayDay` (default 28) and runs to the day before the next start.
 * - If the day does not exist in a month (e.g. 30 in February) the last day is used.
 * - Auto-shift weekend: a start on Saturday moves to Friday (−1), Sunday to Friday (−2).
 * - Manual override: when salary arrives early, the "Gaji sudah masuk!" banner starts the
 *   cycle today. An override replaces the computed start it is closest to (within
 *   OVERRIDE_MATCH_DAYS), so the previous cycle simply ends the day before.
 *
 * All instants are epoch ms (UTC). Calendar math is done in Asia/Jakarta (UTC+7, no DST),
 * so a fixed offset is exact.
 */

export const JAKARTA_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** How far an override may sit from a computed start and still replace it. */
export const OVERRIDE_MATCH_DAYS = 10;

/** The banner is offered for salary that lands between these days (inclusive). */
export const SALARY_BANNER_DAYS = { from: 24, to: 28 } as const;

export interface PaydayOptions {
  /** 1..31. */
  paydayDay: number;
  autoShiftWeekend: boolean;
  /** `start_date` of rows in `payday_cycles` with is_manual_override = 1. */
  overrideStarts?: readonly number[];
}

export interface PaydayCycle {
  /** 00:00 Asia/Jakarta of the first day (inclusive). */
  start: number;
  /** 00:00 Asia/Jakarta of the next cycle's first day (exclusive). */
  end: number;
  /** True when `start` came from a manual override. */
  isManualOverride: boolean;
}

export interface JakartaDate {
  year: number;
  /** 0..11 */
  month: number;
  /** 1..31 */
  day: number;
  /** 0 = Sunday … 6 = Saturday */
  weekday: number;
}

export function toJakartaDate(ms: number): JakartaDate {
  const d = new Date(ms + JAKARTA_OFFSET_MS);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth(),
    day: d.getUTCDate(),
    weekday: d.getUTCDay(),
  };
}

/** 00:00 Asia/Jakarta of the given calendar day, as epoch ms. Month may overflow (Date.UTC normalises). */
export function jakartaMidnight(year: number, month: number, day: number): number {
  return Date.UTC(year, month, day) - JAKARTA_OFFSET_MS;
}

export function startOfJakartaDay(ms: number): number {
  const { year, month, day } = toJakartaDate(ms);
  return jakartaMidnight(year, month, day);
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
}

function clampDay(day: number): number {
  if (!Number.isFinite(day)) return 28;
  return Math.min(31, Math.max(1, Math.trunc(day)));
}

/** The computed (non-override) cycle start for the cycle that begins in `year`/`month`. */
export function computedCycleStart(year: number, month: number, opts: PaydayOptions): number {
  const norm = new Date(Date.UTC(year, month, 1));
  const y = norm.getUTCFullYear();
  const m = norm.getUTCMonth();
  const day = Math.min(clampDay(opts.paydayDay), daysInMonth(y, m));
  let start = jakartaMidnight(y, m, day);
  if (opts.autoShiftWeekend) {
    const weekday = toJakartaDate(start).weekday;
    if (weekday === 6) start -= DAY_MS;
    else if (weekday === 0) start -= 2 * DAY_MS;
  }
  return start;
}

/** Cycle start for `year`/`month`, replaced by the nearest manual override if one is close enough. */
function boundary(
  year: number,
  month: number,
  opts: PaydayOptions,
): { start: number; manual: boolean } {
  const computed = computedCycleStart(year, month, opts);
  let best: number | null = null;
  for (const o of opts.overrideStarts ?? []) {
    const distance = Math.abs(o - computed);
    if (
      distance <= OVERRIDE_MATCH_DAYS * DAY_MS &&
      (best === null || distance < Math.abs(best - computed))
    ) {
      best = o;
    }
  }
  return best === null
    ? { start: computed, manual: false }
    : { start: startOfJakartaDay(best), manual: true };
}

/** The cycle containing instant `ms`. */
export function getCycleForDate(ms: number, opts: PaydayOptions): PaydayCycle {
  const { year, month } = toJakartaDate(ms);
  // The containing cycle starts this month, last month, or (with an early override) next month.
  for (const offset of [1, 0, -1, -2]) {
    const current = boundary(year, month + offset, opts);
    if (current.start <= ms) {
      const next = boundary(year, month + offset + 1, opts);
      return { start: current.start, end: next.start, isManualOverride: current.manual };
    }
  }
  // Unreachable for sane inputs; fall back to the plain month cycle.
  const start = computedCycleStart(year, month - 1, opts);
  return { start, end: computedCycleStart(year, month, opts), isManualOverride: false };
}

/** The cycle right before `cycle` (for "vs bulan lalu" comparisons). */
export function previousCycle(cycle: PaydayCycle, opts: PaydayOptions): PaydayCycle {
  return getCycleForDate(cycle.start - 1, opts);
}

const MONTHS_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;

/** "28 Des – 27 Jan" (last day inclusive). */
export function formatCycleLabel(cycle: PaydayCycle): string {
  const a = toJakartaDate(cycle.start);
  const b = toJakartaDate(cycle.end - 1);
  return `${a.day} ${MONTHS_ID[a.month]} – ${b.day} ${MONTHS_ID[b.month]}`;
}

export interface SalaryCandidate {
  type: string;
  category_id: string | null;
  transaction_date: number;
}

/**
 * Should the dashboard offer "Gaji sudah masuk! Mulai siklus bulan baru hari ini?"
 * True for an INCOME in the salary category dated on days 24–28 (Jakarta) that falls
 * before the next computed cycle start, i.e. salary arrived before the cycle rolled over.
 */
export function shouldOfferNewCycle(
  tx: SalaryCandidate,
  salaryCategoryId: string,
  opts: PaydayOptions,
): boolean {
  if (tx.type !== 'INCOME' || tx.category_id !== salaryCategoryId) return false;
  const { day } = toJakartaDate(tx.transaction_date);
  if (day < SALARY_BANNER_DAYS.from || day > SALARY_BANNER_DAYS.to) return false;
  // If the containing cycle began only days ago, the new cycle has already started.
  const cycle = getCycleForDate(tx.transaction_date, opts);
  return tx.transaction_date - cycle.start >= OVERRIDE_MATCH_DAYS * DAY_MS;
}
