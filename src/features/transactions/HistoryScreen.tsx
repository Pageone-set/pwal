import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, SectionList, TextInput, View } from 'react-native';

import {
  AmountText,
  Chip,
  EmptyState,
  ErrorState,
  Icon,
  IconButton,
  Screen,
  SkeletonList,
  Text,
} from '@/components';
import type { TxView } from '@/db/repositories';
import type { TransactionType } from '@/db/schema';
import { useTransactions } from '@/features/shared/data';
import { useSettings } from '@/features/shared/useSettings';
import { formatDayLabel } from '@/lib/dates';
import {
  formatCycleLabel,
  getCycleForDate,
  previousCycle,
  startOfJakartaDay,
} from '@/lib/paydayCycle';
import { useTheme } from '@/theme/ThemeProvider';

import { TxRow } from './TxRow';

type TypeFilter = 'ALL' | TransactionType;
type Period = 'cycle' | 'prev' | 'all';

const TYPE_CHIPS: { value: TypeFilter; label: string }[] = [
  { value: 'ALL', label: 'Semua' },
  { value: 'EXPENSE', label: 'Keluar' },
  { value: 'INCOME', label: 'Masuk' },
  { value: 'TRANSFER', label: 'Transfer' },
  { value: 'ADJUSTMENT', label: 'Penyesuaian' },
];

/** Riwayat: search + filter, grouped per day (Jakarta) with the day's net. */
export function HistoryScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const settings = useSettings();
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('ALL');
  const [period, setPeriod] = useState<Period>('cycle');
  const [now] = useState(() => Date.now());

  const cycle = getCycleForDate(now, settings.payday);
  const prev = previousCycle(cycle, settings.payday);
  const range = period === 'cycle' ? cycle : period === 'prev' ? prev : null;

  const q = useTransactions({
    from: range?.start,
    to: range?.end,
    types: typeFilter === 'ALL' ? undefined : [typeFilter],
    search,
    limit: 1000,
  });

  const sections = useMemo(() => {
    const groups = new Map<number, TxView[]>();
    for (const t of q.data ?? []) {
      const day = startOfJakartaDay(t.transaction_date);
      const g = groups.get(day);
      if (g) g.push(t);
      else groups.set(day, [t]);
    }
    return [...groups].map(([day, data]) => ({
      day,
      data,
      net: data.reduce((s, t) => {
        if (t.type === 'INCOME') return s + t.amount;
        if (t.type === 'EXPENSE') return s - t.amount - t.admin_fee;
        if (t.type === 'TRANSFER') return s - t.admin_fee;
        return s;
      }, 0),
    }));
  }, [q.data]);

  return (
    <Screen>
      <View className="flex-row items-center gap-2 px-gutter pb-2 pt-2">
        <IconButton icon="back" label="Kembali" onPress={() => router.back()} tone="plain" />
        <Text variant="title" accessibilityRole="header">
          Riwayat
        </Text>
      </View>

      <View className="px-gutter">
        <View className="min-h-[48px] flex-row items-center gap-2 rounded-full border border-line bg-surface px-4">
          <Icon name="search" size={18} color="ink-3" />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Cari merchant, catatan, kategori"
            placeholderTextColor={colors['ink-3']}
            accessibilityLabel="Cari transaksi"
            returnKeyType="search"
            className="flex-1 font-medium text-body text-ink"
          />
          {search ? (
            <IconButton
              icon="x"
              label="Hapus pencarian"
              onPress={() => setSearch('')}
              tone="plain"
            />
          ) : null}
        </View>
        <View className="mt-3 flex-row flex-wrap gap-2">
          <Chip
            label={`Siklus ini · ${formatCycleLabel(cycle)}`}
            selected={period === 'cycle'}
            onPress={() => setPeriod('cycle')}
          />
          <Chip
            label="Siklus lalu"
            selected={period === 'prev'}
            onPress={() => setPeriod('prev')}
          />
          <Chip label="Semua" selected={period === 'all'} onPress={() => setPeriod('all')} />
        </View>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        className="grow-0"
        contentContainerClassName="gap-2 px-gutter py-3"
      >
        {TYPE_CHIPS.map((c) => (
          <Chip
            key={c.value}
            label={c.label}
            selected={typeFilter === c.value}
            onPress={() => setTypeFilter(c.value)}
          />
        ))}
      </ScrollView>

      {q.error ? (
        <ErrorState onRetry={q.reload} />
      ) : q.loading ? (
        <View className="px-gutter">
          <SkeletonList rows={6} />
        </View>
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(t) => t.id}
          stickySectionHeadersEnabled
          contentContainerClassName="px-gutter pb-stack-end"
          renderSectionHeader={({ section }) => (
            <View className="flex-row items-center justify-between bg-canvas pb-1 pt-4">
              <Text variant="overline" className="text-ink-3">
                {formatDayLabel(section.day, now)}
              </Text>
              <AmountText
                value={section.net}
                sign={section.net === 0 ? 'never' : 'always'}
                variant="caption"
                tone="muted"
                hidden={settings.hideAmounts}
              />
            </View>
          )}
          renderItem={({ item }) => (
            <TxRow
              tx={item}
              hidden={settings.hideAmounts}
              onPress={() => router.push({ pathname: '/transaksi/[id]', params: { id: item.id } })}
            />
          )}
          ListEmptyComponent={
            <EmptyState
              icon={search ? 'search' : 'receipt'}
              title={search ? 'Tidak ada yang cocok' : 'Belum ada transaksi di periode ini'}
              body={
                search
                  ? 'Coba kata lain atau ubah filter.'
                  : 'Transaksi yang kamu catat akan muncul di sini.'
              }
            />
          }
        />
      )}
    </Screen>
  );
}
