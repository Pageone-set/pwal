/**
 * Raw capture → parsed → mapped to accounts → staged in the inbox.
 * Glue between the pure parser and the repository; no UI.
 */
import { CryptoDigestAlgorithm, digestStringAsync } from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';

import {
  importCapture,
  listAccounts,
  type CaptureInput,
  type ImportResult,
} from '@/db/repositories';
import type { AccountRow, CaptureSource } from '@/db/schema';

import { parseCapture, type ParsedCapture, type RawCapture } from './parser';
import type { ProviderKey } from './providers';

/** Account that a provider key maps to (`accounts.provider`), skipping archived ones. */
export function accountFor(
  accounts: readonly Pick<AccountRow, 'id' | 'provider' | 'is_archived'>[],
  key: ProviderKey | null,
) {
  if (!key) return null;
  return accounts.find((a) => a.provider === key && a.is_archived === 0)?.id ?? null;
}

/** Pure mapping, unit-tested. Money stays on the account of the provider that sent it. */
export function toCaptureInput(
  parsed: ParsedCapture,
  accounts: readonly Pick<AccountRow, 'id' | 'provider' | 'is_archived'>[],
  meta: { externalId: string; source: CaptureSource; rawText: string; postedAt: number },
): CaptureInput {
  const own = accountFor(accounts, parsed.provider);
  const isTransfer = parsed.type === 'TRANSFER';
  return {
    external_id: meta.externalId,
    source: meta.source,
    type: parsed.type,
    amount: parsed.amount,
    admin_fee: parsed.adminFee,
    account_id: isTransfer ? accountFor(accounts, parsed.fromProvider) : own,
    to_account_id: isTransfer ? accountFor(accounts, parsed.toProvider) : null,
    category_id: parsed.categoryHint,
    merchant: parsed.merchant,
    provider: parsed.provider,
    raw_text: meta.rawText.slice(0, 1000),
    confidence_score: parsed.confidence,
    transaction_date: meta.postedAt,
  };
}

/** external_id for a notification: SHA-256 of package + post time + text (CLAUDE.md). */
export function notificationExternalId(
  pkg: string,
  postTime: number,
  text: string,
): Promise<string> {
  return digestStringAsync(CryptoDigestAlgorithm.SHA256, `${pkg}|${postTime}|${text}`);
}

export interface IngestSummary {
  inserted: number;
  merged: number;
  duplicate: number;
  skipped: number;
}

export const emptySummary = (): IngestSummary => ({
  inserted: 0,
  merged: 0,
  duplicate: 0,
  skipped: 0,
});

export async function ingest(
  db: SQLiteDatabase,
  items: readonly { raw: RawCapture; externalId: string; source: CaptureSource }[],
): Promise<IngestSummary> {
  const summary = emptySummary();
  if (items.length === 0) return summary;
  const accounts = await listAccounts(db, true);
  // Oldest first, so the first leg of a transfer is staged before the second arrives.
  const sorted = [...items].sort((a, b) => a.raw.postedAt - b.raw.postedAt);
  for (const item of sorted) {
    const parsed = parseCapture(item.raw);
    if (!parsed) {
      summary.skipped += 1;
      continue;
    }
    const input = toCaptureInput(parsed, accounts, {
      externalId: item.externalId,
      source: item.source,
      rawText: `${item.raw.title}\n${item.raw.text}`,
      postedAt: item.raw.postedAt,
    });
    const r: ImportResult = await importCapture(db, input);
    if (r === 'exists') summary.skipped += 1;
    else summary[r] += 1;
  }
  return summary;
}
