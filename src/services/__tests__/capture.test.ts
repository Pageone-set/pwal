/// <reference types="jest" />
import { parseAmountToken, parseCapture, type RawCapture } from '../capture/parser';
import { combineLegs, planImport, type OpenPending } from '@/lib/captureMatching';
import type { ProviderKey } from '../capture/providers';

const T = Date.UTC(2026, 11, 18, 3, 0);
const notif = (provider: ProviderKey, title: string, text: string): RawCapture => ({
  channel: 'NOTIFICATION',
  provider,
  title,
  text,
  postedAt: T,
});

describe('parseAmountToken', () => {
  it.each([
    ['1.250.000', 1_250_000],
    ['1,250,000', 1_250_000],
    ['25.000,00', 25_000],
    ['9.700.000.00', 9_700_000],
    ['50000', 50_000],
  ])('%s → %d', (t, v) => expect(parseAmountToken(t)).toBe(v));
});

/**
 * Representative messages (not verbatim copies of the apps). Each row:
 * provider, title, text → expected type / amount / legs / merchant.
 */
const CASES: {
  name: string;
  raw: RawCapture;
  type: 'INCOME' | 'EXPENSE' | 'TRANSFER';
  amount: number;
  fee?: number;
  from?: ProviderKey | null;
  to?: ProviderKey | null;
  merchant?: string | null;
  category?: string | null;
}[] = [
  {
    name: 'ShopeePay QRIS payment',
    raw: notif(
      'SHOPEEPAY',
      'Pembayaran Berhasil',
      'Pembayaran QRIS Rp28.000 ke KOPI KENANGAN berhasil.',
    ),
    type: 'EXPENSE',
    amount: 28_000,
    merchant: 'KOPI KENANGAN',
    category: 'cat_exp_qris',
  },
  {
    name: 'DANA QRIS micro',
    raw: notif('DANA', 'Transaksi berhasil', 'Kamu bayar Rp12.500 di WARUNG BU SRI pakai QRIS'),
    type: 'EXPENSE',
    amount: 12_500,
    category: 'cat_exp_qris',
  },
  {
    name: "Livin' salary in",
    raw: notif(
      'MANDIRI',
      'Dana Masuk',
      'Rp9.700.000,00 diterima dari PT IP1 INDONESIA keterangan GAJI DES',
    ),
    type: 'INCOME',
    amount: 9_700_000,
    category: 'cat_inc_salary',
  },
  {
    name: "Livin' → SeaBank transfer (OUT leg)",
    raw: notif(
      'MANDIRI',
      'Transfer Berhasil',
      'Transfer ke SeaBank a.n. SETYA sebesar Rp2.000.000 berhasil. Biaya admin Rp0',
    ),
    type: 'TRANSFER',
    amount: 2_000_000,
    from: 'MANDIRI',
    to: 'SEABANK',
  },
  {
    name: "SeaBank receives from Livin' (IN leg)",
    raw: notif('SEABANK', 'Dana Masuk', 'Kamu menerima Rp2.000.000 dari Bank Mandiri SETYA'),
    type: 'TRANSFER',
    amount: 2_000_000,
    from: 'MANDIRI',
    to: 'SEABANK',
  },
  {
    name: 'SeaBank top-up ShopeePay (OUT leg, free)',
    raw: notif('SEABANK', 'Transaksi Berhasil', 'Top up ShopeePay Rp500.000 berhasil. Biaya Rp0'),
    type: 'TRANSFER',
    amount: 500_000,
    fee: 0,
    from: 'SEABANK',
    to: 'SHOPEEPAY',
  },
  {
    name: 'ShopeePay top-up landed, source unknown',
    raw: notif('SHOPEEPAY', 'Top Up Berhasil', 'Top up ShopeePay Rp500.000 berhasil'),
    type: 'TRANSFER',
    amount: 500_000,
    from: null,
    to: 'SHOPEEPAY',
  },
  {
    name: 'DANA top-up from SeaBank',
    raw: notif('DANA', 'Isi Saldo Berhasil', 'Isi saldo berhasil Rp150.000 dari SeaBank'),
    type: 'TRANSFER',
    amount: 150_000,
    from: 'SEABANK',
    to: 'DANA',
  },
  {
    name: 'Transfer to another person is an expense',
    raw: notif(
      'MANDIRI',
      'Transfer Berhasil',
      'Transfer Rp350.000 ke BUDI SANTOSO berhasil. Biaya admin Rp2.500',
    ),
    type: 'EXPENSE',
    amount: 350_000,
    fee: 2_500,
    merchant: 'BUDI SANTOSO',
  },
  {
    name: 'Freelance income on Livin',
    raw: notif('MANDIRI', 'Transfer Masuk', 'Transfer masuk Rp1.500.000 dari CV KREATIF NUSANTARA'),
    type: 'INCOME',
    amount: 1_500_000,
    merchant: 'CV KREATIF NUSANTARA',
  },
  {
    name: 'PLN token',
    raw: notif('DANA', 'Pembayaran Berhasil', 'Pembayaran Token PLN Rp102.500 berhasil'),
    type: 'EXPENSE',
    amount: 102_500,
    category: 'cat_exp_bills',
  },
  {
    name: 'Cashback received',
    raw: notif('SHOPEEPAY', 'Cashback', 'Cashback Rp2.000 sudah diterima di ShopeePay'),
    type: 'INCOME',
    amount: 2_000,
    category: 'cat_inc_refund',
  },
  // Real notification texts seen on the phone (account number masked).
  {
    name: "real: Livin' money in",
    raw: notif(
      'MANDIRI',
      'Ini Dia Transaksimu',
      "Dana Rp 50.000,00 masuk ke rek. ****1234. Login ke Livin' by Mandiri untuk cek Mutasi Transaksi.",
    ),
    type: 'INCOME',
    amount: 50_000,
  },
  {
    name: 'real: SeaBank realtime transfer out',
    raw: notif(
      'SEABANK',
      'Realtime Transfer',
      'Kamu baru melakukan transfer real-time senilai Rp50.000 pada 18 Dec 2026 20:38. Jika kamu tidak melakukan ini, segera hubungi 1500130.',
    ),
    type: 'EXPENSE',
    amount: 50_000,
  },
  {
    name: 'real: SeaBank QRIS payment, amount without Rp',
    raw: notif(
      'SEABANK',
      'Pembayaran QRIS berhasil',
      'Pembayaran QRIS untuk MBL761577 Wrg Restu Bunda sebesar 17.000 telah berhasil.',
    ),
    type: 'EXPENSE',
    amount: 17_000,
    merchant: 'Wrg Restu Bunda',
    category: 'cat_exp_qris',
  },
  {
    name: 'SeaBank realtime transfer in',
    raw: notif('SEABANK', 'Realtime Transfer', 'Kamu menerima transfer real-time senilai Rp25.000'),
    type: 'INCOME',
    amount: 25_000,
  },
  {
    name: 'email: SeaBank incoming from DANA',
    raw: {
      ...notif('SEABANK', 'Dana Masuk ke Rekening', 'Kamu menerima transfer Rp75.000 dari DANA'),
      channel: 'EMAIL',
    },
    type: 'TRANSFER',
    amount: 75_000,
    from: 'DANA',
    to: 'SEABANK',
  },
  {
    // Footer security tips used to trip the OTP / "jangan berikan" filter.
    name: 'email: Livin\' transfer with security footer',
    raw: {
      ...notif(
        'MANDIRI',
        'Transfer Berhasil',
        'Halo SETYA, Transfer ke SEABANK berhasil. Nominal Rp 200.000,00 Biaya Admin Rp 0,00 ' +
          'Jangan berikan PIN, OTP, atau password kepada siapa pun. Hubungi Mandiri Call 14000. ' +
          'PT Bank Mandiri (Persero) Tbk terdaftar dan diawasi oleh Otoritas Jasa Keuangan. Saldo Rp 9.999.000',
      ),
      channel: 'EMAIL',
    },
    type: 'TRANSFER',
    amount: 200_000,
    from: 'MANDIRI',
    to: 'SEABANK',
  },
  {
    name: 'email: DANA payment, footer mentions pending + promo',
    raw: {
      ...notif(
        'DANA',
        'Pembayaran Berhasil',
        'Pembayaran ke Kopi Kenangan sebesar Rp28.000 berhasil. ' +
          'Butuh bantuan? Transaksi pending atau promo lainnya cek aplikasi DANA. © 2026 DANA',
      ),
      channel: 'EMAIL',
    },
    type: 'EXPENSE',
    amount: 28_000,
    merchant: 'Kopi Kenangan',
  },
];

describe('email footer', () => {
  it('still drops an OTP email whose body is the OTP', () => {
    expect(
      parseCapture({
        ...notif('MANDIRI', 'Kode OTP', 'Kode OTP kamu 123456 untuk transaksi Rp 50.000. Jangan berikan kode ini.'),
        channel: 'EMAIL',
      }),
    ).toBeNull();
  });
});

describe('parseCapture', () => {
  it.each(CASES)('$name', (c) => {
    const p = parseCapture(c.raw);
    expect(p).not.toBeNull();
    if (!p) return;
    expect(p.type).toBe(c.type);
    expect(p.amount).toBe(c.amount);
    if (c.fee !== undefined) expect(p.adminFee).toBe(c.fee);
    if (c.from !== undefined) expect(p.fromProvider).toBe(c.from);
    if (c.to !== undefined) expect(p.toProvider).toBe(c.to);
    if (c.merchant !== undefined) expect(p.merchant).toBe(c.merchant);
    if (c.category !== undefined) expect(p.categoryHint).toBe(c.category);
    expect(p.confidence).toBeGreaterThan(0.3);
    expect(p.confidence).toBeLessThanOrEqual(1);
  });

  it('stages an amount with an unknown direction at low confidence instead of dropping it', () => {
    const p = parseCapture(
      notif('DANA', 'Info Transaksi', 'Transaksi Rp12.000 tercatat di akunmu'),
    );
    expect(p?.type).toBe('EXPENSE');
    expect(p?.amount).toBe(12_000);
    expect(p?.confidence).toBe(0.3);
  });

  it.each([
    ['OTP', notif('MANDIRI', 'Kode OTP', 'Kode OTP Rp: 123456. Jangan berikan kepada siapapun')],
    ['promo', notif('SHOPEEPAY', 'Promo!', 'Diskon s.d. Rp50.000 untuk pembayaran QRIS hari ini')],
    [
      'failed',
      notif('DANA', 'Transaksi gagal', 'Pembayaran Rp20.000 gagal, saldo tidak terpotong'),
    ],
    ['no amount', notif('SEABANK', 'Info', 'Rekeningmu aktif. Selamat menabung!')],
    ['login', notif('MANDIRI', 'Login baru', 'Login baru terdeteksi di perangkat lain')],
    [
      'bare number that is not an amount',
      notif('SEABANK', 'Info', 'Hubungi 1500130 jika ada pertanyaan tentang rekeningmu'),
    ],
  ])('ignores %s', (_n, raw) => expect(parseCapture(raw)).toBeNull());
});

describe('transfer legs & dedup', () => {
  const pending = (p: Partial<OpenPending>): OpenPending => ({
    id: 'p1',
    source: 'NOTIF_LISTENER',
    type: 'EXPENSE',
    amount: 500_000,
    admin_fee: 0,
    account_id: null,
    to_account_id: null,
    transaction_date: T,
    confidence_score: 0.7,
    ...p,
  });

  it('combines compatible legs only', () => {
    expect(
      combineLegs(
        { type: 'TRANSFER', accountId: 'sea', toAccountId: 'spay' },
        { type: 'TRANSFER', accountId: null, toAccountId: 'spay' },
      ),
    ).toEqual({ from: 'sea', to: 'spay' });
    expect(
      combineLegs(
        { type: 'EXPENSE', accountId: 'sea', toAccountId: null },
        { type: 'INCOME', accountId: 'spay', toAccountId: null },
      ),
    ).toEqual({ from: 'sea', to: 'spay' });
    expect(
      combineLegs(
        { type: 'EXPENSE', accountId: 'sea', toAccountId: null },
        { type: 'EXPENSE', accountId: 'spay', toAccountId: null },
      ),
    ).toBeNull();
    expect(
      combineLegs(
        { type: 'TRANSFER', accountId: 'sea', toAccountId: 'spay' },
        { type: 'TRANSFER', accountId: 'sea', toAccountId: 'dana' },
      ),
    ).toBeNull();
    expect(
      combineLegs(
        { type: 'INCOME', accountId: 'sea', toAccountId: null },
        { type: 'EXPENSE', accountId: 'sea', toAccountId: null },
      ),
    ).toBeNull();
  });

  it('merges the second leg of a SeaBank → ShopeePay top-up into one transfer', () => {
    const plan = planImport(
      {
        source: 'NOTIF_LISTENER',
        type: 'TRANSFER',
        amount: 500_000,
        adminFee: 0,
        accountId: 'sea',
        toAccountId: 'spay',
        date: T + 60_000,
        confidence: 0.8,
      },
      [pending({ type: 'TRANSFER', account_id: null, to_account_id: 'spay' })],
      [],
    );
    expect(plan).toEqual({
      kind: 'merge',
      pendingId: 'p1',
      accountId: 'sea',
      toAccountId: 'spay',
      adminFee: 0,
      confidence: 0.9,
    });
  });

  it('does not merge outside ±10 minutes or with another amount', () => {
    const c = {
      source: 'NOTIF_LISTENER',
      type: 'TRANSFER' as const,
      amount: 500_000,
      adminFee: 0,
      accountId: 'sea',
      toAccountId: 'spay',
      date: T,
      confidence: 0.8,
    };
    expect(
      planImport(
        c,
        [pending({ type: 'TRANSFER', to_account_id: 'spay', transaction_date: T + 11 * 60_000 })],
        [],
      ).kind,
    ).toBe('insert');
    expect(
      planImport(c, [pending({ type: 'TRANSFER', to_account_id: 'spay', amount: 500_001 })], [])
        .kind,
    ).toBe('insert');
  });

  it('collapses the same payment seen by notification and email, not two notifications', () => {
    const c = {
      source: 'GMAIL_GAS',
      type: 'EXPENSE' as const,
      amount: 500_000,
      adminFee: 0,
      accountId: 'spay',
      toAccountId: null,
      date: T + 120_000,
      confidence: 0.7,
    };
    expect(planImport(c, [pending({ account_id: 'spay' })], []).kind).toBe('corroborate');
    expect(
      planImport({ ...c, source: 'NOTIF_LISTENER' }, [pending({ account_id: 'spay' })], []).kind,
    ).toBe('insert');
  });

  it('flags a fuzzy duplicate of a recorded transaction, preferring the same account', () => {
    const plan = planImport(
      {
        source: 'NOTIF_LISTENER',
        type: 'EXPENSE',
        amount: 28_000,
        adminFee: 0,
        accountId: 'spay',
        toAccountId: null,
        date: T,
        confidence: 0.8,
      },
      [],
      [
        {
          id: 'other',
          type: 'EXPENSE',
          amount: 28_000,
          account_id: 'dana',
          to_account_id: null,
          transaction_date: T - 60_000,
        },
        {
          id: 'same',
          type: 'EXPENSE',
          amount: 28_000,
          account_id: 'spay',
          to_account_id: null,
          transaction_date: T - 120_000,
        },
      ],
    );
    expect(plan).toEqual({ kind: 'duplicate', transactionId: 'same' });
  });
});

describe('GAS payload validation', () => {
  // Imported lazily: the client pulls in expo-secure-store, mocked here.
  jest.mock('expo-secure-store', () => ({}));
  jest.mock('@/db/repositories', () => ({ setSetting: jest.fn() }));
  const { parseGasPayload, GAS_URL_RE } =
    require('../gas/client') as typeof import('../gas/client');

  it('rejects unauthorized and malformed payloads', () => {
    expect(() => parseGasPayload({ ok: false, error: 'unauthorized' })).toThrow(
      'Kunci rahasia ditolak',
    );
    expect(() => parseGasPayload('nope')).toThrow();
  });

  it('keeps only well-formed items from known providers', () => {
    const items = parseGasPayload({
      ok: true,
      items: [
        { id: '18c2f0a1b2c3d4e5', provider: 'SEABANK', receivedAt: 1, subject: 's', body: 'b' },
        { id: '18c2f0a1b2c3d4e6', provider: 'EVIL', receivedAt: 1, subject: 's', body: 'b' },
        { id: '../../etc', provider: 'DANA', receivedAt: 1, subject: 's', body: 'b' },
        { id: '18c2f0a1b2c3d4e7', provider: 'DANA', receivedAt: 'x', subject: 's', body: 'b' },
      ],
    });
    expect(items.map((i) => i.id)).toEqual(['18c2f0a1b2c3d4e5']);
  });

  it('only accepts Apps Script Web App URLs', () => {
    expect(GAS_URL_RE.test('https://script.google.com/macros/s/AKfycbx_abc-123/exec')).toBe(true);
    expect(GAS_URL_RE.test('https://evil.example.com/macros/s/x/exec')).toBe(false);
    expect(GAS_URL_RE.test('http://script.google.com/macros/s/x/exec')).toBe(false);
  });
});
