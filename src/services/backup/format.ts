/**
 * Backup container `pwal-backup-v1` (docs/05-security.md §3.4). Pure: the cipher and hash
 * are injected so this file is tested in Node.
 *
 *   "PWALBK1\n" | u32 BE header length | header JSON (ASCII) | AES-256-GCM (iv ‖ ct ‖ tag)
 *
 * The header bytes are the GCM additional data, so editing the header (e.g. the schema
 * version) makes decryption fail instead of silently restoring the wrong thing.
 */
import {
  asciiToBytes,
  bytesEqual,
  bytesToAscii,
  concatBytes,
  fromBase64,
  toBase64,
} from '@/lib/bytes';

export const BACKUP_MAGIC = 'PWALBK1\n';
export const BACKUP_FORMAT = 'pwal-backup-v1';
const MAX_HEADER = 16 * 1024;

export interface KdfParams {
  alg: 'PBKDF2-SHA256';
  iterations: number;
  /** base64, 16 random bytes. */
  salt: string;
}

export interface BackupHeader {
  format: typeof BACKUP_FORMAT;
  /** What is inside: the database or one receipt photo. */
  kind: 'db' | 'receipt';
  schemaVersion: number;
  createdAt: number;
  kdf: KdfParams;
  cipher: 'AES-256-GCM';
  /** base64 SHA-256 of the plaintext, checked after decryption. */
  plaintextSha256: string;
  plaintextSize: number;
}

export interface Sealer {
  seal(plain: Uint8Array, aad: Uint8Array): Promise<Uint8Array>;
  open(sealed: Uint8Array, aad: Uint8Array): Promise<Uint8Array>;
}

export type Sha256 = (data: Uint8Array) => Uint8Array | Promise<Uint8Array>;

export class BackupFormatError extends Error {
  constructor(
    message: string,
    readonly code: 'not_backup' | 'corrupt' | 'wrong_key' | 'too_new',
  ) {
    super(message);
    this.name = 'BackupFormatError';
  }
}

export async function sealBackup(
  plain: Uint8Array,
  meta: Pick<BackupHeader, 'kind' | 'schemaVersion' | 'createdAt' | 'kdf'>,
  sealer: Sealer,
  sha256: Sha256,
): Promise<Uint8Array> {
  const header: BackupHeader = {
    format: BACKUP_FORMAT,
    kind: meta.kind,
    schemaVersion: meta.schemaVersion,
    createdAt: meta.createdAt,
    kdf: meta.kdf,
    cipher: 'AES-256-GCM',
    plaintextSha256: toBase64(await sha256(plain)),
    plaintextSize: plain.length,
  };
  const headerBytes = asciiToBytes(JSON.stringify(header));
  const len = new Uint8Array(4);
  new DataView(len.buffer).setUint32(0, headerBytes.length);
  const sealed = await sealer.seal(plain, headerBytes);
  return concatBytes(asciiToBytes(BACKUP_MAGIC), len, headerBytes, sealed);
}

/** Reads the header without decrypting (to pick the key and check the schema version). */
export function readBackupHeader(bytes: Uint8Array): {
  header: BackupHeader;
  headerBytes: Uint8Array;
  sealed: Uint8Array;
} {
  const m = BACKUP_MAGIC.length;
  if (bytes.length < m + 4 || bytesToAscii(bytes.subarray(0, m)) !== BACKUP_MAGIC)
    throw new BackupFormatError('Bukan file cadangan pwal.', 'not_backup');
  const len = new DataView(bytes.buffer, bytes.byteOffset + m, 4).getUint32(0);
  if (len === 0 || len > MAX_HEADER || m + 4 + len >= bytes.length)
    throw new BackupFormatError('File cadangan rusak.', 'corrupt');
  const headerBytes = bytes.subarray(m + 4, m + 4 + len);
  let header: BackupHeader;
  try {
    header = JSON.parse(bytesToAscii(headerBytes)) as BackupHeader;
  } catch {
    throw new BackupFormatError('File cadangan rusak.', 'corrupt');
  }
  if (
    header?.format !== BACKUP_FORMAT ||
    header.cipher !== 'AES-256-GCM' ||
    header.kdf?.alg !== 'PBKDF2-SHA256' ||
    !Number.isInteger(header.kdf.iterations) ||
    header.kdf.iterations < 100_000 ||
    typeof header.kdf.salt !== 'string' ||
    !Number.isInteger(header.schemaVersion) ||
    typeof header.plaintextSha256 !== 'string'
  )
    throw new BackupFormatError('Format cadangan tidak dikenal.', 'corrupt');
  return { header, headerBytes, sealed: bytes.subarray(m + 4 + len) };
}

export async function openBackup(
  bytes: Uint8Array,
  sealer: Sealer,
  sha256: Sha256,
): Promise<{ header: BackupHeader; plain: Uint8Array }> {
  const { header, headerBytes, sealed } = readBackupHeader(bytes);
  let plain: Uint8Array;
  try {
    plain = await sealer.open(sealed, headerBytes);
  } catch {
    // GCM tag mismatch: wrong passphrase, or the file/header was altered.
    throw new BackupFormatError('Passphrase salah atau file cadangan rusak.', 'wrong_key');
  }
  if (
    plain.length !== header.plaintextSize ||
    !bytesEqual(await sha256(plain), fromBase64(header.plaintextSha256))
  )
    throw new BackupFormatError('Isi cadangan tidak cocok dengan checksum.', 'corrupt');
  return { header, plain };
}
