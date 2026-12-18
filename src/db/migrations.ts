import type { SQLiteDatabase } from 'expo-sqlite';

import { DDL_V1, DDL_V2, DDL_V3 } from './schema';
import { seedDefaults } from './seed';

/**
 * Forward-only migrations tracked with `PRAGMA user_version`.
 *
 * Rules:
 * - v1 has not shipped yet (no APK was ever installed), so it was revised in place for
 *   the pwal spec on 2026-12-18.
 * - Never edit a migration that has shipped. Add a new one with the next version.
 * - Each migration runs inside one transaction together with the user_version bump,
 *   so a crash mid-migration leaves the DB at the previous version.
 * - Seeds use INSERT OR IGNORE with stable ids so re-running is harmless.
 */
export interface Migration {
  version: number;
  name: string;
  up: (db: SQLiteDatabase) => Promise<void>;
}

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: 'initial schema + seed accounts, categories & settings',
    up: async (db) => {
      await db.execAsync(DDL_V1);
      await seedDefaults(db);
    },
  },
  {
    version: 2,
    name: 'budgets, goals, recurring bills, debts (Phase 5)',
    up: async (db) => {
      // New settings keys need no seed: getSettings() falls back to DEFAULT_SETTINGS.
      await db.execAsync(DDL_V2);
    },
  },
  {
    version: 3,
    name: 'investments, prices, net worth snapshots (Phase 6)',
    up: async (db) => {
      await db.execAsync(DDL_V3);
    },
  },
];

export const LATEST_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1]?.version ?? 0;

export async function getSchemaVersion(db: SQLiteDatabase): Promise<number> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  return row?.user_version ?? 0;
}

/**
 * Brings the database up to LATEST_SCHEMA_VERSION.
 * Throws if the file was created by a newer app version (e.g. restoring a newer backup).
 */
export async function runMigrations(db: SQLiteDatabase): Promise<{ from: number; to: number }> {
  const from = await getSchemaVersion(db);

  if (from > LATEST_SCHEMA_VERSION) {
    throw new Error(
      `Database schema v${from} is newer than this app (v${LATEST_SCHEMA_VERSION}). Update the app first.`,
    );
  }

  for (const m of MIGRATIONS) {
    if (m.version <= from) continue;
    await db.withTransactionAsync(async () => {
      await m.up(db);
      // PRAGMA does not accept bound parameters; version is a trusted integer constant.
      await db.execAsync(`PRAGMA user_version = ${Math.trunc(m.version)}`);
    });
  }

  return { from, to: await getSchemaVersion(db) };
}
