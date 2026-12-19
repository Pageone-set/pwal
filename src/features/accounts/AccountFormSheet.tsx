import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { TextInput, View } from 'react-native';

import { Button, Chip, Sheet, Text, useToast } from '@/components';
import { createAccount, renameAccount, TxError } from '@/db/repositories';
import {
  ACCOUNT_ROLES,
  ACCOUNT_TYPES,
  type AccountRole,
  type AccountRow,
  type AccountType,
} from '@/db/schema';
import { haptic } from '@/features/shared/haptics';
import { formatDigits, parseRupiahInput } from '@/lib/money';
import { useTheme } from '@/theme/ThemeProvider';

import { ROLE_LABEL, TYPE_LABEL } from './accountLook';

/** Add a new account, or rename / change the role of an existing one. */
export function AccountFormSheet({
  visible,
  onClose,
  account,
}: {
  visible: boolean;
  onClose: () => void;
  account?: AccountRow;
}) {
  const db = useSQLiteContext();
  const toast = useToast();
  const { colors } = useTheme();
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('EWALLET');
  const [role, setRole] = useState<AccountRole>('DAILY');
  const [initial, setInitial] = useState(0);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setName(account?.name ?? '');
    setType(account?.type ?? 'EWALLET');
    setRole(account?.role ?? 'DAILY');
    setInitial(0);
  }, [visible, account]);

  const save = async () => {
    setSaving(true);
    try {
      if (account) await renameAccount(db, account.id, name, role);
      else await createAccount(db, { name, type, role, initialBalance: initial });
      haptic.success();
      toast({ message: account ? 'Akun diperbarui.' : 'Akun ditambahkan.', tone: 'success' });
      onClose();
    } catch (e) {
      haptic.warning();
      toast({ message: e instanceof TxError ? e.message : 'Gagal menyimpan.', tone: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={account ? 'Ubah akun' : 'Tambah akun'}>
      <Text variant="overline" className="mb-2 text-ink-3">
        Nama
      </Text>
      <TextInput
        value={name}
        onChangeText={setName}
        placeholder="mis. GoPay, BCA"
        placeholderTextColor={colors['ink-3']}
        maxLength={40}
        className="min-h-[52px] rounded-2xl border border-line bg-surface px-4 font-medium text-body text-ink"
      />
      {!account ? (
        <>
          <Text variant="overline" className="mb-2 mt-5 text-ink-3">
            Jenis
          </Text>
          <View className="flex-row flex-wrap gap-2">
            {ACCOUNT_TYPES.map((t) => (
              <Chip
                key={t}
                label={TYPE_LABEL[t]}
                selected={type === t}
                onPress={() => setType(t)}
              />
            ))}
          </View>
        </>
      ) : null}
      <Text variant="overline" className="mb-2 mt-5 text-ink-3">
        Peran
      </Text>
      <View className="flex-row flex-wrap gap-2">
        {ACCOUNT_ROLES.map((r) => (
          <Chip key={r} label={ROLE_LABEL[r]} selected={role === r} onPress={() => setRole(r)} />
        ))}
      </View>
      {!account ? (
        <>
          <Text variant="overline" className="mb-2 mt-5 text-ink-3">
            Saldo awal
          </Text>
          <TextInput
            value={initial ? formatDigits(initial) : ''}
            onChangeText={(t) => setInitial(Math.max(0, parseRupiahInput(t) ?? 0))}
            keyboardType="number-pad"
            placeholder="0"
            placeholderTextColor={colors['ink-3']}
            className="min-h-[52px] rounded-2xl border border-line bg-surface px-4 font-semibold text-body text-ink"
            style={{ fontVariant: ['tabular-nums'] }}
          />
        </>
      ) : null}
      <Button
        label="Simpan"
        icon="check"
        onPress={() => void save()}
        loading={saving}
        disabled={!name.trim()}
        className="mt-6"
      />
    </Sheet>
  );
}
