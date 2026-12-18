/**
 * Receipt text (OCR output) → total, date, merchant. Pure, no native imports.
 *
 * Indonesian receipts: "GRAND TOTAL", "TOTAL BAYAR", "TOTAL", "JUMLAH"; numbers as
 * 1.234.567 / 1,234,567 / 1234567, sometimes with ",00"; dates dd/mm/yy, dd-mm-yyyy,
 * yyyy-mm-dd or "12 Des 2026".
 */

export interface ReceiptDate {
  year: number;
  /** 0..11 */
  month: number;
  day: number;
}

export interface ParsedReceipt {
  total: number | null;
  date: ReceiptDate | null;
  merchant: string | null;
  /** 0..1, how sure we are about `total`. */
  confidence: number;
}

const NUM_RE = /(?<![\d.,])(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|\d{3,9}(?:[.,]\d{2})?)(?![\d])/g;

/** Parses one money token; treats a trailing 1–2 digit group as decimals. */
export function parseReceiptNumber(token: string): number | null {
  let t = token.trim();
  t = t.replace(/[.,]\d{1,2}$/, '');
  const digits = t.replace(/[.,]/g, '');
  if (!/^\d+$/.test(digits)) return null;
  const n = Number(digits);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

function numbersIn(line: string): number[] {
  const out: number[] = [];
  for (const m of line.matchAll(NUM_RE)) {
    const v = parseReceiptNumber(m[1] ?? '');
    if (v !== null) out.push(v);
  }
  return out;
}

/** Highest priority first. */
const TOTAL_LABELS: { re: RegExp; score: number }[] = [
  { re: /\bgrand\s*total\b/i, score: 1 },
  { re: /\btotal\s*(bayar|belanja|pembayaran|tagihan|harga|rp)\b/i, score: 0.95 },
  { re: /\b(amount\s*due|total\s*due|netto|net\s*total)\b/i, score: 0.9 },
  { re: /\btotal\b/i, score: 0.85 },
  { re: /\b(jumlah|jml|tagihan)\b/i, score: 0.75 },
];

/** Lines that contain a number but are not the amount paid. */
const NOT_TOTAL =
  /\b(sub\s*-?\s*total|total\s*(item|qty|jumlah\s*item|disc|diskon|hemat|ppn)|diskon|discount|hemat|kembali|kembalian|change|tunai|cash|dibayar|bayar\s*tunai|ppn|pajak|tax|service|poin|point|item|qty)\b/i;

function findTotal(lines: string[]): { value: number; score: number } | null {
  let best: { value: number; score: number; index: number } | null = null;
  lines.forEach((line, i) => {
    if (NOT_TOTAL.test(line)) return;
    const label = TOTAL_LABELS.find((l) => l.re.test(line));
    if (!label) return;
    // Amount on the same line, else on the next line (OCR often splits columns).
    const here = numbersIn(line);
    const next = lines[i + 1];
    const value =
      here.length > 0
        ? here[here.length - 1]
        : next && !NOT_TOTAL.test(next)
          ? numbersIn(next).pop()
          : undefined;
    if (value === undefined || value < 100) return;
    // Prefer the higher-priority label; among equals, the later line (totals sit at the bottom).
    if (!best || label.score > best.score || (label.score === best.score && i > best.index)) {
      best = { value, score: label.score, index: i };
    }
  });
  return best;
}

const MONTHS: Record<string, number> = {
  jan: 0,
  januari: 0,
  january: 0,
  feb: 1,
  februari: 1,
  february: 1,
  peb: 1,
  mar: 2,
  maret: 2,
  march: 2,
  apr: 3,
  april: 3,
  mei: 4,
  may: 4,
  jun: 5,
  juni: 5,
  june: 5,
  jul: 6,
  juli: 6,
  july: 6,
  agu: 7,
  agt: 7,
  ags: 7,
  agustus: 7,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  okt: 9,
  oktober: 9,
  oct: 9,
  october: 9,
  nov: 10,
  nopember: 10,
  november: 10,
  des: 11,
  desember: 11,
  dec: 11,
  december: 11,
};

const fullYear = (y: number) => (y < 100 ? 2000 + y : y);

function validDate(year: number, month: number, day: number): ReceiptDate | null {
  if (year < 2000 || year > 2100 || month < 0 || month > 11 || day < 1 || day > 31) return null;
  const d = new Date(Date.UTC(year, month, day));
  return d.getUTCMonth() === month ? { year, month, day } : null;
}

export function findDate(text: string): ReceiptDate | null {
  // yyyy-mm-dd
  for (const m of text.matchAll(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/g)) {
    const d = validDate(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    if (d) return d;
  }
  // dd/mm/yyyy or dd-mm-yy (Indonesian day-first). Times like 12.30.45 fail validation.
  for (const m of text.matchAll(/\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})\b/g)) {
    const d = validDate(fullYear(Number(m[3])), Number(m[2]) - 1, Number(m[1]));
    if (d) return d;
  }
  // 12 Des 2026 / 12-Des-26
  for (const m of text.matchAll(/\b(\d{1,2})[\s-]+([A-Za-z]{3,9})\.?[\s-]+(\d{4}|\d{2})\b/g)) {
    const month = MONTHS[(m[2] ?? '').toLowerCase()];
    if (month === undefined) continue;
    const d = validDate(fullYear(Number(m[3])), month, Number(m[1]));
    if (d) return d;
  }
  return null;
}

const NOT_MERCHANT =
  /\b(jl\.?|jalan|telp|tel\.?|phone|hp|npwp|no\.?|kasir|cashier|struk|receipt|nota|invoice|tanggal|date|wa|whatsapp|www\.|\.com|rt\s*\d|rw\s*\d|kel\.|kec\.|kota|kab\.)\b/i;

function findMerchant(lines: string[]): string | null {
  for (const line of lines.slice(0, 4)) {
    const t = line
      .replace(/[*=_#~|]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const letters = (t.match(/[A-Za-z]/g) ?? []).length;
    if (letters < 3 || letters < t.length * 0.5) continue;
    if (NOT_MERCHANT.test(t)) continue;
    return t.length > 40 ? t.slice(0, 40).trim() : t;
  }
  return null;
}

export function parseReceipt(text: string): ParsedReceipt {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const labelled = findTotal(lines);
  let total = labelled?.value ?? null;
  let confidence = labelled?.score ?? 0;

  if (total === null) {
    // Fallback: largest plausible amount not on a cash/change line.
    const candidates = lines
      .filter((l) => !NOT_TOTAL.test(l))
      .flatMap(numbersIn)
      .filter((n) => n >= 500 && n < 100_000_000);
    if (candidates.length > 0) {
      total = Math.max(...candidates);
      confidence = 0.35;
    }
  }

  return { total, date: findDate(text), merchant: findMerchant(lines), confidence };
}
