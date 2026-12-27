/**
 * Database backup / restore to Google Drive appDataFolder, encrypted on the phone.
 *
 * Backup:  checkpoint + quick_check → serialize (consistent snapshot) → AES-256-GCM →
 *          upload → keep the newest KEEP_VERSIONS.
 * Restore: download → decrypt (passphrase if the key differs) → open in memory → validate
 *          (quick_check, user_version ≤ latest, tables) → save a local copy of the current DB →
 *          SQLite backup API copies the snapshot into the live connection → migrations.
 * No file swap and no reopen: the live connection keeps working, screens just refresh.
 */
import { Directory, File, Paths } from 'expo-file-system';
import { backupDatabaseAsync, deserializeDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';

import {
  initDatabase,
  LATEST_SCHEMA_VERSION,
  prepareDatabaseForBackup,
  SETTING_KEYS,
  validateSnapshot,
} from '@/db';
import { notifyDataChanged, setSetting } from '@/db/repositories';
import {
  deleteAppFile,
  downloadAppFile,
  listAppFiles,
  uploadAppFile,
} from '@/services/google/drive';

import { BackupFormatError, openBackup, readBackupHeader, sealBackup } from './format';
import { aesSealer, deriveKey, getBackupKey, saveBackupKey, sha256Bytes } from './keys';

export const KEEP_VERSIONS = 7;
export const KEEP_LOCAL_COPIES = 3;
export const AUTO_BACKUP_EVERY_MS = 24 * 60 * 60 * 1000;

export interface BackupEntry {
  id: string;
  createdAt: number;
  size: number;
  schemaVersion: number;
}

export class NeedPassphraseError extends Error {
  constructor(message = 'Masukkan passphrase cadangan.') {
    super(message);
    this.name = 'NeedPassphraseError';
  }
}

/**
 * A database in WAL mode has bytes 18/19 = 2. An in-memory (deserialized) database cannot
 * use WAL, so the snapshot is stored as a rollback-journal image; initDatabase turns WAL
 * back on for the live file.
 */
export function toRollbackHeader(image: Uint8Array): Uint8Array {
  if (image.length > 19 && image[18] === 2 && image[19] === 2) {
    image[18] = 1;
    image[19] = 1;
  }
  return image;
}

async function schemaVersion(db: SQLiteDatabase): Promise<number> {
  return (
    (await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version'))?.user_version ?? 0
  );
}

const stamp = (t: number) => new Date(t).toISOString().replace(/[:.]/g, '-');

/** Real steps, reported as each one starts (Drive uploads give no byte progress). */
export type BackupStep = 'prepare' | 'encrypt' | 'upload' | 'cleanup';

let running: Promise<BackupEntry> | null = null;

/** Single-flight: a manual tap during an automatic run joins it. */
export function runBackup(
  db: SQLiteDatabase,
  onStep: (step: BackupStep, bytes?: number) => void = () => undefined,
): Promise<BackupEntry> {
  running ??= doBackup(db, onStep).finally(() => {
    running = null;
  });
  return running;
}

async function doBackup(
  db: SQLiteDatabase,
  onStep: (step: BackupStep, bytes?: number) => void,
): Promise<BackupEntry> {
  const key = await getBackupKey();
  if (!key) throw new NeedPassphraseError('Buat passphrase cadangan dulu.');

  onStep('prepare');
  await prepareDatabaseForBackup(db);
  const version = await schemaVersion(db);
  const image = toRollbackHeader(await db.serializeAsync());
  const createdAt = Date.now();
  onStep('encrypt');
  const file = await sealBackup(
    image,
    { kind: 'db', schemaVersion: version, createdAt, kdf: key.kdf },
    await aesSealer(key.raw),
    sha256Bytes,
  );
  onStep('upload', file.length);
  const id = await uploadAppFile(`pwal-${stamp(createdAt)}.pwbk`, file, {
    kind: 'db',
    schema: String(version),
    created: String(createdAt),
  });
  await setSetting(db, SETTING_KEYS.lastDbBackupAt, String(createdAt));

  onStep('cleanup');
  // Rotation: newest first; failures here must not fail the backup that just succeeded.
  try {
    const all = await listAppFiles('db');
    for (const f of all.slice(KEEP_VERSIONS)) await deleteAppFile(f.id);
  } catch {
    // retried on the next backup
  }
  return { id, createdAt, size: file.length, schemaVersion: version };
}

export async function listBackups(): Promise<BackupEntry[]> {
  const files = await listAppFiles('db');
  return files.map((f) => ({
    id: f.id,
    createdAt: Number(f.appProperties.created) || f.createdTime,
    size: f.size,
    schemaVersion: Number(f.appProperties.schema) || 0,
  }));
}

/** Copies the current database next to the app data before it is overwritten. */
async function saveLocalCopy(db: SQLiteDatabase): Promise<void> {
  const dir = new Directory(Paths.document, 'backups', 'local');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const image = toRollbackHeader(await db.serializeAsync());
  const f = new File(dir, `pwal-before-restore-${stamp(Date.now())}.db`);
  f.create({ overwrite: true });
  await f.write(image);
  const copies = dir
    .list()
    .filter((e): e is File => e instanceof File && e.name.startsWith('pwal-before-restore-'))
    .sort((a, b) => b.name.localeCompare(a.name));
  for (const old of copies.slice(KEEP_LOCAL_COPIES)) old.delete();
}

/**
 * Replaces all local data with a backup. `passphrase` is only needed when the backup was made
 * with a different key than the one on this phone (new phone, or passphrase changed since).
 */
export async function restoreBackup(
  db: SQLiteDatabase,
  fileId: string,
  passphrase?: string,
): Promise<void> {
  const bytes = await downloadAppFile(fileId);
  const { header } = readBackupHeader(bytes);
  if (header.kind !== 'db') throw new BackupFormatError('Bukan cadangan database.', 'not_backup');
  if (header.schemaVersion > LATEST_SCHEMA_VERSION)
    throw new BackupFormatError(
      'Cadangan dibuat oleh versi pwal yang lebih baru. Perbarui aplikasi dulu.',
      'too_new',
    );

  let key = await getBackupKey();
  if (!key || key.kdf.salt !== header.kdf.salt) {
    if (!passphrase) throw new NeedPassphraseError();
    key = { raw: await deriveKey(passphrase, header.kdf), kdf: header.kdf };
  }
  const { plain } = await openBackup(bytes, await aesSealer(key.raw), sha256Bytes);

  const snapshot = await deserializeDatabaseAsync(toRollbackHeader(plain));
  try {
    await validateSnapshot(snapshot, LATEST_SCHEMA_VERSION);
    await saveLocalCopy(db);
    await backupDatabaseAsync({ sourceDatabase: snapshot, destDatabase: db });
  } finally {
    await snapshot.closeAsync();
  }
  await initDatabase(db);
  // Keep backing up with the passphrase that just proved correct.
  await saveBackupKey(key);
  notifyDataChanged('transactions', 'accounts', 'settings', 'inbox', 'cycles', 'plans');
}
