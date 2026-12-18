/**
 * Receipt photo sync, Wi-Fi only, incremental by content hash (receipt_uploads).
 * Up: receipts referenced by transactions that Drive does not have yet (encrypted like the DB).
 * Down: after a restore, receipts that are on Drive but missing on this phone.
 */
import NetInfo from '@react-native-community/netinfo';
import { Directory, File, Paths } from 'expo-file-system';
import type { SQLiteDatabase } from 'expo-sqlite';

import {
  forgetReceiptUpload,
  listReceiptsToUpload,
  listUploadedReceipts,
  markReceiptUploaded,
  setReceiptPath,
} from '@/db/repositories';
import { DriveError, downloadAppFile, listAppFiles, uploadAppFile } from '@/services/google/drive';

import { openBackup, readBackupHeader, sealBackup } from './format';
import { aesSealer, getBackupKey, sha256Bytes } from './keys';
import { NeedPassphraseError } from './backup';

export interface ReceiptSyncResult {
  uploaded: number;
  downloaded: number;
  failed: number;
  skipped: 'not_wifi' | null;
}

export async function isOnWifi(): Promise<boolean> {
  const s = await NetInfo.fetch();
  return s.type === 'wifi' && s.isConnected === true;
}

const HASH_RE = /^[0-9a-f]{64}$/;

let running: Promise<ReceiptSyncResult> | null = null;

export function syncReceipts(db: SQLiteDatabase): Promise<ReceiptSyncResult> {
  running ??= doSync(db).finally(() => {
    running = null;
  });
  return running;
}

async function doSync(db: SQLiteDatabase): Promise<ReceiptSyncResult> {
  const result: ReceiptSyncResult = { uploaded: 0, downloaded: 0, failed: 0, skipped: null };
  if (!(await isOnWifi())) return { ...result, skipped: 'not_wifi' };
  const key = await getBackupKey();
  if (!key) throw new NeedPassphraseError('Buat passphrase cadangan dulu.');
  const sealer = await aesSealer(key.raw);

  const dir = new Directory(Paths.document, 'receipts');
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });

  // Already on Drive (e.g. uploaded from before a reinstall) → just record it.
  const remote = new Map<string, string>();
  for (const f of await listAppFiles('receipt'))
    if (f.appProperties.hash && !remote.has(f.appProperties.hash))
      remote.set(f.appProperties.hash, f.id);

  for (const r of await listReceiptsToUpload(db)) {
    try {
      const existing = remote.get(r.receipt_hash);
      if (existing) {
        await markReceiptUploaded(db, r.receipt_hash, existing, 0);
        continue;
      }
      const src = r.receipt_path ? new File(r.receipt_path) : null;
      if (!src?.exists) continue; // photo gone from this phone: nothing to upload
      const sealed = await sealBackup(
        await src.bytes(),
        { kind: 'receipt', schemaVersion: 0, createdAt: Date.now(), kdf: key.kdf },
        sealer,
        sha256Bytes,
      );
      const id = await uploadAppFile(`receipt-${r.receipt_hash}.pwbk`, sealed, {
        kind: 'receipt',
        hash: r.receipt_hash,
      });
      await markReceiptUploaded(db, r.receipt_hash, id, sealed.length);
      result.uploaded++;
    } catch {
      result.failed++;
    }
  }

  for (const r of await listUploadedReceipts(db)) {
    if (!HASH_RE.test(r.receipt_hash)) continue;
    const local = new File(dir, `${r.receipt_hash}.webp`);
    if (local.exists) {
      await setReceiptPath(db, r.receipt_hash, local.uri);
      continue;
    }
    try {
      const bytes = await downloadAppFile(r.drive_file_id);
      // Made with another passphrase: leave it for now instead of failing the whole sync.
      if (readBackupHeader(bytes).header.kdf.salt !== key.kdf.salt) {
        result.failed++;
        continue;
      }
      const { plain } = await openBackup(bytes, sealer, sha256Bytes);
      local.create({ overwrite: true });
      await local.write(plain);
      await setReceiptPath(db, r.receipt_hash, local.uri);
      result.downloaded++;
    } catch (e) {
      if (e instanceof DriveError && e.status === 404)
        await forgetReceiptUpload(db, r.receipt_hash);
      result.failed++;
    }
  }
  return result;
}
