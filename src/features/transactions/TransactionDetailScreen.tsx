import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Alert, Image, ScrollView, View } from 'react-native';

import {
  AmountText,
  Button,
  Card,
  Divider,
  EmptyState,
  IconButton,
  IconTile,
  Screen,
  SkeletonList,
  Text,
  useToast,
} from '@/components';
import { createTransaction, deleteTransaction } from '@/db/repositories';
import { haptic } from '@/features/shared/haptics';
import { useTransaction } from '@/features/shared/data';
import { useSettings } from '@/features/shared/useSettings';
import { formatDate, formatTime } from '@/lib/dates';

import { describeTx } from './TxRow';

const SOURCE_LABEL: Record<string, string> = {
  MANUAL: 'Dicatat manual',
  OCR: 'Scan struk',
  NOTIF_LISTENER: 'Notifikasi bank/e-wallet',
  GMAIL_GAS: 'Email notifikasi',
};

const TYPE_LABEL = {
  INCOME: 'Pemasukan',
  EXPENSE: 'Pengeluaran',
  TRANSFER: 'Transfer',
  ADJUSTMENT: 'Penyesuaian saldo',
} as const;

export function TransactionDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const db = useSQLiteContext();
  const toast = useToast();
  const { hideAmounts } = useSettings();
  const q = useTransaction(id);
  const t = q.data;

  const remove = () => {
    if (!t) return;
    Alert.alert('Hapus transaksi?', 'Saldo akun akan dikembalikan seperti sebelum transaksi ini.', [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Hapus',
        style: 'destructive',
        onPress: async () => {
          const old = await deleteTransaction(db, t.id);
          haptic.success();
          router.back();
          toast({
            message: 'Transaksi dihapus.',
            tone: 'neutral',
            actionLabel: 'Urungkan',
            // Re-creates it with the same fields (and external_id, so re-imports stay deduped).
            onAction: () => void createTransaction(db, old),
          });
        },
      },
    ]);
  };

  return (
    <Screen edges={['top', 'bottom']}>
      <View className="flex-row items-center justify-between px-[18px] pb-2 pt-2">
        <IconButton icon="back" label="Kembali" onPress={() => router.back()} tone="plain" />
        <Text variant="heading" className="font-bold text-[17px]" accessibilityRole="header">
          Detail transaksi
        </Text>
        <View className="w-12" />
      </View>
      {q.loading ? (
        <View className="px-[18px]">
          <SkeletonList rows={3} />
        </View>
      ) : !t ? (
        <EmptyState
          icon="receipt"
          title="Transaksi tidak ditemukan"
          body="Mungkin sudah dihapus."
        />
      ) : (
        <>
          <ScrollView contentContainerClassName="px-[18px] pb-6">
            {(() => {
              const look = describeTx(t);
              return (
                <View className="items-center py-6">
                  <IconTile icon={look.icon} tone={look.tile} size={56} />
                  <Text variant="body" className="mt-3 text-ink-2">
                    {look.title}
                  </Text>
                  <AmountText
                    value={look.value}
                    sign={t.type === 'TRANSFER' ? 'never' : 'always'}
                    variant="display"
                    tone={look.tone}
                    hidden={hideAmounts}
                    className="mt-1"
                  />
                </View>
              );
            })()}
            <Card className="px-4">
              <Row label="Jenis" value={TYPE_LABEL[t.type]} />
              <Divider />
              <Row label={t.type === 'TRANSFER' ? 'Dari' : 'Akun'} value={t.account_name} />
              {t.to_account_name ? (
                <>
                  <Divider />
                  <Row label="Ke" value={t.to_account_name} />
                </>
              ) : null}
              {t.category_name ? (
                <>
                  <Divider />
                  <Row label="Kategori" value={t.category_name} />
                </>
              ) : null}
              {t.admin_fee > 0 ? (
                <>
                  <Divider />
                  <View className="min-h-[52px] flex-row items-center justify-between py-3">
                    <Text variant="body" className="text-ink-2">
                      Biaya admin
                    </Text>
                    <AmountText value={t.admin_fee} hidden={hideAmounts} />
                  </View>
                </>
              ) : null}
              <Divider />
              <Row
                label="Waktu"
                value={`${formatDate(t.transaction_date)}, ${formatTime(t.transaction_date)}`}
              />
              {t.note ? (
                <>
                  <Divider />
                  <Row label="Catatan" value={t.note} />
                </>
              ) : null}
              <Divider />
              <Row label="Sumber" value={SOURCE_LABEL[t.source] ?? t.source} />
            </Card>
            {t.receipt_path ? (
              <View className="mt-4">
                <Text variant="overline" className="mb-2 text-ink-3">
                  Foto struk
                </Text>
                <Image
                  source={{ uri: t.receipt_path }}
                  className="h-96 w-full rounded-[20px] bg-subtle"
                  resizeMode="contain"
                  accessibilityLabel="Foto struk"
                />
              </View>
            ) : null}
            {t.type === 'ADJUSTMENT' ? (
              <Text variant="caption" className="mt-3 text-ink-3">
                Penyesuaian saldo tidak dihitung sebagai pemasukan atau pengeluaran.
              </Text>
            ) : null}
          </ScrollView>
          <View className="flex-row gap-3 px-[18px] pb-2">
            <Button
              label="Hapus"
              icon="trash"
              variant="danger"
              onPress={remove}
              className="flex-1"
            />
            {t.type !== 'ADJUSTMENT' ? (
              <Button
                label="Ubah"
                icon="edit"
                onPress={() => router.push({ pathname: '/tambah', params: { id: t.id } })}
                className="flex-1"
              />
            ) : null}
          </View>
        </>
      )}
    </Screen>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View className="min-h-[52px] flex-row items-center justify-between gap-4 py-3">
      <Text variant="body" className="text-ink-2">
        {label}
      </Text>
      <Text variant="body" className="flex-1 text-right font-semibold" numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}
