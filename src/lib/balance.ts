/**
 * The single source of truth for how a transaction moves account balances.
 * Pure: repositories call these inside one SQL transaction.
 *
 *   INCOME      account += amount
 *   EXPENSE     account -= amount + admin_fee
 *   TRANSFER    account -= amount + admin_fee ; to_account += amount
 *   ADJUSTMENT  account += amount (signed)
 */

export type TxType = 'INCOME' | 'EXPENSE' | 'TRANSFER' | 'ADJUSTMENT';

export interface BalanceTx {
  type: TxType;
  amount: number;
  admin_fee: number;
  account_id: string;
  to_account_id: string | null;
}

export interface BalanceDelta {
  accountId: string;
  delta: number;
}

export function balanceEffects(tx: BalanceTx): BalanceDelta[] {
  switch (tx.type) {
    case 'INCOME':
      return [{ accountId: tx.account_id, delta: tx.amount }];
    case 'EXPENSE':
      return [{ accountId: tx.account_id, delta: -(tx.amount + tx.admin_fee) }];
    case 'TRANSFER':
      if (!tx.to_account_id) throw new Error('TRANSFER requires to_account_id');
      return [
        { accountId: tx.account_id, delta: -(tx.amount + tx.admin_fee) },
        { accountId: tx.to_account_id, delta: tx.amount },
      ];
    case 'ADJUSTMENT':
      return [{ accountId: tx.account_id, delta: tx.amount }];
  }
}

/** Effects that undo `tx` (delete, or the "before" half of an edit). */
export function reverseEffects(tx: BalanceTx): BalanceDelta[] {
  return balanceEffects(tx).map((e) => ({ accountId: e.accountId, delta: -e.delta }));
}

/** Sums deltas per account and drops zeros, so an edit touches each account once. */
export function mergeDeltas(...lists: BalanceDelta[][]): BalanceDelta[] {
  const totals = new Map<string, number>();
  for (const list of lists) {
    for (const { accountId, delta } of list)
      totals.set(accountId, (totals.get(accountId) ?? 0) + delta);
  }
  return [...totals].filter(([, d]) => d !== 0).map(([accountId, delta]) => ({ accountId, delta }));
}

export type ValidationError =
  | 'amount_invalid'
  | 'amount_zero'
  | 'fee_invalid'
  | 'account_missing'
  | 'to_account_missing'
  | 'same_account'
  | 'to_account_not_allowed';

/** Mirrors the table CHECKs so the UI can explain a problem before SQLite rejects it. */
export function validateTx(tx: BalanceTx): ValidationError | null {
  if (!Number.isSafeInteger(tx.amount)) return 'amount_invalid';
  if (tx.type !== 'ADJUSTMENT' && tx.amount <= 0) return 'amount_zero';
  if (tx.type === 'ADJUSTMENT' && tx.amount === 0) return 'amount_zero';
  if (!Number.isSafeInteger(tx.admin_fee) || tx.admin_fee < 0) return 'fee_invalid';
  if (!tx.account_id) return 'account_missing';
  if (tx.type === 'TRANSFER') {
    if (!tx.to_account_id) return 'to_account_missing';
    if (tx.to_account_id === tx.account_id) return 'same_account';
  } else if (tx.to_account_id) {
    return 'to_account_not_allowed';
  }
  return null;
}

export const VALIDATION_MESSAGES: Record<ValidationError, string> = {
  amount_invalid: 'Nominal tidak valid.',
  amount_zero: 'Isi nominal dulu.',
  fee_invalid: 'Biaya admin tidak valid.',
  account_missing: 'Pilih akun.',
  to_account_missing: 'Pilih akun tujuan.',
  same_account: 'Akun asal dan tujuan tidak boleh sama.',
  to_account_not_allowed: 'Akun tujuan hanya untuk transfer.',
};
