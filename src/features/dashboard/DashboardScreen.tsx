import { useIsFocused, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useMemo, useRef, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';

import {
  AmountText,
  Appear,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Icon,
  IconButton,
  IconTile,
  Pressable,
  ProgressBar,
  Screen,
  SectionHeader,
  Skeleton,
  SkeletonList,
  Text,
  useToast,
  type IconName,
} from '@/components';
import { deleteCycle, insertManualCycle } from '@/db/repositories';
import { SETTING_KEYS } from '@/db/schema';
import { accountIcon, ROLE_LABEL } from '@/features/accounts/accountLook';
import { haptic } from '@/features/shared/haptics';
import {
  useAccounts,
  useCycleSummary,
  useInboxCount,
  useSalaryBanner,
  useTransactions,
} from '@/features/shared/data';
import { useSettings } from '@/features/shared/useSettings';
import { TxRow } from '@/features/transactions/TxRow';
import { PlansSummaryCard } from '@/features/plans/PlansSummaryCard';
import { greeting } from '@/lib/dates';
import { formatCycleLabel, getCycleForDate, startOfJakartaDay } from '@/lib/paydayCycle';
import { spentRatio } from '@/lib/stats';

export function DashboardScreen() {
  const router = useRouter();
  const db = useSQLiteContext();
  const toast = useToast();
  const settings = useSettings();
  const hidden = settings.hideAmounts;
  const [now] = useState(() => Date.now());

  const accounts = useAccounts();
  const summary = useCycleSummary(now);
  const recent = useTransactions({ limit: 5 });
  const inbox = useInboxCount().data ?? 0;
  const salary = useSalaryBanner(now);

  const total = useMemo(
    () => (accounts.data ?? []).reduce((s, a) => s + a.balance, 0),
    [accounts.data],
  );
  const s = summary.data;
  // Balances often change while another tab or the form is on top: count when we're back.
  const focused = useIsFocused();

  const toggleHidden = () => {
    haptic.select();
    void settings.set(SETTING_KEYS.hideAmounts, hidden ? '0' : '1');
  };

  const startNewCycle = async () => {
    const start = startOfJakartaDay(Date.now());
    const next = getCycleForDate(start + 40 * 86_400_000, settings.payday).start;
    const id = await insertManualCycle(db, start, next);
    haptic.success();
    toast({
      message: 'Siklus baru dimulai hari ini.',
      tone: 'success',
      actionLabel: id ? 'Urungkan' : undefined,
      onAction: id ? () => void deleteCycle(db, id) : undefined,
    });
  };

  const refreshing = accounts.loading || summary.loading;

  return (
    <Screen>
      <ScrollView
        contentContainerClassName="px-gutter pb-tab-end"
        refreshControl={
          <RefreshControl
            refreshing={false}
            onRefresh={() => {
              accounts.reload();
              summary.reload();
              recent.reload();
            }}
          />
        }
      >
        {/* Header */}
        <View className="flex-row items-center justify-between pb-4 pt-3">
          <View className="flex-1">
            <Text variant="caption" className="text-ink-3">
              {greeting(now)}
            </Text>
            <Text variant="title" accessibilityRole="header">
              Ringkasan
            </Text>
          </View>
          <View className="flex-row gap-2">
            <IconButton
              icon="search"
              label="Cari transaksi"
              onPress={() => router.push('/riwayat')}
            />
            <IconButton
              icon={hidden ? 'eyeOff' : 'eye'}
              label={hidden ? 'Tampilkan nominal' : 'Sembunyikan nominal'}
              onPress={toggleHidden}
            />
          </View>
        </View>

        {/* Salary banner */}
        {salary ? (
          <Appear from={-24}>
            <Card className="mb-4 border-income/30 bg-income-bg p-4">
              <View className="flex-row gap-3">
                <IconTile icon="briefcase" tone="income" size={40} />
                <View className="flex-1">
                  <Text variant="body" className="font-bold text-income">
                    Gaji sudah masuk!
                  </Text>
                  <Text variant="caption" className="mt-0.5 text-ink-2">
                    Mulai siklus bulan baru hari ini? Statistik akan dihitung dari hari ini.
                  </Text>
                </View>
              </View>
              <View className="mt-3 flex-row gap-2">
                <Button
                  label="Mulai hari ini"
                  size="sm"
                  onPress={() => void startNewCycle()}
                  className="flex-1"
                />
                <Button
                  label="Nanti"
                  variant="secondary"
                  size="sm"
                  onPress={() => void settings.set(SETTING_KEYS.salaryBannerDismissed, salary.id)}
                />
              </View>
            </Card>
          </Appear>
        ) : null}

        {/* Hero */}
        <View className="rounded-[24px] bg-hero p-5">
          <View className="flex-row items-center justify-between">
            <Text variant="caption" className="text-on-hero/70">
              Saldo bersih · semua akun
            </Text>
            <View className="rounded-full bg-on-hero/10 px-3 py-1">
              <Appear key={summary.cycle.start}>
                <Text variant="caption" className="text-on-hero">
                  {formatCycleLabel(summary.cycle)}
                </Text>
              </Appear>
            </View>
          </View>
          {accounts.loading ? (
            <Skeleton className="mt-3 h-9 w-3/5 bg-on-hero/15" />
          ) : (
            <AmountText
              value={total}
              variant="display"
              tone="on-hero"
              hidden={hidden}
              animate
              active={focused}
              className="mt-2"
            />
          )}
          <View className="mt-1 h-7">
            {accounts.data ? <BalanceDelta total={total} active={focused} hidden={hidden} /> : null}
          </View>
          <View className="mt-3 flex-row gap-2">
            <QuickAction
              icon="transfer"
              label="Transfer"
              onPress={() => router.push({ pathname: '/tambah', params: { type: 'TRANSFER' } })}
            />
            <QuickAction
              icon="scan"
              label="Scan Struk"
              accent
              onPress={() => router.push('/scan')}
            />
            <QuickAction
              icon="inbox"
              label="Inbox"
              badge={inbox}
              onPress={() => router.navigate('/inbox')}
            />
          </View>
        </View>

        {/* Metrics */}
        <View className="mt-3 flex-row gap-3">
          <Metric label="Pemasukan" icon="down" tone="income" value={s?.income} hidden={hidden} />
          <Metric label="Pengeluaran" icon="up" tone="expense" value={s?.expense} hidden={hidden} />
        </View>
        {s && s.income > 0 ? (
          <View
            className="mt-3"
            accessibilityLabel={`${Math.round(spentRatio(s) * 100)} persen pemasukan sudah terpakai`}
          >
            <ProgressBar ratio={spentRatio(s)} tone="expense" />
            <Text variant="caption" className="mt-1.5 text-ink-3">
              {Math.round(spentRatio(s) * 100)}% pemasukan siklus ini sudah terpakai
            </Text>
          </View>
        ) : null}

        {/* Inbox nudge */}
        {inbox > 0 ? (
          <Pressable
            onPress={() => router.navigate('/inbox')}
            accessibilityRole="button"
            className="mt-4"
          >
            <Card className="flex-row items-center gap-3 border-pending/20 bg-pending-bg p-4">
              <IconTile icon="inbox" tone="pending" size={40} />
              <View className="flex-1">
                <Text variant="body" className="font-bold text-pending">
                  {inbox} transaksi menunggu dicek
                </Text>
                <Text variant="caption" className="text-ink-2">
                  Setujui untuk memasukkannya ke saldo.
                </Text>
              </View>
              <Icon name="chevron" size={18} color="pending" />
            </Card>
          </Pressable>
        ) : null}

        {/* Assistant */}
        <Pressable
          onPress={() => router.push('/tanya')}
          accessibilityRole="button"
          className="mt-4"
        >
          <Card className="flex-row items-center gap-3 p-4">
            <IconTile icon="spark" size={40} />
            <View className="flex-1">
              <Text variant="body" className="font-semibold">
                Tanya pwal
              </Text>
              <Text variant="caption" className="text-ink-3">
                Analisa pengeluaran atau catat lewat obrolan
              </Text>
            </View>
            <Icon name="chevron" size={18} color="ink-3" />
          </Card>
        </Pressable>

        {/* Accounts */}
        <SectionHeader
          title="Saldo per akun"
          action="Kelola"
          onAction={() => router.navigate('/akun')}
        />
        {accounts.error ? (
          <ErrorState onRetry={accounts.reload} />
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerClassName="gap-3 pr-4"
          >
            {(accounts.data ?? []).map((a) => (
              <Pressable
                key={a.id}
                onPress={() => router.push({ pathname: '/akun/[id]', params: { id: a.id } })}
                accessibilityRole="button"
                accessibilityLabel={`${a.name}`}
              >
                <Card className="w-[156px] p-4">
                  <View className="flex-row items-center justify-between">
                    <IconTile icon={accountIcon(a)} size={36} />
                    <Text variant="overline" className="text-ink-3">
                      {ROLE_LABEL[a.role]}
                    </Text>
                  </View>
                  <Text variant="caption" className="mt-3 text-ink-2" numberOfLines={1}>
                    {a.name}
                  </Text>
                  <AmountText
                    value={a.balance}
                    variant="amount"
                    hidden={hidden}
                    className="mt-0.5 text-[15px]"
                  />
                </Card>
              </Pressable>
            ))}
          </ScrollView>
        )}

        <PlansSummaryCard />

        {/* Recent */}
        <SectionHeader
          title="Transaksi terakhir"
          action="Lihat semua"
          onAction={() => router.push('/riwayat')}
        />
        <Card className="px-4 py-1">
          {recent.error ? (
            <ErrorState onRetry={recent.reload} />
          ) : recent.loading || refreshing ? (
            <SkeletonList rows={3} />
          ) : (recent.data ?? []).length === 0 ? (
            <EmptyState
              icon="receipt"
              title="Belum ada transaksi"
              body="Mulai dengan menyesuaikan saldo akunmu, lalu catat pengeluaran pertama."
              action="Catat transaksi"
              onAction={() => router.push('/tambah')}
            />
          ) : (
            (recent.data ?? []).map((t) => (
              <TxRow
                key={t.id}
                tx={t}
                hidden={hidden}
                onPress={() => router.push({ pathname: '/transaksi/[id]', params: { id: t.id } })}
              />
            ))
          )}
        </Card>
      </ScrollView>
    </Screen>
  );
}

/** "+Rp 8.500.000" chip under the balance for 3 s after it changed. */
function BalanceDelta({
  total,
  active,
  hidden,
}: {
  total: number;
  active: boolean;
  hidden: boolean;
}) {
  const seen = useRef(total);
  const [delta, setDelta] = useState(0);
  useEffect(() => {
    if (!active) {
      setDelta(0);
      return;
    }
    if (seen.current === total) return;
    setDelta(total - seen.current);
    seen.current = total;
    const t = setTimeout(() => setDelta(0), 3000);
    return () => clearTimeout(t);
  }, [total, active]);
  if (!delta || hidden) return null;
  return (
    <Appear key={total} from={10} style={{ alignSelf: 'flex-start' }}>
      <View
        className={`h-7 flex-row items-center gap-1 rounded-full px-2.5 ${delta > 0 ? 'bg-income-bg' : 'bg-expense-bg'}`}
      >
        <Icon
          name={delta > 0 ? 'down' : 'up'}
          size={14}
          color={delta > 0 ? 'income' : 'expense'}
          strokeWidth={2.4}
        />
        <AmountText
          value={delta}
          sign="always"
          variant="caption"
          tone={delta > 0 ? 'income' : 'expense'}
          className="font-bold"
        />
      </View>
    </Appear>
  );
}

function QuickAction({
  icon,
  label,
  onPress,
  accent,
  badge,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  accent?: boolean;
  badge?: number;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={badge ? `${label}, ${badge} menunggu` : label}
      className={`min-h-[72px] flex-1 items-center justify-center gap-1.5 rounded-2xl ${accent ? 'bg-accent' : 'bg-on-hero/10'}`}
    >
      <View>
        <Icon name={icon} size={22} color={accent ? 'hero' : 'on-hero'} />
        {badge ? <Badge count={badge} className="absolute -right-3 -top-2" /> : null}
      </View>
      <Text variant="caption" className={`font-semibold ${accent ? 'text-hero' : 'text-on-hero'}`}>
        {label}
      </Text>
    </Pressable>
  );
}

function Metric({
  label,
  icon,
  tone,
  value,
  hidden,
}: {
  label: string;
  icon: IconName;
  tone: 'income' | 'expense';
  value: number | undefined;
  hidden: boolean;
}) {
  return (
    <Card className="flex-1 p-4">
      <View className="flex-row items-center gap-2">
        <View
          className={`h-7 w-7 items-center justify-center rounded-full ${tone === 'income' ? 'bg-income-bg' : 'bg-expense-bg'}`}
        >
          <Icon name={icon} size={16} color={tone} strokeWidth={2.2} />
        </View>
        <Text variant="caption" className="text-ink-2">
          {label}
        </Text>
      </View>
      {value === undefined ? (
        <Skeleton className="mt-3 h-6 w-4/5" />
      ) : (
        <AmountText
          value={tone === 'expense' ? -value : value}
          sign={value === 0 ? 'never' : 'always'}
          variant="metric"
          tone={tone}
          hidden={hidden}
          className="mt-2"
        />
      )}
    </Card>
  );
}
