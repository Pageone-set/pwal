import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useMemo } from 'react';

import { getSettings, listOverrideStarts, setSetting, type Settings } from '@/db/repositories';
import { DEFAULT_SETTINGS, type SettingKey } from '@/db/schema';
import type { PaydayOptions } from '@/lib/paydayCycle';

import { useDbQuery } from './useDbQuery';

export interface AppSettings {
  raw: Settings;
  paydayDay: number;
  autoShiftWeekend: boolean;
  biometricEnabled: boolean;
  screenSecure: boolean;
  hideAmounts: boolean;
  remindersEnabled: boolean;
  themeMode: 'system' | 'light' | 'dark';
  payday: PaydayOptions;
  ready: boolean;
  set: (key: SettingKey, value: string) => Promise<void>;
}

const clampDay = (v: string) => {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? Math.min(31, Math.max(1, n)) : 28;
};

export function useSettings(): AppSettings {
  const db = useSQLiteContext();
  const { data } = useDbQuery(
    async (d) => ({ settings: await getSettings(d), overrides: await listOverrideStarts(d) }),
    [],
    ['settings', 'cycles'],
  );
  const set = useCallback((key: SettingKey, value: string) => setSetting(db, key, value), [db]);

  return useMemo(() => {
    const raw = data?.settings ?? DEFAULT_SETTINGS;
    const paydayDay = clampDay(raw.payday_cycle_day);
    const autoShiftWeekend = raw.auto_shift_weekend === '1';
    const mode = raw.theme_mode;
    return {
      raw,
      paydayDay,
      autoShiftWeekend,
      biometricEnabled: raw.biometric_enabled === '1',
      screenSecure: raw.screen_secure !== '0',
      hideAmounts: raw.hide_amounts === '1',
      remindersEnabled: raw.reminders_enabled !== '0',
      themeMode: mode === 'light' || mode === 'dark' ? mode : 'system',
      payday: { paydayDay, autoShiftWeekend, overrideStarts: data?.overrides ?? [] },
      ready: data !== undefined,
      set,
    };
  }, [data, set]);
}
