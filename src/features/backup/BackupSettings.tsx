import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Easing,
  ScrollView,
  TextInput,
  View,
} from 'react-native';

import {
  Appear,
  Button,
  Card,
  Divider,
  HoldButton,
  Icon,
  Pressable,
  ProgressBar,
  SettingRow,
  Sheet,
  Text,
  useAnimatedValue,
  useReducedMotion,
  useToast,
} from '@/components';
import { receiptStats } from '@/db/repositories';
import { haptic } from '@/features/shared/haptics';
import { useDbQuery } from '@/features/shared/useDbQuery';
import { useSettings } from '@/features/shared/useSettings';
import { formatDayLabel, formatTime } from '@/lib/dates';
import {
  KEEP_VERSIONS,
  listBackups,
  NeedPassphraseError,
  restoreBackup,
  runBackup,
  type BackupEntry,
  type BackupStep,
} from '@/services/backup/backup';
import { BackupFormatError } from '@/services/backup/format';
import { getBackupKey, MIN_PASSPHRASE, setupPassphrase } from '@/services/backup/keys';
import { isOnWifi, syncReceipts } from '@/services/backup/receiptSync';
import {
  currentGoogleAccount,
  restoreGoogleSession,
  signInGoogle,
  signOutGoogle,
  type GoogleAccount,
} from '@/services/google/auth';
import { useTheme } from '@/theme/ThemeProvider';

const errorMessage = (e: unknown) => (e instanceof Error ? e.message : 'Terjadi kesalahan.');

const size = (n: number) =>
  n >= 1_048_576
    ? `${(n / 1_048_576).toFixed(1).replace('.', ',')} MB`
    : `${Math.max(1, Math.round(n / 1024))} KB`;

const STEP: Record<BackupStep | 'done', { ratio: number; label: string }> = {
  prepare: { ratio: 0.15, label: 'Menyiapkan data…' },
  encrypt: { ratio: 0.35, label: 'Mengenkripsi di HP…' },
  upload: { ratio: 0.6, label: 'Mengunggah' },
  cleanup: { ratio: 0.9, label: 'Merapikan versi lama…' },
  done: { ratio: 1, label: 'Aman di Google Drive' },
};

/** Cloud tile with a coral ring that spins while a backup runs, then a check. */
function CloudTile({ busy, done }: { busy: boolean; done: boolean }) {
  const reduced = useReducedMotion();
  const spin = useAnimatedValue(0);
  useEffect(() => {
    if (!busy || reduced) return;
    spin.setValue(0);
    const loop = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 800,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [busy, reduced, spin]);
  return (
    <View className="h-11 w-11 items-center justify-center rounded-full bg-subtle">
      <Appear key={done ? 'done' : 'cloud'} duration={180}>
        <Icon name={done ? 'check' : 'cloud'} size={22} color={done ? 'income' : 'ink'} />
      </Appear>
      {busy ? (
        <Animated.View
          style={{
            position: 'absolute',
            top: -3,
            right: -3,
            bottom: -3,
            left: -3,
            transform: [
              { rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) },
            ],
          }}
        >
          <View className="flex-1 rounded-full border-2 border-transparent border-t-accent" />
        </Animated.View>
      ) : null}
    </View>
  );
}

/** "Cadangan Google Drive" card on the Sync tab. */
export function BackupSettings() {
  const db = useSQLiteContext();
  const toast = useToast();
  const settings = useSettings();
  const [account, setAccount] = useState<GoogleAccount | null>(() => currentGoogleAccount());
  const [hasKey, setHasKey] = useState<boolean | null>(null);
  const [busy, setBusy] = useState<null | 'signin' | 'backup' | 'receipts'>(null);
  const [step, setStep] = useState<{ at: BackupStep | 'done'; bytes?: number } | null>(null);
  const [passSheet, setPassSheet] = useState(false);
  const [restoreSheet, setRestoreSheet] = useState(false);
  const receipts = useDbQuery(receiptStats, [], ['transactions']).data;

  const refreshKey = useCallback(() => void getBackupKey().then((k) => setHasKey(!!k)), []);
  useEffect(() => {
    refreshKey();
    void restoreGoogleSession()
      .then(setAccount)
      .catch(() => undefined);
  }, [refreshKey]);

  const last = Number(settings.raw.last_db_backup_at) || 0;
  const now = Date.now();

  const guard = async (kind: NonNullable<typeof busy>, fn: () => Promise<void>) => {
    setBusy(kind);
    try {
      await fn();
    } catch (e) {
      haptic.warning();
      if (e instanceof NeedPassphraseError) setPassSheet(true);
      toast({ message: errorMessage(e), tone: 'error' });
    } finally {
      setBusy(null);
    }
  };

  const backupNow = () =>
    guard('backup', async () => {
      try {
        await runBackup(db, (at, bytes) => setStep({ at, bytes }));
      } catch (e) {
        setStep(null);
        throw e;
      }
      setStep({ at: 'done' });
      setTimeout(() => setStep((s) => (s?.at === 'done' ? null : s)), 4000);
      haptic.success();
      toast({ message: 'Cadangan tersimpan di Google Drive.', tone: 'success' });
      if (await isOnWifi()) void syncReceipts(db).catch(() => undefined);
    });

  const syncPhotos = () =>
    guard('receipts', async () => {
      const r = await syncReceipts(db);
      if (r.skipped === 'not_wifi') {
        toast({ message: 'Foto struk hanya disinkronkan lewat Wi-Fi.', tone: 'neutral' });
        return;
      }
      haptic.success();
      toast({
        message:
          r.uploaded + r.downloaded === 0 && r.failed === 0
            ? 'Semua foto struk sudah tersinkron.'
            : `${r.uploaded} diunggah, ${r.downloaded} diunduh${r.failed ? `, ${r.failed} gagal` : ''}.`,
        tone: r.failed ? 'neutral' : 'success',
      });
    });

  return (
    <>
      <Card className="p-5">
        <View className="flex-row items-center gap-3">
          <CloudTile busy={busy === 'backup'} done={step?.at === 'done'} />
          <View className="flex-1">
            <Text variant="body" className="font-semibold">
              Cadangan Google Drive
            </Text>
            <Text variant="caption" className="text-ink-3" numberOfLines={1}>
              {account ? account.email : 'Belum tersambung · data hanya ada di HP ini'}
            </Text>
          </View>
        </View>

        {!account ? (
          <>
            <Text variant="caption" className="mt-4 text-ink-2">
              Cadangan disimpan di folder tersembunyi khusus pwal di Drive-mu. pwal tidak bisa
              melihat file Drive lainnya, dan isinya dienkripsi di HP sebelum diunggah.
            </Text>
            <Button
              label="Masuk dengan Google"
              icon="cloud"
              loading={busy === 'signin'}
              onPress={() =>
                void guard('signin', async () => {
                  setAccount(await signInGoogle());
                  haptic.success();
                  if (!(await getBackupKey())) setPassSheet(true);
                })
              }
              className="mt-4"
            />
          </>
        ) : (
          <>
            <View className="mt-4 rounded-2xl bg-subtle px-4 py-3">
              <Text variant="caption" className="text-ink-2">
                {last
                  ? `Terakhir dicadangkan ${formatDayLabel(last, now).toLowerCase()} ${formatTime(last)}`
                  : 'Belum pernah dicadangkan'}
                {' · otomatis tiap 24 jam saat app dibuka'}
              </Text>
              {hasKey ? (
                <View className="mt-1 flex-row items-center gap-1.5">
                  <Icon name="lock" size={13} color="income" />
                  <Text variant="caption" className="font-semibold text-income">
                    Dienkripsi di HP (AES-256-GCM)
                  </Text>
                </View>
              ) : hasKey === false ? (
                <Text variant="caption" className="mt-1 font-semibold text-pending">
                  Buat passphrase dulu untuk mulai mencadangkan.
                </Text>
              ) : null}
            </View>

            {step ? (
              <Appear duration={180} style={{ marginTop: 16 }}>
                <ProgressBar
                  ratio={STEP[step.at].ratio}
                  tone={step.at === 'done' ? 'income' : 'accent'}
                />
                <Text variant="caption" className="mt-1.5 text-ink-2">
                  {STEP[step.at].label}
                  {step.at === 'upload' && step.bytes ? ` ${size(step.bytes)}…` : ''}
                </Text>
              </Appear>
            ) : null}

            {hasKey ? (
              <Button
                label="Cadangkan sekarang"
                icon="sync"
                loading={busy === 'backup'}
                disabled={busy !== null}
                onPress={() => void backupNow()}
                className="mt-4"
              />
            ) : (
              <Button
                label="Buat passphrase"
                icon="lock"
                onPress={() => setPassSheet(true)}
                className="mt-4"
              />
            )}
          </>
        )}
      </Card>

      {account ? (
        <Card className="mt-3">
          <SettingRow
            icon="receipt"
            title="Foto struk"
            subtitle={
              receipts && receipts.total > 0
                ? `${receipts.uploaded}/${receipts.total} di Drive · hanya lewat Wi-Fi`
                : 'Belum ada foto struk · hanya lewat Wi-Fi'
            }
            right={busy === 'receipts' ? <ActivityIndicator /> : undefined}
            onPress={busy ? undefined : () => void syncPhotos()}
          />
          <Divider inset={68} />
          <SettingRow
            icon="undo"
            title="Pulihkan dari cadangan"
            subtitle="Ganti data di HP ini dengan cadangan"
            onPress={() => setRestoreSheet(true)}
          />
          <Divider inset={68} />
          <SettingRow
            icon="lock"
            title={hasKey ? 'Ganti passphrase' : 'Buat passphrase'}
            subtitle="Kunci untuk membuka cadangan"
            onPress={() => setPassSheet(true)}
          />
          <Divider inset={68} />
          <SettingRow
            icon="x"
            title="Putuskan akun Google"
            subtitle="Cadangan di Drive tetap ada"
            onPress={() =>
              Alert.alert(
                'Putuskan akun Google?',
                'Cadangan otomatis berhenti. File cadangan di Drive tidak dihapus.',
                [
                  { text: 'Batal', style: 'cancel' },
                  {
                    text: 'Putuskan',
                    style: 'destructive',
                    onPress: () => void signOutGoogle().then(() => setAccount(null)),
                  },
                ],
              )
            }
          />
        </Card>
      ) : null}

      <PassphraseSheet
        visible={passSheet}
        replacing={!!hasKey}
        onClose={() => setPassSheet(false)}
        onDone={() => {
          setPassSheet(false);
          refreshKey();
          toast({ message: 'Passphrase disimpan. Mencadangkan…', tone: 'success' });
          void backupNow();
        }}
      />
      <RestoreSheet
        visible={restoreSheet}
        onClose={() => setRestoreSheet(false)}
        onRestored={() => {
          setRestoreSheet(false);
          refreshKey();
          haptic.success();
          toast({ message: 'Data dipulihkan dari cadangan.', tone: 'success' });
          void isOnWifi().then((w) => (w ? syncReceipts(db).catch(() => undefined) : undefined));
        }}
      />
    </>
  );
}

function PassInput(props: {
  value: string;
  onChangeText: (t: string) => void;
  placeholder: string;
}) {
  const { colors } = useTheme();
  return (
    <TextInput
      {...props}
      placeholderTextColor={colors['ink-3']}
      secureTextEntry
      autoCapitalize="none"
      autoCorrect={false}
      className="min-h-[52px] rounded-2xl border border-line bg-surface px-4 font-medium text-body text-ink"
    />
  );
}

function PassphraseSheet({
  visible,
  replacing,
  onClose,
  onDone,
}: {
  visible: boolean;
  replacing: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const toast = useToast();
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) {
      setA('');
      setB('');
    }
  }, [visible]);

  const tooShort = a.length > 0 && a.length < MIN_PASSPHRASE;
  const mismatch = b.length > 0 && a !== b;

  return (
    <Sheet
      visible={visible}
      onClose={busy ? () => undefined : onClose}
      title={replacing ? 'Ganti passphrase' : 'Buat passphrase cadangan'}
    >
      <Text variant="body" className="text-ink-2">
        Cadangan dienkripsi dengan passphrase ini sebelum diunggah. Passphrase tidak disimpan di
        mana pun, jadi hanya kamu yang bisa membuka cadangan.
      </Text>
      <View className="mt-4 rounded-2xl bg-expense-bg p-4">
        <Text variant="body" className="font-semibold text-expense">
          Passphrase hilang = cadangan tidak bisa dipulihkan.
        </Text>
        <Text variant="caption" className="mt-1 text-ink-2">
          Simpan di password manager atau tulis di tempat aman.
          {replacing ? ' Cadangan lama tetap butuh passphrase lama.' : ''}
        </Text>
      </View>
      <View className="mt-4 gap-2">
        <PassInput
          value={a}
          onChangeText={setA}
          placeholder={`Passphrase (min. ${MIN_PASSPHRASE} karakter)`}
        />
        <PassInput value={b} onChangeText={setB} placeholder="Ulangi passphrase" />
      </View>
      {tooShort || mismatch ? (
        <Text variant="caption" className="mt-2 text-expense">
          {tooShort ? `Minimal ${MIN_PASSPHRASE} karakter.` : 'Passphrase tidak sama.'}
        </Text>
      ) : null}
      <Button
        label={busy ? 'Menyiapkan kunci…' : 'Simpan passphrase'}
        icon="lock"
        loading={busy}
        disabled={a.length < MIN_PASSPHRASE || a !== b}
        onPress={() => {
          setBusy(true);
          // Let the spinner paint before the key derivation keeps the JS thread busy.
          setTimeout(() => {
            setupPassphrase(a)
              .then(onDone)
              .catch((e: unknown) => toast({ message: errorMessage(e), tone: 'error' }))
              .finally(() => setBusy(false));
          }, 50);
        }}
        className="mt-6"
      />
    </Sheet>
  );
}

function RestoreSheet({
  visible,
  onClose,
  onRestored,
}: {
  visible: boolean;
  onClose: () => void;
  onRestored: () => void;
}) {
  const db = useSQLiteContext();
  const [list, setList] = useState<BackupEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<BackupEntry | null>(null);
  const [needPass, setNeedPass] = useState(false);
  const [pass, setPass] = useState('');
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const now = Date.now();

  useEffect(() => {
    if (!visible) return;
    setList(null);
    setError(null);
    setSelected(null);
    setAsking(false);
    setNeedPass(false);
    setPass('');
    listBackups()
      .then(setList)
      .catch((e: unknown) => setError(errorMessage(e)));
  }, [visible]);

  const restore = (entry: BackupEntry, passphrase?: string) => {
    setBusy(true);
    setError(null);
    restoreBackup(db, entry.id, passphrase)
      .then(onRestored)
      .catch((e: unknown) => {
        if (e instanceof NeedPassphraseError) setNeedPass(true);
        else if (e instanceof BackupFormatError && e.code === 'wrong_key') {
          setNeedPass(true);
          setError('Passphrase salah. Coba lagi.');
        } else setError(errorMessage(e));
      })
      .finally(() => setBusy(false));
  };

  return (
    <Sheet
      visible={visible}
      onClose={busy ? () => undefined : onClose}
      title="Pulihkan dari cadangan"
    >
      {needPass && selected ? (
        <>
          <Text variant="body" className="text-ink-2">
            Cadangan ini dibuat dengan passphrase lain (misalnya di HP lama). Masukkan
            passphrase-nya.
          </Text>
          <View className="mt-4">
            <PassInput value={pass} onChangeText={setPass} placeholder="Passphrase cadangan" />
          </View>
          {error ? (
            <Text variant="caption" className="mt-2 text-expense">
              {error}
            </Text>
          ) : null}
          <Button
            label={busy ? 'Membuka cadangan…' : 'Pulihkan'}
            icon="undo"
            loading={busy}
            disabled={pass.length === 0}
            onPress={() => setTimeout(() => restore(selected, pass), 50)}
            className="mt-6"
          />
        </>
      ) : asking && selected ? (
        <Appear from={12}>
          <Text variant="body" className="text-ink-2">
            Semua data di HP ini diganti dengan cadangan{' '}
            {formatDayLabel(selected.createdAt, now).toLowerCase()} {formatTime(selected.createdAt)}
            . Salinan data sekarang disimpan dulu di HP.
          </Text>
          {error ? (
            <Text variant="caption" className="mt-3 text-expense">
              {error}
            </Text>
          ) : null}
          {busy ? (
            <View className="mt-6 min-h-[52px] flex-row items-center justify-center gap-3">
              <ActivityIndicator />
              <Text variant="body" className="text-ink-2">
                Memulihkan…
              </Text>
            </View>
          ) : (
            <>
              <HoldButton
                label="Tahan 1 detik untuk memulihkan"
                onConfirm={() => restore(selected)}
                className="mt-6"
              />
              <Button
                label="Batal"
                variant="ghost"
                onPress={() => setAsking(false)}
                className="mt-2"
              />
            </>
          )}
        </Appear>
      ) : (
        <>
          <Text variant="caption" className="text-ink-3">
            Disimpan {KEEP_VERSIONS} versi terakhir. Pilih satu untuk mengganti data di HP ini.
          </Text>
          {error ? (
            <Text variant="caption" className="mt-3 text-expense">
              {error}
            </Text>
          ) : null}
          {list === null && !error ? <ActivityIndicator className="mt-6" /> : null}
          {list && list.length === 0 ? (
            <Text variant="body" className="mt-4 text-ink-2">
              Belum ada cadangan di Drive.
            </Text>
          ) : null}
          <ScrollView className="mt-3 max-h-[360px]">
            {list?.map((b) => (
              <Pressable
                key={b.id}
                onPress={() => {
                  setError(null);
                  setSelected(b);
                  setAsking(true);
                }}
                disabled={busy}
                accessibilityRole="button"
                className="min-h-[56px] flex-row items-center gap-3 border-b border-line py-3"
              >
                <Icon name="cloud" size={20} color="ink-2" />
                <View className="flex-1">
                  <Text variant="body" className="font-semibold">
                    {formatDayLabel(b.createdAt, now)} · {formatTime(b.createdAt)}
                  </Text>
                  <Text variant="caption" className="text-ink-3">
                    {size(b.size)} · skema v{b.schemaVersion}
                  </Text>
                </View>
                <Icon name="chevron" size={18} color="ink-3" />
              </Pressable>
            ))}
          </ScrollView>
        </>
      )}
    </Sheet>
  );
}
