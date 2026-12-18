/**
 * Phase 5 repositories: budgets, goals (incl. emergency fund), recurring bills, debts.
 * Paying a bill or a debt can create a transaction; that happens in one exclusive SQL
 * transaction with the balance update (CLAUDE.md data rules).
 */
import { randomUUID } from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';

import { occurrenceAfter, occurrenceOnOrAfter, type BillRule } from '@/lib/plans';

import type {
  BillFrequency,
  BudgetRow,
  DebtKindRow,
  DebtPaymentRow,
  DebtRow,
  GoalContributionRow,
  GoalKind,
  GoalRow,
  RecurringBillRow,
} from '../schema';
import { ADMIN_FEE_CATEGORY_ID } from '../seed';
import { notifyDataChanged } from './events';
import { insertTransactionTxn, TxError } from './transactions';

const clean = (s: string | null | undefined) => {
  const t = s?.trim();
  return t ? t : null;
};

function positive(v: number, what: string) {
  if (!Number.isSafeInteger(v) || v <= 0) throw new TxError(`${what} harus lebih dari 0.`);
}

// ─── Budgets ────────────────────────────────────────────────────────────────

export interface BudgetView extends BudgetRow {
  category_name: string;
  category_icon: string;
  spent: number;
}

/** Budgets with spending in [from, to): EXPENSE amounts per category; admin fees count to cat_exp_fee. */
export function listBudgets(db: SQLiteDatabase, from: number, to: number): Promise<BudgetView[]> {
  return db.getAllAsync<BudgetView>(
    `SELECT b.*, c.name AS category_name, c.icon AS category_icon,
            COALESCE((SELECT SUM(t.amount) FROM transactions t
                       WHERE t.type = 'EXPENSE' AND t.category_id = b.category_id
                         AND t.transaction_date >= ? AND t.transaction_date < ?), 0)
          + CASE WHEN b.category_id = ? THEN
              COALESCE((SELECT SUM(t.admin_fee) FROM transactions t
                         WHERE t.type IN ('EXPENSE', 'TRANSFER')
                           AND t.transaction_date >= ? AND t.transaction_date < ?), 0)
            ELSE 0 END AS spent
       FROM budgets b JOIN categories c ON c.id = b.category_id
      ORDER BY c.sort_order, c.name`,
    [from, to, ADMIN_FEE_CATEGORY_ID, from, to],
  );
}

export async function setBudget(db: SQLiteDatabase, categoryId: string, amount: number) {
  positive(amount, 'Batas anggaran');
  const now = Date.now();
  await db.runAsync(
    `INSERT INTO budgets (id, category_id, amount, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(category_id) DO UPDATE SET amount = excluded.amount, updated_at = excluded.updated_at`,
    [randomUUID(), categoryId, amount, now, now],
  );
  notifyDataChanged('plans');
}

export async function deleteBudget(db: SQLiteDatabase, id: string) {
  await db.runAsync('DELETE FROM budget_alerts WHERE budget_id = ?', [id]);
  await db.runAsync('DELETE FROM budgets WHERE id = ?', [id]);
  notifyDataChanged('plans');
}

/** True when this alert was not sent yet for the cycle (and records it). */
export async function claimBudgetAlert(
  db: SQLiteDatabase,
  budgetId: string,
  cycleStart: number,
  level: 80 | 100,
): Promise<boolean> {
  const r = await db.runAsync(
    'INSERT OR IGNORE INTO budget_alerts (budget_id, cycle_start, level, sent_at) VALUES (?, ?, ?, ?)',
    [budgetId, cycleStart, level, Date.now()],
  );
  return r.changes > 0;
}

// ─── Goals ──────────────────────────────────────────────────────────────────

export interface GoalView extends GoalRow {
  account_name: string | null;
  /** Account balance when linked, else the sum of contributions. */
  saved: number;
}

export function listGoals(db: SQLiteDatabase, includeArchived = false): Promise<GoalView[]> {
  return db.getAllAsync<GoalView>(
    `SELECT g.*, a.name AS account_name,
            CASE WHEN a.id IS NOT NULL THEN a.balance
                 ELSE COALESCE((SELECT SUM(amount) FROM goal_contributions WHERE goal_id = g.id), 0)
            END AS saved
       FROM goals g LEFT JOIN accounts a ON a.id = g.account_id
      ${includeArchived ? '' : 'WHERE g.is_archived = 0'}
      ORDER BY g.kind = 'EMERGENCY' DESC, g.created_at`,
  );
}

export function listGoalContributions(
  db: SQLiteDatabase,
  goalId: string,
): Promise<GoalContributionRow[]> {
  return db.getAllAsync<GoalContributionRow>(
    'SELECT * FROM goal_contributions WHERE goal_id = ? ORDER BY contributed_at DESC',
    [goalId],
  );
}

export interface GoalInput {
  name: string;
  kind: GoalKind;
  target_amount?: number | null;
  emergency_months?: number | null;
  deadline?: number | null;
  account_id?: string | null;
}

function validateGoal(g: GoalInput) {
  if (!clean(g.name)) throw new TxError('Nama tujuan wajib diisi.');
  if (g.kind === 'SINKING') positive(g.target_amount ?? 0, 'Target');
  if (g.kind === 'EMERGENCY' && !(g.emergency_months && g.emergency_months >= 1))
    throw new TxError('Pilih jumlah bulan dana darurat.');
}

export async function createGoal(db: SQLiteDatabase, g: GoalInput): Promise<string> {
  validateGoal(g);
  if (g.kind === 'EMERGENCY') {
    const exists = await db.getFirstAsync(
      "SELECT id FROM goals WHERE kind = 'EMERGENCY' AND is_archived = 0",
    );
    if (exists) throw new TxError('Dana darurat sudah ada.');
  }
  const id = randomUUID();
  const now = Date.now();
  await db.runAsync(
    `INSERT INTO goals (id, name, kind, target_amount, emergency_months, deadline, account_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      clean(g.name),
      g.kind,
      g.kind === 'SINKING' ? (g.target_amount ?? null) : null,
      g.kind === 'EMERGENCY' ? (g.emergency_months ?? 6) : null,
      g.deadline ?? null,
      g.account_id ?? null,
      now,
      now,
    ],
  );
  notifyDataChanged('plans');
  return id;
}

export async function updateGoal(db: SQLiteDatabase, id: string, g: GoalInput): Promise<void> {
  validateGoal(g);
  await db.runAsync(
    `UPDATE goals SET name = ?, target_amount = ?, emergency_months = ?, deadline = ?, account_id = ?, updated_at = ?
      WHERE id = ?`,
    [
      clean(g.name),
      g.kind === 'SINKING' ? (g.target_amount ?? null) : null,
      g.kind === 'EMERGENCY' ? (g.emergency_months ?? 6) : null,
      g.deadline ?? null,
      g.account_id ?? null,
      Date.now(),
      id,
    ],
  );
  notifyDataChanged('plans');
}

export async function deleteGoal(db: SQLiteDatabase, id: string) {
  await db.runAsync('DELETE FROM goal_contributions WHERE goal_id = ?', [id]);
  await db.runAsync('DELETE FROM goals WHERE id = ?', [id]);
  notifyDataChanged('plans');
}

export async function addGoalContribution(
  db: SQLiteDatabase,
  goalId: string,
  amount: number,
  note?: string | null,
  at = Date.now(),
): Promise<string> {
  if (!Number.isSafeInteger(amount) || amount === 0) throw new TxError('Nominal tidak boleh 0.');
  const id = randomUUID();
  await db.runAsync(
    `INSERT INTO goal_contributions (id, goal_id, amount, note, contributed_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [id, goalId, amount, clean(note), at, Date.now()],
  );
  notifyDataChanged('plans');
  return id;
}

export async function deleteGoalContribution(db: SQLiteDatabase, id: string) {
  await db.runAsync('DELETE FROM goal_contributions WHERE id = ?', [id]);
  notifyDataChanged('plans');
}

// ─── Recurring bills ────────────────────────────────────────────────────────

export interface BillView extends RecurringBillRow {
  category_name: string | null;
  account_name: string | null;
}

export function listBills(db: SQLiteDatabase): Promise<BillView[]> {
  return db.getAllAsync<BillView>(
    `SELECT b.*, c.name AS category_name, a.name AS account_name
       FROM recurring_bills b
       LEFT JOIN categories c ON c.id = b.category_id
       LEFT JOIN accounts a ON a.id = b.account_id
      ORDER BY b.is_active DESC, b.next_due`,
  );
}

export interface BillInput {
  name: string;
  amount: number;
  category_id?: string | null;
  account_id?: string | null;
  frequency: BillFrequency;
  due_day: number;
  due_month?: number | null;
  remind?: boolean;
}

const ruleOf = (b: Pick<BillInput, 'frequency' | 'due_day' | 'due_month'>): BillRule => ({
  frequency: b.frequency,
  dueDay: b.due_day,
  dueMonth: b.frequency === 'YEARLY' ? (b.due_month ?? 0) : null,
});

function validateBill(b: BillInput) {
  if (!clean(b.name)) throw new TxError('Nama tagihan wajib diisi.');
  positive(b.amount, 'Nominal');
  if (!(b.due_day >= 1 && b.due_day <= 31)) throw new TxError('Tanggal jatuh tempo 1–31.');
}

export async function createBill(db: SQLiteDatabase, b: BillInput, now = Date.now()) {
  validateBill(b);
  const id = randomUUID();
  await db.runAsync(
    `INSERT INTO recurring_bills (id, name, amount, category_id, account_id, frequency, due_day, due_month,
                                  next_due, remind, is_active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
    [
      id,
      clean(b.name),
      b.amount,
      b.category_id ?? null,
      b.account_id ?? null,
      b.frequency,
      b.due_day,
      b.frequency === 'YEARLY' ? (b.due_month ?? 0) : null,
      occurrenceOnOrAfter(ruleOf(b), now),
      b.remind === false ? 0 : 1,
      now,
      now,
    ],
  );
  notifyDataChanged('plans');
  return id;
}

export async function updateBill(db: SQLiteDatabase, id: string, b: BillInput, now = Date.now()) {
  validateBill(b);
  const old = await db.getFirstAsync<RecurringBillRow>(
    'SELECT * FROM recurring_bills WHERE id = ?',
    [id],
  );
  if (!old) throw new TxError('Tagihan tidak ditemukan.');
  const ruleChanged =
    old.frequency !== b.frequency ||
    old.due_day !== b.due_day ||
    (b.frequency === 'YEARLY' && old.due_month !== (b.due_month ?? 0));
  await db.runAsync(
    `UPDATE recurring_bills SET name = ?, amount = ?, category_id = ?, account_id = ?, frequency = ?,
            due_day = ?, due_month = ?, next_due = ?, remind = ?, updated_at = ? WHERE id = ?`,
    [
      clean(b.name),
      b.amount,
      b.category_id ?? null,
      b.account_id ?? null,
      b.frequency,
      b.due_day,
      b.frequency === 'YEARLY' ? (b.due_month ?? 0) : null,
      ruleChanged ? occurrenceOnOrAfter(ruleOf(b), now) : old.next_due,
      b.remind === false ? 0 : 1,
      now,
      id,
    ],
  );
  notifyDataChanged('plans');
}

export async function setBillActive(db: SQLiteDatabase, id: string, active: boolean) {
  await db.runAsync('UPDATE recurring_bills SET is_active = ?, updated_at = ? WHERE id = ?', [
    active ? 1 : 0,
    Date.now(),
    id,
  ]);
  notifyDataChanged('plans');
}

export async function deleteBill(db: SQLiteDatabase, id: string) {
  await db.runAsync('DELETE FROM recurring_bills WHERE id = ?', [id]);
  notifyDataChanged('plans');
}

/**
 * "Tandai lunas": records the EXPENSE (when an account is given) and moves next_due to
 * the following occurrence, atomically. Without an account the bill is only advanced
 * (paid outside the tracked accounts, or already recorded via auto-capture).
 */
export async function payBill(
  db: SQLiteDatabase,
  id: string,
  opts: { accountId: string | null; amount?: number; paidAt?: number },
): Promise<string | null> {
  let txId: string | null = null;
  await db.withExclusiveTransactionAsync(async (txn) => {
    const b = await txn.getFirstAsync<RecurringBillRow>(
      'SELECT * FROM recurring_bills WHERE id = ?',
      [id],
    );
    if (!b) throw new TxError('Tagihan tidak ditemukan.');
    const now = Date.now();
    if (opts.accountId) {
      txId = await insertTransactionTxn(
        txn,
        {
          type: 'EXPENSE',
          amount: opts.amount ?? b.amount,
          account_id: opts.accountId,
          category_id: b.category_id,
          merchant: b.name,
          note: 'Tagihan rutin',
          transaction_date: opts.paidAt ?? now,
        },
        now,
      );
    }
    await txn.runAsync('UPDATE recurring_bills SET next_due = ?, updated_at = ? WHERE id = ?', [
      occurrenceAfter(
        { frequency: b.frequency, dueDay: b.due_day, dueMonth: b.due_month },
        b.next_due,
      ),
      now,
      id,
    ]);
  });
  notifyDataChanged('plans', 'transactions', 'accounts');
  return txId;
}

// ─── Debts ──────────────────────────────────────────────────────────────────

export interface DebtView extends DebtRow {
  paid: number;
  remaining: number;
}

export function listDebts(db: SQLiteDatabase, at?: number): Promise<DebtView[]> {
  const cut = at ?? Number.MAX_SAFE_INTEGER;
  return db.getAllAsync<DebtView>(
    `SELECT d.*, p.paid, MAX(0, d.principal - p.paid) AS remaining FROM (
       SELECT d.id, COALESCE((SELECT SUM(amount) FROM debt_payments WHERE debt_id = d.id AND paid_at <= ?), 0) AS paid
         FROM debts d WHERE d.created_at <= ?
     ) p JOIN debts d ON d.id = p.id
     ORDER BY d.is_settled, d.due_date IS NULL, d.due_date, d.created_at`,
    [cut, cut],
  );
}

export function listDebtPayments(db: SQLiteDatabase, debtId: string): Promise<DebtPaymentRow[]> {
  return db.getAllAsync<DebtPaymentRow>(
    'SELECT * FROM debt_payments WHERE debt_id = ? ORDER BY paid_at DESC',
    [debtId],
  );
}

export interface DebtInput {
  kind: DebtKindRow;
  party: string;
  principal: number;
  due_date?: number | null;
  installment_amount?: number | null;
  note?: string | null;
  /** Backdate (e.g. a loan taken last year) so the SPT recap is right. */
  created_at?: number;
}

function validateDebt(d: DebtInput) {
  if (!clean(d.party)) throw new TxError('Nama pihak wajib diisi.');
  positive(d.principal, 'Nominal');
}

export async function createDebt(db: SQLiteDatabase, d: DebtInput): Promise<string> {
  validateDebt(d);
  const id = randomUUID();
  const now = Date.now();
  await db.runAsync(
    `INSERT INTO debts (id, kind, party, principal, due_date, installment_amount, note, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      d.kind,
      clean(d.party),
      d.principal,
      d.due_date ?? null,
      d.installment_amount ?? null,
      clean(d.note),
      d.created_at ?? now,
      now,
    ],
  );
  notifyDataChanged('plans');
  return id;
}

export async function updateDebt(db: SQLiteDatabase, id: string, d: DebtInput) {
  validateDebt(d);
  await db.runAsync(
    `UPDATE debts SET kind = ?, party = ?, principal = ?, due_date = ?, installment_amount = ?, note = ?,
            is_settled = CASE WHEN ? <= COALESCE((SELECT SUM(amount) FROM debt_payments WHERE debt_id = ?), 0) THEN 1 ELSE 0 END,
            updated_at = ? WHERE id = ?`,
    [
      d.kind,
      clean(d.party),
      d.principal,
      d.due_date ?? null,
      d.installment_amount ?? null,
      clean(d.note),
      d.principal,
      id,
      Date.now(),
      id,
    ],
  );
  notifyDataChanged('plans');
}

export async function deleteDebt(db: SQLiteDatabase, id: string) {
  await db.runAsync('DELETE FROM debt_payments WHERE debt_id = ?', [id]);
  await db.runAsync('DELETE FROM debts WHERE id = ?', [id]);
  notifyDataChanged('plans');
}

/**
 * Records a payment. With an account it also creates the money movement: paying a debt or
 * paylater = EXPENSE "Cicilan"; receiving on a receivable = INCOME "Lainnya".
 * Marks the debt settled when nothing remains.
 */
export async function addDebtPayment(
  db: SQLiteDatabase,
  debtId: string,
  amount: number,
  opts: { accountId?: string | null; paidAt?: number } = {},
): Promise<void> {
  positive(amount, 'Nominal');
  await db.withExclusiveTransactionAsync(async (txn) => {
    const d = await txn.getFirstAsync<DebtRow>('SELECT * FROM debts WHERE id = ?', [debtId]);
    if (!d) throw new TxError('Catatan utang tidak ditemukan.');
    const now = Date.now();
    const paidAt = opts.paidAt ?? now;
    let txId: string | null = null;
    if (opts.accountId) {
      const receivable = d.kind === 'RECEIVABLE';
      txId = await insertTransactionTxn(
        txn,
        {
          type: receivable ? 'INCOME' : 'EXPENSE',
          amount,
          account_id: opts.accountId,
          category_id: receivable ? 'cat_inc_other' : 'cat_exp_installment',
          merchant: d.party,
          note: receivable
            ? 'Pelunasan piutang'
            : d.kind === 'PAYLATER'
              ? 'Bayar paylater'
              : 'Bayar utang',
          transaction_date: paidAt,
        },
        now,
      );
    }
    await txn.runAsync(
      `INSERT INTO debt_payments (id, debt_id, amount, paid_at, transaction_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [randomUUID(), debtId, amount, paidAt, txId, now],
    );
    await txn.runAsync(
      `UPDATE debts SET is_settled = CASE WHEN principal <= (SELECT SUM(amount) FROM debt_payments WHERE debt_id = ?)
                         THEN 1 ELSE 0 END, updated_at = ? WHERE id = ?`,
      [debtId, now, debtId],
    );
  });
  notifyDataChanged('plans', 'transactions', 'accounts');
}

/** Removes the payment record only; a linked transaction stays (delete it from history). */
export async function deleteDebtPayment(db: SQLiteDatabase, paymentId: string) {
  const p = await db.getFirstAsync<DebtPaymentRow>('SELECT * FROM debt_payments WHERE id = ?', [
    paymentId,
  ]);
  if (!p) return;
  await db.runAsync('DELETE FROM debt_payments WHERE id = ?', [paymentId]);
  await db.runAsync(
    `UPDATE debts SET is_settled = CASE WHEN principal <= COALESCE((SELECT SUM(amount) FROM debt_payments WHERE debt_id = ?), 0)
                       THEN 1 ELSE 0 END WHERE id = ?`,
    [p.debt_id, p.debt_id],
  );
  notifyDataChanged('plans');
}
