/**
 * Phase 6: investments (manual prices), net worth and its per-cycle snapshots.
 * Investments are tracked, not traded: recording one never touches account balances.
 */
import { randomUUID } from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';

import { balancesAt, investmentValue, netWorth, type NetWorth } from '@/lib/plans';

import type {
  InvestmentKind,
  InvestmentPriceRow,
  InvestmentRow,
  NetWorthSnapshotRow,
  TransactionType,
} from '../schema';
import { notifyDataChanged } from './events';
import { listDebts } from './plans';
import { TxError } from './transactions';

export interface InvestmentView extends InvestmentRow {
  /** Latest price ×10⁴ at or before the query time (null = none yet). */
  price_e4: number | null;
  price_at: number | null;
  value: number;
}

export async function listInvestments(
  db: SQLiteDatabase,
  opts: { at?: number; includeArchived?: boolean } = {},
): Promise<InvestmentView[]> {
  const at = opts.at ?? Number.MAX_SAFE_INTEGER;
  const rows = await db.getAllAsync<Omit<InvestmentView, 'value'>>(
    `SELECT i.*,
            (SELECT price_e4 FROM investment_prices p WHERE p.investment_id = i.id AND p.recorded_at <= ?
              ORDER BY recorded_at DESC LIMIT 1) AS price_e4,
            (SELECT recorded_at FROM investment_prices p WHERE p.investment_id = i.id AND p.recorded_at <= ?
              ORDER BY recorded_at DESC LIMIT 1) AS price_at
       FROM investments i
      WHERE i.created_at <= ? ${opts.includeArchived ? '' : 'AND i.is_archived = 0'}
      ORDER BY i.kind, i.name`,
    [at, at, at],
  );
  // No price recorded yet: value at cost.
  return rows.map((r) => ({
    ...r,
    value: r.price_e4 !== null ? investmentValue(r.units, r.price_e4) : r.cost_basis,
  }));
}

export function listInvestmentPrices(
  db: SQLiteDatabase,
  investmentId: string,
): Promise<InvestmentPriceRow[]> {
  return db.getAllAsync<InvestmentPriceRow>(
    'SELECT * FROM investment_prices WHERE investment_id = ? ORDER BY recorded_at DESC LIMIT 60',
    [investmentId],
  );
}

export interface InvestmentInput {
  name: string;
  kind: InvestmentKind;
  units: number;
  cost_basis: number;
  platform?: string | null;
  /** Optional current price ×10⁴, recorded with the investment. */
  price_e4?: number | null;
  /** Purchase date (for the SPT recap). */
  created_at?: number;
}

function validate(i: InvestmentInput) {
  if (!i.name.trim()) throw new TxError('Nama investasi wajib diisi.');
  if (!(i.units > 0) || !Number.isFinite(i.units))
    throw new TxError('Jumlah unit harus lebih dari 0.');
  if (!Number.isSafeInteger(i.cost_basis) || i.cost_basis < 0)
    throw new TxError('Modal tidak valid.');
}

export async function createInvestment(db: SQLiteDatabase, i: InvestmentInput): Promise<string> {
  validate(i);
  const id = randomUUID();
  const now = Date.now();
  const created = i.created_at ?? now;
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO investments (id, name, kind, units, cost_basis, platform, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, i.name.trim(), i.kind, i.units, i.cost_basis, i.platform?.trim() || null, created, now],
    );
    if (i.price_e4)
      await db.runAsync(
        'INSERT INTO investment_prices (id, investment_id, price_e4, recorded_at) VALUES (?, ?, ?, ?)',
        [randomUUID(), id, i.price_e4, now],
      );
  });
  notifyDataChanged('plans');
  return id;
}

export async function updateInvestment(db: SQLiteDatabase, id: string, i: InvestmentInput) {
  validate(i);
  await db.runAsync(
    `UPDATE investments SET name = ?, kind = ?, units = ?, cost_basis = ?, platform = ?, updated_at = ?
      WHERE id = ?`,
    [i.name.trim(), i.kind, i.units, i.cost_basis, i.platform?.trim() || null, Date.now(), id],
  );
  notifyDataChanged('plans');
}

export async function recordInvestmentPrice(
  db: SQLiteDatabase,
  id: string,
  priceE4: number,
  at = Date.now(),
) {
  if (!Number.isSafeInteger(priceE4) || priceE4 <= 0) throw new TxError('Harga tidak valid.');
  await db.runAsync(
    'INSERT INTO investment_prices (id, investment_id, price_e4, recorded_at) VALUES (?, ?, ?, ?)',
    [randomUUID(), id, priceE4, at],
  );
  notifyDataChanged('plans');
}

export async function setInvestmentArchived(db: SQLiteDatabase, id: string, archived: boolean) {
  await db.runAsync('UPDATE investments SET is_archived = ?, updated_at = ? WHERE id = ?', [
    archived ? 1 : 0,
    Date.now(),
    id,
  ]);
  notifyDataChanged('plans');
}

export async function deleteInvestment(db: SQLiteDatabase, id: string) {
  await db.runAsync('DELETE FROM investment_prices WHERE investment_id = ?', [id]);
  await db.runAsync('DELETE FROM investments WHERE id = ?', [id]);
  notifyDataChanged('plans');
}

// ─── Net worth ──────────────────────────────────────────────────────────────

export interface NetWorthDetail extends NetWorth {
  accounts: { id: string; name: string; balance: number }[];
  investmentRows: InvestmentView[];
  debtRows: Awaited<ReturnType<typeof listDebts>>;
}

/**
 * Net worth now, or at a past moment `at` (balances rolled back through later
 * transactions; investments at their last price ≤ at; debts by payments ≤ at).
 */
export async function computeNetWorth(db: SQLiteDatabase, at?: number): Promise<NetWorthDetail> {
  const accounts = await db.getAllAsync<{ id: string; name: string; balance: number }>(
    // All accounts: one created after `at` rolls back to 0 through its own transactions.
    'SELECT id, name, balance FROM accounts ORDER BY sort_order, name',
  );
  let accs = accounts;
  if (at !== undefined) {
    const later = await db.getAllAsync<{
      type: TransactionType;
      amount: number;
      admin_fee: number;
      account_id: string;
      to_account_id: string | null;
    }>(
      'SELECT type, amount, admin_fee, account_id, to_account_id FROM transactions WHERE transaction_date > ?',
      [at],
    );
    const map = balancesAt(accounts, later);
    accs = accounts.map((a) => ({ ...a, balance: map.get(a.id) ?? a.balance }));
  }
  const investmentRows = await listInvestments(db, { at, includeArchived: at !== undefined });
  const debtRows = (await listDebts(db, at)).filter((d) => d.remaining > 0);
  const nw = netWorth({
    accountBalances: accs.map((a) => a.balance),
    investmentValues: investmentRows.map((i) => i.value),
    debts: debtRows.map((d) => ({ kind: d.kind, remaining: d.remaining })),
  });
  return { ...nw, accounts: accs, investmentRows, debtRows };
}

export async function saveNetWorthSnapshot(
  db: SQLiteDatabase,
  cycleStart: number,
  nw: Pick<NetWorth, 'assets' | 'liabilities' | 'net'>,
) {
  await db.runAsync(
    `INSERT INTO net_worth_snapshots (cycle_start, assets, liabilities, net, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(cycle_start) DO UPDATE SET assets = excluded.assets, liabilities = excluded.liabilities,
       net = excluded.net, updated_at = excluded.updated_at`,
    [cycleStart, nw.assets, nw.liabilities, nw.net, Date.now()],
  );
}

export function listNetWorthSnapshots(
  db: SQLiteDatabase,
  limit = 12,
): Promise<NetWorthSnapshotRow[]> {
  return db.getAllAsync<NetWorthSnapshotRow>(
    'SELECT * FROM (SELECT * FROM net_worth_snapshots ORDER BY cycle_start DESC LIMIT ?) ORDER BY cycle_start',
    [limit],
  );
}
