/**
 * Period statistics. Pure.
 *
 * - INCOME counts as income, EXPENSE (amount + admin_fee) as expense.
 * - TRANSFER is neither, except its admin_fee, which is an expense in `feeCategoryId`.
 * - ADJUSTMENT is excluded from everything.
 */

export interface StatTx {
  type: 'INCOME' | 'EXPENSE' | 'TRANSFER' | 'ADJUSTMENT';
  amount: number;
  admin_fee: number;
  category_id: string | null;
}

export interface PeriodSummary {
  income: number;
  expense: number;
  net: number;
  /** Expense per category id ('' = uncategorised), largest first. */
  expenseByCategory: { categoryId: string; total: number }[];
  incomeCount: number;
  expenseCount: number;
}

export function summarize(rows: readonly StatTx[], feeCategoryId: string): PeriodSummary {
  let income = 0;
  let expense = 0;
  let incomeCount = 0;
  let expenseCount = 0;
  const byCat = new Map<string, number>();
  const addExpense = (cat: string, v: number) => {
    if (v <= 0) return;
    expense += v;
    byCat.set(cat, (byCat.get(cat) ?? 0) + v);
  };

  for (const r of rows) {
    if (r.type === 'INCOME') {
      income += r.amount;
      incomeCount += 1;
    } else if (r.type === 'EXPENSE') {
      addExpense(r.category_id ?? '', r.amount);
      addExpense(feeCategoryId, r.admin_fee);
      expenseCount += 1;
    } else if (r.type === 'TRANSFER') {
      addExpense(feeCategoryId, r.admin_fee);
    }
  }

  const expenseByCategory = [...byCat]
    .map(([categoryId, total]) => ({ categoryId, total }))
    .sort((a, b) => b.total - a.total);

  return { income, expense, net: income - expense, expenseByCategory, incomeCount, expenseCount };
}

/** 0..1 share of income already spent; 0 when there is no income. */
export function spentRatio(s: Pick<PeriodSummary, 'income' | 'expense'>): number {
  if (s.income <= 0) return s.expense > 0 ? 1 : 0;
  return Math.min(1, s.expense / s.income);
}
