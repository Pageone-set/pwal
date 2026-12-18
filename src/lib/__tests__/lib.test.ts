/// <reference types="jest" />
import {
  balanceEffects,
  mergeDeltas,
  reverseEffects,
  validateTx,
  type BalanceTx,
} from '../balance';
import { formatDayLabel, formatTime, greeting } from '../dates';
import { MINUS, formatRupiah, parseRupiahInput } from '../money';
import {
  formatCycleLabel,
  getCycleForDate,
  jakartaMidnight,
  shouldOfferNewCycle,
  type PaydayOptions,
} from '../paydayCycle';
import { spentRatio, summarize } from '../stats';

const H = 60 * 60 * 1000;
const at = (y: number, m: number, d: number, hour = 12) => jakartaMidnight(y, m, d) + hour * H;

describe('money', () => {
  it('formats with grouping, sign and compact', () => {
    expect(formatRupiah(1250000)).toBe('Rp 1.250.000');
    expect(formatRupiah(-28000)).toBe(`${MINUS}Rp 28.000`);
    expect(formatRupiah(500000, { sign: 'always' })).toBe('+Rp 500.000');
    expect(formatRupiah(-28000, { sign: 'never' })).toBe('Rp 28.000');
    expect(formatRupiah(0, { sign: 'always' })).toBe('Rp 0');
    expect(formatRupiah(1_290_000, { compact: true })).toBe('Rp 1,2 jt');
    expect(formatRupiah(6_000_000, { compact: true })).toBe('Rp 6 jt');
    expect(formatRupiah(812_500, { compact: true })).toBe('Rp 812 rb');
  });

  it('parses Indonesian input to whole rupiah', () => {
    expect(parseRupiahInput('1.250.000')).toBe(1250000);
    expect(parseRupiahInput('Rp 25.000')).toBe(25000);
    expect(parseRupiahInput('1,250,000')).toBe(1250000);
    expect(parseRupiahInput(`${MINUS}5.000`)).toBe(-5000);
    expect(parseRupiahInput('-5000')).toBe(-5000);
    expect(parseRupiahInput('')).toBeNull();
    expect(parseRupiahInput('abc')).toBeNull();
  });
});

describe('balance', () => {
  const base = { admin_fee: 0, account_id: 'a', to_account_id: null } as const;

  it('applies the effect table', () => {
    expect(balanceEffects({ ...base, type: 'INCOME', amount: 100 })).toEqual([
      { accountId: 'a', delta: 100 },
    ]);
    expect(balanceEffects({ ...base, type: 'EXPENSE', amount: 100, admin_fee: 2 })).toEqual([
      { accountId: 'a', delta: -102 },
    ]);
    expect(
      balanceEffects({ ...base, type: 'TRANSFER', amount: 500, admin_fee: 0, to_account_id: 'b' }),
    ).toEqual([
      { accountId: 'a', delta: -500 },
      { accountId: 'b', delta: 500 },
    ]);
    expect(balanceEffects({ ...base, type: 'ADJUSTMENT', amount: -22500 })).toEqual([
      { accountId: 'a', delta: -22500 },
    ]);
  });

  it('reverses and merges an edit into one delta per account', () => {
    const before: BalanceTx = { ...base, type: 'EXPENSE', amount: 100 };
    const after: BalanceTx = { ...base, type: 'EXPENSE', amount: 150 };
    expect(mergeDeltas(reverseEffects(before), balanceEffects(after))).toEqual([
      { accountId: 'a', delta: -50 },
    ]);
    expect(mergeDeltas(reverseEffects(before), balanceEffects(before))).toEqual([]);
  });

  it('validates like the table CHECKs', () => {
    expect(validateTx({ ...base, type: 'EXPENSE', amount: 0 })).toBe('amount_zero');
    expect(validateTx({ ...base, type: 'TRANSFER', amount: 5 })).toBe('to_account_missing');
    expect(validateTx({ ...base, type: 'TRANSFER', amount: 5, to_account_id: 'a' })).toBe(
      'same_account',
    );
    expect(validateTx({ ...base, type: 'INCOME', amount: 5, to_account_id: 'b' })).toBe(
      'to_account_not_allowed',
    );
    expect(validateTx({ ...base, type: 'EXPENSE', amount: 1.5 })).toBe('amount_invalid');
    expect(validateTx({ ...base, type: 'ADJUSTMENT', amount: -5 })).toBeNull();
  });
});

describe('stats', () => {
  it('excludes transfers and adjustments, counts fees', () => {
    const s = summarize(
      [
        { type: 'INCOME', amount: 9_700_000, admin_fee: 0, category_id: 'cat_inc_salary' },
        { type: 'EXPENSE', amount: 28_000, admin_fee: 0, category_id: 'qris' },
        { type: 'EXPENSE', amount: 100_000, admin_fee: 2_500, category_id: 'food' },
        { type: 'TRANSFER', amount: 500_000, admin_fee: 6_500, category_id: null },
        { type: 'ADJUSTMENT', amount: -22_500, admin_fee: 0, category_id: null },
      ],
      'fee',
    );
    expect(s.income).toBe(9_700_000);
    expect(s.expense).toBe(28_000 + 100_000 + 2_500 + 6_500);
    expect(s.expenseByCategory[0]).toEqual({ categoryId: 'food', total: 100_000 });
    expect(s.expenseByCategory.find((c) => c.categoryId === 'fee')?.total).toBe(9_000);
    expect(spentRatio({ income: 0, expense: 0 })).toBe(0);
    expect(spentRatio({ income: 100, expense: 250 })).toBe(1);
  });
});

describe('dates', () => {
  const now = at(2026, 11, 18, 9);
  it('labels days and times in Jakarta', () => {
    expect(formatDayLabel(at(2026, 11, 18, 1), now)).toBe('Hari ini');
    expect(formatDayLabel(at(2026, 11, 17, 23), now)).toBe('Kemarin');
    expect(formatDayLabel(at(2026, 11, 10), now)).toBe('10 Des');
    expect(formatDayLabel(at(2025, 0, 2), now)).toBe('2 Jan 2025');
    expect(formatTime(jakartaMidnight(2026, 11, 18) + 10 * H + 15 * 60_000)).toBe('10:15');
    expect(greeting(now)).toBe('Selamat pagi');
  });
});

describe('paydayCycle', () => {
  const opts: PaydayOptions = { paydayDay: 28, autoShiftWeekend: true };

  it('shifts weekend starts to Friday', () => {
    // 28 Nov 2026 is a Saturday → 27 Nov.
    const c = getCycleForDate(at(2026, 11, 18), opts);
    expect(formatCycleLabel(c)).toBe('27 Nov – 27 Des');
    // 28 Feb 2027 is a Sunday → 26 Feb.
    expect(formatCycleLabel(getCycleForDate(at(2027, 1, 27), opts))).toBe('26 Feb – 25 Mar');
  });

  it('lets a manual override replace the nearest computed start', () => {
    const override = jakartaMidnight(2026, 11, 24);
    const c = getCycleForDate(at(2026, 11, 25), { ...opts, overrideStarts: [override] });
    expect(c.start).toBe(override);
    expect(c.isManualOverride).toBe(true);
    const prev = getCycleForDate(at(2026, 11, 23), { ...opts, overrideStarts: [override] });
    expect(prev.end).toBe(override);
  });

  it('offers a new cycle for early salary only', () => {
    const salary = { type: 'INCOME', category_id: 'sal', transaction_date: at(2026, 11, 24) };
    expect(shouldOfferNewCycle(salary, 'sal', opts)).toBe(true);
    expect(shouldOfferNewCycle({ ...salary, category_id: 'x' }, 'sal', opts)).toBe(false);
    expect(
      shouldOfferNewCycle({ ...salary, transaction_date: at(2026, 11, 20) }, 'sal', opts),
    ).toBe(false);
  });
});
