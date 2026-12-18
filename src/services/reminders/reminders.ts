/**
 * Local notifications (no server): bills H-3 / H-0 at 08:00 WIB, budgets at 80% / 100%.
 * Texts carry names only, never amounts: they show on the lock screen.
 */
import * as Notifications from 'expo-notifications';
import type { SQLiteDatabase } from 'expo-sqlite';

import { claimBudgetAlert, listBills, listBudgets } from '@/db/repositories';
import { reachedAlertLevels, reminderTimes } from '@/lib/plans';

const CHANNEL = 'pwal-reminders';
let configured = false;

export function configureNotifications(): void {
  if (configured) return;
  configured = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
  void Notifications.setNotificationChannelAsync(CHANNEL, {
    name: 'Pengingat tagihan & anggaran',
    importance: Notifications.AndroidImportance.DEFAULT,
  }).catch(() => undefined);
}

export async function remindersPermitted(): Promise<boolean> {
  try {
    return (await Notifications.getPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

export async function requestReminderPermission(): Promise<boolean> {
  try {
    return (await Notifications.requestPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

/** Replaces every scheduled bill reminder with the current set (idempotent). */
export async function rescheduleBillReminders(
  db: SQLiteDatabase,
  enabled: boolean,
  now = Date.now(),
): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((n) => n.content.data?.kind === 'bill')
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
  if (!enabled || !(await remindersPermitted())) return;
  for (const b of await listBills(db)) {
    if (!b.is_active || !b.remind) continue;
    for (const r of reminderTimes(b.next_due, now)) {
      await Notifications.scheduleNotificationAsync({
        identifier: `bill-${b.id}-${r.daysBefore}`,
        content: {
          title:
            r.daysBefore === 0
              ? `${b.name} jatuh tempo hari ini`
              : `${b.name} jatuh tempo 3 hari lagi`,
          body: 'Ketuk untuk menandai lunas di pwal.',
          data: { kind: 'bill', url: '/tagihan' },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: r.at,
          channelId: CHANNEL,
        },
      });
    }
  }
}

/** Fires at most one notification per budget per level per cycle. */
export async function checkBudgetAlerts(
  db: SQLiteDatabase,
  cycle: { start: number; end: number },
  enabled: boolean,
): Promise<void> {
  if (!enabled || !(await remindersPermitted())) return;
  for (const b of await listBudgets(db, cycle.start, cycle.end)) {
    let fire: 80 | 100 | null = null;
    for (const level of reachedAlertLevels(b.spent, b.amount))
      if (await claimBudgetAlert(db, b.id, cycle.start, level)) fire = level;
    if (!fire) continue;
    await Notifications.scheduleNotificationAsync({
      content: {
        title:
          fire === 100
            ? `Anggaran ${b.category_name} habis`
            : `Anggaran ${b.category_name} sudah 80%`,
        body:
          fire === 100
            ? 'Pengeluaran siklus ini sudah melewati batas.'
            : 'Sisa anggaran siklus ini tinggal sedikit.',
        data: { kind: 'budget', url: '/anggaran' },
      },
      trigger: { channelId: CHANNEL },
    });
  }
}

export function onReminderTap(go: (url: string) => void): () => void {
  const sub = Notifications.addNotificationResponseReceivedListener((r) => {
    const url = r.notification.request.content.data?.url;
    if (typeof url === 'string' && url.startsWith('/')) go(url);
  });
  return () => sub.remove();
}
