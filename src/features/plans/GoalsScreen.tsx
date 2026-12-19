import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import {
  AmountText,
  Button,
  Card,
  Chip,
  EmptyState,
  FieldLabel,
  Icon,
  IconButton,
  MoneyField,
  Pressable,
  ProgressBar,
  Segmented,
  Sheet,
  SkeletonList,
  Text,
  TextField,
  useToast,
} from '@/components';
import {
  addGoalContribution,
  createGoal,
  deleteGoal,
  deleteGoalContribution,
  listGoalContributions,
  updateGoal,
  type GoalView,
} from '@/db/repositories';
import type { GoalKind } from '@/db/schema';
import { AccountField, AccountSheet } from '@/features/accounts/AccountPicker';
import { haptic } from '@/features/shared/haptics';
import { useAccounts } from '@/features/shared/data';
import { useDbQuery } from '@/features/shared/useDbQuery';
import { useSettings } from '@/features/shared/useSettings';
import { formatDate, MONTHS_LONG } from '@/lib/dates';
import { formatRupiah } from '@/lib/money';
import { toJakartaDate } from '@/lib/paydayCycle';
import { EMERGENCY_MONTH_OPTIONS, emergencyTarget, goalProgress } from '@/lib/plans';

import { useGoals } from './data';
import { Intro, MonthsAheadChips, PlanScreen } from './kit';

const monthYear = (ms: number) => {
  const d = toJakartaDate(ms);
  return `${MONTHS_LONG[d.month]} ${d.year}`;
};

export function targetOf(g: GoalView, expenses: number[]): number {
  return g.kind === 'EMERGENCY'
    ? emergencyTarget(expenses, g.emergency_months ?? 6)
    : (g.target_amount ?? 0);
}

export function GoalsScreen() {
  const q = useGoals();
  const { hideAmounts } = useSettings();
  const [form, setForm] = useState<{ goal: GoalView | null; kind: GoalKind } | null>(null);
  const [detail, setDetail] = useState<GoalView | null>(null);
  const goals = q.data?.goals ?? [];
  const expenses = q.data?.expenses ?? [];
  const hasEmergency = goals.some((g) => g.kind === 'EMERGENCY');
  const now = Date.now();

  return (
    <PlanScreen
      title="Tujuan & dana darurat"
      action={
        <IconButton
          icon="plus"
          label="Tambah tujuan"
          onPress={() => setForm({ goal: null, kind: 'SINKING' })}
        />
      }
    >
      <Intro>
        Tabungan di sini adalah alokasi: uangnya tetap di akunmu. Hubungkan ke satu akun (misalnya
        kantong SeaBank) agar progres mengikuti saldonya.
      </Intro>

      {q.data && !hasEmergency ? (
        <Pressable
          onPress={() => setForm({ goal: null, kind: 'EMERGENCY' })}
          accessibilityRole="button"
        >
          <Card className="mb-4 flex-row items-center gap-3 border-income/30 bg-income-bg p-4">
            <Icon name="shield" size={22} color="income" />
            <View className="flex-1">
              <Text variant="body" className="font-semibold">
                Siapkan dana darurat
              </Text>
              <Text variant="caption" className="text-ink-2">
                Target dihitung otomatis dari rata-rata pengeluaran 3 siklus terakhir × 3/6/12
                bulan.
              </Text>
            </View>
            <Icon name="chevron" size={18} color="ink-3" />
          </Card>
        </Pressable>
      ) : null}

      {q.loading && !q.data ? <SkeletonList rows={2} /> : null}
      {q.data && goals.length === 0 ? (
        <EmptyState
          icon="gift"
          title="Belum ada tujuan"
          body="Contoh: laptop baru, servis motor, liburan, atau dana pajak tahunan."
          action="Buat tujuan"
          onAction={() => setForm({ goal: null, kind: 'SINKING' })}
        />
      ) : null}

      <View className="gap-3">
        {goals.map((g) => {
          const target = targetOf(g, expenses);
          const p = goalProgress({
            target,
            saved: g.saved,
            deadline: g.deadline,
            now,
            contributions: [],
          });
          const done = target > 0 && p.remaining === 0;
          return (
            <Pressable key={g.id} onPress={() => setDetail(g)} accessibilityRole="button">
              <Card className="p-4">
                <View className="flex-row items-center gap-2">
                  {g.kind === 'EMERGENCY' ? <Icon name="shield" size={16} color="income" /> : null}
                  <Text variant="body" className="flex-1 font-semibold" numberOfLines={1}>
                    {g.name}
                  </Text>
                  <Text variant="caption" className={done ? 'font-bold text-income' : 'text-ink-3'}>
                    {done ? 'Tercapai' : `${Math.round(p.ratio * 100)}%`}
                  </Text>
                </View>
                <View className="mt-2 flex-row items-baseline gap-1">
                  <AmountText value={g.saved} sign="never" variant="heading" hidden={hideAmounts} />
                  <Text variant="caption" className="text-ink-3">
                    /{' '}
                    {target
                      ? hideAmounts
                        ? '••••'
                        : formatRupiah(target)
                      : 'target belum terhitung'}
                  </Text>
                </View>
                <ProgressBar ratio={p.ratio} tone={done ? 'income' : 'ink'} className="mt-3" />
                <Text variant="caption" className="mt-2 text-ink-3">
                  {g.account_name ? `Saldo ${g.account_name}` : 'Setoran manual'}
                  {p.perCycle
                    ? ` · setor ${hideAmounts ? '••••' : formatRupiah(p.perCycle)}/siklus`
                    : ''}
                  {g.deadline ? ` · sampai ${monthYear(g.deadline)}` : ''}
                </Text>
              </Card>
            </Pressable>
          );
        })}
      </View>

      <GoalFormSheet value={form} expenses={expenses} onClose={() => setForm(null)} />
      <GoalDetailSheet
        goal={detail}
        target={detail ? targetOf(detail, expenses) : 0}
        onClose={() => setDetail(null)}
        onEdit={(g) => {
          setDetail(null);
          setForm({ goal: g, kind: g.kind });
        }}
      />
    </PlanScreen>
  );
}

function GoalFormSheet({
  value,
  expenses,
  onClose,
}: {
  value: { goal: GoalView | null; kind: GoalKind } | null;
  expenses: number[];
  onClose: () => void;
}) {
  const db = useSQLiteContext();
  const toast = useToast();
  const accounts = useAccounts().data ?? [];
  const { hideAmounts } = useSettings();
  const [name, setName] = useState('');
  const [target, setTarget] = useState(0);
  const [months, setMonths] = useState(6);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [picker, setPicker] = useState(false);
  const [key, setKey] = useState<unknown>(null);
  if (key !== value) {
    setKey(value);
    const g = value?.goal;
    setName(g?.name ?? (value?.kind === 'EMERGENCY' ? 'Dana darurat' : ''));
    setTarget(g?.target_amount ?? 0);
    setMonths(g?.emergency_months ?? 6);
    setDeadline(g?.deadline ?? null);
    setAccountId(g?.account_id ?? null);
  }
  const kind = value?.kind ?? 'SINKING';
  const emergencyPreview = emergencyTarget(expenses, months);

  const save = async () => {
    try {
      const input = {
        name,
        kind,
        target_amount: target,
        emergency_months: months,
        deadline,
        account_id: accountId,
      };
      if (value?.goal) await updateGoal(db, value.goal.id, input);
      else await createGoal(db, input);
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
      title={value?.goal ? 'Ubah tujuan' : kind === 'EMERGENCY' ? 'Dana darurat' : 'Tujuan baru'}
    >
      <FieldLabel className="mt-0">Nama</FieldLabel>
      <TextField
        value={name}
        onChangeText={setName}
        placeholder="mis. Laptop baru"
        maxLength={40}
      />

      {kind === 'EMERGENCY' ? (
        <>
          <FieldLabel>Cukup untuk berapa bulan</FieldLabel>
          <View className="flex-row gap-2">
            {EMERGENCY_MONTH_OPTIONS.map((m) => (
              <Chip
                key={m}
                label={`${m} bulan`}
                selected={months === m}
                onPress={() => setMonths(m)}
              />
            ))}
          </View>
          <Text variant="caption" className="mt-2 text-ink-3">
            {emergencyPreview
              ? `Target saat ini ${hideAmounts ? '••••' : formatRupiah(emergencyPreview)} (ikut berubah tiap siklus).`
              : 'Target muncul setelah ada pengeluaran di siklus sebelumnya.'}
          </Text>
        </>
      ) : (
        <>
          <FieldLabel>Target</FieldLabel>
          <MoneyField value={target} onChange={setTarget} label="Target tabungan" />
        </>
      )}

      <FieldLabel>Tenggat</FieldLabel>
      <MonthsAheadChips value={deadline} onChange={setDeadline} />

      <FieldLabel>Disimpan di akun (opsional)</FieldLabel>
      <View className="flex-row flex-wrap gap-2">
        <Chip
          label="Setoran manual"
          selected={accountId === null}
          onPress={() => setAccountId(null)}
        />
      </View>
      <View className="mt-2">
        <AccountField
          label="Akun khusus tujuan ini"
          account={accounts.find((a) => a.id === accountId)}
          onPress={() => setPicker(true)}
        />
      </View>

      <Button
        label="Simpan"
        icon="check"
        onPress={() => void save()}
        disabled={!name.trim() || (kind === 'SINKING' && !target)}
        className="mt-6"
      />
      <AccountSheet
        visible={picker}
        title="Akun tujuan"
        accounts={accounts}
        selectedId={accountId ?? undefined}
        excludeId={null}
        hidden={hideAmounts}
        onSelect={setAccountId}
        onClose={() => setPicker(false)}
      />
    </Sheet>
  );
}

function GoalDetailSheet({
  goal,
  target,
  onClose,
  onEdit,
}: {
  goal: GoalView | null;
  target: number;
  onClose: () => void;
  onEdit: (g: GoalView) => void;
}) {
  const db = useSQLiteContext();
  const toast = useToast();
  const { hideAmounts } = useSettings();
  const [mode, setMode] = useState<'in' | 'out'>('in');
  const [amount, setAmount] = useState(0);
  const history =
    useDbQuery(
      (d) => (goal ? listGoalContributions(d, goal.id) : Promise.resolve([])),
      [goal?.id],
      ['plans'],
    ).data ?? [];
  if (!goal)
    return (
      <Sheet visible={false} onClose={onClose} title="">
        {null}
      </Sheet>
    );

  const now = Date.now();
  const p = goalProgress({
    target,
    saved: goal.saved,
    deadline: goal.deadline,
    now,
    contributions: history.map((c) => ({ amount: c.amount, at: c.contributed_at })),
  });

  return (
    <Sheet visible onClose={onClose} title={goal.name}>
      <View className="flex-row items-baseline gap-1">
        <AmountText value={goal.saved} sign="never" variant="metric" hidden={hideAmounts} />
        <Text variant="caption" className="text-ink-3">
          / {hideAmounts ? '••••' : formatRupiah(target)}
        </Text>
      </View>
      <ProgressBar ratio={p.ratio} tone="income" className="mt-3" />
      <Text variant="caption" className="mt-2 text-ink-2">
        {p.remaining === 0 && target > 0
          ? 'Target tercapai.'
          : [
              `Kurang ${hideAmounts ? '••••' : formatRupiah(p.remaining)}`,
              p.perCycle
                ? `setor ${hideAmounts ? '••••' : formatRupiah(p.perCycle)}/siklus agar tepat waktu`
                : null,
              p.eta ? `perkiraan tercapai ${monthYear(p.eta)}` : null,
            ]
              .filter(Boolean)
              .join(' · ')}
      </Text>

      {goal.account_id ? (
        <Text variant="caption" className="mt-4 text-ink-3">
          Progres mengikuti saldo {goal.account_name}. Pindahkan uang ke akun itu lewat Transfer.
        </Text>
      ) : (
        <>
          <Segmented
            options={[
              { value: 'in', label: 'Setor', tone: 'text-income' },
              { value: 'out', label: 'Ambil', tone: 'text-expense' },
            ]}
            value={mode}
            onChange={setMode}
          />
          <View className="mt-3">
            <MoneyField value={amount} onChange={setAmount} label="Nominal setoran" />
          </View>
          <Button
            label={mode === 'in' ? 'Catat setoran' : 'Catat pengambilan'}
            icon="check"
            disabled={!amount}
            className="mt-3"
            onPress={() =>
              void addGoalContribution(db, goal.id, mode === 'in' ? amount : -amount)
                .then(() => {
                  haptic.success();
                  setAmount(0);
                })
                .catch((e: unknown) =>
                  toast({ message: e instanceof Error ? e.message : 'Gagal.', tone: 'error' }),
                )
            }
          />
          {history.length > 0 ? (
            <View className="mt-4">
              {history.slice(0, 8).map((c) => (
                <View
                  key={c.id}
                  className="min-h-[44px] flex-row items-center border-b border-line"
                >
                  <Text variant="caption" className="flex-1 text-ink-2">
                    {formatDate(c.contributed_at)}
                  </Text>
                  <AmountText
                    value={c.amount}
                    sign="always"
                    variant="caption"
                    tone={c.amount > 0 ? 'income' : 'expense'}
                    hidden={hideAmounts}
                  />
                  <IconButton
                    icon="trash"
                    tone="plain"
                    label="Hapus setoran"
                    onPress={() => void deleteGoalContribution(db, c.id)}
                  />
                </View>
              ))}
            </View>
          ) : null}
        </>
      )}

      <View className="mt-6 flex-row gap-2">
        <Button
          label="Ubah"
          icon="edit"
          variant="secondary"
          className="flex-1"
          onPress={() => onEdit(goal)}
        />
        <Button
          label="Hapus"
          variant="danger"
          className="flex-1"
          onPress={() =>
            Alert.alert(
              'Hapus tujuan?',
              'Riwayat setoran ikut terhapus. Saldo akun tidak berubah.',
              [
                { text: 'Batal', style: 'cancel' },
                {
                  text: 'Hapus',
                  style: 'destructive',
                  onPress: () => void deleteGoal(db, goal.id).then(onClose),
                },
              ],
            )
          }
        />
      </View>
    </Sheet>
  );
}
