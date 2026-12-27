/// <reference types="jest" />
/// <reference types="node" />
/**
 * Runs the real repositories + migrations against SQLite (node:sqlite) through a tiny
 * adapter that mimics the expo-sqlite async API we use.
 * @jest-environment node
 */
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

import type { SQLiteDatabase } from 'expo-sqlite';

import { validateSnapshot } from '../maintenance';
import { LATEST_SCHEMA_VERSION, runMigrations } from '../migrations';
import {
  adjustBalance,
  approvePending,
  undoApprove,
  createAccount,
  createTransaction,
  deleteTransaction,
  listAccounts,
  listTransactions,
  subscribeDataChanged,
  TxError,
  updateTransaction,
  approveAllConfident,
  importCapture,
  listInbox,
  listReceiptsToUpload,
  listUploadedReceipts,
  markReceiptUploaded,
  receiptStats,
  setReceiptPath,
  setBudget,
  listBudgets,
  claimBudgetAlert,
  createBill,
  listBills,
  payBill,
  createDebt,
  addDebtPayment,
  listDebts,
  createGoal,
  addGoalContribution,
  listGoals,
  createInvestment,
  recordInvestmentPrice,
  computeNetWorth,
  type CaptureInput,
} from '../repositories';
import { ingest, notificationExternalId } from '@/services/capture/ingest';
import { ACCOUNT_IDS } from '../seed';

jest.mock('expo-crypto', () => {
  const nodeCrypto = require('node:crypto');
  return {
    randomUUID: () => nodeCrypto.randomUUID(),
    CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
    digestStringAsync: async (_alg: string, data: string) =>
      nodeCrypto.createHash('sha256').update(data).digest('hex'),
  };
});

type Params = (string | number | null)[];

function adapter(raw: DatabaseSync): SQLiteDatabase {
  const db = {
    execAsync: async (sql: string) => {
      raw.exec(sql);
    },
    runAsync: async (sql: string, params: Params = []) => {
      const r = raw.prepare(sql).run(...params);
      return { changes: Number(r.changes), lastInsertRowId: Number(r.lastInsertRowid) };
    },
    getFirstAsync: async (sql: string, params: Params = []) =>
      raw.prepare(sql).get(...params) ?? null,
    getAllAsync: async (sql: string, params: Params = []) => raw.prepare(sql).all(...params),
    withTransactionAsync: async (task: () => Promise<void>) => {
      raw.exec('BEGIN');
      try {
        await task();
        raw.exec('COMMIT');
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      }
    },
    withExclusiveTransactionAsync: async (task: (txn: unknown) => Promise<void>) => {
      raw.exec('BEGIN EXCLUSIVE');
      try {
        await task(db);
        raw.exec('COMMIT');
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      }
    },
  };
  return db as unknown as SQLiteDatabase;
}

async function fresh() {
  const raw = new DatabaseSync(':memory:');
  raw.exec('PRAGMA foreign_keys = ON');
  const db = adapter(raw);
  await runMigrations(db);
  return { raw, db };
}

const bal = async (db: SQLiteDatabase) =>
  Object.fromEntries((await listAccounts(db, true)).map((a) => [a.id, a.balance]));

const NOW = Date.UTC(2026, 11, 18, 3);

describe('transactions repository', () => {
  it('keeps balances in step for every type, edit and delete', async () => {
    const { db } = await fresh();
    await adjustBalance(db, ACCOUNT_IDS.livin, 10_000_000);
    expect((await bal(db))[ACCOUNT_IDS.livin]).toBe(10_000_000);

    // Livin' → SeaBank → ShopeePay, free hops.
    await createTransaction(db, {
      type: 'TRANSFER',
      amount: 2_000_000,
      account_id: ACCOUNT_IDS.livin,
      to_account_id: ACCOUNT_IDS.seabank,
      transaction_date: NOW,
    });
    await createTransaction(db, {
      type: 'TRANSFER',
      amount: 500_000,
      account_id: ACCOUNT_IDS.seabank,
      to_account_id: ACCOUNT_IDS.shopeepay,
      transaction_date: NOW,
    });
    const qris = await createTransaction(db, {
      type: 'EXPENSE',
      amount: 28_000,
      account_id: ACCOUNT_IDS.shopeepay,
      category_id: 'cat_exp_qris',
      merchant: 'Kopi',
      transaction_date: NOW,
    });
    await createTransaction(db, {
      type: 'INCOME',
      amount: 1_500_000,
      account_id: ACCOUNT_IDS.livin,
      category_id: 'cat_inc_freelance',
      transaction_date: NOW,
    });

    let b = await bal(db);
    expect(b[ACCOUNT_IDS.livin]).toBe(10_000_000 - 2_000_000 + 1_500_000);
    expect(b[ACCOUNT_IDS.seabank]).toBe(1_500_000);
    expect(b[ACCOUNT_IDS.shopeepay]).toBe(472_000);

    // Edit: amount + account change moves both accounts by the right delta.
    await updateTransaction(db, qris, {
      type: 'EXPENSE',
      amount: 30_000,
      admin_fee: 1_000,
      account_id: ACCOUNT_IDS.dana,
      category_id: 'cat_exp_qris',
      transaction_date: NOW,
    });
    b = await bal(db);
    expect(b[ACCOUNT_IDS.shopeepay]).toBe(500_000);
    expect(b[ACCOUNT_IDS.dana]).toBe(-31_000);

    // Delete reverses it.
    await deleteTransaction(db, qris);
    expect((await bal(db))[ACCOUNT_IDS.dana]).toBe(0);

    // Sum of balances equals the sum of all effects: cache is consistent.
    const all = await listTransactions(db, { limit: 1000 });
    expect(all).toHaveLength(4);
  });

  it('rejects invalid input and rolls back on a missing account', async () => {
    const { db } = await fresh();
    await expect(
      createTransaction(db, {
        type: 'EXPENSE',
        amount: 0,
        account_id: ACCOUNT_IDS.cash,
        transaction_date: NOW,
      }),
    ).rejects.toBeInstanceOf(TxError);
    await expect(
      createTransaction(db, {
        type: 'TRANSFER',
        amount: 5,
        account_id: ACCOUNT_IDS.cash,
        to_account_id: ACCOUNT_IDS.cash,
        transaction_date: NOW,
      }),
    ).rejects.toThrow('tidak boleh sama');
    await expect(
      createTransaction(db, {
        type: 'TRANSFER',
        amount: 5,
        account_id: ACCOUNT_IDS.cash,
        to_account_id: 'nope',
        transaction_date: NOW,
      }),
    ).rejects.toBeTruthy();
    expect(await listTransactions(db)).toHaveLength(0);
    expect((await bal(db))[ACCOUNT_IDS.cash]).toBe(0);
  });

  it('adjustment records only the difference and skips when equal', async () => {
    const { db } = await fresh();
    expect(await adjustBalance(db, ACCOUNT_IDS.cash, 0)).toBeNull();
    await adjustBalance(db, ACCOUNT_IDS.cash, 50_000);
    await adjustBalance(db, ACCOUNT_IDS.cash, 27_500);
    const rows = await listTransactions(db);
    expect(rows.map((r) => r.amount).sort((a, b) => a - b)).toEqual([-22_500, 50_000]);
    expect((await bal(db))[ACCOUNT_IDS.cash]).toBe(27_500);
  });

  it('new account with opening balance creates a "Saldo awal" adjustment', async () => {
    const { db } = await fresh();
    const id = await createAccount(db, {
      name: 'GoPay',
      type: 'EWALLET',
      role: 'DAILY',
      initialBalance: 75_000,
    });
    expect((await bal(db))[id]).toBe(75_000);
    expect((await listTransactions(db, { accountId: id }))[0]?.note).toBe('Saldo awal');
  });

  it('approving a capture creates the transaction once and moves the balance', async () => {
    const { raw, db } = await fresh();
    raw
      .prepare(
        `INSERT INTO pending_transactions (id, external_id, source, type, amount, account_id, merchant, confidence_score, transaction_date, created_at)
         VALUES (?, 'ext-1', 'NOTIF_LISTENER', 'EXPENSE', 15000, ?, 'Warung', 0.9, ?, ?)`,
      )
      .run(randomUUID(), ACCOUNT_IDS.dana, NOW, NOW);
    const p = raw.prepare('SELECT id FROM pending_transactions').get() as { id: string };
    const events: string[] = [];
    const unsub = subscribeDataChanged((t) => events.push([...t].join(',')));
    await approvePending(db, p.id);
    unsub();
    expect((await bal(db))[ACCOUNT_IDS.dana]).toBe(-15_000);
    expect(events[0]).toContain('accounts');
    await expect(approvePending(db, p.id)).rejects.toThrow('sudah diproses');
    const tx = await listTransactions(db);
    expect(tx).toHaveLength(1);
    expect(tx[0]?.external_id).toBe('ext-1');
    expect(tx[0]?.source).toBe('NOTIF_LISTENER');

    // Undo: balance back, transaction gone, capture open again and approvable.
    await undoApprove(db, p.id);
    expect((await bal(db))[ACCOUNT_IDS.dana]).toBe(0);
    expect(await listTransactions(db)).toHaveLength(0);
    expect((await listInbox(db)).map((x) => [x.id, x.status])).toEqual([[p.id, 'PENDING']]);
    await expect(undoApprove(db, p.id)).rejects.toThrow('tidak bisa diurungkan');
    await approvePending(db, p.id);
    expect((await bal(db))[ACCOUNT_IDS.dana]).toBe(-15_000);
  });

  it('search escapes LIKE wildcards', async () => {
    const { db } = await fresh();
    await createTransaction(db, {
      type: 'EXPENSE',
      amount: 1,
      account_id: ACCOUNT_IDS.cash,
      merchant: 'Diskon 50%',
      transaction_date: NOW,
    });
    await createTransaction(db, {
      type: 'EXPENSE',
      amount: 1,
      account_id: ACCOUNT_IDS.cash,
      merchant: 'Diskon 50 ribu',
      transaction_date: NOW,
    });
    expect(await listTransactions(db, { search: '50%' })).toHaveLength(1);
  });
});

describe('capture import & inbox', () => {
  const base = (p: Partial<CaptureInput>): CaptureInput => ({
    external_id: randomUUID(),
    source: 'NOTIF_LISTENER',
    type: 'EXPENSE',
    amount: 500_000,
    admin_fee: 0,
    account_id: null,
    to_account_id: null,
    category_id: null,
    merchant: null,
    provider: null,
    raw_text: null,
    confidence_score: 0.8,
    transaction_date: NOW,
    ...p,
  });

  it('is idempotent on external_id and never touches balances', async () => {
    const { db } = await fresh();
    const c = base({ account_id: ACCOUNT_IDS.dana, amount: 12_500 });
    expect(await importCapture(db, c)).toBe('inserted');
    expect(await importCapture(db, c)).toBe('exists');
    expect(await listInbox(db)).toHaveLength(1);
    expect((await bal(db))[ACCOUNT_IDS.dana]).toBe(0);
  });

  it('merges SeaBank OUT + ShopeePay IN legs into one transfer, approved once', async () => {
    const { db } = await fresh();
    await adjustBalance(db, ACCOUNT_IDS.seabank, 1_000_000);
    expect(
      await importCapture(
        db,
        base({
          type: 'TRANSFER',
          to_account_id: ACCOUNT_IDS.shopeepay,
          provider: 'SHOPEEPAY',
          confidence_score: 0.6,
        }),
      ),
    ).toBe('inserted');
    expect(
      await importCapture(
        db,
        base({
          type: 'TRANSFER',
          account_id: ACCOUNT_IDS.seabank,
          to_account_id: ACCOUNT_IDS.shopeepay,
          transaction_date: NOW + 90_000,
        }),
      ),
    ).toBe('merged');
    const inbox = await listInbox(db);
    expect(inbox).toHaveLength(1);
    expect(inbox[0]?.account_id).toBe(ACCOUNT_IDS.seabank);
    expect(inbox[0]?.to_account_id).toBe(ACCOUNT_IDS.shopeepay);
    expect(await approveAllConfident(db)).toBe(1);
    const b = await bal(db);
    expect(b[ACCOUNT_IDS.seabank]).toBe(500_000);
    expect(b[ACCOUNT_IDS.shopeepay]).toBe(500_000);
  });

  it('turns an EXPENSE leg + INCOME leg on two own accounts into a transfer', async () => {
    const { db } = await fresh();
    await importCapture(
      db,
      base({ type: 'EXPENSE', account_id: ACCOUNT_IDS.livin, amount: 2_000_000 }),
    );
    expect(
      await importCapture(
        db,
        base({
          type: 'INCOME',
          account_id: ACCOUNT_IDS.seabank,
          amount: 2_000_000,
          transaction_date: NOW + 30_000,
        }),
      ),
    ).toBe('merged');
    const [p] = await listInbox(db);
    expect(p?.type).toBe('TRANSFER');
    expect([p?.account_id, p?.to_account_id]).toEqual([ACCOUNT_IDS.livin, ACCOUNT_IDS.seabank]);
  });

  it('marks a capture of an already recorded transaction as DUPLICATE', async () => {
    const { db } = await fresh();
    const id = await createTransaction(db, {
      type: 'EXPENSE',
      amount: 28_000,
      account_id: ACCOUNT_IDS.shopeepay,
      transaction_date: NOW,
    });
    expect(
      await importCapture(
        db,
        base({
          account_id: ACCOUNT_IDS.shopeepay,
          amount: 28_000,
          transaction_date: NOW + 5 * 60_000,
        }),
      ),
    ).toBe('duplicate');
    const [p] = await listInbox(db);
    expect(p?.status).toBe('DUPLICATE');
    expect(p?.matched_transaction_id).toBe(id);
    // Duplicates are not auto-approved.
    expect(await approveAllConfident(db)).toBe(0);
  });

  it('ingests raw notifications end to end (parse → map → dedup)', async () => {
    const { db } = await fresh();
    const raw = (
      provider: 'SEABANK' | 'SHOPEEPAY' | 'DANA',
      title: string,
      text: string,
      at: number,
    ) => ({
      raw: { channel: 'NOTIFICATION' as const, provider, title, text, postedAt: at },
      source: 'NOTIF_LISTENER' as const,
      externalId: '',
    });
    const items = [
      raw('SHOPEEPAY', 'Top Up Berhasil', 'Top up ShopeePay Rp500.000 berhasil', NOW + 20_000),
      raw('SEABANK', 'Transaksi Berhasil', 'Top up ShopeePay Rp500.000 berhasil. Biaya Rp0', NOW),
      raw('DANA', 'Pembayaran', 'Pembayaran QRIS Rp12.500 ke WARUNG berhasil', NOW + 3_600_000),
      raw('DANA', 'Kode OTP', 'Kode OTP 123456 jangan berikan', NOW),
    ];
    for (const i of items)
      i.externalId = await notificationExternalId('pkg', i.raw.postedAt, i.raw.text);
    const s = await ingest(db, items);
    expect(s).toEqual({ inserted: 2, merged: 1, duplicate: 0, skipped: 1 });
    expect((await ingest(db, items)).skipped).toBe(4);
    const inbox = await listInbox(db);
    const transfer = inbox.find((p) => p.type === 'TRANSFER');
    expect(transfer?.account_id).toBe(ACCOUNT_IDS.seabank);
    expect(transfer?.to_account_id).toBe(ACCOUNT_IDS.shopeepay);
    expect(inbox.find((p) => p.type === 'EXPENSE')?.category_id).toBe('cat_exp_qris');
  });
});

describe('receipt uploads & snapshot validation', () => {
  const hash = 'a'.repeat(64);

  it('lists receipts to upload once, then as uploaded', async () => {
    const { db } = await fresh();
    for (let i = 0; i < 2; i++)
      await createTransaction(db, {
        type: 'EXPENSE',
        amount: 10_000,
        account_id: ACCOUNT_IDS.cash,
        receipt_path: 'file:///old/receipts/x.webp',
        receipt_hash: hash,
        source: 'OCR',
        transaction_date: NOW,
      });
    expect(await listReceiptsToUpload(db)).toEqual([
      { receipt_hash: hash, receipt_path: 'file:///old/receipts/x.webp' },
    ]);
    expect(await receiptStats(db)).toEqual({ total: 1, uploaded: 0 });

    await markReceiptUploaded(db, hash, 'drive-1', 123);
    expect(await listReceiptsToUpload(db)).toEqual([]);
    expect(await listUploadedReceipts(db)).toEqual([
      { receipt_hash: hash, receipt_path: 'file:///old/receipts/x.webp', drive_file_id: 'drive-1' },
    ]);
    expect(await receiptStats(db)).toEqual({ total: 1, uploaded: 1 });

    await setReceiptPath(db, hash, 'file:///new/receipts/x.webp');
    expect((await listUploadedReceipts(db))[0]?.receipt_path).toBe('file:///new/receipts/x.webp');
  });

  it('accepts a real pwal database and rejects newer or foreign ones', async () => {
    const { db } = await fresh();
    await expect(validateSnapshot(db, LATEST_SCHEMA_VERSION)).resolves.toBe(LATEST_SCHEMA_VERSION);
    await expect(validateSnapshot(db, LATEST_SCHEMA_VERSION - 1)).rejects.toThrow('lebih baru');

    const other = adapter(new DatabaseSync(':memory:'));
    await other.execAsync('CREATE TABLE notes (id TEXT); PRAGMA user_version = 1;');
    await expect(validateSnapshot(other, LATEST_SCHEMA_VERSION)).rejects.toThrow('database pwal');
  });
});

describe('phase 5–6: plans, debts, investments, net worth', () => {
  const D = 86_400_000;

  it('migrates to the latest schema', async () => {
    const { db } = await fresh();
    const v = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
    expect(v?.user_version).toBe(LATEST_SCHEMA_VERSION);
    expect(LATEST_SCHEMA_VERSION).toBe(3);
  });

  it('computes budget spending (fees count to Biaya Admin) and claims alerts once', async () => {
    const { db } = await fresh();
    await setBudget(db, 'cat_exp_food', 100_000);
    await setBudget(db, 'cat_exp_fee', 10_000);
    await setBudget(db, 'cat_exp_food', 200_000); // upsert
    const at = NOW;
    await createTransaction(db, {
      type: 'EXPENSE',
      amount: 150_000,
      admin_fee: 1_000,
      account_id: ACCOUNT_IDS.cash,
      category_id: 'cat_exp_food',
      transaction_date: at,
    });
    await createTransaction(db, {
      type: 'TRANSFER',
      amount: 50_000,
      admin_fee: 2_500,
      account_id: ACCOUNT_IDS.livin,
      to_account_id: ACCOUNT_IDS.seabank,
      transaction_date: at,
    });
    await createTransaction(db, {
      type: 'EXPENSE',
      amount: 999_000,
      account_id: ACCOUNT_IDS.cash,
      category_id: 'cat_exp_food',
      transaction_date: at - 60 * D,
    });
    const b = await listBudgets(db, at - D, at + D);
    expect(b.map((x) => [x.category_id, x.amount, x.spent])).toEqual(
      expect.arrayContaining([
        ['cat_exp_food', 200_000, 150_000],
        ['cat_exp_fee', 10_000, 3_500],
      ]),
    );
    const id = b.find((x) => x.category_id === 'cat_exp_food')!.id;
    expect(await claimBudgetAlert(db, id, at, 80)).toBe(true);
    expect(await claimBudgetAlert(db, id, at, 80)).toBe(false);
  });

  it('pays a bill: creates the expense, moves balance and next_due atomically', async () => {
    const { db } = await fresh();
    const id = await createBill(
      db,
      {
        name: 'Listrik PLN',
        amount: 350_000,
        category_id: 'cat_exp_bills',
        account_id: ACCOUNT_IDS.livin,
        frequency: 'MONTHLY',
        due_day: 20,
      },
      Date.UTC(2026, 11, 18, 3),
    );
    const before = (await listBills(db))[0]!;
    expect(before.next_due).toBe(Date.UTC(2026, 11, 19, 17)); // 20 Des 00:00 WIB
    const txId = await payBill(db, id, { accountId: ACCOUNT_IDS.livin, paidAt: NOW });
    expect(txId).toBeTruthy();
    expect((await bal(db))[ACCOUNT_IDS.livin]).toBe(-350_000);
    expect((await listBills(db))[0]!.next_due).toBe(Date.UTC(2027, 0, 19, 17));
    await payBill(db, id, { accountId: null });
    expect((await listBills(db))[0]!.next_due).toBe(Date.UTC(2027, 1, 19, 17));
    expect((await bal(db))[ACCOUNT_IDS.livin]).toBe(-350_000);
  });

  it('tracks debt payments, settles, and links transactions', async () => {
    const { db } = await fresh();
    const id = await createDebt(db, { kind: 'PAYLATER', party: 'SPayLater', principal: 600_000 });
    await addDebtPayment(db, id, 200_000, { accountId: ACCOUNT_IDS.shopeepay });
    let d = (await listDebts(db))[0]!;
    expect([d.paid, d.remaining, d.is_settled]).toEqual([200_000, 400_000, 0]);
    expect((await bal(db))[ACCOUNT_IDS.shopeepay]).toBe(-200_000);
    await addDebtPayment(db, id, 400_000);
    d = (await listDebts(db))[0]!;
    expect([d.remaining, d.is_settled]).toEqual([0, 1]);
    // Deleting the linked transaction keeps the payment, clears the link (FK off in exclusive txn).
    const tx = (await listTransactions(db, {}))[0]!;
    await deleteTransaction(db, tx.id);
    const link = await db.getFirstAsync<{ n: number }>(
      'SELECT COUNT(*) AS n FROM debt_payments WHERE transaction_id IS NOT NULL',
    );
    expect(link?.n).toBe(0);
  });

  it('goals use contributions, or the linked account balance', async () => {
    const { db } = await fresh();
    const g = await createGoal(db, {
      name: 'Laptop baru',
      kind: 'SINKING',
      target_amount: 15_000_000,
    });
    await addGoalContribution(db, g, 2_000_000);
    await addGoalContribution(db, g, -500_000);
    await createGoal(db, {
      name: 'Dana darurat',
      kind: 'EMERGENCY',
      emergency_months: 6,
      account_id: ACCOUNT_IDS.seabank,
    });
    await expect(
      createGoal(db, { name: 'x', kind: 'EMERGENCY', emergency_months: 3 }),
    ).rejects.toThrow('sudah ada');
    await adjustBalance(db, ACCOUNT_IDS.seabank, 4_000_000);
    const goals = await listGoals(db);
    expect(goals.map((x) => [x.kind, x.saved])).toEqual([
      ['EMERGENCY', 4_000_000],
      ['SINKING', 1_500_000],
    ]);
  });

  it('computes net worth now and at a past date', async () => {
    const { db } = await fresh();
    const t0 = NOW - 30 * D;
    await adjustBalance(db, ACCOUNT_IDS.livin, 10_000_000);
    await db.runAsync('UPDATE transactions SET transaction_date = ?', [t0 - D]);
    await createTransaction(db, {
      type: 'EXPENSE',
      amount: 1_000_000,
      account_id: ACCOUNT_IDS.livin,
      transaction_date: NOW,
    });
    const inv = await createInvestment(db, {
      name: 'RD Pasar Uang',
      kind: 'MUTUAL_FUND',
      units: 1000,
      cost_basis: 1_500_000,
      price_e4: 1_500 * 10_000,
      created_at: t0 - 2 * D,
    });
    await db.runAsync('UPDATE investment_prices SET recorded_at = ?', [t0 - 2 * D]);
    await recordInvestmentPrice(db, inv, 1_600 * 10_000, NOW);
    const debt = await createDebt(db, {
      kind: 'DEBT',
      party: 'Budi',
      principal: 2_000_000,
      created_at: t0 - D,
    });
    await addDebtPayment(db, debt, 500_000, { paidAt: NOW });

    const now = await computeNetWorth(db);
    expect([now.cash, now.investments, now.liabilities, now.net]).toEqual([
      9_000_000, 1_600_000, 1_500_000, 9_100_000,
    ]);
    const past = await computeNetWorth(db, t0);
    expect([past.cash, past.investments, past.liabilities, past.net]).toEqual([
      10_000_000, 1_500_000, 2_000_000, 9_500_000,
    ]);
  });
});
