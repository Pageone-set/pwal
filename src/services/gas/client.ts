/**
 * Gmail bridge client. The APK never talks to Gmail: a Google Apps Script in the user's
 * own account (gas-bridge/Code.gs) reads bank emails and serves them as JSON from a Web
 * App guarded by a secret. URL + secret live in expo-secure-store (Android Keystore).
 */
import * as SecureStore from 'expo-secure-store';
import type { SQLiteDatabase } from 'expo-sqlite';

import { setSetting } from '@/db/repositories';
import { SETTING_KEYS } from '@/db/schema';

import { ingest, type IngestSummary } from '../capture/ingest';
import { providerByKey, type ProviderKey } from '../capture/providers';

const KEY_URL = 'pwal_gas_url';
const KEY_SECRET = 'pwal_gas_secret';

/** Only Apps Script Web App URLs: the secret is never sent anywhere else. */
export const GAS_URL_RE = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/;

export interface GasConfig {
  url: string;
  secret: string;
}

export async function getGasConfig(): Promise<GasConfig | null> {
  const [url, secret] = await Promise.all([
    SecureStore.getItemAsync(KEY_URL),
    SecureStore.getItemAsync(KEY_SECRET),
  ]);
  return url && secret ? { url, secret } : null;
}

export async function saveGasConfig(cfg: GasConfig): Promise<void> {
  const url = cfg.url.trim();
  const secret = cfg.secret.trim();
  if (!GAS_URL_RE.test(url))
    throw new Error('Alamat harus berupa URL Web App Apps Script (…/exec).');
  if (secret.length < 24) throw new Error('Kunci rahasia terlalu pendek.');
  await SecureStore.setItemAsync(KEY_URL, url);
  await SecureStore.setItemAsync(KEY_SECRET, secret);
}

export async function clearGasConfig(): Promise<void> {
  await Promise.all([
    SecureStore.deleteItemAsync(KEY_URL),
    SecureStore.deleteItemAsync(KEY_SECRET),
  ]);
}

/** One email as Code.gs serves it. */
export interface GasItem {
  id: string;
  provider: ProviderKey;
  receivedAt: number;
  subject: string;
  body: string;
}

/** Validates the untrusted JSON shape; drops anything malformed. */
export function parseGasPayload(json: unknown): GasItem[] {
  if (typeof json !== 'object' || json === null) throw new Error('Respons tidak dikenali.');
  const obj = json as { ok?: unknown; error?: unknown; items?: unknown };
  if (obj.ok !== true)
    throw new Error(
      obj.error === 'unauthorized' ? 'Kunci rahasia ditolak.' : 'Respons tidak dikenali.',
    );
  if (!Array.isArray(obj.items)) return [];
  const out: GasItem[] = [];
  for (const it of obj.items as unknown[]) {
    if (typeof it !== 'object' || it === null) continue;
    const r = it as Record<string, unknown>;
    if (
      typeof r.id === 'string' &&
      /^[A-Za-z0-9_-]{6,64}$/.test(r.id) &&
      typeof r.provider === 'string' &&
      providerByKey(r.provider) &&
      typeof r.receivedAt === 'number' &&
      Number.isFinite(r.receivedAt) &&
      typeof r.subject === 'string' &&
      typeof r.body === 'string'
    ) {
      out.push({
        id: r.id,
        provider: r.provider as ProviderKey,
        receivedAt: r.receivedAt,
        subject: r.subject.slice(0, 300),
        body: r.body.slice(0, 2000),
      });
    }
  }
  return out;
}

let running: Promise<IngestSummary> | null = null;

/** Fetches the bridge inbox and stages new emails. Throws with a user-facing message. */
export function syncGasInbox(
  db: SQLiteDatabase,
  cfg: GasConfig,
  since?: number,
): Promise<IngestSummary> {
  if (running) return running;
  running = (async () => {
    const url = `${cfg.url}?key=${encodeURIComponent(cfg.secret)}${since ? `&since=${Math.floor(since)}` : ''}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    let res: Response;
    try {
      res = await fetch(url, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
    } catch {
      throw new Error('Tidak bisa terhubung. Cek koneksi internet.');
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) throw new Error(`Server membalas ${res.status}.`);
    let json: unknown;
    try {
      json = await res.json();
    } catch {
      throw new Error('Respons bukan JSON. Pastikan Web App di-deploy untuk "Siapa saja".');
    }
    const items = parseGasPayload(json);
    const summary = await ingest(
      db,
      items.map((i) => ({
        raw: {
          channel: 'EMAIL' as const,
          provider: i.provider,
          title: i.subject,
          text: i.body,
          postedAt: i.receivedAt,
        },
        externalId: `gmail:${i.id}`,
        source: 'GMAIL_GAS' as const,
      })),
    );
    await setSetting(db, SETTING_KEYS.lastGasSyncAt, String(Date.now()));
    return summary;
  })().finally(() => {
    running = null;
  });
  return running;
}
