/**
 * SQLite schema: row types + DDL.
 *
 * Conventions (see CLAUDE.md → "Data rules"):
 * - Money is INTEGER in the smallest currency unit (IDR = whole rupiah). Never REAL.
 * - Primary keys are TEXT UUIDs (expo-crypto randomUUID) so backups/restores and a
 *   future multi-device merge never collide on autoincrement ids.
 * - Timestamps are INTEGER epoch milliseconds (UTC). Format only in the UI layer.
 * - Booleans are INTEGER 0/1.
 */

// ─── Enums ──────────────────────────────────────────────────────────────────

export const ACCOUNT_TYPES = ['BANK', 'EWALLET', 'CASH'] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];

/** Role in the money flow: Livin' (PAYROLL) → SeaBank (HUB) → ShopeePay/DANA (DAILY). */
export const ACCOUNT_ROLES = ['PAYROLL', 'HUB', 'DAILY', 'SECONDARY'] as const;
export type AccountRole = (typeof ACCOUNT_ROLES)[number];

export const CATEGORY_TYPES = ['INCOME', 'EXPENSE'] as const;
export type CategoryType = (typeof CATEGORY_TYPES)[number];

/**
 * ADJUSTMENT is the "Sesuaikan Saldo" (balance reconciliation) entry: it changes the
 * account balance but is excluded from every income/expense statistic.
 */
export const TRANSACTION_TYPES = ['INCOME', 'EXPENSE', 'TRANSFER', 'ADJUSTMENT'] as const;
export type TransactionType = (typeof TRANSACTION_TYPES)[number];

export const TRANSACTION_SOURCES = ['MANUAL', 'OCR', 'NOTIF_LISTENER', 'GMAIL_GAS'] as const;
export type TransactionSource = (typeof TRANSACTION_SOURCES)[number];

/** Sources that can fill the staging inbox. */
export const CAPTURE_SOURCES = ['NOTIF_LISTENER', 'GMAIL_GAS'] as const;
export type CaptureSource = (typeof CAPTURE_SOURCES)[number];

/**
 * DUPLICATE = fuzzy-matched to an existing transaction (same amount, ±10 min); the user
 * can still override it. IGNORED = dismissed by the user.
 */
export const PENDING_STATUSES = ['PENDING', 'APPROVED', 'IGNORED', 'DUPLICATE'] as const;
export type PendingStatus = (typeof PENDING_STATUSES)[number];

/** Fuzzy duplicate window for inbox items: same amount within ±10 minutes. */
export const DUPLICATE_WINDOW_MS = 10 * 60 * 1000;

// ─── Row types (exactly what SELECT * returns) ──────────────────────────────

export interface AccountRow {
  id: string;
  name: string;
  type: AccountType;
  role: AccountRole;
  /**
   * Parser key used by the notification listener / GAS bridge to map a capture to this
   * account, e.g. 'MANDIRI', 'SEABANK', 'SHOPEEPAY', 'DANA'. Null for cash.
   */
  provider: string | null;
  /** Cached running balance, maintained by the transaction repository. */
  balance: number;
  currency: string;
  is_archived: 0 | 1;
  sort_order: number;
  created_at: number;
  updated_at: number;
}

export interface CategoryRow {
  id: string;
  name: string;
  type: CategoryType;
  icon: string;
  color: string;
  is_system: 0 | 1;
  sort_order: number;
}

export interface TransactionRow {
  id: string;
  type: TransactionType;
  /**
   * Positive for INCOME/EXPENSE/TRANSFER (direction comes from `type`).
   * Signed for ADJUSTMENT: +500 raises the balance, -500 lowers it.
   */
  amount: number;
  /** Fee charged to the source account on top of `amount` (mainly TRANSFER). */
  admin_fee: number;
  account_id: string;
  to_account_id: string | null;
  category_id: string | null;
  merchant: string | null;
  note: string | null;
  receipt_path: string | null;
  receipt_hash: string | null;
  source: TransactionSource;
  external_id: string | null;
  transaction_date: number;
  created_at: number;
  updated_at: number;
}

export interface PendingTransactionRow {
  id: string;
  /**
   * Idempotency key: Gmail message id (GAS) or a hash of package + post time + text
   * (notification listener).
   */
  external_id: string;
  source: CaptureSource;
  /** Parser's guess. Hub legs (e.g. SeaBank → ShopeePay) are detected as TRANSFER. */
  type: Exclude<TransactionType, 'ADJUSTMENT'>;
  amount: number;
  admin_fee: number;
  account_id: string | null;
  to_account_id: string | null;
  category_id: string | null;
  merchant: string | null;
  note: string | null;
  /** Provider key as parsed, e.g. "MANDIRI", "DANA". */
  provider: string | null;
  /** Notification text or email subject + snippet, kept for review. Never logged. */
  raw_text: string | null;
  /** Parser confidence 0..1 (not money, so REAL is fine). */
  confidence_score: number;
  transaction_date: number;
  status: PendingStatus;
  /** Set when fuzzy-matched to an existing transaction, or after approval. */
  matched_transaction_id: string | null;
  created_at: number;
  resolved_at: number | null;
}

/**
 * One row per started reporting period. Rows are written when a cycle begins, either
 * computed (payday day + weekend shift) or by the "Gaji sudah masuk" banner (manual).
 * A cycle ends where the next one starts; `end_date` is the planned exclusive end.
 */
export interface PaydayCycleRow {
  id: string;
  /** Epoch ms of 00:00 Asia/Jakarta on the first day. */
  start_date: number;
  /** Epoch ms of 00:00 Asia/Jakarta the day after the last day (exclusive). */
  end_date: number;
  is_manual_override: 0 | 1;
  created_at: number;
}

export interface SettingRow {
  key: string;
  value: string;
  updated_at: number;
}

export interface ReceiptUploadRow {
  receipt_hash: string;
  drive_file_id: string;
  size_bytes: number;
  uploaded_at: number;
}

// ─── Settings keys ──────────────────────────────────────────────────────────

export const SETTING_KEYS = {
  paydayCycleDay: 'payday_cycle_day',
  autoShiftWeekend: 'auto_shift_weekend',
  lastDbBackupAt: 'last_db_backup_at',
  lastGasSyncAt: 'last_gas_sync_at',
  biometricEnabled: 'biometric_enabled',
  /** Android FLAG_SECURE: blocks screenshots and blurs the app in recents. */
  screenSecure: 'screen_secure',
  themeMode: 'theme_mode',
  hideAmounts: 'hide_amounts',
  /** Id of the salary transaction whose "Gaji sudah masuk" banner was dismissed. */
  salaryBannerDismissed: 'salary_banner_dismissed',
  /** Local notifications for bills (H-3, H-0) and budgets (80%, 100%). */
  remindersEnabled: 'reminders_enabled',
} as const;
export type SettingKey = (typeof SETTING_KEYS)[keyof typeof SETTING_KEYS];

export const DEFAULT_SETTINGS: Record<SettingKey, string> = {
  payday_cycle_day: '28',
  auto_shift_weekend: '1',
  last_db_backup_at: '',
  last_gas_sync_at: '',
  biometric_enabled: '0',
  screen_secure: '1',
  theme_mode: 'system',
  hide_amounts: '0',
  salary_banner_dismissed: '',
  reminders_enabled: '1',
};

// ─── DDL ────────────────────────────────────────────────────────────────────

const inList = (values: readonly string[]) => values.map((v) => `'${v}'`).join(', ');

export const DDL_V1 = `
CREATE TABLE IF NOT EXISTS accounts (
  id          TEXT PRIMARY KEY NOT NULL,
  name        TEXT NOT NULL,
  type        TEXT NOT NULL CHECK (type IN (${inList(ACCOUNT_TYPES)})),
  role        TEXT NOT NULL DEFAULT 'SECONDARY' CHECK (role IN (${inList(ACCOUNT_ROLES)})),
  provider    TEXT,
  balance     INTEGER NOT NULL DEFAULT 0,
  currency    TEXT NOT NULL DEFAULT 'IDR',
  is_archived INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0, 1)),
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS categories (
  id         TEXT PRIMARY KEY NOT NULL,
  name       TEXT NOT NULL,
  type       TEXT NOT NULL CHECK (type IN (${inList(CATEGORY_TYPES)})),
  icon       TEXT NOT NULL,
  color      TEXT NOT NULL,
  is_system  INTEGER NOT NULL DEFAULT 0 CHECK (is_system IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE (name, type)
);

CREATE TABLE IF NOT EXISTS transactions (
  id               TEXT PRIMARY KEY NOT NULL,
  type             TEXT NOT NULL CHECK (type IN (${inList(TRANSACTION_TYPES)})),
  amount           INTEGER NOT NULL CHECK (amount >= 0 OR type = 'ADJUSTMENT'),
  admin_fee        INTEGER NOT NULL DEFAULT 0 CHECK (admin_fee >= 0),
  account_id       TEXT NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  to_account_id    TEXT REFERENCES accounts(id) ON DELETE RESTRICT,
  category_id      TEXT REFERENCES categories(id) ON DELETE SET NULL,
  merchant         TEXT,
  note             TEXT,
  receipt_path     TEXT,
  receipt_hash     TEXT,
  source           TEXT NOT NULL DEFAULT 'MANUAL' CHECK (source IN (${inList(TRANSACTION_SOURCES)})),
  external_id      TEXT UNIQUE,
  transaction_date INTEGER NOT NULL,
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL,
  CHECK (
    (type = 'TRANSFER' AND to_account_id IS NOT NULL AND to_account_id <> account_id)
    OR (type <> 'TRANSFER' AND to_account_id IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_tx_date          ON transactions (transaction_date DESC);
CREATE INDEX IF NOT EXISTS idx_tx_account_date  ON transactions (account_id, transaction_date DESC);
CREATE INDEX IF NOT EXISTS idx_tx_to_account    ON transactions (to_account_id) WHERE to_account_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_tx_category_date ON transactions (category_id, transaction_date DESC);
CREATE INDEX IF NOT EXISTS idx_tx_type_date     ON transactions (type, transaction_date DESC);
CREATE INDEX IF NOT EXISTS idx_tx_amount_date   ON transactions (amount, transaction_date);
CREATE INDEX IF NOT EXISTS idx_tx_receipt_hash  ON transactions (receipt_hash) WHERE receipt_hash IS NOT NULL;

CREATE TABLE IF NOT EXISTS pending_transactions (
  id                     TEXT PRIMARY KEY NOT NULL,
  external_id            TEXT NOT NULL UNIQUE,
  source                 TEXT NOT NULL CHECK (source IN (${inList(CAPTURE_SOURCES)})),
  type                   TEXT NOT NULL CHECK (type IN ('INCOME', 'EXPENSE', 'TRANSFER')),
  amount                 INTEGER NOT NULL CHECK (amount >= 0),
  admin_fee              INTEGER NOT NULL DEFAULT 0 CHECK (admin_fee >= 0),
  account_id             TEXT REFERENCES accounts(id) ON DELETE SET NULL,
  to_account_id          TEXT REFERENCES accounts(id) ON DELETE SET NULL,
  category_id            TEXT REFERENCES categories(id) ON DELETE SET NULL,
  merchant               TEXT,
  note                   TEXT,
  provider               TEXT,
  raw_text               TEXT,
  confidence_score       REAL NOT NULL DEFAULT 0 CHECK (confidence_score BETWEEN 0 AND 1),
  transaction_date       INTEGER NOT NULL,
  status                 TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN (${inList(PENDING_STATUSES)})),
  matched_transaction_id TEXT REFERENCES transactions(id) ON DELETE SET NULL,
  created_at             INTEGER NOT NULL,
  resolved_at            INTEGER
);

CREATE INDEX IF NOT EXISTS idx_pending_status_date ON pending_transactions (status, transaction_date DESC);
CREATE INDEX IF NOT EXISTS idx_pending_amount_date ON pending_transactions (amount, transaction_date);

CREATE TABLE IF NOT EXISTS payday_cycles (
  id                 TEXT PRIMARY KEY NOT NULL,
  start_date         INTEGER NOT NULL UNIQUE,
  end_date           INTEGER NOT NULL CHECK (end_date > start_date),
  is_manual_override INTEGER NOT NULL DEFAULT 0 CHECK (is_manual_override IN (0, 1)),
  created_at         INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key        TEXT PRIMARY KEY NOT NULL,
  value      TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS receipt_uploads (
  receipt_hash  TEXT PRIMARY KEY NOT NULL,
  drive_file_id TEXT NOT NULL,
  size_bytes    INTEGER NOT NULL,
  uploaded_at   INTEGER NOT NULL
);
`;

// ─── Phase 5: budgets, goals, bills, debts (migration v2) ─────────────────────

export const GOAL_KINDS = ['EMERGENCY', 'SINKING'] as const;
export type GoalKind = (typeof GOAL_KINDS)[number];
export const BILL_FREQUENCIES = ['MONTHLY', 'YEARLY'] as const;
export type BillFrequency = (typeof BILL_FREQUENCIES)[number];
export const DEBT_KINDS = ['DEBT', 'PAYLATER', 'RECEIVABLE'] as const;
export type DebtKindRow = (typeof DEBT_KINDS)[number];

/** Spending limit per category per payday cycle (same limit every cycle). */
export interface BudgetRow {
  id: string;
  category_id: string;
  amount: number;
  created_at: number;
  updated_at: number;
}

export interface GoalRow {
  id: string;
  name: string;
  kind: GoalKind;
  /** SINKING: fixed target. EMERGENCY: null → computed from expenses × emergency_months. */
  target_amount: number | null;
  emergency_months: number | null;
  deadline: number | null;
  /** When set, progress = this account's balance (a dedicated savings pocket). */
  account_id: string | null;
  is_archived: number;
  created_at: number;
  updated_at: number;
}

/** Virtual allocation: does not move money between accounts. Signed (withdrawal < 0). */
export interface GoalContributionRow {
  id: string;
  goal_id: string;
  amount: number;
  note: string | null;
  contributed_at: number;
  created_at: number;
}

export interface RecurringBillRow {
  id: string;
  name: string;
  amount: number;
  category_id: string | null;
  account_id: string | null;
  frequency: BillFrequency;
  due_day: number;
  due_month: number | null;
  /** 00:00 Jakarta of the next unpaid due date. */
  next_due: number;
  remind: number;
  is_active: number;
  created_at: number;
  updated_at: number;
}

export interface DebtRow {
  id: string;
  kind: DebtKindRow;
  party: string;
  principal: number;
  due_date: number | null;
  installment_amount: number | null;
  note: string | null;
  is_settled: number;
  created_at: number;
  updated_at: number;
}

export interface DebtPaymentRow {
  id: string;
  debt_id: string;
  amount: number;
  paid_at: number;
  transaction_id: string | null;
  created_at: number;
}

export const DDL_V2 = `
CREATE TABLE IF NOT EXISTS budgets (
  id          TEXT PRIMARY KEY NOT NULL,
  category_id TEXT NOT NULL UNIQUE REFERENCES categories(id) ON DELETE CASCADE,
  amount      INTEGER NOT NULL CHECK (amount > 0),
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS budget_alerts (
  budget_id   TEXT NOT NULL REFERENCES budgets(id) ON DELETE CASCADE,
  cycle_start INTEGER NOT NULL,
  level       INTEGER NOT NULL CHECK (level IN (80, 100)),
  sent_at     INTEGER NOT NULL,
  PRIMARY KEY (budget_id, cycle_start, level)
);

CREATE TABLE IF NOT EXISTS goals (
  id               TEXT PRIMARY KEY NOT NULL,
  name             TEXT NOT NULL,
  kind             TEXT NOT NULL CHECK (kind IN (${inList(GOAL_KINDS)})),
  target_amount    INTEGER CHECK (target_amount IS NULL OR target_amount > 0),
  emergency_months INTEGER CHECK (emergency_months IS NULL OR emergency_months BETWEEN 1 AND 24),
  deadline         INTEGER,
  account_id       TEXT REFERENCES accounts(id) ON DELETE SET NULL,
  is_archived      INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0, 1)),
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL,
  CHECK ((kind = 'SINKING' AND target_amount IS NOT NULL) OR (kind = 'EMERGENCY' AND emergency_months IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS goal_contributions (
  id             TEXT PRIMARY KEY NOT NULL,
  goal_id        TEXT NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
  amount         INTEGER NOT NULL CHECK (amount <> 0),
  note           TEXT,
  contributed_at INTEGER NOT NULL,
  created_at     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_goal_contrib ON goal_contributions (goal_id, contributed_at DESC);

CREATE TABLE IF NOT EXISTS recurring_bills (
  id          TEXT PRIMARY KEY NOT NULL,
  name        TEXT NOT NULL,
  amount      INTEGER NOT NULL CHECK (amount > 0),
  category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
  account_id  TEXT REFERENCES accounts(id) ON DELETE SET NULL,
  frequency   TEXT NOT NULL CHECK (frequency IN (${inList(BILL_FREQUENCIES)})),
  due_day     INTEGER NOT NULL CHECK (due_day BETWEEN 1 AND 31),
  due_month   INTEGER CHECK (due_month IS NULL OR due_month BETWEEN 0 AND 11),
  next_due    INTEGER NOT NULL,
  remind      INTEGER NOT NULL DEFAULT 1 CHECK (remind IN (0, 1)),
  is_active   INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS debts (
  id                 TEXT PRIMARY KEY NOT NULL,
  kind               TEXT NOT NULL CHECK (kind IN (${inList(DEBT_KINDS)})),
  party              TEXT NOT NULL,
  principal          INTEGER NOT NULL CHECK (principal > 0),
  due_date           INTEGER,
  installment_amount INTEGER CHECK (installment_amount IS NULL OR installment_amount > 0),
  note               TEXT,
  is_settled         INTEGER NOT NULL DEFAULT 0 CHECK (is_settled IN (0, 1)),
  created_at         INTEGER NOT NULL,
  updated_at         INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS debt_payments (
  id             TEXT PRIMARY KEY NOT NULL,
  debt_id        TEXT NOT NULL REFERENCES debts(id) ON DELETE CASCADE,
  amount         INTEGER NOT NULL CHECK (amount > 0),
  paid_at        INTEGER NOT NULL,
  transaction_id TEXT REFERENCES transactions(id) ON DELETE SET NULL,
  created_at     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_debt_payments ON debt_payments (debt_id, paid_at DESC);
`;

// ─── Phase 6: investments, net worth (migration v3) ───────────────────────────

export const INVESTMENT_KINDS = [
  'MUTUAL_FUND',
  'STOCK',
  'GOLD',
  'DEPOSIT',
  'BOND',
  'CRYPTO',
  'OTHER',
] as const;
export type InvestmentKind = (typeof INVESTMENT_KINDS)[number];

/**
 * `units` is REAL on purpose: it is a quantity (reksa dana units, grams, coins), not money.
 * Prices are integer rupiah ×10⁴ per unit (`price_e4`); values stay integer rupiah.
 */
export interface InvestmentRow {
  id: string;
  name: string;
  kind: InvestmentKind;
  units: number;
  /** Total paid (integer rupiah). */
  cost_basis: number;
  platform: string | null;
  is_archived: number;
  created_at: number;
  updated_at: number;
}

export interface InvestmentPriceRow {
  id: string;
  investment_id: string;
  price_e4: number;
  recorded_at: number;
}

export interface NetWorthSnapshotRow {
  cycle_start: number;
  assets: number;
  liabilities: number;
  net: number;
  updated_at: number;
}

export const DDL_V3 = `
CREATE TABLE IF NOT EXISTS investments (
  id          TEXT PRIMARY KEY NOT NULL,
  name        TEXT NOT NULL,
  kind        TEXT NOT NULL CHECK (kind IN (${inList(INVESTMENT_KINDS)})),
  units       REAL NOT NULL CHECK (units > 0),
  cost_basis  INTEGER NOT NULL CHECK (cost_basis >= 0),
  platform    TEXT,
  is_archived INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0, 1)),
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS investment_prices (
  id            TEXT PRIMARY KEY NOT NULL,
  investment_id TEXT NOT NULL REFERENCES investments(id) ON DELETE CASCADE,
  price_e4      INTEGER NOT NULL CHECK (price_e4 > 0),
  recorded_at   INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_inv_prices ON investment_prices (investment_id, recorded_at DESC);

CREATE TABLE IF NOT EXISTS net_worth_snapshots (
  cycle_start INTEGER PRIMARY KEY NOT NULL,
  assets      INTEGER NOT NULL,
  liabilities INTEGER NOT NULL,
  net         INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
);
`;
