/**
 * Parses a bank / e-wallet notification or email into a transaction guess. Pure: no React,
 * SQLite or native imports, so it runs in jest and could run in GAS as well.
 *
 * Multi-hop rule (CLAUDE.md): money moving between Setya's own accounts
 * (Livin' → SeaBank → ShopeePay/DANA) is a TRANSFER, never an EXPENSE, so it is not
 * counted twice. A message that names another own provider ("Top up ShopeePay",
 * "Transfer ke SeaBank", "dari Livin'") is classified as a transfer leg.
 *
 * Message formats differ per app version; the fixtures in __tests__ are representative,
 * not copies of real notifications. Add real (anonymised) samples there when they show up.
 */

import { PROVIDERS, type ProviderKey } from './providers';

export type CaptureChannel = 'NOTIFICATION' | 'EMAIL';

export interface RawCapture {
  channel: CaptureChannel;
  /** Provider that sent the message (from the package name or email sender). */
  provider: ProviderKey;
  title: string;
  text: string;
  /** Epoch ms the notification was posted / email received. */
  postedAt: number;
}

export interface ParsedCapture {
  type: 'INCOME' | 'EXPENSE' | 'TRANSFER';
  amount: number;
  adminFee: number;
  /** Provider whose message this is. */
  provider: ProviderKey;
  /** Money left this side: OUT (debit) or IN (credit). */
  direction: 'IN' | 'OUT';
  /** TRANSFER only: own-account legs. One side may be unknown (null). */
  fromProvider: ProviderKey | null;
  toProvider: ProviderKey | null;
  merchant: string | null;
  categoryHint: string | null;
  /** 0..1 */
  confidence: number;
}

// ─── Text helpers ──────────────────────────────────────────────────────────

const normalize = (s: string) =>
  s
    .replace(/[\u00A0\u2007\u202F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** "Rp1.250.000", "Rp 1,250,000.00", "IDR 25.000,00", "Rp. 9.700.000" → integer rupiah. */
export function parseAmountToken(token: string): number | null {
  let t = token.replace(/\s/g, '');
  // Drop a trailing 2-digit decimal part (",00" / ".00"): rupiah has no cents.
  t = t.replace(/[.,]\d{2}$/, '');
  const digits = t.replace(/[.,]/g, '');
  if (!/^\d+$/.test(digits)) return null;
  const n = Number(digits);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

const AMOUNT_RE = /(?:Rp\.?|IDR)\s?(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{2})?|\d+(?:[.,]\d{2})?)/gi;

/** "sebesar 17.000" (SeaBank QRIS): no currency sign, so only after an amount word. */
const BARE_AMOUNT_RE =
  /\b(?:sebesar|senilai|nominal|jumlah|total)\s*:?\s*(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{2})?|\d+(?:[.,]\d{2})?)\b/gi;

function amountsIn(text: string): { value: number; index: number }[] {
  const out: { value: number; index: number }[] = [];
  for (const m of text.matchAll(AMOUNT_RE)) {
    const v = parseAmountToken(m[1] ?? '');
    if (v !== null) out.push({ value: v, index: m.index ?? 0 });
  }
  if (out.length === 0) {
    for (const m of text.matchAll(BARE_AMOUNT_RE)) {
      const v = parseAmountToken(m[1] ?? '');
      if (v !== null) out.push({ value: v, index: m.index ?? 0 });
    }
  }
  return out;
}

const FEE_RE =
  /biaya(?:\s+(?:admin|transfer|layanan))?\s*(?::|sebesar)?\s*(?:Rp\.?|IDR)\s?([\d.,]+)/i;

const IGNORE_RE =
  /\b(otp|kode verifikasi|kode rahasia|jangan berikan|password|kata sandi|login baru|masuk ke akun|promo|voucher|diskon s\.?d|cashback s\.?d|gratis ongkir|tagihan akan jatuh tempo|pengingat)\b/i;
const FAILED_RE = /\b(gagal|dibatalkan|ditolak|tidak berhasil|pending)\b/i;

const IN_RE =
  /\b(dana masuk|uang masuk|saldo masuk|transfer masuk|menerima|diterima|terima(?:\s+transfer)?|kredit|credit|top ?up berhasil|isi saldo berhasil|refund|pengembalian dana|cashback)\b/i;
/** "Dana Rp 50.000,00 masuk ke rek." (Livin'): the amount sits between the noun and "masuk". */
const IN_LOOSE_RE =
  /\b(?:dana|uang|saldo|transfer|kiriman)\b[^!?]{0,40}?\bmasuk\b|\bmasuk ke (?:rek|rekening)\b/i;
/** "Kamu baru melakukan transfer real-time senilai Rp50.000" (SeaBank). */
const OUT_VERB_RE =
  /\b(?:melakukan|berhasil melakukan)\s+(?:transfer|pembayaran|pembelian|penarikan|top ?up)\b/i;
/** Transfer kinds without a direction word; outgoing unless the text also says money came in. */
const OUT_GENERIC_RE = /\btransfer\s+(?:real-?time|bi-?fast|online|antar ?bank|ke rekening)\b/i;
const OUT_RE =
  /\b(pembayaran|bayar|membayar|transfer ke|transfer keluar|kirim(?: uang)?|mengirim|debit|tarik tunai|penarikan|pembelian|qris|top ?up (?:ke|shopeepay|dana|gopay|ovo)|isi saldo (?:ke|shopeepay|dana))\b/i;

/** Own providers named in the text, other than `self`. DANA must be upper-case (it is also a word). */
function mentionedProviders(text: string, self: ProviderKey): ProviderKey[] {
  const found: ProviderKey[] = [];
  for (const p of PROVIDERS) {
    if (p.key === self) continue;
    const hit =
      p.key === 'DANA'
        ? /\bDANA\b(?!\s+(?:masuk|keluar|Anda|kamu))/.test(text)
        : p.aliases.some((a) =>
            new RegExp(`\\b${a.replace(/[.*+?^${}()|[\]\\']/g, '\\$&')}`, 'i').test(text),
          );
    if (hit) found.push(p.key);
  }
  return found;
}

function cleanName(s: string | undefined): string | null {
  if (!s) return null;
  const t = s
    // QRIS terminal / merchant id in front of the name ("MBL761577 Wrg Restu Bunda").
    .replace(/^(?:[A-Z]{2,6}\d{4,}|\d{6,})\s+(?=\S)/, '')
    .replace(
      /\s+(berhasil|sukses|telah|sebesar|senilai|nominal|pada|tanggal|via|menggunakan|dengan|dari|ke)\b.*$/i,
      '',
    )
    .replace(/[.,:;!]+$/, '')
    .trim();
  if (t.length < 2 || /^(rp|idr)\b/i.test(t) || /^\d[\d.,]*$/.test(t)) return null;
  return t.length > 60 ? t.slice(0, 60) : t;
}

function merchantOf(text: string, direction: 'IN' | 'OUT'): string | null {
  const patterns =
    direction === 'OUT'
      ? [
          /(?:pembayaran|bayar|membayar)\s+(?:qris\s+)?(?:(?:Rp\.?|IDR)\s?[\d.,]+\s+)?(?:ke|di|kepada|untuk)\s+([^\n]+)/i,
          /(?:transfer|kirim(?: uang)?)\s+(?:(?:Rp\.?|IDR)\s?[\d.,]+\s+)?(?:ke|kepada)\s+([^\n]+)/i,
          /\b(?:merchant|toko)\s*:?\s+([^\n]+)/i,
          /\bdi\s+([A-Z0-9][^\n]+)/,
        ]
      : [/\b(?:dari|pengirim)\s*:?\s+([^\n]+)/i];
  for (const re of patterns) {
    const name = cleanName(re.exec(text)?.[1]);
    if (name) return name;
  }
  return null;
}

function categoryOf(text: string, type: ParsedCapture['type']): string | null {
  if (type === 'INCOME') {
    if (/\b(gaji|payroll|salary)\b/i.test(text)) return 'cat_inc_salary';
    if (/\b(cashback|refund|pengembalian)\b/i.test(text)) return 'cat_inc_refund';
    return null;
  }
  if (type === 'EXPENSE') {
    if (/\bqris\b/i.test(text)) return 'cat_exp_qris';
    if (/\b(pln|listrik|token|pulsa|paket data|indihome|internet|bpjs|pdam)\b/i.test(text))
      return 'cat_exp_bills';
    if (/\b(gojek|gocar|goride|grab|maxim|krl|mrt|transjakarta|tol|parkir)\b/i.test(text))
      return 'cat_exp_transport';
    if (/\b(paylater|cicilan|spaylater|kredivo|akulaku)\b/i.test(text))
      return 'cat_exp_installment';
    return null;
  }
  return null;
}

// ─── Main ──────────────────────────────────────────────────────────────────

/**
 * Footer of a bank / e-wallet email: security tips ("Jangan berikan OTP…"), contact info,
 * legal lines. They would trip IGNORE_RE / FAILED_RE and add stray amounts or provider
 * names, so emails are cut at the first marker that comes after some content.
 */
const EMAIL_FOOTER_RE =
  /\b(?:jangan (?:berikan|memberikan|bagikan|pernah)|demi keamanan|hati-hati (?:terhadap )?penipuan|waspada(?:lah)? (?:terhadap )?penipuan|hubungi (?:kami|call ?center|customer)|butuh bantuan|pusat bantuan|customer care|call center|email ini (?:dikirim|dibuat|merupakan)|this (?:e-?mail|message) (?:is|was)|do not reply|mohon (?:untuk )?tidak membalas|jangan membalas|unsubscribe|berhenti berlangganan|terdaftar dan diawasi|diawasi oleh otoritas jasa keuangan|peserta penjaminan lps|hak cipta|copyright)\b|©/i;
const EMAIL_FOOTER_MIN_INDEX = 30;

export function emailCore(text: string): string {
  const re = new RegExp(EMAIL_FOOTER_RE.source, 'gi');
  for (const m of text.matchAll(re)) {
    if ((m.index ?? 0) >= EMAIL_FOOTER_MIN_INDEX) return text.slice(0, m.index).trim();
  }
  return text;
}

export function parseCapture(raw: RawCapture): ParsedCapture | null {
  const full = normalize(`${raw.title}\n${raw.text}`);
  const text = raw.channel === 'EMAIL' ? emailCore(full) : full;
  if (!text || IGNORE_RE.test(text) || FAILED_RE.test(text)) return null;

  const amounts = amountsIn(text);
  const fee = (() => {
    const m = FEE_RE.exec(text);
    return m ? (parseAmountToken(m[1] ?? '') ?? 0) : 0;
  })();
  // Main amount: the first amount that is not the fee.
  const main = amounts.find((a) => !(fee && a.value === fee && amounts.length > 1));
  if (!main) return null;

  const isIn = IN_RE.test(text) || IN_LOOSE_RE.test(text);
  // "Transfer Rp350.000 ke BUDI": amount between the verb and "ke".
  const isOut =
    OUT_RE.test(text) ||
    OUT_VERB_RE.test(text) ||
    (!isIn && OUT_GENERIC_RE.test(text)) ||
    /\b(transfer|kirim)\b(?!\s+masuk)[^\n]{0,40}?\bke\b/i.test(text);
  // Amount from an allowed bank/e-wallet but no recognisable direction: never drop it silently.
  // Stage it as a low-confidence expense; the inbox shows the raw text and "Ubah" fixes the type.
  const unknownDirection = !isIn && !isOut;

  // Wallet top-up seen from the wallet itself ("Top up Rp50.000 berhasil") is money IN.
  const topUp = /\b(top ?up|isi saldo)\b/i.test(text);
  let direction: 'IN' | 'OUT';
  if (unknownDirection) direction = 'OUT';
  else if (isIn && !isOut) direction = 'IN';
  else if (isOut && !isIn) direction = 'OUT';
  else
    direction =
      topUp &&
      (raw.provider === 'SHOPEEPAY' || raw.provider === 'DANA') &&
      !mentionedProviders(text, raw.provider).some((k) => k === 'SHOPEEPAY' || k === 'DANA')
        ? 'IN'
        : 'OUT';

  const others = mentionedProviders(text, raw.provider);
  let confidence = 0.55;
  if (amounts.length > 0) confidence += 0.15;
  if (isIn !== isOut) confidence += 0.15;

  let type: ParsedCapture['type'];
  let fromProvider: ProviderKey | null = null;
  let toProvider: ProviderKey | null = null;

  if (unknownDirection) {
    type = 'EXPENSE';
  } else if (others.length > 0) {
    type = 'TRANSFER';
    const other = others[0] ?? null;
    if (direction === 'OUT') {
      fromProvider = raw.provider;
      toProvider = other;
    } else {
      fromProvider = other;
      toProvider = raw.provider;
    }
    confidence += 0.1;
  } else if (
    topUp &&
    direction === 'IN' &&
    (raw.provider === 'SHOPEEPAY' || raw.provider === 'DANA')
  ) {
    // Top-up landed but the source is not named: a transfer whose source the inbox fills
    // in (merge with the bank's OUT leg) or the user picks.
    type = 'TRANSFER';
    toProvider = raw.provider;
    confidence -= 0.1;
  } else {
    type = direction === 'IN' ? 'INCOME' : 'EXPENSE';
  }

  const merchant = type === 'TRANSFER' ? null : merchantOf(text, direction);
  if (merchant) confidence += 0.05;
  if (unknownDirection) confidence = 0.3;

  return {
    type,
    amount: main.value,
    // A fee is charged to the sender; on the receiving side it is not ours.
    adminFee: direction === 'OUT' ? fee : 0,
    provider: raw.provider,
    direction,
    fromProvider,
    toProvider,
    merchant,
    categoryHint: categoryOf(text, type),
    confidence: Math.max(0, Math.min(1, Math.round(confidence * 100) / 100)),
  };
}
