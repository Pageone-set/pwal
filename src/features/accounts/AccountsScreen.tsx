import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';

import {
  AmountText,
  Button,
  Card,
  Divider,
  ErrorState,
  Icon,
  IconButton,
  IconTile,
  Pressable,
  Screen,
  SkeletonList,
  Text,
} from '@/components';
import { ACCOUNT_ROLES, type AccountRow } from '@/db/schema';
import { useAccounts } from '@/features/shared/data';
import { useNetWorth } from '@/features/plans/data';
import { useSettings } from '@/features/shared/useSettings';

import { AccountFormSheet } from './AccountFormSheet';
import { accountIcon, ROLE_LABEL } from './accountLook';
import { AdjustBalanceSheet } from './AdjustBalanceSheet';

const ROLE_HINT: Record<string, string> = {
  PAYROLL: 'Gaji & freelance masuk',
  HUB: 'Transfer & top-up gratis',
  DAILY: 'QRIS harian',
  SECONDARY: 'Tunai & lainnya',
};

export function AccountsScreen() {
  const router = useRouter();
  const { hideAmounts } = useSettings();
  const netWorth = useNetWorth().data;
  const q = useAccounts();
  const [adjusting, setAdjusting] = useState<AccountRow>();
  const [adding, setAdding] = useState(false);

  const total = useMemo(() => (q.data ?? []).reduce((s, a) => s + a.balance, 0), [q.data]);
  const groups = ACCOUNT_ROLES.map((role) => ({
    role,
    items: (q.data ?? []).filter((a) => a.role === role),
  })).filter((g) => g.items.length > 0);
  const allZero = (q.data ?? []).length > 0 && (q.data ?? []).every((a) => a.balance === 0);

  return (
    <Screen>
      <ScrollView contentContainerClassName="px-[18px] pb-32">
        <View className="flex-row items-center justify-between pb-4 pt-3">
          <Text variant="title" accessibilityRole="header">
            Akun
          </Text>
          <IconButton icon="plus" label="Tambah akun" onPress={() => setAdding(true)} />
        </View>

        <Pressable
          onPress={() => router.push('/kekayaan')}
          accessibilityRole="button"
          accessibilityLabel="Kekayaan bersih"
          className="mb-3"
        >
          <Card className="flex-row items-center gap-3 p-4">
            <Icon name="trend" size={20} color="ink-2" />
            <View className="flex-1">
              <Text variant="caption" className="text-ink-3">
                Kekayaan bersih
              </Text>
              {netWorth ? (
                <AmountText value={netWorth.net} variant="heading" hidden={hideAmounts} />
              ) : null}
            </View>
            <Text variant="caption" className="font-semibold text-link">
              Rencana
            </Text>
            <Icon name="chevron" size={16} color="ink-3" />
          </Card>
        </Pressable>

        <Card className="p-5">
          <Text variant="caption" className="text-ink-3">
            Total saldo {q.data ? `· ${q.data.length} akun` : ''}
          </Text>
          <AmountText value={total} variant="display" hidden={hideAmounts} className="mt-1" />
          <View className="mt-3 flex-row items-center gap-2">
            <Text variant="caption" className="text-ink-3">
              Alur rutin:
            </Text>
            <Text variant="caption" className="font-semibold text-ink-2">
              Livin' → SeaBank → ShopeePay / DANA
            </Text>
          </View>
        </Card>

        {allZero ? (
          <Card className="mt-3 flex-row gap-3 border-pending/20 bg-pending-bg p-4">
            <Icon name="sliders" size={20} color="pending" />
            <Text variant="caption" className="flex-1 text-ink-2">
              Semua saldo masih 0. Ketuk{' '}
              <Text variant="caption" className="font-bold text-pending">
                Sesuaikan
              </Text>{' '}
              di tiap akun dan isi saldo dari aplikasi bank/e-wallet-mu.
            </Text>
          </Card>
        ) : null}

        {q.error ? (
          <ErrorState onRetry={q.reload} />
        ) : q.loading ? (
          <SkeletonList rows={5} />
        ) : (
          groups.map((g) => (
            <View key={g.role} className="mt-6">
              <View className="mb-2 flex-row items-baseline justify-between">
                <Text variant="heading" className="font-bold text-[17px]">
                  {ROLE_LABEL[g.role]}
                </Text>
                <Text variant="caption" className="text-ink-3">
                  {ROLE_HINT[g.role]}
                </Text>
              </View>
              <Card className="px-4">
                {g.items.map((a, i) => (
                  <View key={a.id}>
                    {i > 0 ? <Divider inset={56} /> : null}
                    <View className="min-h-[72px] flex-row items-center gap-3 py-3">
                      <Pressable
                        onPress={() =>
                          router.push({ pathname: '/akun/[id]', params: { id: a.id } })
                        }
                        pressScale={0.99}
                        accessibilityRole="button"
                        accessibilityLabel={`Buka ${a.name}`}
                        className="flex-1 flex-row items-center gap-3"
                      >
                        <IconTile icon={accountIcon(a)} />
                        <View className="flex-1">
                          <Text variant="body" className="font-semibold" numberOfLines={1}>
                            {a.name}
                          </Text>
                          <AmountText value={a.balance} hidden={hideAmounts} tone="muted" />
                        </View>
                      </Pressable>
                      <Button
                        label="Sesuaikan"
                        variant="secondary"
                        onPress={() => setAdjusting(a)}
                        className="min-h-[40px] px-4"
                      />
                    </View>
                  </View>
                ))}
              </Card>
            </View>
          ))
        )}

        <Button
          label="Tambah akun"
          icon="plus"
          variant="secondary"
          onPress={() => setAdding(true)}
          className="mt-6"
        />
      </ScrollView>

      <AdjustBalanceSheet
        account={adjusting}
        visible={!!adjusting}
        onClose={() => setAdjusting(undefined)}
      />
      <AccountFormSheet visible={adding} onClose={() => setAdding(false)} />
    </Screen>
  );
}
