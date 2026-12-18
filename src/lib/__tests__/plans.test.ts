/// <reference types="jest" />
import { jakartaMidnight } from '../paydayCycle';
import {
  balancesAt,
  budgetStatus,
  debtRemaining,
  dueStatus,
  emergencyTarget,
  goalProgress,
  investmentValue,
  netWorth,
  occurrenceAfter,
  occurrenceOnOrAfter,
  parsePriceE4,
  parseUnits,
  reachedAlertLevels,
  reminderTimes,
} from '../plans';
import { csvField, escapeHtml, transactionsCsv } from '../reports';

const J = (y: number, m: number, d: number, h = 0) => jakartaMidnight(y, m, d) + h * 3_600_000;

describe('budgets', () => {
  it('classifies and reports alert levels once crossed', () => {
    expect(budgetStatus(0, 1_000_000).level).toBe('ok');
    expect(budgetStatus(800_000, 1_000_000).level).toBe('warn');
    expect(budgetStatus(1_000_000, 1_000_000).level).toBe('over');
    expect(reachedAlertLevels(790_000, 1_000_000)).toEqual([]);
    expect(reachedAlertLevels(850_000, 1_000_000)).toEqual([80]);
    expect(reachedAlertLevels(1_200_000, 1_000_000)).toEqual([80, 100]);
  });
});

describe('emergency fund & goals', () => {
  it('targets avg of last 3 non-empty cycles × months', () => {
    expect(emergencyTarget([3_000_000, 4_000_000, 5_000_000, 9_000_000], 6)).toBe(24_000_000);
    expect(emergencyTarget([0, 2_500_000], 3)).toBe(7_500_000);
    expect(emergencyTarget([], 6)).toBe(0);
  });

  it('suggests a per-cycle deposit and an ETA from the recent pace', () => {
    const now = J(2026, 11, 18);
    const p = goalProgress({
      target: 12_000_000,
      saved: 3_000_000,
      deadline: J(2027, 8, 18),
      now,
      contributions: [
        { amount: 1_500_000, at: now - 10 * 86_400_000 },
        { amount: 1_500_000, at: now - 40 * 86_400_000 },
        { amount: 5_000_000, at: now - 400 * 86_400_000 },
      ],
    });
    expect(p.remaining).toBe(9_000_000);
    expect(p.ratio).toBeCloseTo(0.25);
    expect(p.perCycle).toBe(1_000_000); // 9 cycles left
    expect(p.eta).not.toBeNull(); // 1 jt/month pace → ~9 months
    expect(Math.round((p.eta! - now) / (30.44 * 86_400_000))).toBe(9);
  });
});

describe('recurring bills', () => {
  const monthly = { frequency: 'MONTHLY' as const, dueDay: 31, dueMonth: null };
  it('clamps the due day and rolls to the next month', () => {
    expect(occurrenceOnOrAfter(monthly, J(2027, 1, 3, 14))).toBe(J(2027, 1, 28));
    expect(occurrenceAfter(monthly, J(2027, 1, 28))).toBe(J(2027, 2, 31));
    const d20 = { frequency: 'MONTHLY' as const, dueDay: 20, dueMonth: null };
    expect(occurrenceOnOrAfter(d20, J(2026, 11, 20, 23))).toBe(J(2026, 11, 20));
    expect(occurrenceOnOrAfter(d20, J(2026, 11, 21))).toBe(J(2027, 0, 20));
  });

  it('handles yearly bills (e.g. pajak kendaraan)', () => {
    const y = { frequency: 'YEARLY' as const, dueDay: 15, dueMonth: 2 };
    expect(occurrenceOnOrAfter(y, J(2026, 11, 18))).toBe(J(2027, 2, 15));
    expect(occurrenceAfter(y, J(2027, 2, 15))).toBe(J(2028, 2, 15));
  });

  it('labels due status and schedules H-3 / H-0 reminders at 08:00 WIB', () => {
    const due = J(2026, 11, 20);
    expect(dueStatus(due, J(2026, 11, 18, 22)).status).toBe('soon');
    expect(dueStatus(due, J(2026, 11, 20, 9)).status).toBe('today');
    expect(dueStatus(due, J(2026, 11, 21)).status).toBe('overdue');
    expect(reminderTimes(due, J(2026, 11, 16))).toEqual([
      { at: J(2026, 11, 17, 8), daysBefore: 3 },
      { at: J(2026, 11, 20, 8), daysBefore: 0 },
    ]);
    expect(reminderTimes(due, J(2026, 11, 18))).toEqual([
      { at: J(2026, 11, 20, 8), daysBefore: 0 },
    ]);
  });
});

describe('investments, debts & net worth', () => {
  it('parses Indonesian decimals and values units × price', () => {
    expect(parsePriceE4('1.234,5678')).toBe(12_345_678);
    expect(parsePriceE4('1234.5')).toBe(12_345_000);
    expect(parsePriceE4('abc')).toBeNull();
    expect(parseUnits('12,3456')).toBeCloseTo(12.3456);
    expect(parseUnits('0')).toBeNull();
    expect(investmentValue(12.3456, 12_345_678)).toBe(15_241);
    expect(investmentValue(2.5, 1_500_000 * 10_000)).toBe(3_750_000);
  });

  it('sums assets and liabilities', () => {
    expect(debtRemaining(1_000_000, [{ amount: 400_000 }, { amount: 700_000 }])).toBe(0);
    expect(
      netWorth({
        accountBalances: [5_000_000, 250_000],
        investmentValues: [10_000_000],
        debts: [
          { kind: 'RECEIVABLE', remaining: 500_000 },
          { kind: 'PAYLATER', remaining: 1_200_000 },
          { kind: 'DEBT', remaining: 2_000_000 },
        ],
      }),
    ).toEqual({
      cash: 5_250_000,
      investments: 10_000_000,
      receivables: 500_000,
      liabilities: 3_200_000,
      assets: 15_750_000,
      net: 12_550_000,
    });
  });

  it('rolls balances back to a past date', () => {
    const m = balancesAt(
      [
        { id: 'a', balance: 1_000 },
        { id: 'b', balance: 500 },
      ],
      [
        { type: 'TRANSFER', amount: 300, admin_fee: 0, account_id: 'a', to_account_id: 'b' },
        { type: 'EXPENSE', amount: 100, admin_fee: 5, account_id: 'a', to_account_id: null },
      ],
    );
    expect(Object.fromEntries(m)).toEqual({ a: 1_405, b: 200 });
  });
});

describe('exports', () => {
  it('escapes CSV fields and blocks formula injection', () => {
    expect(csvField('Kopi, Susu')).toBe('"Kopi, Susu"');
    expect(csvField('a "b"')).toBe('"a ""b"""');
    expect(csvField('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvField(-5000)).toBe('-5000');
    const csv = transactionsCsv([
      {
        transaction_date: J(2026, 11, 18, 14),
        type: 'EXPENSE',
        amount: 25_000,
        admin_fee: 0,
        account_name: 'ShopeePay',
        to_account_name: null,
        category_name: 'QRIS',
        merchant: 'Kopi',
        note: null,
        source: 'MANUAL',
      },
    ]);
    expect(csv.startsWith('\uFEFFTanggal,')).toBe(true);
    expect(csv).toContain('2026-12-18 14:00,Pengeluaran,25000,0,ShopeePay,,QRIS,Kopi,,MANUAL');
  });

  it('escapes HTML', () => {
    expect(escapeHtml('<img src=x onerror="a">&\'')).toBe(
      '&lt;img src=x onerror=&quot;a&quot;&gt;&amp;&#39;',
    );
  });
});
