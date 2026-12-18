/**
 * Backup key management (docs/05-security.md §3.4).
 * - The passphrase is never stored. PBKDF2-SHA256 (310k) derives a 256-bit key; only that
 *   key + its salt live in expo-secure-store (Android Keystore), so automatic backups run
 *   without asking.
 * - The salt is random per passphrase (not per file) so the cached key keeps working; every
 *   file still gets a fresh random 12-byte IV. The salt is written into each file header,
 *   so a new phone can re-derive the key from the passphrase alone.
 */
import { pbkdf2Async } from '@noble/hashes/pbkdf2.js';
import { sha256 } from '@noble/hashes/sha2.js';
import {
  AESEncryptionKey,
  AESSealedData,
  aesDecryptAsync,
  aesEncryptAsync,
  getRandomBytes,
} from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';

import { fromBase64, toBase64, utf8ToBytes } from '@/lib/bytes';

import * as NativeCrypto from '../../../modules/pwal-crypto';

import type { KdfParams, Sealer } from './format';

export const KDF_ITERATIONS = 310_000;
export const MIN_PASSPHRASE = 10;
const KEY_STORE = 'pwal_backup_key';

export interface BackupKey {
  raw: Uint8Array;
  kdf: KdfParams;
}

/**
 * Native PBKDF2 (Android provider) when available: ~1 s on a phone. The pure-JS fallback
 * (noble) gives the same bytes but takes tens of seconds on Hermes; used in tests.
 */
export async function deriveKey(passphrase: string, kdf: KdfParams): Promise<Uint8Array> {
  const pw = utf8ToBytes(passphrase.normalize('NFKC'));
  if (NativeCrypto.isAvailable) {
    try {
      return fromBase64(
        await NativeCrypto.pbkdf2Sha256(toBase64(pw), kdf.salt, kdf.iterations, 32),
      );
    } catch {
      // Android < 8 has no PBKDF2WithHmacSHA256: fall through to JS (slow but identical).
    }
  }
  return pbkdf2Async(sha256, pw, fromBase64(kdf.salt), { c: kdf.iterations, dkLen: 32 });
}

export function newKdfParams(): KdfParams {
  return { alg: 'PBKDF2-SHA256', iterations: KDF_ITERATIONS, salt: toBase64(getRandomBytes(16)) };
}

export async function getBackupKey(): Promise<BackupKey | null> {
  const s = await SecureStore.getItemAsync(KEY_STORE);
  if (!s) return null;
  try {
    const j = JSON.parse(s) as { key: string; kdf: KdfParams };
    return { raw: fromBase64(j.key), kdf: j.kdf };
  } catch {
    return null;
  }
}

export async function saveBackupKey(k: BackupKey): Promise<void> {
  await SecureStore.setItemAsync(KEY_STORE, JSON.stringify({ key: toBase64(k.raw), kdf: k.kdf }));
}

export async function clearBackupKey(): Promise<void> {
  await SecureStore.deleteItemAsync(KEY_STORE);
}

/** New passphrase → new salt → new key. Older backups still need the old passphrase. */
export async function setupPassphrase(passphrase: string): Promise<BackupKey> {
  if (passphrase.length < MIN_PASSPHRASE)
    throw new Error(`Passphrase minimal ${MIN_PASSPHRASE} karakter.`);
  const kdf = newKdfParams();
  const key = { raw: await deriveKey(passphrase, kdf), kdf };
  await saveBackupKey(key);
  return key;
}

/** AES-256-GCM via expo-crypto (native). Random 12-byte IV per call. */
export async function aesSealer(raw: Uint8Array): Promise<Sealer> {
  const key = await AESEncryptionKey.import(raw);
  return {
    seal: async (plain, aad) =>
      (await aesEncryptAsync(plain, key, { additionalData: aad })).combined(),
    open: (sealed, aad) =>
      aesDecryptAsync(AESSealedData.fromCombined(sealed), key, {
        additionalData: aad,
        output: 'bytes',
      }),
  };
}

export const sha256Bytes = (d: Uint8Array) => sha256(d);
