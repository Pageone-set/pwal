import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { Card, Icon, Pressable, ProgressBar, SectionHeader, Text } from '@/components';
import { useSettings } from '@/features/shared/useSettings';
import { formatRupiah } from '@/lib/money';
import { budgetStatus } from '@/lib/plans';

import { dueLabel } from './BillsScreen';
import { useBills, useBudgets, useCurrentCycle } from './data';
import { TONE_TEXT } from './kit';

/** Dashboard block: budget usage + next bill, linking to the Rencana hub. */
export function PlansSummaryCard() {
  const router = useRouter();
  const { hideAmounts } = useSettings();
  const cycle = useCurrentCycle();
  const budgets = useBudgets(cycle).data ?? [];
  const bill = (useBills().data ?? []).find((b) => b.is_active);
  const now = Date.now();
  const limit = budgets.reduce((a, b) => a + b.amount, 0);
  const spent = budgets.reduce((a, b) => a + Math.min(b.spent, b.amount), 0);
  const worst = [...budgets].sort((a, b) => b.spent / b.amount - a.spent / a.amount)[0];
  const worstLevel = worst ? budgetStatus(worst.spent, worst.amount).level : 'ok';
  const due = bill ? dueLabel(bill.next_due, now) : null;

  return (
    <>
      <SectionHeader
        title="Rencana"
        action="Lihat semua"
        onAction={() => router.push('/rencana')}
      />
      <Card className="px-4 py-1">
        <Pressable
          onPress={() => router.push('/anggaran')}
          accessibilityRole="button"
          className="min-h-[64px] justify-center py-3"
        >
          <View className="flex-row items-center gap-2">
            <Icon name="sliders" size={16} color="ink-2" />
            <Text variant="body" className="flex-1 font-semibold">
              Anggaran
            </Text>
            <Text
              variant="caption"
              className={
                worstLevel === 'ok'
                  ? 'text-ink-3'
                  : worstLevel === 'over'
                    ? 'text-expense'
                    : 'text-transfer'
              }
            >
              {budgets.length
                ? worstLevel === 'ok'
                  ? `${Math.round((spent / limit) * 100)}% terpakai`
                  : `${worst!.category_name} ${worstLevel === 'over' ? 'habis' : 'hampir habis'}`
                : 'Belum diatur'}
            </Text>
          </View>
          {budgets.length ? (
            <ProgressBar
              ratio={limit ? spent / limit : 0}
              tone={worstLevel === 'over' ? 'expense' : worstLevel === 'warn' ? 'transfer' : 'ink'}
              className="mt-2"
            />
          ) : null}
        </Pressable>
        <View className="h-px bg-line" />
        <Pressable
          onPress={() => router.push('/tagihan')}
          accessibilityRole="button"
          className="min-h-[56px] flex-row items-center gap-2 py-3"
        >
          <Icon name="calendar" size={16} color="ink-2" />
          <Text variant="body" className="flex-1 font-semibold" numberOfLines={1}>
            {bill ? bill.name : 'Tagihan rutin'}
          </Text>
          <Text variant="caption" className={due ? TONE_TEXT[due.tone] : 'text-ink-3'}>
            {bill && due
              ? `${due.text}${hideAmounts ? '' : ` · ${formatRupiah(bill.amount)}`}`
              : 'Belum ada'}
          </Text>
        </Pressable>
      </Card>
    </>
  );
}
