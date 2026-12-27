import { randomUUID } from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';

import {
  MATCH_WINDOW_MS,
  planImport,
  type NearbyTx,
  type OpenPending,
} from '@/lib/captureMatching';

import type { CaptureSource, PendingTransactionRow } from '../schema';
import { notifyDataChanged } from './events';
import { deleteTransactionTxn, insertTransactionTxn, TxError, type TxInput } from './transactions';

export interface PendingView extends PendingTransactionRow {
  account_name: string | null;
  to_account_name: string | null;
  category_name: string | null;
}

const OPEN = "('PENDING', 'DUPLICATE')";

export async function listInbox(db: SQLiteDatabase): Promise<PendingView[]> {
  return db.getAllAsync<PendingView>(
    `SELECT p.*, a.name AS account_name, ta.name AS to_account_name, c.name AS category_name
     FROM pending_transactions p
     LEFT JOIN accounts a ON a.id = p.account_id
     LEFT JOIN accounts ta ON ta.id = p.to_account_id
     LEFT JOIN categories c ON c.id = p.category_id
     WHERE p.status IN ${OPEN}
     ORDER BY p.transaction_date DESC`,
  );
}

export async function getPending(
  db: SQLiteDatabase,
  id: string,
): Promise<PendingTransactionRow | null> {
  return db.getFirstAsync<PendingTransactionRow>(
    'SELECT * FROM pending_transactions WHERE id = ?',
    [id],
  );
}

export async function countInbox(db: SQLiteDatabase): Promise<number> {
  const r = await db.getFirstAsync<{ n: number }>(
    `SELECT COUNT(*) AS n FROM pending_transactions WHERE status IN ${OPEN}`,
  );
  return r?.n ?? 0;
}

// ─── Import (never touches balances) ───────────────────────────────────────

export interface CaptureInput {
  /** Idempotency key: SHA-256 of package + post time + text, or "gmail:<message id>". */
  external_id: string;
  source: CaptureSource;
  type: 'INCOME' | 'EXPENSE' | 'TRANSFER';
  amount: number;
  admin_fee: number;
  account_id: string | null;
  to_account_id: string | null;
  category_id: string | null;
  merchant: string | null;
  provider: string | null;
  raw_text: string | null;
  confidence_score: number;
  transaction_date: number;
}

export type ImportResult = 'inserted' | 'merged' | 'duplicate' | 'exists';

/**
 * Stages one capture. Layered dedup: external_id (idempotent) → merge with the other leg
 * of an own-account transfer → fuzzy duplicate of a recorded transaction → new item.
 */
export async function importCapture(db: SQLiteDatabase, c: CaptureInput): Promise<ImportResult> {
  let result: ImportResult = 'exists';
  await db.withExclusiveTransactionAsync(async (txn) => {
    const seen = await txn.getFirstAsync<{ n: number }>(
      `SELECT (SELECT COUNT(*) FROM pending_transactions WHERE external_id = ?)
            + (SELECT COUNT(*) FROM transactions WHERE external_id = ?) AS n`,
      [c.external_id, c.external_id],
    );
    if ((seen?.n ?? 0) > 0) return;

    const from = c.transaction_date - MATCH_WINDOW_MS;
    const to = c.transaction_date + MATCH_WINDOW_MS;
    const pending = await txn.getAllAsync<OpenPending>(
      `SELECT id, source, type, amount, admin_fee, account_id, to_account_id, transaction_date, confidence_score
       FROM pending_transactions
       WHERE status IN ${OPEN} AND amount = ? AND transaction_date BETWEEN ? AND ?`,
      [c.amount, from, to],
    );
    const txs = await txn.getAllAsync<NearbyTx>(
      `SELECT id, type, amount, account_id, to_account_id, transaction_date FROM transactions
       WHERE amount = ? AND transaction_date BETWEEN ? AND ?`,
      [c.amount, from, to],
    );

    const plan = planImport(
      {
        source: c.source,
        type: c.type,
        amount: c.amount,
        adminFee: c.admin_fee,
        accountId: c.account_id,
        toAccountId: c.to_account_id,
        date: c.transaction_date,
        confidence: c.confidence_score,
      },
      pending,
      txs,
    );
    const now = Date.now();
    const insert = (
      status: string,
      matched: string | null,
      note: string | null,
      resolved: number | null,
    ) =>
      txn.runAsync(
        `INSERT INTO pending_transactions (id, external_id, source, type, amount, admin_fee, account_id, to_account_id,
           category_id, merchant, note, provider, raw_text, confidence_score, transaction_date, status,
           matched_transaction_id, created_at, resolved_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          randomUUID(),
          c.external_id,
          c.source,
          c.type,
          c.amount,
          c.admin_fee,
          c.account_id,
          c.to_account_id,
          c.category_id,
          c.merchant,
          note,
          c.provider,
          c.raw_text,
          c.confidence_score,
          c.transaction_date,
          status,
          matched,
          now,
          resolved,
        ],
      );

    if (plan.kind === 'merge') {
      await txn.runAsync(
        `UPDATE pending_transactions SET type = 'TRANSFER', account_id = ?, to_account_id = ?, admin_fee = ?,
           category_id = NULL, merchant = NULL, confidence_score = ?,
           note = 'Dua notifikasi digabung jadi satu transfer' WHERE id = ?`,
        [plan.accountId, plan.toAccountId, plan.adminFee, plan.confidence, plan.pendingId],
      );
      // Keep this leg's external_id so it is never imported again; it is not shown.
      await insert('IGNORED', null, 'Digabung ke transfer', now);
      result = 'merged';
    } else if (plan.kind === 'corroborate') {
      // Fill accounts the first channel could not tell, and record the agreement.
      await txn.runAsync(
        `UPDATE pending_transactions SET confidence_score = ?, account_id = COALESCE(account_id, ?),
           to_account_id = COALESCE(to_account_id, ?), merchant = COALESCE(merchant, ?),
           category_id = COALESCE(category_id, ?) WHERE id = ?`,
        [plan.confidence, c.account_id, c.to_account_id, c.merchant, c.category_id, plan.pendingId],
      );
      await insert('IGNORED', null, 'Sama dengan tangkapan dari saluran lain', now);
      result = 'merged';
    } else if (plan.kind === 'duplicate') {
      await insert('DUPLICATE', plan.transactionId, null, null);
      result = 'duplicate';
    } else {
      await insert('PENDING', null, null, null);
      result = 'inserted';
    }
  });
  if (result !== 'exists') notifyDataChanged('inbox');
  return result;
}

// ─── Review ────────────────────────────────────────────────────────────────

/** Fields the user may correct before approving (the form's "Ubah lalu setujui"). */
export type PendingOverrides = Partial<
  Pick<
    TxInput,
    | 'type'
    | 'amount'
    | 'admin_fee'
    | 'account_id'
    | 'to_account_id'
    | 'category_id'
    | 'merchant'
    | 'note'
    | 'transaction_date'
  >
>;

/**
 * Approves a capture: creates the real transaction (same source + external_id) and moves
 * balances, all in one SQL transaction. Importing never touches balances; this does.
 */
export async function approvePending(
  db: SQLiteDatabase,
  id: string,
  overrides: PendingOverrides = {},
): Promise<string> {
  let txId = '';
  await db.withExclusiveTransactionAsync(async (txn) => {
    const p = await txn.getFirstAsync<PendingTransactionRow>(
      'SELECT * FROM pending_transactions WHERE id = ?',
      [id],
    );
    if (!p) throw new TxError('Tangkapan tidak ditemukan.');
    if (p.status !== 'PENDING' && p.status !== 'DUPLICATE')
      throw new TxError('Tangkapan ini sudah diproses.');
    const accountId = overrides.account_id ?? p.account_id;
    if (!accountId) throw new TxError('Pilih akun dulu sebelum menyetujui.');
    txId = await insertTransactionTxn(txn, {
      type: overrides.type ?? p.type,
      amount: overrides.amount ?? p.amount,
      admin_fee: overrides.admin_fee ?? p.admin_fee,
      account_id: accountId,
      to_account_id:
        overrides.to_account_id !== undefined ? overrides.to_account_id : p.to_account_id,
      category_id: overrides.category_id !== undefined ? overrides.category_id : p.category_id,
      merchant: overrides.merchant !== undefined ? overrides.merchant : p.merchant,
      note: overrides.note !== undefined ? overrides.note : p.note,
      transaction_date: overrides.transaction_date ?? p.transaction_date,
      source: p.source,
      external_id: p.external_id,
    });
    await txn.runAsync(
      "UPDATE pending_transactions SET status = 'APPROVED', matched_transaction_id = ?, resolved_at = ? WHERE id = ?",
      [txId, Date.now(), id],
    );
  });
  notifyDataChanged('inbox', 'transactions', 'accounts');
  return txId;
}

/**
 * "Setujui semua": approves every open PENDING item at or above `minConfidence` that has
 * its accounts filled. Duplicates are left for a manual look. Returns how many.
 */
export async function approveAllConfident(
  db: SQLiteDatabase,
  minConfidence = 0.8,
): Promise<number> {
  const rows = await db.getAllAsync<{ id: string }>(
    `SELECT id FROM pending_transactions
     WHERE status = 'PENDING' AND confidence_score >= ? AND account_id IS NOT NULL
       AND (type <> 'TRANSFER' OR to_account_id IS NOT NULL)
     ORDER BY transaction_date`,
    [minConfidence],
  );
  let n = 0;
  for (const r of rows) {
    try {
      await approvePending(db, r.id);
      n += 1;
    } catch {
      // Leave it in the inbox for manual review.
    }
  }
  return n;
}

export async function ignorePending(db: SQLiteDatabase, id: string): Promise<void> {
  await db.runAsync(
    `UPDATE pending_transactions SET status = 'IGNORED', resolved_at = ? WHERE id = ? AND status IN ${OPEN}`,
    [Date.now(), id],
  );
  notifyDataChanged('inbox');
}

/** Undo for "Abaikan". */
export async function reopenPending(db: SQLiteDatabase, id: string): Promise<void> {
  await db.runAsync(
    "UPDATE pending_transactions SET status = 'PENDING', resolved_at = NULL WHERE id = ? AND status = 'IGNORED'",
    [id],
  );
  notifyDataChanged('inbox');
}

/**
 * Undo of an approval: removes the transaction it created (balances included) and puts the
 * capture back in the inbox, in one SQL transaction.
 */
export async function undoApprove(db: SQLiteDatabase, id: string): Promise<void> {
  await db.withExclusiveTransactionAsync(async (txn) => {
    const p = await txn.getFirstAsync<PendingTransactionRow>(
      "SELECT * FROM pending_transactions WHERE id = ? AND status = 'APPROVED'",
      [id],
    );
    if (!p?.matched_transaction_id) throw new TxError('Persetujuan ini tidak bisa diurungkan.');
    await deleteTransactionTxn(txn, p.matched_transaction_id);
    await txn.runAsync(
      "UPDATE pending_transactions SET status = 'PENDING', resolved_at = NULL WHERE id = ?",
      [id],
    );
  });
  notifyDataChanged('inbox', 'transactions', 'accounts', 'plans');
}
