import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Alert, FlatList, View } from 'react-native';

import {
  AmountText,
  Button,
  EmptyState,
  IconButton,
  IconTile,
  Screen,
  SkeletonList,
  Text,
  useToast,
} from '@/components';
import { setAccountArchived } from '@/db/repositories';
import { haptic } from '@/features/shared/haptics';
import { useAccount, useTransactions } from '@/features/shared/data';
import { useSettings } from '@/features/shared/useSettings';
import { TxRow } from '@/features/transactions/TxRow';

import { AccountFormSheet } from './AccountFormSheet';
import { accountIcon, ROLE_LABEL, TYPE_LABEL } from './accountLook';
import { AdjustBalanceSheet } from './AdjustBalanceSheet';

export function AccountDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const db = useSQLiteContext();
  const toast = useToast();
  const { hideAmounts } = useSettings();
  const acc = useAccount(id).data ?? undefined;
  const txs = useTransactions({ accountId: id, limit: 100 });
  const [adjusting, setAdjusting] = useState(false);
  const [editing, setEditing] = useState(false);

  const archive = () => {
    if (!acc) return;
    const next = acc.is_archived === 0;
    Alert.alert(
      next ? 'Arsipkan akun?' : 'Aktifkan lagi?',
      next
        ? 'Riwayatnya tetap tersimpan, tapi akun tidak muncul di pilihan dan total saldo.'
        : 'Akun akan muncul lagi di pilihan dan total.',
      [
        { text: 'Batal', style: 'cancel' },
        {
          text: next ? 'Arsipkan' : 'Aktifkan',
          onPress: async () => {
            await setAccountArchived(db, acc.id, next);
            haptic.success();
            toast({
              message: next ? 'Akun diarsipkan.' : 'Akun aktif lagi.',
              tone: 'neutral',
              actionLabel: 'Urungkan',
              onAction: () => void setAccountArchived(db, acc.id, !next),
            });
            if (next) router.back();
          },
        },
      ],
    );
  };

  return (
    <Screen>
      <View className="flex-row items-center justify-between px-gutter pb-2 pt-2">
        <IconButton icon="back" label="Kembali" onPress={() => router.back()} tone="plain" />
        <View className="flex-row gap-2">
          <IconButton icon="edit" label="Ubah akun" onPress={() => setEditing(true)} />
          <IconButton
            icon="archive"
            label={acc?.is_archived ? 'Aktifkan akun' : 'Arsipkan akun'}
            onPress={archive}
          />
        </View>
      </View>
      <FlatList
        data={txs.data ?? []}
        keyExtractor={(t) => t.id}
        contentContainerClassName="px-gutter pb-stack-end"
        ListHeaderComponent={
          acc ? (
            <View className="pb-2">
              <View className="mt-2 rounded-[24px] bg-hero p-5">
                <View className="flex-row items-center gap-3">
                  <IconTile icon={accountIcon(acc)} size={44} />
                  <View className="flex-1">
                    <Text variant="heading" className="text-on-hero">
                      {acc.name}
                    </Text>
                    <Text variant="caption" className="text-on-hero/70">
                      {TYPE_LABEL[acc.type]} · {ROLE_LABEL[acc.role]}
                      {acc.is_archived ? ' · diarsipkan' : ''}
                    </Text>
                  </View>
                </View>
                <AmountText
                  value={acc.balance}
                  variant="display"
                  tone="on-hero"
                  hidden={hideAmounts}
                  animate
                  className="mt-4"
                />
                <Button
                  label="Sesuaikan saldo"
                  icon="sliders"
                  variant="accent"
                  onPress={() => setAdjusting(true)}
                  className="mt-4"
                />
              </View>
              <Text variant="heading" className="mb-1 mt-6 font-bold text-[17px]">
                Riwayat akun
              </Text>
            </View>
          ) : (
            <SkeletonList rows={2} />
          )
        }
        renderItem={({ item }) => (
          <TxRow
            tx={item}
            hidden={hideAmounts}
            onPress={() => router.push({ pathname: '/transaksi/[id]', params: { id: item.id } })}
          />
        )}
        ListEmptyComponent={
          txs.loading ? (
            <SkeletonList rows={4} />
          ) : (
            <EmptyState
              icon="receipt"
              title="Belum ada transaksi"
              body="Transaksi dari dan ke akun ini akan muncul di sini."
            />
          )
        }
      />
      <AdjustBalanceSheet account={acc} visible={adjusting} onClose={() => setAdjusting(false)} />
      <AccountFormSheet account={acc} visible={editing} onClose={() => setEditing(false)} />
    </Screen>
  );
}
