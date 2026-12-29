/**
 * What the assistant can look up, and the drafts it can prepare. Read tools only return
 * what a question needs; notes, notification/email text, receipts and account numbers are
 * never included. Draft tools change nothing: the user saves a draft with a tap.
 */
import type { SQLiteDatabase } from 'expo-sqlite';

import {
  computeNetWorth,
  createTransaction,
  listAccounts,
  listBills,
  listBudgets,
  listCategories,
  listGoals,
  listTransactions,
  setBudget,
  type TxInput,
  type TxView,
} from '@/db/repositories';
import type { TransactionType } from '@/db/schema';
import { ADMIN_FEE_CATEGORY_ID } from '@/db/seed';
import { MAX_AMOUNT } from '@/lib/money';
import {
  daysInMonth,
  formatCycleLabel,
  getCycleForDate,
  jakartaMidnight,
  previousCycle,
  startOfJakartaDay,
  toJakartaDate,
  type PaydayCycle,
  type PaydayOptions,
} from '@/lib/paydayCycle';
import { summarize } from '@/lib/stats';

import type { ToolCall, ToolSpec } from './wire';

const DAY_MS = 86_400_000;
const MAX_ROWS = 60;

export interface ToolContext {
  db: SQLiteDatabase;
  payday: PaydayOptions;
  now: number;
}

export type Draft =
  | {
      kind: 'transaction';
      input: TxInput;
      accountName: string;
      toName: string | null;
      categoryName: string | null;
    }
  | {
      kind: 'budget';
      categoryId: string;
      categoryName: string;
      amount: number;
      previous: number | null;
    };

export interface ToolResult {
  data: unknown;
  draft?: Draft;
}

/** Message goes back to the model so it can correct itself. */
export class ToolInputError extends Error {}

const TX_TYPES = { pengeluaran: 'EXPENSE', pemasukan: 'INCOME', transfer: 'TRANSFER' } as const;
const TYPE_LABEL: Record<TransactionType, string> = {
  EXPENSE: 'pengeluaran',
  INCOME: 'pemasukan',
  TRANSFER: 'transfer',
  ADJUSTMENT: 'penyesuaian saldo',
};

const DATE = { type: 'string', description: 'Tanggal WIB, format YYYY-MM-DD' };
const schema = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
});

export const TOOLS: readonly ToolSpec[] = [
  {
    name: 'ringkasan_siklus',
    description:
      'Total pemasukan, pengeluaran, rincian per kategori, dan merchant terbesar per siklus gaji. Pakai jumlah_siklus > 1 untuk membandingkan atau melihat tren.',
    parameters: schema({
      siklus_lalu: {
        type: 'integer',
        description: '0 = siklus berjalan (bawaan), 1 = siklus sebelumnya, dst. Maksimal 12.',
      },
      jumlah_siklus: {
        type: 'integer',
        description: 'Berapa siklus berurutan ke belakang mulai dari siklus_lalu, 1-6. Bawaan 1.',
      },
    }),
  },
  {
    name: 'cari_transaksi',
    description:
      'Daftar transaksi yang cocok, terbaru dulu, beserta jumlah dan total SEMUA yang cocok (total tetap benar walau daftarnya dipotong).',
    parameters: schema({
      dari: DATE,
      sampai: { ...DATE, description: 'Tanggal terakhir (termasuk), format YYYY-MM-DD' },
      jenis: { type: 'string', enum: Object.keys(TX_TYPES) },
      kategori: { type: 'string', description: 'Nama kategori' },
      akun: { type: 'string', description: 'Nama akun' },
      kata_kunci: { type: 'string', description: 'Potongan nama merchant' },
    }),
  },
  {
    name: 'posisi_keuangan',
    description:
      'Saldo tiap akun, kekayaan bersih, nilai investasi, sisa utang, dan progres tujuan/dana darurat saat ini.',
    parameters: schema({}),
  },
  {
    name: 'anggaran_dan_tagihan',
    description:
      'Anggaran per kategori siklus berjalan (batas dan terpakai) serta tagihan rutin aktif dengan jatuh tempo berikutnya.',
    parameters: schema({}),
  },
  {
    name: 'draf_transaksi',
    description:
      'Siapkan draf transaksi saat pengguna minta mencatat sesuatu. TIDAK menyimpan: pengguna harus menekan Simpan pada kartu draf.',
    parameters: schema(
      {
        jenis: { type: 'string', enum: Object.keys(TX_TYPES) },
        nominal: { type: 'integer', description: 'Rupiah bulat, mis. 25000' },
        akun: { type: 'string', description: 'Nama akun sumber (atau penerima untuk pemasukan)' },
        ke_akun: { type: 'string', description: 'Hanya untuk transfer: nama akun tujuan' },
        kategori: { type: 'string', description: 'Nama kategori; tidak dipakai untuk transfer' },
        merchant: { type: 'string', description: 'Nama toko/keterangan singkat' },
        tanggal: { ...DATE, description: 'YYYY-MM-DD, bawaan hari ini' },
        biaya_admin: { type: 'integer', description: 'Rupiah bulat, bawaan 0' },
      },
      ['jenis', 'nominal', 'akun'],
    ),
  },
  {
    name: 'draf_anggaran',
    description:
      'Siapkan draf batas anggaran per siklus untuk satu kategori pengeluaran. TIDAK menyimpan: pengguna harus menekan Simpan.',
    parameters: schema(
      { kategori: { type: 'string' }, nominal: { type: 'integer', description: 'Rupiah bulat' } },
      ['kategori', 'nominal'],
    ),
  },
];

/** Shown while a tool runs. */
export const TOOL_STEP: Record<string, string> = {
  ringkasan_siklus: 'Menghitung siklus gaji…',
  cari_transaksi: 'Membaca transaksi…',
  posisi_keuangan: 'Melihat saldo dan utang…',
  anggaran_dan_tagihan: 'Memeriksa anggaran dan tagihan…',
  draf_transaksi: 'Menyiapkan draf…',
  draf_anggaran: 'Menyiapkan draf…',
};

/** Account/card/phone-like digit runs → ****1234. */
export function maskNumbers(s: string): string {
  return s.replace(/\d(?:[ .-]?\d){6,}/g, (m) => `****${m.replace(/\D/g, '').slice(-4)}`);
}

export function isoDate(ms: number): string {
  const { year, month, day } = toJakartaDate(ms);
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function parseDate(v: unknown, field: string): number | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v));
  const [y, mo, d] = m ? [Number(m[1]), Number(m[2]) - 1, Number(m[3])] : [0, -1, 0];
  if (!m || mo < 0 || mo > 11 || d < 1 || d > daysInMonth(y, mo))
    throw new ToolInputError(`${field} harus tanggal valid YYYY-MM-DD.`);
  return jakartaMidnight(y, mo, d);
}

function int(v: unknown, field: string, min: number, max: number, fallback?: number): number {
  if ((v === undefined || v === null) && fallback !== undefined) return fallback;
  const n = typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < min || n > max)
    throw new ToolInputError(`${field} harus bilangan bulat ${min} sampai ${max}.`);
  return n;
}

function txType(v: unknown): 'EXPENSE' | 'INCOME' | 'TRANSFER' {
  const t = Object.entries(TX_TYPES).find(([k]) => k === v)?.[1];
  if (!t) throw new ToolInputError(`jenis harus salah satu: ${Object.keys(TX_TYPES).join(', ')}.`);
  return t;
}

const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * Exact name first, then one unambiguous partial match. More than one row only when they
 * share the exact name ("Lainnya" exists for both income and expense).
 */
function sameName<T extends { name: string }>(rows: readonly T[], v: unknown, what: string): T[] {
  const q = key(String(v ?? ''));
  const exact = rows.filter((r) => key(r.name) === q);
  if (q && exact.length) return exact;
  const hits = q ? rows.filter((r) => key(r.name).includes(q)) : [];
  if (hits.length === 1) return hits;
  throw new ToolInputError(
    `${what} "${String(v ?? '')}" ${hits.length ? 'cocok dengan beberapa' : 'tidak ada'}. Pilihan: ${rows.map((r) => r.name).join(', ')}.`,
  );
}

function byName<T extends { name: string }>(rows: readonly T[], v: unknown, what: string): T {
  const [row, other] = sameName(rows, v, what);
  if (!row || other) throw new ToolInputError(`${what} "${String(v)}" ada lebih dari satu.`);
  return row;
}

async function cycleReport(ctx: ToolContext, cycle: PaydayCycle) {
  const { db, now } = ctx;
  const [rows, categories] = await Promise.all([
    listTransactions(db, { from: cycle.start, to: cycle.end, limit: 100_000 }),
    listCategories(db),
  ]);
  const s = summarize(rows, ADMIN_FEE_CATEGORY_ID);
  const name = new Map(categories.map((c) => [c.id, c.name]));
  const merchants = new Map<string, { total: number; kali: number }>();
  for (const r of rows) {
    if (r.type !== 'EXPENSE' || !r.merchant) continue;
    const m = merchants.get(r.merchant) ?? { total: 0, kali: 0 };
    merchants.set(r.merchant, { total: m.total + r.amount + r.admin_fee, kali: m.kali + 1 });
  }
  const days = Math.round((cycle.end - cycle.start) / DAY_MS);
  const running = now >= cycle.start && now < cycle.end;
  return {
    siklus: formatCycleLabel(cycle),
    dari: isoDate(cycle.start),
    sampai: isoDate(cycle.end - 1),
    berjalan: running,
    hari_total: days,
    ...(running
      ? { hari_ke: Math.floor((startOfJakartaDay(now) - cycle.start) / DAY_MS) + 1 }
      : {}),
    pemasukan: s.income,
    pengeluaran: s.expense,
    selisih: s.net,
    jumlah_transaksi_pengeluaran: s.expenseCount,
    pengeluaran_per_kategori: s.expenseByCategory.map((c) => ({
      kategori: name.get(c.categoryId) ?? 'Tanpa kategori',
      total: c.total,
    })),
    merchant_terbesar: [...merchants]
      .map(([m, v]) => ({ merchant: maskNumbers(m), ...v }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 8),
  };
}

const txRow = (t: TxView) => ({
  tanggal: isoDate(t.transaction_date),
  jenis: TYPE_LABEL[t.type],
  nominal: t.amount,
  ...(t.admin_fee ? { biaya_admin: t.admin_fee } : {}),
  akun: t.account_name,
  ...(t.to_account_name ? { ke_akun: t.to_account_name } : {}),
  ...(t.category_name ? { kategori: t.category_name } : {}),
  ...(t.merchant ? { merchant: maskNumbers(t.merchant) } : {}),
});

type Handler = (ctx: ToolContext, a: Record<string, unknown>) => Promise<ToolResult>;

const HANDLERS: Record<string, Handler> = {
  ringkasan_siklus: async (ctx, a) => {
    const skip = int(a.siklus_lalu, 'siklus_lalu', 0, 12, 0);
    const count = int(a.jumlah_siklus, 'jumlah_siklus', 1, 6, 1);
    let cycle = getCycleForDate(ctx.now, ctx.payday);
    for (let i = 0; i < skip; i++) cycle = previousCycle(cycle, ctx.payday);
    const out = [];
    for (let i = 0; i < count; i++) {
      out.push(await cycleReport(ctx, cycle));
      cycle = previousCycle(cycle, ctx.payday);
    }
    return { data: { siklus: out } };
  },

  cari_transaksi: async ({ db }, a) => {
    const from = parseDate(a.dari, 'dari');
    const last = parseDate(a.sampai, 'sampai');
    const type = a.jenis ? txType(a.jenis) : undefined;
    const account = a.akun ? byName(await listAccounts(db, true), a.akun, 'Akun') : undefined;
    const categoryIds = a.kategori
      ? sameName(
          await listCategories(db, type === 'TRANSFER' ? undefined : type),
          a.kategori,
          'Kategori',
        ).map((c) => c.id)
      : null;
    const word = String(a.kata_kunci ?? '')
      .trim()
      .toLowerCase();
    const rows = (
      await listTransactions(db, {
        from,
        to: last === undefined ? undefined : last + DAY_MS,
        types: type ? [type] : ['EXPENSE', 'INCOME', 'TRANSFER'],
        accountId: account?.id,
        limit: 100_000,
      })
    ).filter(
      (t) =>
        (!categoryIds || categoryIds.includes(t.category_id ?? '')) &&
        // Merchant only: notes are private and must not even influence the result.
        (!word || (t.merchant ?? '').toLowerCase().includes(word)),
    );
    const sum = (k: TransactionType) => rows.reduce((s, t) => (t.type === k ? s + t.amount : s), 0);
    return {
      data: {
        jumlah_cocok: rows.length,
        total_pengeluaran: sum('EXPENSE'),
        total_pemasukan: sum('INCOME'),
        total_transfer: sum('TRANSFER'),
        total_biaya_admin: rows.reduce((s, t) => s + t.admin_fee, 0),
        ditampilkan: Math.min(rows.length, MAX_ROWS),
        transaksi: rows.slice(0, MAX_ROWS).map(txRow),
      },
    };
  },

  posisi_keuangan: async ({ db }) => {
    const [accounts, nw, goals] = await Promise.all([
      listAccounts(db),
      computeNetWorth(db),
      listGoals(db),
    ]);
    const owed = nw.debtRows.filter((d) => d.kind === 'RECEIVABLE');
    return {
      data: {
        saldo_akun: accounts.map((a) => ({ akun: a.name, saldo: a.balance })),
        kekayaan_bersih: nw.net,
        investasi: nw.investmentRows.map((i) => ({
          nama: i.name,
          nilai: i.value,
          modal: i.cost_basis,
        })),
        utang: nw.debtRows
          .filter((d) => d.kind !== 'RECEIVABLE')
          .map((d) => ({
            kepada: maskNumbers(d.party),
            sisa: d.remaining,
            ...(d.installment_amount ? { cicilan: d.installment_amount } : {}),
            ...(d.due_date ? { jatuh_tempo: isoDate(d.due_date) } : {}),
          })),
        // Other people's names stay on the phone.
        piutang: { jumlah: owed.length, total: owed.reduce((s, d) => s + d.remaining, 0) },
        tujuan: goals.map((g) => ({
          nama: g.name,
          terkumpul: g.saved,
          ...(g.target_amount !== null
            ? { target: g.target_amount }
            : { target: `${g.emergency_months} bulan pengeluaran` }),
          ...(g.deadline ? { tenggat: isoDate(g.deadline) } : {}),
        })),
      },
    };
  },

  anggaran_dan_tagihan: async ({ db, payday, now }) => {
    const cycle = getCycleForDate(now, payday);
    const [budgets, bills] = await Promise.all([
      listBudgets(db, cycle.start, cycle.end),
      listBills(db),
    ]);
    return {
      data: {
        siklus: formatCycleLabel(cycle),
        siklus_berakhir: isoDate(cycle.end - 1),
        anggaran: budgets.map((b) => ({
          kategori: b.category_name,
          batas: b.amount,
          terpakai: b.spent,
          sisa: b.amount - b.spent,
        })),
        tagihan: bills
          .filter((b) => b.is_active)
          .map((b) => ({
            nama: maskNumbers(b.name),
            nominal: b.amount,
            jatuh_tempo: isoDate(b.next_due),
          })),
      },
    };
  },

  draf_transaksi: async ({ db, now }, a) => {
    const type = txType(a.jenis);
    const amount = int(a.nominal, 'nominal', 1, MAX_AMOUNT);
    const fee = int(a.biaya_admin, 'biaya_admin', 0, MAX_AMOUNT, 0);
    const accounts = await listAccounts(db);
    const account = byName(accounts, a.akun, 'Akun');
    const to = type === 'TRANSFER' ? byName(accounts, a.ke_akun, 'Akun tujuan') : null;
    if (to?.id === account.id) throw new ToolInputError('Akun asal dan tujuan harus berbeda.');
    const category =
      type !== 'TRANSFER' && a.kategori
        ? byName(await listCategories(db, type), a.kategori, 'Kategori')
        : null;
    const day = parseDate(a.tanggal, 'tanggal') ?? startOfJakartaDay(now);
    if (day > now) throw new ToolInputError('tanggal tidak boleh di masa depan.');
    const merchant = typeof a.merchant === 'string' ? a.merchant.trim().slice(0, 80) : '';
    const draft: Draft = {
      kind: 'transaction',
      input: {
        type,
        amount,
        admin_fee: type === 'INCOME' ? 0 : fee,
        account_id: account.id,
        to_account_id: to?.id ?? null,
        category_id: category?.id ?? null,
        merchant: merchant || null,
        // Today keeps the current time; other days land at noon.
        transaction_date: day === startOfJakartaDay(now) ? now : day + DAY_MS / 2,
        source: 'MANUAL',
      },
      accountName: account.name,
      toName: to?.name ?? null,
      categoryName: category?.name ?? null,
    };
    return { data: DRAFT_SHOWN, draft };
  },

  draf_anggaran: async ({ db, payday, now }, a) => {
    const amount = int(a.nominal, 'nominal', 1, MAX_AMOUNT);
    const category = byName(await listCategories(db, 'EXPENSE'), a.kategori, 'Kategori');
    const cycle = getCycleForDate(now, payday);
    const old = (await listBudgets(db, cycle.start, cycle.end)).find(
      (b) => b.category_id === category.id,
    );
    return {
      data: DRAFT_SHOWN,
      draft: {
        kind: 'budget',
        categoryId: category.id,
        categoryName: category.name,
        amount,
        previous: old?.amount ?? null,
      },
    };
  },
};

const DRAFT_SHOWN = {
  status: 'Draf ditampilkan ke pengguna, BELUM disimpan. Pengguna harus menekan Simpan.',
};

export async function runTool(
  ctx: ToolContext,
  call: ToolCall,
): Promise<{ output: string; isError: boolean; draft?: Draft }> {
  const handler = Object.hasOwn(HANDLERS, call.name) ? HANDLERS[call.name] : undefined;
  if (!handler) return { output: `Alat "${call.name}" tidak ada.`, isError: true };
  if (!call.input) return { output: 'Argumen bukan objek JSON yang valid.', isError: true };
  try {
    const r = await handler(ctx, call.input);
    return { output: JSON.stringify(r.data), isError: false, draft: r.draft };
  } catch (e) {
    return {
      output: e instanceof ToolInputError ? e.message : 'Gagal membaca data di HP.',
      isError: true,
    };
  }
}

/** Runs only from the user's tap. Returns the transaction id, or null for a budget. */
export async function saveDraft(db: SQLiteDatabase, d: Draft): Promise<string | null> {
  if (d.kind === 'transaction') return createTransaction(db, d.input);
  await setBudget(db, d.categoryId, d.amount);
  return null;
}
