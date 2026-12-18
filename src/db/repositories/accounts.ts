import { randomUUID } from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';

import type { AccountRole, AccountRow, AccountType } from '../schema';
import { notifyDataChanged } from './events';
import { adjustBalance, TxError } from './transactions';

export async function listAccounts(
  db: SQLiteDatabase,
  includeArchived = false,
): Promise<AccountRow[]> {
  return db.getAllAsync<AccountRow>(
    `SELECT * FROM accounts ${includeArchived ? '' : 'WHERE is_archived = 0'} ORDER BY sort_order, name`,
  );
}

export async function getAccount(db: SQLiteDatabase, id: string): Promise<AccountRow | null> {
  return db.getFirstAsync<AccountRow>('SELECT * FROM accounts WHERE id = ?', [id]);
}

export interface NewAccount {
  name: string;
  type: AccountType;
  role: AccountRole;
  provider?: string | null;
  /** Recorded as an ADJUSTMENT "Saldo awal" so the history explains the balance. */
  initialBalance?: number;
}

export async function createAccount(db: SQLiteDatabase, a: NewAccount): Promise<string> {
  const name = a.name.trim();
  if (!name) throw new TxError('Nama akun wajib diisi.');
  const id = randomUUID();
  const now = Date.now();
  const max = await db.getFirstAsync<{ m: number | null }>(
    'SELECT MAX(sort_order) AS m FROM accounts',
  );
  await db.runAsync(
    `INSERT INTO accounts (id, name, type, role, provider, balance, sort_order, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)`,
    [id, name, a.type, a.role, a.provider ?? null, (max?.m ?? 0) + 1, now, now],
  );
  if (a.initialBalance) await adjustBalance(db, id, a.initialBalance, 'Saldo awal');
  notifyDataChanged('accounts');
  return id;
}

export async function renameAccount(
  db: SQLiteDatabase,
  id: string,
  name: string,
  role: AccountRole,
): Promise<void> {
  const clean = name.trim();
  if (!clean) throw new TxError('Nama akun wajib diisi.');
  await db.runAsync('UPDATE accounts SET name = ?, role = ?, updated_at = ? WHERE id = ?', [
    clean,
    role,
    Date.now(),
    id,
  ]);
  notifyDataChanged('accounts', 'transactions');
}

/** Archived accounts keep their history but leave pickers and totals. */
export async function setAccountArchived(
  db: SQLiteDatabase,
  id: string,
  archived: boolean,
): Promise<void> {
  await db.runAsync('UPDATE accounts SET is_archived = ?, updated_at = ? WHERE id = ?', [
    archived ? 1 : 0,
    Date.now(),
    id,
  ]);
  notifyDataChanged('accounts');
}
