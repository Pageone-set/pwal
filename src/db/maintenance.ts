import type { SQLiteDatabase } from 'expo-sqlite';

export interface WalCheckpointResult {
  /** 1 if the checkpoint could not complete because another connection held a lock. */
  busy: number;
  /** Frames in the WAL file before the checkpoint (-1 if not in WAL mode). */
  log: number;
  /** Frames moved into the main database file. */
  checkpointed: number;
}

/**
 * Flushes the WAL into the main database file and truncates the WAL to zero bytes.
 *
 * MUST be called (and must succeed) before copying `db.databasePath` for a backup:
 * otherwise recent commits that still live only in `-wal` are missing from the copy.
 */
export async function walCheckpointTruncate(db: SQLiteDatabase): Promise<WalCheckpointResult> {
  const row = await db.getFirstAsync<WalCheckpointResult>('PRAGMA wal_checkpoint(TRUNCATE)');
  if (!row) throw new Error('PRAGMA wal_checkpoint returned no row');
  return row;
}

/**
 * Checkpoints with a few retries (another query may briefly hold a lock), then verifies
 * integrity. Returns the absolute path of the now self-contained database file.
 */
export async function prepareDatabaseForBackup(
  db: SQLiteDatabase,
  { attempts = 3, delayMs = 250 }: { attempts?: number; delayMs?: number } = {},
): Promise<string> {
  let last: WalCheckpointResult | undefined;
  for (let i = 0; i < attempts; i++) {
    last = await walCheckpointTruncate(db);
    if (last.busy === 0 && last.log === last.checkpointed) break;
    await new Promise((r) => setTimeout(r, delayMs));
  }
  if (!last || last.busy !== 0) {
    throw new Error('WAL checkpoint stayed busy; backup aborted to avoid an incomplete copy.');
  }

  const integrity = await db.getFirstAsync<{ quick_check: string }>('PRAGMA quick_check');
  if (integrity?.quick_check !== 'ok') {
    throw new Error(`Database quick_check failed: ${integrity?.quick_check ?? 'no result'}`);
  }

  return db.databasePath;
}

/** Minimum structure a snapshot must have before it may replace the live database. */
const REQUIRED_TABLES = ['accounts', 'transactions', 'categories', 'settings'];

/**
 * Validates a database opened from a backup (in memory): integrity, schema version not newer
 * than this app, required tables present. Returns its schema version.
 */
export async function validateSnapshot(
  snapshot: SQLiteDatabase,
  latestVersion: number,
): Promise<number> {
  const check = await snapshot.getFirstAsync<{ quick_check: string }>('PRAGMA quick_check');
  if (check?.quick_check !== 'ok') throw new Error('Cadangan rusak (quick_check gagal).');
  const v = (await snapshot.getFirstAsync<{ user_version: number }>('PRAGMA user_version'))
    ?.user_version;
  if (v === undefined || v < 1) throw new Error('Cadangan tidak berisi database pwal.');
  if (v > latestVersion)
    throw new Error('Cadangan dibuat oleh versi pwal yang lebih baru. Perbarui aplikasi dulu.');
  const rows = await snapshot.getAllAsync<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table'",
  );
  const names = new Set(rows.map((r) => r.name));
  for (const t of REQUIRED_TABLES)
    if (!names.has(t)) throw new Error('Cadangan tidak berisi database pwal.');
  return v;
}
