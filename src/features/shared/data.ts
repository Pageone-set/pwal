/** Data hooks used by screens. Thin wrappers over repositories + useDbQuery. */
import {
  countInbox,
  getAccount,
  getTransaction,
  latestIncomeInCategory,
  listAccounts,
  listCategories,
  listInbox,
  listTransactions,
  type TxFilter,
} from '@/db/repositories';
import type { CategoryType } from '@/db/schema';
import { ADMIN_FEE_CATEGORY_ID, CATEGORY_IDS } from '@/db/seed';
import { getCycleForDate, shouldOfferNewCycle, type PaydayCycle } from '@/lib/paydayCycle';
import { summarize } from '@/lib/stats';

import { useDbQuery } from './useDbQuery';
import { useSettings } from './useSettings';

export const useAccounts = (includeArchived = false) =>
  useDbQuery((db) => listAccounts(db, includeArchived), [includeArchived], ['accounts']);

export const useAccount = (id: string | undefined) =>
  useDbQuery((db) => (id ? getAccount(db, id) : Promise.resolve(null)), [id], ['accounts']);

export const useCategories = (type?: CategoryType) =>
  useDbQuery((db) => listCategories(db, type), [type], ['transactions']);

export const useTransactions = (f: TxFilter) =>
  useDbQuery(
    (db) => listTransactions(db, f),
    [f.from, f.to, f.accountId, f.search, f.limit, f.types?.join(',')],
    ['transactions', 'accounts'],
  );

export const useTransaction = (id: string | undefined) =>
  useDbQuery((db) => (id ? getTransaction(db, id) : Promise.resolve(null)), [id], ['transactions']);

export const useInbox = () => useDbQuery((db) => listInbox(db), [], ['inbox']);
export const useInboxCount = () => useDbQuery((db) => countInbox(db), [], ['inbox']);

/** The current payday cycle + its income/expense summary. */
export function useCycleSummary(now: number) {
  const settings = useSettings();
  const cycle: PaydayCycle = getCycleForDate(now, settings.payday);
  const q = useDbQuery(
    async (db) =>
      summarize(
        await listTransactions(db, { from: cycle.start, to: cycle.end, limit: 100_000 }),
        ADMIN_FEE_CATEGORY_ID,
      ),
    [cycle.start, cycle.end],
    ['transactions'],
  );
  return { cycle, ...q };
}

/**
 * Salary that arrived before the cycle rolled over → "Gaji sudah masuk!" banner.
 * Returns the transaction to offer, or null (also null once dismissed for that salary).
 */
export function useSalaryBanner(now: number) {
  const settings = useSettings();
  const since = now - 6 * 24 * 60 * 60 * 1000;
  const q = useDbQuery(
    (db) => latestIncomeInCategory(db, CATEGORY_IDS.salary, since),
    [Math.floor(since / 3_600_000)],
    ['transactions', 'cycles'],
  );
  const tx = q.data;
  const offer =
    tx &&
    settings.ready &&
    tx.id !== settings.raw.salary_banner_dismissed &&
    shouldOfferNewCycle(tx, CATEGORY_IDS.salary, settings.payday)
      ? tx
      : null;
  return offer;
}
