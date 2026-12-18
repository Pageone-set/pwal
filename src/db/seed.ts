import type { SQLiteDatabase } from 'expo-sqlite';

import { DEFAULT_SETTINGS, type AccountRow, type CategoryRow } from './schema';

/**
 * First-install data. Stable ids make every insert idempotent (INSERT OR IGNORE) and keep
 * references valid across backup/restore. Seeds only run inside migration v1, so an
 * account or category the user deletes later is not recreated.
 */

export const ACCOUNT_IDS = {
  livin: 'acc_livin',
  seabank: 'acc_seabank',
  shopeepay: 'acc_shopeepay',
  dana: 'acc_dana',
  cash: 'acc_cash',
} as const;

type SeedAccount = Pick<AccountRow, 'id' | 'name' | 'type' | 'role' | 'provider' | 'sort_order'>;

/** Money flow: Livin' (salary) → SeaBank (free transfer hub) → ShopeePay / DANA (QRIS). */
export const SEED_ACCOUNTS: readonly SeedAccount[] = [
  {
    id: ACCOUNT_IDS.livin,
    name: "Livin' by Mandiri",
    type: 'BANK',
    role: 'PAYROLL',
    provider: 'MANDIRI',
    sort_order: 1,
  },
  {
    id: ACCOUNT_IDS.seabank,
    name: 'SeaBank',
    type: 'BANK',
    role: 'HUB',
    provider: 'SEABANK',
    sort_order: 2,
  },
  {
    id: ACCOUNT_IDS.shopeepay,
    name: 'ShopeePay',
    type: 'EWALLET',
    role: 'DAILY',
    provider: 'SHOPEEPAY',
    sort_order: 3,
  },
  {
    id: ACCOUNT_IDS.dana,
    name: 'DANA',
    type: 'EWALLET',
    role: 'DAILY',
    provider: 'DANA',
    sort_order: 4,
  },
  {
    id: ACCOUNT_IDS.cash,
    name: 'Tunai',
    type: 'CASH',
    role: 'SECONDARY',
    provider: null,
    sort_order: 5,
  },
];

export const CATEGORY_IDS = {
  salary: 'cat_inc_salary',
  freelance: 'cat_inc_freelance',
  adminFee: 'cat_exp_fee',
} as const;

/** Category used for the admin fee leg of a TRANSFER in expense statistics. */
export const ADMIN_FEE_CATEGORY_ID = CATEGORY_IDS.adminFee;

/**
 * `color` is category data shown in charts and icon tiles, not a UI token. `icon` is a
 * lucide icon name.
 */
export const SEED_CATEGORIES: readonly Omit<CategoryRow, 'is_system'>[] = [
  {
    id: 'cat_exp_qris',
    name: 'QRIS/Jajan',
    type: 'EXPENSE',
    icon: 'qr-code',
    color: '#F95C4B',
    sort_order: 1,
  },
  {
    id: 'cat_exp_food',
    name: 'Makan',
    type: 'EXPENSE',
    icon: 'utensils',
    color: '#EA580C',
    sort_order: 2,
  },
  {
    id: 'cat_exp_transport',
    name: 'Transport',
    type: 'EXPENSE',
    icon: 'car',
    color: '#2563EB',
    sort_order: 3,
  },
  {
    id: 'cat_exp_tools',
    name: 'Langganan/Tools',
    type: 'EXPENSE',
    icon: 'repeat',
    color: '#4F46E5',
    sort_order: 4,
  },
  {
    id: 'cat_exp_groceries',
    name: 'Belanja Harian',
    type: 'EXPENSE',
    icon: 'shopping-cart',
    color: '#CA8A04',
    sort_order: 5,
  },
  {
    id: 'cat_exp_bills',
    name: 'Tagihan & Internet',
    type: 'EXPENSE',
    icon: 'receipt',
    color: '#0891B2',
    sort_order: 6,
  },
  {
    id: 'cat_exp_housing',
    name: 'Rumah / Kos',
    type: 'EXPENSE',
    icon: 'home',
    color: '#7C3AED',
    sort_order: 7,
  },
  {
    id: 'cat_exp_health',
    name: 'Kesehatan',
    type: 'EXPENSE',
    icon: 'heart-pulse',
    color: '#DC2626',
    sort_order: 8,
  },
  {
    id: 'cat_exp_shopping',
    name: 'Belanja Online',
    type: 'EXPENSE',
    icon: 'shopping-bag',
    color: '#DB2777',
    sort_order: 9,
  },
  {
    id: 'cat_exp_entertainment',
    name: 'Hiburan',
    type: 'EXPENSE',
    icon: 'film',
    color: '#9333EA',
    sort_order: 10,
  },
  {
    id: 'cat_exp_installment',
    name: 'Cicilan & Paylater',
    type: 'EXPENSE',
    icon: 'credit-card',
    color: '#E11D48',
    sort_order: 11,
  },
  {
    id: 'cat_exp_family',
    name: 'Keluarga & Sosial',
    type: 'EXPENSE',
    icon: 'users',
    color: '#65A30D',
    sort_order: 12,
  },
  {
    id: 'cat_exp_charity',
    name: 'Zakat & Donasi',
    type: 'EXPENSE',
    icon: 'hand-heart',
    color: '#059669',
    sort_order: 13,
  },
  {
    id: CATEGORY_IDS.adminFee,
    name: 'Biaya Admin',
    type: 'EXPENSE',
    icon: 'badge-percent',
    color: '#64748B',
    sort_order: 14,
  },
  {
    id: 'cat_exp_other',
    name: 'Lainnya',
    type: 'EXPENSE',
    icon: 'circle-ellipsis',
    color: '#94A3B8',
    sort_order: 99,
  },
  {
    id: CATEGORY_IDS.salary,
    name: 'Gaji',
    type: 'INCOME',
    icon: 'briefcase',
    color: '#047857',
    sort_order: 1,
  },
  {
    id: CATEGORY_IDS.freelance,
    name: 'Freelance',
    type: 'INCOME',
    icon: 'pen-tool',
    color: '#0D9488',
    sort_order: 2,
  },
  {
    id: 'cat_inc_bonus',
    name: 'Bonus / THR',
    type: 'INCOME',
    icon: 'gift',
    color: '#16A34A',
    sort_order: 3,
  },
  {
    id: 'cat_inc_invest',
    name: 'Hasil Investasi',
    type: 'INCOME',
    icon: 'trending-up',
    color: '#0284C7',
    sort_order: 4,
  },
  {
    id: 'cat_inc_refund',
    name: 'Refund / Cashback',
    type: 'INCOME',
    icon: 'rotate-ccw',
    color: '#65A30D',
    sort_order: 5,
  },
  {
    id: 'cat_inc_other',
    name: 'Lainnya',
    type: 'INCOME',
    icon: 'circle-ellipsis',
    color: '#94A3B8',
    sort_order: 99,
  },
];

/** Runs inside the migration's transaction. Balances start at 0; set them with "Sesuaikan Saldo". */
export async function seedDefaults(db: SQLiteDatabase, now = Date.now()): Promise<void> {
  for (const a of SEED_ACCOUNTS) {
    await db.runAsync(
      `INSERT OR IGNORE INTO accounts (id, name, type, role, provider, balance, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)`,
      [a.id, a.name, a.type, a.role, a.provider, a.sort_order, now, now],
    );
  }

  for (const c of SEED_CATEGORIES) {
    await db.runAsync(
      `INSERT OR IGNORE INTO categories (id, name, type, icon, color, is_system, sort_order)
       VALUES (?, ?, ?, ?, ?, 1, ?)`,
      [c.id, c.name, c.type, c.icon, c.color, c.sort_order],
    );
  }

  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    await db.runAsync('INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, ?)', [
      key,
      value,
      now,
    ]);
  }
}
