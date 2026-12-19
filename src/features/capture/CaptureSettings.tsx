import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useState } from 'react';
import { AppState, TextInput, View } from 'react-native';

import { Button, Card, Divider, SettingRow, Sheet, Text, useToast } from '@/components';
import { haptic } from '@/features/shared/haptics';
import { useSettings } from '@/features/shared/useSettings';
import { formatDayLabel, formatTime } from '@/lib/dates';
import { PROVIDERS } from '@/services/capture/providers';
import {
  clearGasConfig,
  getGasConfig,
  saveGasConfig,
  syncGasInbox,
  GAS_URL_RE,
} from '@/services/gas/client';
import {
  isNotificationAccessEnabled,
  notificationCaptureAvailable,
  openAppInfo,
  openNotificationAccessSettings,
  syncNotificationCaptures,
} from '@/services/notifications/listener';
import { useTheme } from '@/theme/ThemeProvider';

function useNotificationAccess() {
  const [enabled, setEnabled] = useState(() => isNotificationAccessEnabled());
  useEffect(() => {
    // Re-check when coming back from Android settings.
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') setEnabled(isNotificationAccessEnabled());
    });
    return () => sub.remove();
  }, []);
  return enabled;
}

/** "Tangkapan otomatis" group on the Sync tab. */
export function CaptureSettings() {
  const db = useSQLiteContext();
  const toast = useToast();
  const settings = useSettings();
  const notifOn = useNotificationAccess();
  const [notifSheet, setNotifSheet] = useState(false);
  const [gasSheet, setGasSheet] = useState(false);
  const [gasConfigured, setGasConfigured] = useState(false);

  const refreshGas = useCallback(() => {
    void getGasConfig().then((c) => setGasConfigured(!!c));
  }, []);
  useEffect(refreshGas, [refreshGas]);

  useEffect(() => {
    if (notifOn) void syncNotificationCaptures(db);
  }, [notifOn, db]);

  const lastSync = Number(settings.raw.last_gas_sync_at) || 0;

  return (
    <>
      <View className="mt-6">
        <Text variant="overline" className="mb-2 px-1 text-ink-3">
          Tangkapan otomatis
        </Text>
        <Card>
          <SettingRow
            icon="bell"
            title="Notifikasi bank & e-wallet"
            subtitle={
              !notificationCaptureAvailable
                ? 'Hanya tersedia di aplikasi Android terpasang'
                : notifOn
                  ? "Aktif · Livin', SeaBank, ShopeePay, DANA"
                  : 'Belum aktif · ketuk untuk mengaktifkan'
            }
            onPress={() => setNotifSheet(true)}
          />
          <Divider inset={68} />
          <SettingRow
            icon="mail"
            title="Email bank"
            subtitle={
              gasConfigured
                ? lastSync
                  ? `Terakhir diambil ${formatDayLabel(lastSync, Date.now())} ${formatTime(lastSync)}`
                  : 'Tersambung · belum pernah diambil'
                : 'Pelengkap notifikasi · belum disambungkan'
            }
            onPress={() => setGasSheet(true)}
          />
        </Card>
        <Text variant="caption" className="mt-2 px-1 text-ink-3">
          Hasil tangkapan masuk ke Inbox dulu. Saldo baru berubah setelah kamu setujui.
        </Text>
      </View>

      <NotificationSheet
        visible={notifSheet}
        enabled={notifOn}
        onClose={() => setNotifSheet(false)}
      />
      <GasSheet
        visible={gasSheet}
        configured={gasConfigured}
        onClose={() => {
          setGasSheet(false);
          refreshGas();
        }}
        onSync={async () => {
          const cfg = await getGasConfig();
          if (!cfg) return;
          const r = await syncGasInbox(db, cfg, lastSync || undefined);
          haptic.success();
          toast({
            message:
              r.inserted + r.duplicate > 0
                ? `${r.inserted + r.duplicate} transaksi baru di Inbox.`
                : 'Tidak ada email baru.',
            tone: 'success',
          });
        }}
      />
    </>
  );
}

function NotificationSheet({
  visible,
  enabled,
  onClose,
}: {
  visible: boolean;
  enabled: boolean;
  onClose: () => void;
}) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Tangkap notifikasi transaksi">
      <Text variant="body" className="text-ink-2">
        pwal membaca notifikasi dari aplikasi berikut saja, lalu menyiapkannya di Inbox untuk kamu
        setujui sekali ketuk:
      </Text>
      <View className="mt-3 gap-1.5">
        {PROVIDERS.map((p) => (
          <Text key={p.key} variant="body" className="font-semibold">
            • {p.label}
          </Text>
        ))}
      </View>
      <Text variant="caption" className="mt-3 text-ink-3">
        Notifikasi aplikasi lain (chat, email, dll.) langsung dibuang tanpa dibaca atau disimpan.
        Semua diproses di HP, tidak ada yang dikirim ke internet.
      </Text>

      {enabled ? (
        <View className="mt-5 rounded-2xl bg-income-bg p-4">
          <Text variant="body" className="font-semibold text-income">
            Sudah aktif
          </Text>
          <Text variant="caption" className="mt-1 text-ink-2">
            Untuk mematikan, buka setelan akses notifikasi dan nonaktifkan pwal.
          </Text>
        </View>
      ) : (
        <View className="mt-5 rounded-2xl bg-subtle p-4">
          <Text variant="body" className="font-semibold">
            Cara mengaktifkan
          </Text>
          <Text variant="caption" className="mt-1 text-ink-2">
            1. Ketuk "Buka setelan", pilih pwal, lalu izinkan.{'\n'}
            2. Kalau tombolnya abu-abu (Android 13+, aplikasi dipasang dari luar Play Store): buka
            "Info aplikasi" → menu ⋮ di kanan atas → "Izinkan setelan terbatas", lalu ulangi langkah
            1.
          </Text>
        </View>
      )}
      <Button
        label="Buka setelan akses notifikasi"
        icon="bell"
        onPress={openNotificationAccessSettings}
        disabled={!notificationCaptureAvailable}
        className="mt-6"
      />
      {!enabled ? (
        <Button
          label="Info aplikasi"
          variant="secondary"
          onPress={openAppInfo}
          disabled={!notificationCaptureAvailable}
          className="mt-2"
        />
      ) : null}
    </Sheet>
  );
}

function GasSheet({
  visible,
  configured,
  onClose,
  onSync,
}: {
  visible: boolean;
  configured: boolean;
  onClose: () => void;
  onSync: () => Promise<void>;
}) {
  const toast = useToast();
  const { colors } = useTheme();
  const [url, setUrl] = useState('');
  const [secret, setSecret] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setSecret('');
    void getGasConfig().then((c) => setUrl(c?.url ?? ''));
  }, [visible]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      haptic.warning();
      toast({ message: e instanceof Error ? e.message : 'Gagal.', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const input =
    'min-h-[52px] rounded-2xl border border-line bg-surface px-4 font-medium text-body text-ink';

  return (
    <Sheet visible={visible} onClose={onClose} title="Email bank (Gmail)">
      <Text variant="body" className="text-ink-2">
        Pelengkap kalau notifikasi terlewat. Script kecil di akun Google-mu sendiri membaca email
        bank, dan pwal mengambil hasilnya. pwal tidak pernah membuka Gmail-mu langsung.
      </Text>
      <Text variant="caption" className="mt-2 text-ink-3">
        Panduan pasang ada di folder gas-bridge (README). Salin URL Web App dan kunci rahasianya ke
        sini.
      </Text>

      <Text variant="overline" className="mb-2 mt-5 text-ink-3">
        URL Web App
      </Text>
      <TextInput
        value={url}
        onChangeText={setUrl}
        placeholder="https://script.google.com/macros/s/…/exec"
        placeholderTextColor={colors['ink-3']}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        className={input}
      />
      <Text variant="overline" className="mb-2 mt-4 text-ink-3">
        Kunci rahasia
      </Text>
      <TextInput
        value={secret}
        onChangeText={setSecret}
        placeholder={
          configured ? 'Tersimpan · isi untuk mengganti' : 'Tempel kunci dari log setup()'
        }
        placeholderTextColor={colors['ink-3']}
        autoCapitalize="none"
        autoCorrect={false}
        secureTextEntry
        className={input}
      />

      <Button
        label={configured && !secret ? 'Ambil sekarang' : 'Simpan & ambil'}
        icon="sync"
        loading={busy}
        disabled={!GAS_URL_RE.test(url.trim()) || (!configured && !secret.trim())}
        onPress={() =>
          void run(async () => {
            if (secret.trim()) await saveGasConfig({ url, secret });
            else {
              const cur = await getGasConfig();
              if (cur && cur.url !== url.trim()) await saveGasConfig({ url, secret: cur.secret });
            }
            setSecret('');
            await onSync();
          })
        }
        className="mt-6"
      />
      {configured ? (
        <Button
          label="Putuskan"
          variant="danger"
          onPress={() =>
            void run(async () => {
              await clearGasConfig();
              toast({
                message: 'Email bank diputus. URL & kunci dihapus dari HP.',
                tone: 'neutral',
              });
              onClose();
            })
          }
          className="mt-2"
        />
      ) : null}
    </Sheet>
  );
}
