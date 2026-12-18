/**
 * @jest-environment node
 */
/// <reference types="jest" />
/// <reference types="node" />
import { createCipheriv, createDecipheriv, createHash, pbkdf2Sync, randomBytes } from 'node:crypto';

import { fromBase64, toBase64 } from '@/lib/bytes';
import { toRollbackHeader } from '../backup/backup';
import {
  BackupFormatError,
  openBackup,
  readBackupHeader,
  sealBackup,
  type Sealer,
} from '../backup/format';

jest.mock('expo-crypto', () => ({
  getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)),
}));
jest.mock('expo-secure-store', () => ({}));
jest.mock('expo-file-system', () => ({}));
jest.mock('expo-sqlite', () => ({}));
jest.mock('@/db', () => ({}));
jest.mock('@/db/repositories', () => ({}));
jest.mock('@/services/google/drive', () => ({}));

/** Same layout as expo-crypto's combined(): iv(12) ‖ ciphertext ‖ tag(16). */
function nodeSealer(key: Uint8Array): Sealer {
  return {
    async seal(plain, aad) {
      const iv = randomBytes(12);
      const c = createCipheriv('aes-256-gcm', key, iv);
      c.setAAD(aad);
      const ct = Buffer.concat([c.update(plain), c.final()]);
      return new Uint8Array(Buffer.concat([iv, ct, c.getAuthTag()]));
    },
    async open(sealed, aad) {
      const b = Buffer.from(sealed);
      const d = createDecipheriv('aes-256-gcm', key, b.subarray(0, 12));
      d.setAAD(aad);
      d.setAuthTag(b.subarray(b.length - 16));
      return new Uint8Array(Buffer.concat([d.update(b.subarray(12, b.length - 16)), d.final()]));
    },
  };
}
const sha = (d: Uint8Array) => new Uint8Array(createHash('sha256').update(d).digest());
const kdf = {
  alg: 'PBKDF2-SHA256' as const,
  iterations: 310_000,
  salt: toBase64(new Uint8Array(16).fill(7)),
};
const meta = { kind: 'db' as const, schemaVersion: 3, createdAt: 1_766_000_000_000, kdf };

describe('base64', () => {
  it('matches Node for every length', () => {
    for (let n = 0; n < 40; n++) {
      const b = new Uint8Array(randomBytes(n));
      expect(toBase64(b)).toBe(Buffer.from(b).toString('base64'));
      expect(Array.from(fromBase64(toBase64(b)))).toEqual(Array.from(b));
    }
    expect(() => fromBase64('ab$c')).toThrow();
  });
});

describe('PBKDF2 (noble) matches Node', () => {
  it('derives the same 256-bit key', async () => {
    const { deriveKey } = require('../backup/keys') as typeof import('../backup/keys');
    const small = { ...kdf, iterations: 1000 };
    const k = await deriveKey('kopi pagi di seabank', small);
    const ref = pbkdf2Sync(
      'kopi pagi di seabank',
      Buffer.from(fromBase64(small.salt)),
      1000,
      32,
      'sha256',
    );
    expect(Buffer.from(k).toString('hex')).toBe(ref.toString('hex'));
  });
});

describe('backup container', () => {
  const key = new Uint8Array(randomBytes(32));
  const plain = new Uint8Array(randomBytes(5000));

  it('round-trips and exposes the header without decrypting', async () => {
    const file = await sealBackup(plain, meta, nodeSealer(key), sha);
    const { header } = readBackupHeader(file);
    expect(header).toMatchObject({
      format: 'pwal-backup-v1',
      kind: 'db',
      schemaVersion: 3,
      cipher: 'AES-256-GCM',
    });
    expect(header.kdf.salt).toBe(kdf.salt);
    const out = await openBackup(file, nodeSealer(key), sha);
    expect(Buffer.from(out.plain).equals(Buffer.from(plain))).toBe(true);
  });

  it('rejects the wrong key', async () => {
    const file = await sealBackup(plain, meta, nodeSealer(key), sha);
    await expect(
      openBackup(file, nodeSealer(new Uint8Array(randomBytes(32))), sha),
    ).rejects.toMatchObject({
      code: 'wrong_key',
    });
  });

  it('detects a tampered header (schema version edited) and tampered ciphertext', async () => {
    const file = await sealBackup(plain, meta, nodeSealer(key), sha);
    const text = Buffer.from(file)
      .toString('latin1')
      .replace('"schemaVersion":3', '"schemaVersion":2');
    const edited = new Uint8Array(Buffer.from(text, 'latin1'));
    await expect(openBackup(edited, nodeSealer(key), sha)).rejects.toBeInstanceOf(
      BackupFormatError,
    );

    const flipped = file.slice();
    const i = flipped.length - 20;
    flipped[i] = flipped[i]! ^ 1;
    await expect(openBackup(flipped, nodeSealer(key), sha)).rejects.toMatchObject({
      code: 'wrong_key',
    });
  });

  it('rejects files that are not pwal backups', () => {
    expect(() =>
      readBackupHeader(new Uint8Array(Buffer.from('SQLite format 3\0 lots of bytes'))),
    ).toThrow('Bukan file cadangan');
    expect(() =>
      readBackupHeader(new Uint8Array(Buffer.from('PWALBK1\n\0\0\0\x05{bad}xx', 'latin1'))),
    ).toThrow();
  });
});

describe('snapshot header', () => {
  it('turns a WAL database image into a rollback-journal image', () => {
    const img = new Uint8Array(100);
    img[18] = 2;
    img[19] = 2;
    toRollbackHeader(img);
    expect([img[18], img[19]]).toEqual([1, 1]);
  });
});
