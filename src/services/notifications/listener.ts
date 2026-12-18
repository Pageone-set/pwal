/**
 * Notification Listener glue: hands the allowlist to the native side and moves queued
 * captures into the inbox. Native module lives in modules/pwal-notifications.
 */
import type { SQLiteDatabase } from 'expo-sqlite';

import * as Native from '../../../modules/pwal-notifications';
import {
  emptySummary,
  ingest,
  notificationExternalId,
  type IngestSummary,
} from '../capture/ingest';
import { ALLOWED_PACKAGES, providerForPackage } from '../capture/providers';

export const notificationCaptureAvailable = Native.isAvailable;

export function initNotificationCapture(): void {
  Native.setAllowedPackages(ALLOWED_PACKAGES);
}

export const isNotificationAccessEnabled = () => Native.isEnabled();
export const openNotificationAccessSettings = () => Native.openSettings();
export const openAppInfo = () => Native.openAppInfo();
export const onNewCapture = (cb: () => void) => Native.addCaptureListener(cb);

let running: Promise<IngestSummary> | null = null;

/** Drains the native queue into the inbox. Safe to call often; runs one at a time. */
export function syncNotificationCaptures(db: SQLiteDatabase): Promise<IngestSummary> {
  if (running) return running;
  running = (async () => {
    const queued = Native.drain();
    if (queued.length === 0) return emptySummary();
    const items = [];
    for (const n of queued) {
      const provider = providerForPackage(n.packageName);
      if (!provider) continue; // defence in depth: native already filters
      items.push({
        raw: {
          channel: 'NOTIFICATION' as const,
          provider: provider.key,
          title: n.title,
          text: n.text,
          postedAt: n.postTime,
        },
        externalId: await notificationExternalId(
          n.packageName,
          n.postTime,
          `${n.title}\n${n.text}`,
        ),
        source: 'NOTIF_LISTENER' as const,
      });
    }
    return ingest(db, items);
  })().finally(() => {
    running = null;
  });
  return running;
}
