import { randomUUID } from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';

import {
  balanceEffects,
  mergeDeltas,
  reverseEffects,
  validateTx,
  VALIDATION_MESSAGES,
  type BalanceDelta,
} from '@/lib/balance';

import type { TransactionRow, TransactionSource, TransactionType } from '../schema';
import { notifyDataChanged } from './events';

/** The connection `withExclusiveTransactionAsync` hands to its task. */
type Txn = Pick<SQLiteDatabase, 'runAsync' | 'getFirstAsync' | 'getAllAsync'>;

export interface TxInput {
  type: TransactionType;
  amount: number;
  admin_fee?: number;
  account_id: string;
  to_account_id?: string | null;
  category_id?: string | null;
  merchant?: string | null;
  note?: string | null;
  transaction_date: number;
  source?: TransactionSource;
  external_id?: string | null;
  receipt_path?: string | null;
  receipt_hash?: string | null;
}

/** A transaction joined with the names the UI shows. */
export interface TxView extends TransactionRow {
  account_name: string;
  to_account_name: string | null;
  category_name: string | null;
  category_icon: string | null;
}

export class TxError extends Error {}

const clean = (s: string | null | undefined): string | null => {
  const t = s?.trim();
  return t ? t : null;
};

function normalize(input: TxInput) {
  const row = {
    type: input.type,
    amount: input.amount,
    admin_fee: input.admin_fee ?? 0,
    account_id: input.account_id,
    to_account_id: input.type === 'TRANSFER' ? (input.to_account_id ?? null) : null,
    // Transfers and adjustments carry no category; the fee leg is categorised in stats.
    category_id:
      input.type === 'INCOME' || input.type === 'EXPENSE' ? (input.category_id ?? null) : null,
    merchant: clean(input.merchant),
    note: clean(input.note),
    transaction_date: input.transaction_date,
  };
  const err = validateTx(row);
  if (err) throw new TxError(VALIDATION_MESSAGES[err]);
  return row;
}

/**
 * Applies balance deltas. The exclusive-transaction connection does not have
 * `PRAGMA foreign_keys` on (it is a no-op inside a transaction), so a missing account is
 * detected here by the affected-row count instead.
 */
async function applyDeltas(txn: Txn, deltas: BalanceDelta[], now: number): Promise<void> {
  for (const { accountId, delta } of deltas) {
    const r = await txn.runAsync(
      'UPDATE accounts SET balance = balance + ?, updated_at = ? WHERE id = ?',
      [delta, now, accountId],
    );
    if (r.changes !== 1) throw new TxError('Akun tidak ditemukan.');
  }
}

async function assertCategory(txn: Txn, categoryId: string | null): Promise<void> {
  if (!categoryId) return;
  const found = await txn.getFirstAsync<{ id: string }>('SELECT id FROM categories WHERE id = ?', [
    categoryId,
  ]);
  if (!found) throw new TxError('Kategori tidak ditemukan.');
}

/** Inserts a transaction and moves balances in the same SQL transaction. Returns the id. */
export async function insertTransactionTxn(
  txn: Txn,
  input: TxInput,
  now = Date.now(),
): Promise<string> {
  const row = normalize(input);
  await assertCategory(txn, row.category_id);
  const id = randomUUID();
  await txn.runAsync(
    `INSERT INTO transactions (id, type, amount, admin_fee, account_id, to_account_id, category_id, merchant, note,
       receipt_path, receipt_hash, source, external_id, transaction_date, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      row.type,
      row.amount,
      row.admin_fee,
      row.account_id,
      row.to_account_id,
      row.category_id,
      row.merchant,
      row.note,
      input.receipt_path ?? null,
      input.receipt_hash ?? null,
      input.source ?? 'MANUAL',
      input.external_id ?? null,
      row.transaction_date,
      now,
      now,
    ],
  );
  await applyDeltas(txn, balanceEffects(row), now);
  return id;
}

export async function createTransaction(db: SQLiteDatabase, input: TxInput): Promise<string> {
  let id = '';
  await db.withExclusiveTransactionAsync(async (txn) => {
    id = await insertTransactionTxn(txn, input);
  });
  notifyDataChanged('transactions', 'accounts');
  return id;
}

/** Edits a transaction; balances move by the difference between old and new effects. */
export async function updateTransaction(
  db: SQLiteDatabase,
  id: string,
  input: TxInput,
): Promise<void> {
  const row = normalize(input);
  await db.withExclusiveTransactionAsync(async (txn) => {
    const old = await txn.getFirstAsync<TransactionRow>('SELECT * FROM transactions WHERE id = ?', [
      id,
    ]);
    if (!old) throw new TxError('Transaksi tidak ditemukan.');
    await assertCategory(txn, row.category_id);
    const now = Date.now();
    await txn.runAsync(
      `UPDATE transactions SET type = ?, amount = ?, admin_fee = ?, account_id = ?, to_account_id = ?, category_id = ?,
         merchant = ?, note = ?, transaction_date = ?, updated_at = ? WHERE id = ?`,
      [
        row.type,
        row.amount,
        row.admin_fee,
        row.account_id,
        row.to_account_id,
        row.category_id,
        row.merchant,
        row.note,
        row.transaction_date,
        now,
        id,
      ],
    );
    await applyDeltas(txn, mergeDeltas(reverseEffects(old), balanceEffects(row)), now);
  });
  notifyDataChanged('transactions', 'accounts');
}

/** Delete + balance reversal inside the caller's transaction. */
export async function deleteTransactionTxn(txn: Txn, id: string): Promise<TransactionRow> {
  const old = await txn.getFirstAsync<TransactionRow>('SELECT * FROM transactions WHERE id = ?', [
    id,
  ]);
  if (!old) throw new TxError('Transaksi tidak ditemukan.');
  // FK actions are off on this connection; clear the reference by hand.
  await txn.runAsync(
    'UPDATE pending_transactions SET matched_transaction_id = NULL WHERE matched_transaction_id = ?',
    [id],
  );
  await txn.runAsync('UPDATE debt_payments SET transaction_id = NULL WHERE transaction_id = ?', [
    id,
  ]);
  await txn.runAsync('DELETE FROM transactions WHERE id = ?', [id]);
  await applyDeltas(txn, reverseEffects(old), Date.now());
  return old;
}

/** Deletes and reverses its balance effect. Returns the deleted row (for "Urungkan"). */
export async function deleteTransaction(db: SQLiteDatabase, id: string): Promise<TransactionRow> {
  let deleted: TransactionRow | null = null;
  await db.withExclusiveTransactionAsync(async (txn) => {
    deleted = await deleteTransactionTxn(txn, id);
  });
  notifyDataChanged('transactions', 'accounts', 'inbox', 'plans');
  if (!deleted) throw new TxError('Transaksi tidak ditemukan.');
  return deleted;
}

/**
 * "Sesuaikan Saldo": records the difference between the real balance and the cached one
 * as an ADJUSTMENT (excluded from statistics). Returns the new id, or null when equal.
 */
export async function adjustBalance(
  db: SQLiteDatabase,
  accountId: string,
  actualBalance: number,
  note = 'Sesuaikan saldo',
): Promise<string | null> {
  if (!Number.isSafeInteger(actualBalance)) throw new TxError('Nominal tidak valid.');
  let id: string | null = null;
  await db.withExclusiveTransactionAsync(async (txn) => {
    const acc = await txn.getFirstAsync<{ balance: number }>(
      'SELECT balance FROM accounts WHERE id = ?',
      [accountId],
    );
    if (!acc) throw new TxError('Akun tidak ditemukan.');
    const diff = actualBalance - acc.balance;
    if (diff === 0) return;
    id = await insertTransactionTxn(txn, {
      type: 'ADJUSTMENT',
      amount: diff,
      account_id: accountId,
      note,
      transaction_date: Date.now(),
    });
  });
  if (id) notifyDataChanged('transactions', 'accounts');
  return id;
}

const VIEW_SELECT = `
  SELECT t.*, a.name AS account_name, ta.name AS to_account_name, c.name AS category_name, c.icon AS category_icon
  FROM transactions t
  JOIN accounts a ON a.id = t.account_id
  LEFT JOIN accounts ta ON ta.id = t.to_account_id
  LEFT JOIN categories c ON c.id = t.category_id`;

export async function getTransaction(db: SQLiteDatabase, id: string): Promise<TxView | null> {
  return db.getFirstAsync<TxView>(`${VIEW_SELECT} WHERE t.id = ?`, [id]);
}

export interface TxFilter {
  /** Inclusive start, epoch ms. */
  from?: number;
  /** Exclusive end, epoch ms. */
  to?: number;
  types?: readonly TransactionType[];
  /** Matches either side of a transfer. */
  accountId?: string;
  search?: string;
  limit?: number;
}

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (m) => `\\${m}`);

export async function listTransactions(db: SQLiteDatabase, f: TxFilter = {}): Promise<TxView[]> {
  const where: string[] = [];
  const params: (string | number)[] = [];
  if (f.from !== undefined) {
    where.push('t.transaction_date >= ?');
    params.push(f.from);
  }
  if (f.to !== undefined) {
    where.push('t.transaction_date < ?');
    params.push(f.to);
  }
  if (f.types && f.types.length > 0) {
    where.push(`t.type IN (${f.types.map(() => '?').join(', ')})`);
    params.push(...f.types);
  }
  if (f.accountId) {
    where.push('(t.account_id = ? OR t.to_account_id = ?)');
    params.push(f.accountId, f.accountId);
  }
  const q = f.search?.trim();
  if (q) {
    const like = `%${escapeLike(q)}%`;
    where.push(
      "(t.merchant LIKE ? ESCAPE '\\' OR t.note LIKE ? ESCAPE '\\' OR c.name LIKE ? ESCAPE '\\')",
    );
    params.push(like, like, like);
  }
  const sql = `${VIEW_SELECT} ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY t.transaction_date DESC, t.created_at DESC LIMIT ?`;
  params.push(f.limit ?? 500);
  return db.getAllAsync<TxView>(sql, params);
}

/** Most recent INCOME in a category since `since` (salary banner). */
export async function latestIncomeInCategory(
  db: SQLiteDatabase,
  categoryId: string,
  since: number,
): Promise<TransactionRow | null> {
  return db.getFirstAsync<TransactionRow>(
    `SELECT * FROM transactions WHERE type = 'INCOME' AND category_id = ? AND transaction_date >= ?
     ORDER BY transaction_date DESC LIMIT 1`,
    [categoryId, since],
  );
}
