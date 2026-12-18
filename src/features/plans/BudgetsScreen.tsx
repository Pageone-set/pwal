import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import {
  AmountText,
  Button,
  Card,
  categoryIcon,
  Chip,
  EmptyState,
  FieldLabel,
  IconButton,
  IconTile,
  MoneyField,
  Pressable,
  ProgressBar,
  Sheet,
  SkeletonList,
  Text,
  useToast,
} from '@/components';
import { deleteBudget, setBudget, TxError, type BudgetView } from '@/db/repositories';
import { haptic } from '@/features/shared/haptics';
import { useCategories } from '@/features/shared/data';
import { useSettings } from '@/features/shared/useSettings';
import { formatCycleLabel } from '@/lib/paydayCycle';
import { budgetStatus } from '@/lib/plans';

import { useBudgets, useCurrentCycle } from './data';
import { TONE_TEXT } from './kit';
import { Intro, PlanScreen } from './kit';

export function BudgetsScreen() {
  const cycle = useCurrentCycle();
  const q = useBudgets(cycle);
  const { hideAmounts } = useSettings();
  const [edit, setEdit] = useState<BudgetView | 'new' | null>(null);
  const budgets = q.data ?? [];
  const total = budgets.reduce((a, b) => a + b.amount, 0);
  const spent = budgets.reduce((a, b) => a + Math.min(b.spent, b.amount), 0);

  return (
    <PlanScreen
      title="Anggaran"
      action={<IconButton icon="plus" label="Tambah anggaran" onPress={() => setEdit('new')} />}
    >
      <Intro>
        Batas pengeluaran per kategori untuk siklus gaji {formatCycleLabel(cycle)}. Notifikasi
        muncul saat mencapai 80% dan 100%.
      </Intro>

      {budgets.length > 0 ? (
        <Card className="mb-4 p-4">
          <Text variant="overline" className="text-ink-3">
            Total anggaran terpakai
          </Text>
          <View className="mt-1 flex-row items-baseline gap-1">
            <AmountText value={spent} sign="never" variant="metric" hidden={hideAmounts} />
            <Text variant="caption" className="text-ink-3">
              dari
            </Text>
            <AmountText
              value={total}
              sign="never"
              variant="caption"
              tone="muted"
              hidden={hideAmounts}
            />
          </View>
          <ProgressBar ratio={total ? spent / total : 0} tone="ink" className="mt-3" />
        </Card>
      ) : null}

      {q.loading && !q.data ? <SkeletonList rows={3} /> : null}
      {q.data && budgets.length === 0 ? (
        <EmptyState
          icon="sliders"
          title="Belum ada anggaran"
          body="Mulai dari kategori yang paling sering bocor, misalnya Makan & minum atau QRIS harian."
          action="Buat anggaran"
          onAction={() => setEdit('new')}
        />
      ) : null}

      <View className="gap-3">
        {budgets.map((b) => {
          const st = budgetStatus(b.spent, b.amount);
          const tone =
            st.level === 'over' ? 'expense' : st.level === 'warn' ? 'transfer' : 'income';
          const left = b.amount - b.spent;
          return (
            <Pressable key={b.id} onPress={() => setEdit(b)} accessibilityRole="button">
              <Card className="p-4">
                <View className="flex-row items-center gap-3">
                  <IconTile icon={categoryIcon(b.category_icon)} tone="neutral" />
                  <View className="flex-1">
                    <Text variant="body" className="font-semibold">
                      {b.category_name}
                    </Text>
                    <Text
                      variant="caption"
                      className={st.level === 'ok' ? 'text-ink-3' : TONE_TEXT[tone]}
                    >
                      {left >= 0 ? 'Sisa ' : 'Lewat '}
                      <AmountText
                        value={Math.abs(left)}
                        sign="never"
                        variant="caption"
                        tone={st.level === 'ok' ? 'muted' : tone}
                        hidden={hideAmounts}
                      />
                      {st.level === 'over'
                        ? ' · melewati batas'
                        : st.level === 'warn'
                          ? ' · hampir habis'
                          : ''}
                    </Text>
                  </View>
                  <Text
                    variant="body"
                    className={`font-bold ${TONE_TEXT[tone]}`}
                    style={{ fontVariant: ['tabular-nums'] }}
                  >
                    {Math.round(st.ratio * 100)}%
                  </Text>
                </View>
                <ProgressBar ratio={st.ratio} tone={tone} className="mt-3" />
              </Card>
            </Pressable>
          );
        })}
      </View>

      <BudgetSheet
        value={edit}
        taken={budgets.map((b) => b.category_id)}
        onClose={() => setEdit(null)}
      />
    </PlanScreen>
  );
}

function BudgetSheet({
  value,
  taken,
  onClose,
}: {
  value: BudgetView | 'new' | null;
  taken: string[];
  onClose: () => void;
}) {
  const db = useSQLiteContext();
  const toast = useToast();
  const categories = useCategories('EXPENSE').data ?? [];
  const editing = value && value !== 'new' ? value : null;
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [amount, setAmount] = useState(0);
  const [key, setKey] = useState<unknown>(null);
  if (key !== value) {
    setKey(value);
    setCategoryId(editing?.category_id ?? null);
    setAmount(editing?.amount ?? 0);
  }

  const save = async () => {
    try {
      if (!categoryId) throw new TxError('Pilih kategori.');
      await setBudget(db, categoryId, amount);
      haptic.success();
      onClose();
    } catch (e) {
      haptic.warning();
      toast({ message: e instanceof Error ? e.message : 'Gagal menyimpan.', tone: 'error' });
    }
  };

  return (
    <Sheet
      visible={value !== null}
      onClose={onClose}
      title={editing ? `Anggaran ${editing.category_name}` : 'Anggaran baru'}
    >
      {!editing ? (
        <>
          <FieldLabel className="mt-0">Kategori</FieldLabel>
          <View className="flex-row flex-wrap gap-2">
            {categories
              .filter((c) => !taken.includes(c.id))
              .map((c) => (
                <Chip
                  key={c.id}
                  label={c.name}
                  icon={categoryIcon(c.icon)}
                  selected={c.id === categoryId}
                  onPress={() => setCategoryId(c.id)}
                />
              ))}
          </View>
        </>
      ) : null}
      <FieldLabel>Batas per siklus</FieldLabel>
      <MoneyField value={amount} onChange={setAmount} label="Batas anggaran per siklus" />
      <Button
        label="Simpan"
        icon="check"
        onPress={() => void save()}
        disabled={!amount || !categoryId}
        className="mt-5"
      />
      {editing ? (
        <Button
          label="Hapus anggaran"
          variant="danger"
          className="mt-2"
          onPress={() =>
            Alert.alert(
              'Hapus anggaran?',
              `Batas untuk ${editing.category_name} dihapus. Transaksi tidak berubah.`,
              [
                { text: 'Batal', style: 'cancel' },
                {
                  text: 'Hapus',
                  style: 'destructive',
                  onPress: () => void deleteBudget(db, editing.id).then(onClose),
                },
              ],
            )
          }
        />
      ) : null}
    </Sheet>
  );
}
