import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { ScrollView, View } from 'react-native';

import {
  Card,
  Divider,
  IconButton,
  Screen,
  Segmented,
  SettingRow,
  Switch,
  Text,
  useToast,
} from '@/components';
import { LATEST_SCHEMA_VERSION } from '@/db';
import { BackupSettings } from '@/features/backup/BackupSettings';
import { CaptureSettings } from '@/features/capture/CaptureSettings';
import { SETTING_KEYS } from '@/db/schema';
import { authenticate, canLock } from '@/features/security/AppLock';
import { haptic } from '@/features/shared/haptics';
import { useSettings } from '@/features/shared/useSettings';
import { formatCycleLabel, getCycleForDate } from '@/lib/paydayCycle';
import { requestReminderPermission } from '@/services/reminders/reminders';

/** Sync & Setelan tab: Drive backup, auto-capture, security, cycle, display. */
export function SyncScreen() {
  const s = useSettings();
  const router = useRouter();

  const toggleReminders = async (on: boolean) => {
    if (on && !(await requestReminderPermission())) {
      haptic.warning();
      toast({
        message: 'Izin notifikasi ditolak. Aktifkan di Setelan Android → Aplikasi → pwal.',
        tone: 'error',
      });
      return;
    }
    await s.set(SETTING_KEYS.remindersEnabled, on ? '1' : '0');
    haptic.select();
  };
  const toast = useToast();
  const cycle = getCycleForDate(Date.now(), s.payday);

  const toggleLock = async (on: boolean) => {
    if (on && !(await canLock())) {
      haptic.warning();
      toast({ message: 'Aktifkan sidik jari atau PIN di Setelan HP dulu.', tone: 'error' });
      return;
    }
    // Confirm with the device credential both ways, so nobody else can switch it off.
    if (!(await authenticate(on ? 'Aktifkan kunci aplikasi' : 'Matikan kunci aplikasi'))) return;
    await s.set(SETTING_KEYS.biometricEnabled, on ? '1' : '0');
    haptic.success();
  };

  const setPayday = (delta: number) => {
    const next = Math.min(31, Math.max(1, s.paydayDay + delta));
    if (next !== s.paydayDay) {
      haptic.tap();
      void s.set(SETTING_KEYS.paydayCycleDay, String(next));
    }
  };

  return (
    <Screen>
      <ScrollView contentContainerClassName="px-gutter pb-tab-end">
        <Text variant="title" className="pb-4 pt-3" accessibilityRole="header">
          Sync & setelan
        </Text>

        <BackupSettings />

        <CaptureSettings />

        <Group title="Rencana & laporan">
          <SettingRow
            icon="sliders"
            title="Anggaran, tujuan, tagihan, utang"
            subtitle="Juga investasi dan kekayaan bersih"
            onPress={() => router.push('/rencana')}
          />
          <Divider inset={68} />
          <SettingRow
            icon="receipt"
            title="Laporan & ekspor"
            subtitle="Ringkasan siklus, CSV, PDF, rekap SPT"
            onPress={() => router.push('/laporan')}
          />
          <Divider inset={68} />
          <SettingRow
            icon="bell"
            title="Pengingat"
            subtitle="Tagihan H-3 & hari H, anggaran 80% & 100%"
            right={
              <Switch
                value={s.remindersEnabled}
                onChange={(v) => void toggleReminders(v)}
                label="Pengingat"
              />
            }
          />
        </Group>

        <Group title="Keamanan">
          <SettingRow
            icon="fingerprint"
            title="Kunci aplikasi"
            subtitle="Sidik jari/PIN saat dibuka dan setelah 1 menit di latar belakang"
            right={
              <Switch
                value={s.biometricEnabled}
                onChange={(v) => void toggleLock(v)}
                label="Kunci aplikasi"
              />
            }
          />
          <Divider inset={68} />
          <SettingRow
            icon="shield"
            title="Blokir tangkapan layar"
            subtitle="Saldo tidak terlihat di layar aplikasi terbaru"
            right={
              <Switch
                value={s.screenSecure}
                onChange={(v) => void s.set(SETTING_KEYS.screenSecure, v ? '1' : '0')}
                label="Blokir tangkapan layar"
              />
            }
          />
          <Divider inset={68} />
          <SettingRow
            icon="eyeOff"
            title="Sembunyikan nominal"
            subtitle="Tampilkan Rp •••••• di semua layar"
            right={
              <Switch
                value={s.hideAmounts}
                onChange={(v) => void s.set(SETTING_KEYS.hideAmounts, v ? '1' : '0')}
                label="Sembunyikan nominal"
              />
            }
          />
        </Group>

        <Group title="Siklus gaji">
          <View className="flex-row items-center gap-3 px-4 py-3">
            <View className="flex-1">
              <Text variant="body" className="font-semibold">
                Tanggal gajian
              </Text>
              <Text variant="caption" className="text-ink-3">
                Siklus sekarang: {formatCycleLabel(cycle)}
              </Text>
            </View>
            <IconButton icon="minus" label="Kurangi tanggal gajian" onPress={() => setPayday(-1)} />
            <Text
              variant="metric"
              className="w-9 text-center"
              style={{ fontVariant: ['tabular-nums'] }}
              accessibilityLabel={`Tanggal ${s.paydayDay}`}
            >
              {s.paydayDay}
            </Text>
            <IconButton icon="plus" label="Tambah tanggal gajian" onPress={() => setPayday(1)} />
          </View>
          <Divider inset={16} />
          <SettingRow
            icon="calendar"
            title="Geser akhir pekan ke Jumat"
            subtitle="Gajian jatuh Sabtu/Minggu → siklus mulai Jumat"
            right={
              <Switch
                value={s.autoShiftWeekend}
                onChange={(v) => void s.set(SETTING_KEYS.autoShiftWeekend, v ? '1' : '0')}
                label="Geser akhir pekan ke Jumat"
              />
            }
          />
        </Group>

        <Group title="Tampilan">
          <View className="px-4 py-3">
            <Segmented
              options={[
                { value: 'system', label: 'Ikuti HP' },
                { value: 'light', label: 'Terang' },
                { value: 'dark', label: 'Gelap' },
              ]}
              value={s.themeMode}
              onChange={(v) => void s.set(SETTING_KEYS.themeMode, v)}
            />
          </View>
        </Group>

        <Text variant="caption" className="mt-8 text-center text-ink-3">
          pwal {Constants.expoConfig?.version ?? ''} · data v{LATEST_SCHEMA_VERSION} · tersimpan
          offline di HP
        </Text>
      </ScrollView>
    </Screen>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View className="mt-6">
      <Text variant="overline" className="mb-2 px-1 text-ink-3">
        {title}
      </Text>
      <Card>{children}</Card>
    </View>
  );
}
