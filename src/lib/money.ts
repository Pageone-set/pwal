/**
 * Rupiah formatting and parsing. Pure, no React/native imports.
 *
 * Rules (docs/04-rules.md): money is an integer number of rupiah everywhere in logic.
 * Only `formatRupiah()` turns it into text and only `parseRupiahInput()` turns text into it.
 */

/** U+2212 MINUS SIGN: same width as "+" in tabular figures, unlike "-". */
export const MINUS = '\u2212';

/** Largest amount the keypad accepts (9 digits). */
export const MAX_AMOUNT = 999_999_999;

export type SignMode = 'auto' | 'always' | 'never';

export interface FormatOptions {
  /** 'auto': "−" only for negatives. 'always': "+" or "−". 'never': absolute value. */
  sign?: SignMode;
  /** Prefix "Rp " (default true). */
  symbol?: boolean;
  /** "Rp 1,2 jt" / "Rp 812 rb" for tight spaces. */
  compact?: boolean;
}

const group = (n: number): string => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

function compactBody(abs: number): string {
  if (abs >= 1_000_000_000) return `${trim1(abs / 1_000_000_000)} M`;
  if (abs >= 1_000_000) return `${trim1(abs / 1_000_000)} jt`;
  if (abs >= 1_000) return `${Math.floor(abs / 1_000)} rb`;
  return String(abs);
}

/** One decimal, comma separator, no trailing ",0". Truncates so 1.29 jt never shows as 1,3. */
function trim1(v: number): string {
  const t = Math.floor(v * 10) / 10;
  return Number.isInteger(t) ? String(t) : t.toFixed(1).replace('.', ',');
}

export function formatRupiah(amount: number, opts: FormatOptions = {}): string {
  const { sign = 'auto', symbol = true, compact = false } = opts;
  if (!Number.isFinite(amount)) return symbol ? 'Rp –' : '–';
  const n = Math.trunc(amount);
  const abs = Math.abs(n);
  const body = compact ? compactBody(abs) : group(abs);
  const prefix = sign === 'never' ? '' : n < 0 ? MINUS : sign === 'always' && n > 0 ? '+' : '';
  return `${prefix}${symbol ? 'Rp ' : ''}${body}`;
}

/** Digits only, grouped: "1.250.000". For the amount entry display. */
export function formatDigits(amount: number): string {
  return group(Math.abs(Math.trunc(amount)));
}

/**
 * Parses user text into whole rupiah. Accepts "1.250.000", "1,250,000", "Rp 25.000",
 * "25000", "−5.000". Indonesian input never has decimals for rupiah, so both "." and ","
 * are treated as thousands separators. Returns null for empty or invalid input.
 */
export function parseRupiahInput(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  const negative = /^[-\u2212]/.test(trimmed.replace(/^rp\s*/i, ''));
  const digits = trimmed.replace(/[^\d]/g, '');
  if (digits === '') return null;
  const value = Number(digits);
  if (!Number.isSafeInteger(value)) return null;
  return negative ? -value : value;
}

/** Text a screen reader should say for an amount, e.g. "minus 28 ribu rupiah" is left to TTS. */
export function spokenRupiah(amount: number): string {
  const n = Math.trunc(amount);
  return `${n < 0 ? 'minus ' : ''}${group(Math.abs(n))} rupiah`;
}
