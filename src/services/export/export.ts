/**
 * Exports, created on the phone and handed to the Android share sheet (Drive, WhatsApp, email…).
 * Files live in the cache directory only; nothing is uploaded by pwal itself.
 */
import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import type { SQLiteDatabase } from 'expo-sqlite';

import { computeNetWorth, listBudgets, listCategories, listTransactions } from '@/db/repositories';
import { ADMIN_FEE_CATEGORY_ID } from '@/db/seed';
import { formatCycleLabel, jakartaMidnight, type PaydayCycle } from '@/lib/paydayCycle';
import { formatDecimal } from '@/lib/plans';
import { cycleReportHtml, sptRecapHtml, transactionsCsv, type CycleReport } from '@/lib/reports';
import { summarize } from '@/lib/stats';

const INVESTMENT_KIND_ID: Record<string, string> = {
  MUTUAL_FUND: 'Reksa dana',
  STOCK: 'Saham',
  GOLD: 'Emas',
  DEPOSIT: 'Deposito',
  BOND: 'SBN/obligasi',
  CRYPTO: 'Kripto',
  OTHER: 'Lainnya',
};
const DEBT_KIND_ID: Record<string, string> = {
  DEBT: 'Utang',
  PAYLATER: 'Paylater',
  RECEIVABLE: 'Piutang',
};

async function share(uri: string, mimeType: string, title: string) {
  if (!(await Sharing.isAvailableAsync()))
    throw new Error('Berbagi file tidak tersedia di perangkat ini.');
  await Sharing.shareAsync(uri, { mimeType, dialogTitle: title });
}

export async function exportTransactionsCsv(
  db: SQLiteDatabase,
  range: { from?: number; to?: number; label: string },
): Promise<number> {
  const rows = await listTransactions(db, { from: range.from, to: range.to, limit: 1_000_000 });
  const file = new File(Paths.cache, `pwal-transaksi-${range.label}.csv`);
  file.create({ overwrite: true });
  await file.write(transactionsCsv([...rows].reverse()));
  await share(file.uri, 'text/csv', 'Ekspor transaksi');
  return rows.length;
}

export async function buildCycleReport(
  db: SQLiteDatabase,
  cycle: PaydayCycle,
): Promise<CycleReport> {
  const rows = await listTransactions(db, { from: cycle.start, to: cycle.end, limit: 1_000_000 });
  const s = summarize(rows, ADMIN_FEE_CATEGORY_ID);
  const names = new Map((await listCategories(db)).map((c) => [c.id, c.name]));
  const merchants = new Map<string, { total: number; count: number }>();
  for (const r of rows) {
    if (r.type !== 'EXPENSE' || !r.merchant) continue;
    const k = r.merchant.trim();
    const m = merchants.get(k) ?? { total: 0, count: 0 };
    m.total += r.amount + r.admin_fee;
    m.count += 1;
    merchants.set(k, m);
  }
  const budgets = await listBudgets(db, cycle.start, cycle.end);
  return {
    label: `Siklus gaji ${formatCycleLabel(cycle)}`,
    income: s.income,
    expense: s.expense,
    byCategory: s.expenseByCategory.map((c) => ({
      name: names.get(c.categoryId) ?? 'Tanpa kategori',
      total: c.total,
    })),
    topMerchants: [...merchants]
      .map(([name, v]) => ({ name, ...v }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 10),
    budgets: budgets.map((b) => ({ name: b.category_name, limit: b.amount, spent: b.spent })),
  };
}

async function sharePdf(html: string, name: string, title: string) {
  const { uri } = await Print.printToFileAsync({ html });
  // Give the PDF a readable name before sharing.
  const src = new File(uri);
  const dest = new File(Paths.cache, `${name}.pdf`);
  if (dest.exists) dest.delete();
  src.move(dest);
  await share(dest.uri, 'application/pdf', title);
}

export async function exportCyclePdf(db: SQLiteDatabase, cycle: PaydayCycle): Promise<void> {
  const r = await buildCycleReport(db, cycle);
  const d = new Date(cycle.start + 7 * 3_600_000);
  await sharePdf(
    cycleReportHtml(r),
    `pwal-ringkasan-${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`,
    'Ringkasan siklus',
  );
}

/** Position on 31 Dec 23:59:59 WIB of `year`. */
export async function exportSptRecap(db: SQLiteDatabase, year: number): Promise<void> {
  const at = jakartaMidnight(year + 1, 0, 1) - 1;
  const nw = await computeNetWorth(db, at);
  await sharePdf(
    sptRecapHtml({
      year,
      accounts: nw.accounts.map((a) => ({ name: a.name, balance: a.balance })),
      investments: nw.investmentRows.map((i) => ({
        name: i.name,
        kind: INVESTMENT_KIND_ID[i.kind] ?? i.kind,
        units: formatDecimal(i.units, 8),
        value: i.value,
        cost: i.cost_basis,
      })),
      receivables: nw.debtRows
        .filter((d) => d.kind === 'RECEIVABLE')
        .map((d) => ({ party: d.party, remaining: d.remaining })),
      liabilities: nw.debtRows
        .filter((d) => d.kind !== 'RECEIVABLE')
        .map((d) => ({
          party: d.party,
          kind: DEBT_KIND_ID[d.kind] ?? d.kind,
          remaining: d.remaining,
        })),
      total: nw,
    }),
    `pwal-rekap-spt-${year}`,
    `Rekap harta ${year}`,
  );
}
