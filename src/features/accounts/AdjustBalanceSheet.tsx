import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { TextInput, View } from 'react-native';

import { AmountText, Button, Sheet, Text, useToast } from '@/components';
import { adjustBalance, deleteTransaction, TxError } from '@/db/repositories';
import type { AccountRow } from '@/db/schema';
import { haptic } from '@/features/shared/haptics';
import { formatDigits, MINUS, parseRupiahInput } from '@/lib/money';
import { useTheme } from '@/theme/ThemeProvider';

/**
 * "Sesuaikan Saldo": user types the real balance from the bank app; we record the
 * difference as an ADJUSTMENT (never counted as income/expense).
 */
export function AdjustBalanceSheet({
  account,
  visible,
  onClose,
}: {
  account: AccountRow | undefined;
  visible: boolean;
  onClose: () => void;
}) {
  const db = useSQLiteContext();
  const toast = useToast();
  const { colors } = useTheme();
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible && account)
      setText(
        account.balance < 0
          ? `${MINUS}${formatDigits(account.balance)}`
          : formatDigits(account.balance),
      );
  }, [visible, account]);

  if (!account) return null;
  const actual = parseRupiahInput(text);
  const diff = actual === null ? 0 : actual - account.balance;

  const save = async () => {
    if (actual === null) return;
    setSaving(true);
    try {
      const id = await adjustBalance(db, account.id, actual);
      haptic.success();
      onClose();
      toast(
        id
          ? {
              message: 'Saldo disesuaikan.',
              tone: 'success',
              actionLabel: 'Urungkan',
              onAction: () => void deleteTransaction(db, id),
            }
          : { message: 'Saldo sudah sama, tidak ada perubahan.', tone: 'neutral' },
      );
    } catch (e) {
      haptic.warning();
      toast({ message: e instanceof TxError ? e.message : 'Gagal menyimpan.', tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={`Sesuaikan saldo ${account.name}`}>
      <Text variant="body" className="text-ink-2">
        Masukkan saldo yang tertera di aplikasi {account.name} sekarang. Selisihnya dicatat sebagai
        penyesuaian dan tidak dihitung sebagai pemasukan atau pengeluaran.
      </Text>
      <Text variant="overline" className="mb-2 mt-5 text-ink-3">
        Saldo sebenarnya
      </Text>
      <TextInput
        value={text}
        onChangeText={(t) => {
          const v = parseRupiahInput(t);
          setText(
            v === null
              ? t.trim().startsWith('-')
                ? '-'
                : ''
              : `${v < 0 ? MINUS : ''}${formatDigits(v)}`,
          );
        }}
        keyboardType="numeric"
        autoFocus
        selectTextOnFocus
        accessibilityLabel="Saldo sebenarnya dalam rupiah"
        placeholderTextColor={colors['ink-3']}
        className="min-h-[56px] rounded-2xl border border-line bg-surface px-4 font-bold text-metric text-ink"
        style={{ fontVariant: ['tabular-nums'] }}
      />
      <View className="mt-3 flex-row items-center justify-between rounded-2xl bg-subtle px-4 py-3">
        <Text variant="body" className="text-ink-2">
          Selisih
        </Text>
        <AmountText
          value={diff}
          sign="always"
          tone={diff > 0 ? 'income' : diff < 0 ? 'expense' : 'muted'}
        />
      </View>
      <Button
        label="Simpan penyesuaian"
        icon="check"
        onPress={() => void save()}
        loading={saving}
        disabled={actual === null}
        className="mt-5"
      />
    </Sheet>
  );
}
