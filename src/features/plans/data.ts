import type { SQLiteDatabase } from 'expo-sqlite';

import {
  computeNetWorth,
  listBills,
  listBudgets,
  listDebts,
  listGoals,
  listInvestments,
  listNetWorthSnapshots,
  listTransactions,
} from '@/db/repositories';
import { ADMIN_FEE_CATEGORY_ID } from '@/db/seed';
import { useDbQuery } from '@/features/shared/useDbQuery';
import { useSettings } from '@/features/shared/useSettings';
import {
  getCycleForDate,
  previousCycle,
  type PaydayCycle,
  type PaydayOptions,
} from '@/lib/paydayCycle';
import { summarize } from '@/lib/stats';

const TOPICS = ['plans', 'transactions', 'accounts'] as const;

export function useCurrentCycle(now = Date.now()): PaydayCycle {
  const { payday } = useSettings();
  return getCycleForDate(now, payday);
}

export function useBudgets(cycle: PaydayCycle) {
  return useDbQuery(
    (db) => listBudgets(db, cycle.start, cycle.end),
    [cycle.start, cycle.end],
    TOPICS,
  );
}

/** Total expense of the `n` cycles before the current one, newest first. */
export async function completedCycleExpenses(
  db: SQLiteDatabase,
  opts: PaydayOptions,
  now: number,
  n = 3,
): Promise<number[]> {
  const out: number[] = [];
  let c = getCycleForDate(now, opts);
  for (let i = 0; i < n; i++) {
    c = previousCycle(c, opts);
    const rows = await listTransactions(db, { from: c.start, to: c.end, limit: 100_000 });
    out.push(summarize(rows, ADMIN_FEE_CATEGORY_ID).expense);
  }
  return out;
}

export function useGoals() {
  const { payday, ready } = useSettings();
  return useDbQuery(
    async (db) => ({
      goals: await listGoals(db),
      expenses: ready ? await completedCycleExpenses(db, payday, Date.now()) : [],
    }),
    [ready, payday.paydayDay, payday.autoShiftWeekend, payday.overrideStarts?.length],
    TOPICS,
  );
}

export const useBills = () => useDbQuery(listBills, [], TOPICS);
export const useDebts = () => useDbQuery((db) => listDebts(db), [], TOPICS);
export const useInvestments = () => useDbQuery((db) => listInvestments(db), [], TOPICS);
export const useNetWorth = () => useDbQuery((db) => computeNetWorth(db), [], TOPICS);
export const useNetWorthHistory = () =>
  useDbQuery((db) => listNetWorthSnapshots(db, 12), [], TOPICS);
