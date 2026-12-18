import NetInfo from '@react-native-community/netinfo';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { getSettings } from '@/db/repositories';
import { AUTO_BACKUP_EVERY_MS, runBackup } from '@/services/backup/backup';
import { getBackupKey } from '@/services/backup/keys';
import { syncReceipts } from '@/services/backup/receiptSync';
import { hasGoogleSession } from '@/services/google/auth';

/**
 * Automatic backup when the app opens or returns, if the last one is older than 24 h.
 * Best-effort and silent: the Sync tab shows the last backup time. Receipt photos follow
 * only on Wi-Fi (checked inside syncReceipts).
 */
export function BackupScheduler() {
  const db = useSQLiteContext();
  const busy = useRef(false);

  useEffect(() => {
    const tick = async () => {
      if (busy.current) return;
      busy.current = true;
      try {
        if (!hasGoogleSession() || !(await getBackupKey())) return;
        const net = await NetInfo.fetch();
        if (!net.isConnected) return;
        const last = Number((await getSettings(db)).last_db_backup_at) || 0;
        if (Date.now() - last < AUTO_BACKUP_EVERY_MS) return;
        await runBackup(db);
        await syncReceipts(db);
      } catch {
        // retried on next open; never interrupts the user
      } finally {
        busy.current = false;
      }
    };
    // Give startup (fonts, unlock, capture sync) a head start.
    const t = setTimeout(() => void tick(), 8000);
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void tick();
    });
    return () => {
      clearTimeout(t);
      sub.remove();
    };
  }, [db]);

  return null;
}
