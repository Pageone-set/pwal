import { useRouter, type Href } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { computeNetWorth, saveNetWorthSnapshot, subscribeDataChanged } from '@/db/repositories';
import { useSettings } from '@/features/shared/useSettings';
import { getCycleForDate } from '@/lib/paydayCycle';
import {
  checkBudgetAlerts,
  configureNotifications,
  onReminderTap,
  rescheduleBillReminders,
} from '@/services/reminders/reminders';

/**
 * Background housekeeping for Phase 5–6, debounced after data changes and on resume:
 * reschedule bill reminders, fire budget alerts, and keep this cycle's net worth snapshot
 * current (the net worth chart reads one snapshot per cycle).
 */
export function PlanScheduler() {
  const db = useSQLiteContext();
  const router = useRouter();
  const s = useSettings();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(s);
  latest.current = s;

  useEffect(() => {
    configureNotifications();
    return onReminderTap((url) => router.push(url as Href));
  }, [router]);

  useEffect(() => {
    if (!s.ready) return;
    const run = async () => {
      const { payday, remindersEnabled } = latest.current;
      const now = Date.now();
      const cycle = getCycleForDate(now, payday);
      try {
        const nw = await computeNetWorth(db);
        await saveNetWorthSnapshot(db, cycle.start, nw);
        await rescheduleBillReminders(db, remindersEnabled, now);
        await checkBudgetAlerts(db, cycle, remindersEnabled);
      } catch {
        // housekeeping only; next change retries
      }
    };
    const schedule = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void run(), 1500);
    };
    schedule();
    const unsub = subscribeDataChanged((topics) => {
      if (topics.has('plans') || topics.has('transactions') || topics.has('settings')) schedule();
    });
    const app = AppState.addEventListener('change', (st) => st === 'active' && schedule());
    return () => {
      unsub();
      app.remove();
      if (timer.current) clearTimeout(timer.current);
    };
  }, [db, s.ready]);

  return null;
}
