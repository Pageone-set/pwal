import type { SQLiteDatabase } from 'expo-sqlite';

import { notifyDataChanged } from './events';

export interface ReceiptRef {
  receipt_hash: string;
  receipt_path: string | null;
}

/** Receipts referenced by transactions that are not on Drive yet. */
export function listReceiptsToUpload(db: SQLiteDatabase): Promise<ReceiptRef[]> {
  return db.getAllAsync<ReceiptRef>(
    `SELECT receipt_hash, MAX(receipt_path) AS receipt_path FROM transactions
      WHERE receipt_hash IS NOT NULL
        AND receipt_hash NOT IN (SELECT receipt_hash FROM receipt_uploads)
      GROUP BY receipt_hash`,
  );
}

/** Receipts already on Drive (used to download what is missing after a restore). */
export function listUploadedReceipts(
  db: SQLiteDatabase,
): Promise<(ReceiptRef & { drive_file_id: string })[]> {
  return db.getAllAsync(
    `SELECT t.receipt_hash, MAX(t.receipt_path) AS receipt_path, u.drive_file_id
       FROM transactions t JOIN receipt_uploads u ON u.receipt_hash = t.receipt_hash
      GROUP BY t.receipt_hash`,
  );
}

export async function markReceiptUploaded(
  db: SQLiteDatabase,
  hash: string,
  driveFileId: string,
  size: number,
): Promise<void> {
  await db.runAsync(
    `INSERT OR REPLACE INTO receipt_uploads (receipt_hash, drive_file_id, size_bytes, uploaded_at)
     VALUES (?, ?, ?, ?)`,
    [hash, driveFileId, size, Date.now()],
  );
}

export async function forgetReceiptUpload(db: SQLiteDatabase, hash: string): Promise<void> {
  await db.runAsync('DELETE FROM receipt_uploads WHERE receipt_hash = ?', [hash]);
}

/** After a restore the app folder may differ: point transactions at the local copy. */
export async function setReceiptPath(
  db: SQLiteDatabase,
  hash: string,
  path: string,
): Promise<void> {
  const r = await db.runAsync(
    'UPDATE transactions SET receipt_path = ? WHERE receipt_hash = ? AND (receipt_path IS NOT ?)',
    [path, hash, path],
  );
  if (r.changes > 0) notifyDataChanged('transactions');
}

export async function receiptStats(
  db: SQLiteDatabase,
): Promise<{ total: number; uploaded: number }> {
  const row = await db.getFirstAsync<{ total: number; uploaded: number }>(
    `SELECT COUNT(DISTINCT receipt_hash) AS total,
            COUNT(DISTINCT CASE WHEN receipt_hash IN (SELECT receipt_hash FROM receipt_uploads)
                                THEN receipt_hash END) AS uploaded
       FROM transactions WHERE receipt_hash IS NOT NULL`,
  );
  return row ?? { total: 0, uploaded: 0 };
}
