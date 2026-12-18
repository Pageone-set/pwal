/**
 * Phase 5–6 planning maths. Pure (no DB, no clock): every "now" is a parameter.
 * Money is integer rupiah; calendar maths in Asia/Jakarta (fixed UTC+7).
 */
import { reverseEffects, type BalanceTx } from './balance';
import { daysInMonth, jakartaMidnight, startOfJakartaDay, toJakartaDate } from './paydayCycle';

const DAY = 86_400_000;
/** Average Gregorian month, for "months to go" estimates. */
const MONTH = 30.436875 * DAY;

// ─── Budgets ────────────────────────────────────────────────────────────────

export type BudgetLevel = 'ok' | 'warn' | 'over';
export const BUDGET_WARN = 0.8;

export function budgetStatus(spent: number, limit: number): { ratio: number; level: BudgetLevel } {
  const ratio = limit > 0 ? spent / limit : spent > 0 ? 1 : 0;
  return { ratio, level: ratio >= 1 ? 'over' : ratio >= BUDGET_WARN ? 'warn' : 'ok' };
}

/** Alert thresholds (80, 100) the spending has reached; each fires once per cycle. */
export function reachedAlertLevels(spent: number, limit: number): (80 | 100)[] {
  const { ratio } = budgetStatus(spent, limit);
  const out: (80 | 100)[] = [];
  if (ratio >= BUDGET_WARN) out.push(80);
  if (ratio >= 1) out.push(100);
  return out;
}

// ─── Goals & emergency fund ─────────────────────────────────────────────────

export const EMERGENCY_MONTH_OPTIONS = [3, 6, 12] as const;

/**
 * Emergency fund target = average expense of the last (up to) 3 completed cycles × months.
 * Cycles with zero expense (app not used yet) are skipped so a new install does not halve it.
 */
export function emergencyTarget(completedCycleExpenses: readonly number[], months: number): number {
  const used = completedCycleExpenses.filter((v) => v > 0).slice(0, 3);
  if (used.length === 0) return 0;
  const avg = used.reduce((a, b) => a + b, 0) / used.length;
  return Math.round((avg * months) / 1000) * 1000;
}

export interface GoalProgress {
  target: number;
  saved: number;
  remaining: number;
  ratio: number;
  /** Suggested deposit per cycle to meet the deadline (rounded up to Rp1.000). */
  perCycle: number | null;
  /** Estimated completion from the recent saving pace, if any. */
  eta: number | null;
}

export function goalProgress(args: {
  target: number;
  saved: number;
  deadline: number | null;
  now: number;
  /** Signed contributions (deposits +, withdrawals −) with their time. */
  contributions: readonly { amount: number; at: number }[];
}): GoalProgress {
  const { target, saved, deadline, now } = args;
  const remaining = Math.max(0, target - saved);
  const ratio = target > 0 ? Math.min(1, Math.max(0, saved / target)) : 0;

  let perCycle: number | null = null;
  if (deadline !== null && remaining > 0) {
    // Whole months left (rounded: 18 Des → 18 Sep is 9, not 9.002 → 10).
    const cycles = Math.max(1, Math.round((deadline - now) / MONTH));
    perCycle = Math.ceil(remaining / cycles / 1000) * 1000;
  }

  let eta: number | null = null;
  if (remaining === 0) eta = null;
  else {
    const recent = args.contributions
      .filter((c) => c.at > now - 90 * DAY && c.at <= now)
      .reduce((a, c) => a + c.amount, 0);
    const perMonth = recent / 3;
    if (perMonth > 0) eta = now + Math.ceil(remaining / perMonth) * MONTH;
  }
  return { target, saved, remaining, ratio, perCycle, eta };
}

// ─── Recurring bills ────────────────────────────────────────────────────────

export interface BillRule {
  frequency: 'MONTHLY' | 'YEARLY';
  /** 1..31, clamped to the month length. */
  dueDay: number;
  /** 0..11, YEARLY only. */
  dueMonth: number | null;
}

function dueIn(rule: BillRule, year: number, month: number): number {
  const day = Math.min(Math.max(1, rule.dueDay), daysInMonth(year, month));
  return jakartaMidnight(year, month, day);
}

/** First due date (00:00 Jakarta) on or after the day of `ms`. */
export function occurrenceOnOrAfter(rule: BillRule, ms: number): number {
  const day0 = startOfJakartaDay(ms);
  const { year, month } = toJakartaDate(day0);
  if (rule.frequency === 'MONTHLY') {
    for (let k = 0; k < 3; k++) {
      const d = dueIn(rule, year, month + k);
      if (d >= day0) return d;
    }
  } else {
    const m = rule.dueMonth ?? 0;
    for (let k = 0; k < 3; k++) {
      const d = dueIn(rule, year + k, m);
      if (d >= day0) return d;
    }
  }
  throw new Error('unreachable');
}

/** The occurrence after a paid one (next month / next year). */
export function occurrenceAfter(rule: BillRule, paidDue: number): number {
  return occurrenceOnOrAfter(rule, startOfJakartaDay(paidDue) + DAY);
}

export type DueStatus = 'overdue' | 'today' | 'soon' | 'later';

export function dueStatus(due: number, now: number): { status: DueStatus; days: number } {
  const days = Math.round((startOfJakartaDay(due) - startOfJakartaDay(now)) / DAY);
  return {
    days,
    status: days < 0 ? 'overdue' : days === 0 ? 'today' : days <= 3 ? 'soon' : 'later',
  };
}

/** Reminder times for a due date: H-3 and H-0 at 08:00 Jakarta, only those still ahead. */
export function reminderTimes(due: number, now: number): { at: number; daysBefore: 0 | 3 }[] {
  const at8 = (d: number) => startOfJakartaDay(d) + 8 * 3_600_000;
  return [
    { at: at8(due - 3 * DAY), daysBefore: 3 as const },
    { at: at8(due), daysBefore: 0 as const },
  ].filter((r) => r.at > now);
}

// ─── Debts ──────────────────────────────────────────────────────────────────

export type DebtKind = 'DEBT' | 'PAYLATER' | 'RECEIVABLE';
export const isLiability = (k: DebtKind) => k !== 'RECEIVABLE';

export function debtRemaining(principal: number, payments: readonly { amount: number }[]): number {
  return Math.max(0, principal - payments.reduce((a, p) => a + p.amount, 0));
}

// ─── Investments ────────────────────────────────────────────────────────────

/** Price per unit is stored ×10⁴ (NAV has 4 decimals); value is rounded to whole rupiah. */
export const PRICE_SCALE = 10_000;

export function investmentValue(units: number, priceE4: number): number {
  return Math.round((units * priceE4) / PRICE_SCALE);
}

/** "1.234,5678" or "1234.5" → price ×10⁴; null when not a positive number. */
export function parsePriceE4(text: string): number | null {
  const t = text.trim().replace(/\s|rp/gi, '');
  if (!t) return null;
  // Indonesian: dots group thousands, comma is decimal. Plain "1234.5" also accepted.
  const normalized = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
  if (!/^\d+(\.\d+)?$/.test(normalized)) return null;
  const v = Math.round(Number(normalized) * PRICE_SCALE);
  return Number.isSafeInteger(v) && v > 0 ? v : null;
}

/** Units such as 12,3456 (reksa dana), 2,5 (gram emas), 0,00012345 (kripto). */
export function parseUnits(text: string): number | null {
  const t = text.trim().replace(/\s/g, '');
  if (!t) return null;
  const normalized = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
  if (!/^\d+(\.\d+)?$/.test(normalized)) return null;
  const v = Number(normalized);
  return v > 0 && Number.isFinite(v) ? v : null;
}

export function formatDecimal(v: number, maxFraction = 4): string {
  return v.toLocaleString('id-ID', { maximumFractionDigits: maxFraction });
}

// ─── Net worth ──────────────────────────────────────────────────────────────

export interface NetWorth {
  cash: number;
  investments: number;
  receivables: number;
  liabilities: number;
  assets: number;
  net: number;
}

export function netWorth(parts: {
  accountBalances: readonly number[];
  investmentValues: readonly number[];
  debts: readonly { kind: DebtKind; remaining: number }[];
}): NetWorth {
  const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
  const cash = sum(parts.accountBalances);
  const investments = sum(parts.investmentValues);
  const receivables = sum(parts.debts.filter((d) => !isLiability(d.kind)).map((d) => d.remaining));
  const liabilities = sum(parts.debts.filter((d) => isLiability(d.kind)).map((d) => d.remaining));
  const assets = cash + investments + receivables;
  return { cash, investments, receivables, liabilities, assets, net: assets - liabilities };
}

/**
 * Account balances at time `at` (exclusive of later transactions): today's balance minus the
 * effects of every transaction dated after `at`. Used for the 31 Dec SPT recap.
 */
export function balancesAt(
  current: readonly { id: string; balance: number }[],
  laterTxs: readonly BalanceTx[],
): Map<string, number> {
  const out = new Map(current.map((a) => [a.id, a.balance]));
  for (const tx of laterTxs)
    for (const e of reverseEffects(tx)) out.set(e.accountId, (out.get(e.accountId) ?? 0) + e.delta);
  return out;
}
