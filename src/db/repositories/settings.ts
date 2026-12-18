import type { SQLiteDatabase } from 'expo-sqlite';

import { DEFAULT_SETTINGS, type SettingKey, type SettingRow } from '../schema';
import { notifyDataChanged } from './events';

export type Settings = Record<SettingKey, string>;

/** All settings, with defaults filled in for keys that were never written. */
export async function getSettings(db: SQLiteDatabase): Promise<Settings> {
  const rows = await db.getAllAsync<Pick<SettingRow, 'key' | 'value'>>(
    'SELECT key, value FROM settings',
  );
  const out: Settings = { ...DEFAULT_SETTINGS };
  for (const r of rows) {
    if (r.key in out) out[r.key as SettingKey] = r.value;
  }
  return out;
}

export async function setSetting(
  db: SQLiteDatabase,
  key: SettingKey,
  value: string,
): Promise<void> {
  await db.runAsync(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    [key, value, Date.now()],
  );
  notifyDataChanged('settings');
}
