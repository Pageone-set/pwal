import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { useToast } from '@/components';
import { getSettings } from '@/db/repositories';
import type { IngestSummary } from '@/services/capture/ingest';
import { getGasConfig, syncGasInbox } from '@/services/gas/client';
import {
  initNotificationCapture,
  onNewCapture,
  syncNotificationCaptures,
} from '@/services/notifications/listener';

/** Email bridge refresh interval while the app is open (Code.gs collects every 15 min). */
const GAS_INTERVAL_MS = 15 * 60 * 1000;

const added = (s: IngestSummary) => s.inserted + s.duplicate;

/**
 * Keeps the inbox fed: drains the notification queue on start, on resume and when the
 * listener signals, and pulls the email bridge at most every 15 minutes.
 * Mounted once at the root (inside the lock, so nothing runs before unlock matters).
 */
export function useCaptureSync() {
  const db = useSQLiteContext();
  const toast = useToast();
  const lastGas = useRef(0);

  const run = useCallback(
    async (opts: { gas: boolean }) => {
      let n = 0;
      try {
        n += added(await syncNotificationCaptures(db));
      } catch {
        // Never block the UI on capture problems; the queue stays on disk.
      }
      if (opts.gas && Date.now() - lastGas.current > GAS_INTERVAL_MS) {
        const cfg = await getGasConfig().catch(() => null);
        if (cfg) {
          lastGas.current = Date.now();
          try {
            const settings = await getSettings(db);
            const since = Number(settings.last_gas_sync_at) || undefined;
            n += added(await syncGasInbox(db, cfg, since));
          } catch {
            // Shown on the Sync screen when the user syncs by hand.
          }
        }
      }
      if (n > 0) toast({ message: `${n} transaksi baru menunggu di Inbox.`, tone: 'neutral' });
    },
    [db, toast],
  );

  useEffect(() => {
    initNotificationCapture();
    void run({ gas: true });
    const sub = onNewCapture(() => void run({ gas: false }));
    const app = AppState.addEventListener('change', (s) => {
      if (s === 'active') void run({ gas: true });
    });
    return () => {
      sub?.remove();
      app.remove();
    };
  }, [run]);
}

/** Renders nothing; lets the root layout mount the hook inside providers. */
export function CaptureSync() {
  useCaptureSync();
  return null;
}
