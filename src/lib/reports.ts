/**
 * Export builders (CSV + HTML for expo-print). Pure; every user string is escaped.
 */
import { formatRupiah } from './money';
import type { NetWorth } from './plans';
import { toJakartaDate } from './paydayCycle';

const pad = (n: number) => String(n).padStart(2, '0');

/** "2026-12-18 14:05" in Asia/Jakarta. */
export function jakartaDateTime(ms: number): string {
  const d = toJakartaDate(ms);
  const t = new Date(ms + 7 * 3_600_000);
  return `${d.year}-${pad(d.month + 1)}-${pad(d.day)} ${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}`;
}

/**
 * RFC 4180 field. Also neutralises spreadsheet formula injection (a merchant named
 * "=HYPERLINK(...)" from a notification must not execute in Excel/Sheets).
 */
export function csvField(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return '';
  let s = String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export interface CsvTx {
  transaction_date: number;
  type: string;
  amount: number;
  admin_fee: number;
  account_name: string;
  to_account_name: string | null;
  category_name: string | null;
  merchant: string | null;
  note: string | null;
  source: string;
}

const TYPE_LABEL: Record<string, string> = {
  INCOME: 'Pemasukan',
  EXPENSE: 'Pengeluaran',
  TRANSFER: 'Transfer',
  ADJUSTMENT: 'Penyesuaian',
};

/** Amounts are plain integers (rupiah) so spreadsheets can sum them. BOM for Excel UTF-8. */
export function transactionsCsv(rows: readonly CsvTx[]): string {
  const head = [
    'Tanggal',
    'Jenis',
    'Nominal',
    'Biaya admin',
    'Akun',
    'Ke akun',
    'Kategori',
    'Merchant',
    'Catatan',
    'Sumber',
  ];
  const lines = rows.map((r) =>
    [
      jakartaDateTime(r.transaction_date),
      TYPE_LABEL[r.type] ?? r.type,
      r.amount,
      r.admin_fee,
      r.account_name,
      r.to_account_name,
      r.category_name,
      r.merchant,
      r.note,
      r.source,
    ]
      .map(csvField)
      .join(','),
  );
  return '\uFEFF' + [head.join(','), ...lines].join('\r\n') + '\r\n';
}

export function escapeHtml(s: string | null | undefined): string {
  return (s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
}

const rp = (v: number) => escapeHtml(formatRupiah(v));

const STYLE = `
  body { font-family: -apple-system, Roboto, 'Plus Jakarta Sans', sans-serif; color: #2C2C2C; margin: 32px; }
  h1 { font-size: 22px; margin: 0 0 4px; } .sub { color: #5E5850; margin: 0 0 24px; font-size: 12px; }
  h2 { font-size: 14px; margin: 24px 0 8px; text-transform: uppercase; letter-spacing: .04em; color: #5E5850; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  td, th { padding: 6px 8px; border-bottom: 1px solid #E4DED2; text-align: left; }
  td.n, th.n { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .tot td { font-weight: 700; border-top: 2px solid #2C2C2C; }
  .in { color: #047857; } .out { color: #BE123C; }
  .foot { margin-top: 32px; color: #736D64; font-size: 10px; }
`;

function page(title: string, sub: string, body: string): string {
  return `<!DOCTYPE html><html lang="id"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>${STYLE}</style></head><body>
<h1>${escapeHtml(title)}</h1><p class="sub">${escapeHtml(sub)}</p>${body}
<p class="foot">Dibuat oleh pwal · ${escapeHtml(jakartaDateTime(Date.now()))} WIB · data dari pencatatan pribadi, bukan dokumen resmi.</p>
</body></html>`;
}

export interface CycleReport {
  label: string;
  income: number;
  expense: number;
  byCategory: { name: string; total: number }[];
  topMerchants: { name: string; total: number; count: number }[];
  budgets: { name: string; limit: number; spent: number }[];
}

export function cycleReportHtml(r: CycleReport): string {
  const cats = r.byCategory
    .map((c) => `<tr><td>${escapeHtml(c.name)}</td><td class="n">${rp(c.total)}</td></tr>`)
    .join('');
  const merchants = r.topMerchants
    .map(
      (m) =>
        `<tr><td>${escapeHtml(m.name)}</td><td class="n">${m.count}×</td><td class="n">${rp(m.total)}</td></tr>`,
    )
    .join('');
  const budgets = r.budgets
    .map(
      (b) =>
        `<tr><td>${escapeHtml(b.name)}</td><td class="n">${rp(b.spent)}</td><td class="n">${rp(b.limit)}</td><td class="n">${b.limit > 0 ? Math.round((b.spent / b.limit) * 100) : 0}%</td></tr>`,
    )
    .join('');
  return page(
    'Ringkasan siklus',
    r.label,
    `<table>
      <tr><td>Pemasukan</td><td class="n in">${rp(r.income)}</td></tr>
      <tr><td>Pengeluaran</td><td class="n out">${rp(r.expense)}</td></tr>
      <tr class="tot"><td>Selisih</td><td class="n">${rp(r.income - r.expense)}</td></tr>
    </table>
    ${cats ? `<h2>Pengeluaran per kategori</h2><table>${cats}</table>` : ''}
    ${budgets ? `<h2>Anggaran</h2><table><tr><th>Kategori</th><th class="n">Terpakai</th><th class="n">Batas</th><th class="n">%</th></tr>${budgets}</table>` : ''}
    ${merchants ? `<h2>Merchant teratas</h2><table>${merchants}</table>` : ''}`,
  );
}

export interface SptRecap {
  year: number;
  accounts: { name: string; balance: number }[];
  investments: { name: string; kind: string; units: string; value: number; cost: number }[];
  receivables: { party: string; remaining: number }[];
  liabilities: { party: string; kind: string; remaining: number }[];
  total: NetWorth;
}

/** Year-end recap to help fill SPT "Harta" and "Utang" (values per 31 Desember). */
export function sptRecapHtml(r: SptRecap): string {
  const rows = (items: string[]) => items.join('');
  return page(
    `Rekap harta & utang ${r.year}`,
    `Posisi per 31 Desember ${r.year} (WIB). Investasi memakai harga terakhir yang dicatat sampai tanggal itu.`,
    `<h2>Kas & setara kas</h2><table>${rows(
      r.accounts.map(
        (a) => `<tr><td>${escapeHtml(a.name)}</td><td class="n">${rp(a.balance)}</td></tr>`,
      ),
    )}<tr class="tot"><td>Jumlah</td><td class="n">${rp(r.total.cash)}</td></tr></table>
    <h2>Investasi</h2><table><tr><th>Nama</th><th>Jenis</th><th class="n">Unit</th><th class="n">Harga perolehan</th><th class="n">Nilai</th></tr>${rows(
      r.investments.map(
        (i) =>
          `<tr><td>${escapeHtml(i.name)}</td><td>${escapeHtml(i.kind)}</td><td class="n">${escapeHtml(i.units)}</td><td class="n">${rp(i.cost)}</td><td class="n">${rp(i.value)}</td></tr>`,
      ),
    )}<tr class="tot"><td colspan="4">Jumlah</td><td class="n">${rp(r.total.investments)}</td></tr></table>
    <h2>Piutang</h2><table>${rows(
      r.receivables.map(
        (d) => `<tr><td>${escapeHtml(d.party)}</td><td class="n">${rp(d.remaining)}</td></tr>`,
      ),
    )}<tr class="tot"><td>Jumlah</td><td class="n">${rp(r.total.receivables)}</td></tr></table>
    <h2>Utang</h2><table>${rows(
      r.liabilities.map(
        (d) =>
          `<tr><td>${escapeHtml(d.party)} · ${escapeHtml(d.kind)}</td><td class="n">${rp(d.remaining)}</td></tr>`,
      ),
    )}<tr class="tot"><td>Jumlah</td><td class="n">${rp(r.total.liabilities)}</td></tr></table>
    <h2>Kekayaan bersih</h2><table><tr class="tot"><td>Harta − utang</td><td class="n">${rp(r.total.net)}</td></tr></table>`,
  );
}
