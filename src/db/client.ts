import type { SQLiteDatabase } from 'expo-sqlite';

import { runMigrations } from './migrations';

/** File name inside expo-sqlite's default database directory. */
export const DATABASE_NAME = 'pwal.db';

/**
 * Connection-level PRAGMAs. Must run outside a transaction, on every open:
 * - journal_mode=WAL is persistent in the file, but re-asserting it is cheap.
 * - foreign_keys is per-connection and OFF by default in SQLite.
 * - synchronous=NORMAL is the recommended durability/speed trade-off under WAL.
 */
export async function applyConnectionPragmas(db: SQLiteDatabase): Promise<void> {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA synchronous = NORMAL;
    PRAGMA busy_timeout = 5000;
  `);
}

/**
 * `onInit` handler for <SQLiteProvider databaseName={DATABASE_NAME} onInit={initDatabase}>.
 * Also call it after a restore swaps the database file.
 */
export async function initDatabase(db: SQLiteDatabase): Promise<void> {
  await applyConnectionPragmas(db);
  await runMigrations(db);
}
