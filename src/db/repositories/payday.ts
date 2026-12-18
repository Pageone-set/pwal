import { randomUUID } from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';

import { notifyDataChanged } from './events';

/** `start_date` of every manual override ("Gaji sudah masuk" accepted). */
export async function listOverrideStarts(db: SQLiteDatabase): Promise<number[]> {
  const rows = await db.getAllAsync<{ start_date: number }>(
    'SELECT start_date FROM payday_cycles WHERE is_manual_override = 1 ORDER BY start_date',
  );
  return rows.map((r) => r.start_date);
}

/** Starts a cycle manually. Returns the row id (for undo), or null if one already starts that day. */
export async function insertManualCycle(
  db: SQLiteDatabase,
  start: number,
  end: number,
): Promise<string | null> {
  const id = randomUUID();
  const r = await db.runAsync(
    `INSERT OR IGNORE INTO payday_cycles (id, start_date, end_date, is_manual_override, created_at)
     VALUES (?, ?, ?, 1, ?)`,
    [id, start, end, Date.now()],
  );
  notifyDataChanged('cycles');
  return r.changes === 1 ? id : null;
}

export async function deleteCycle(db: SQLiteDatabase, id: string): Promise<void> {
  await db.runAsync('DELETE FROM payday_cycles WHERE id = ?', [id]);
  notifyDataChanged('cycles');
}
