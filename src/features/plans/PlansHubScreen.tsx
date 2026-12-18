import { useRouter, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { AmountText, Card, Icon, Pressable, ProgressBar, Text, type IconName } from '@/components';
import { useSettings } from '@/features/shared/useSettings';
import { formatRupiah } from '@/lib/money';
import { budgetStatus, isLiability } from '@/lib/plans';

import { dueLabel } from './BillsScreen';
import { useBills, useBudgets, useCurrentCycle, useDebts, useGoals, useNetWorth } from './data';
import { targetOf } from './GoalsScreen';
import { PlanScreen, TONE_TEXT } from './kit';

function Tile({
  icon,
  title,
  to,
  children,
}: {
  icon: IconName;
  title: string;
  to: Href;
  children: ReactNode;
}) {
  const router = useRouter();
  return (
    <Pressable
      onPress={() => router.push(to)}
      accessibilityRole="button"
      accessibilityLabel={title}
    >
      <Card className="p-4">
        <View className="mb-2 flex-row items-center gap-2">
          <Icon name={icon} size={18} color="ink-2" />
          <Text variant="body" className="flex-1 font-semibold">
            {title}
          </Text>
          <Icon name="chevron" size={16} color="ink-3" />
        </View>
        {children}
      </Card>
    </Pressable>
  );
}

/** "Rencana": one place for budgets, goals, bills, debts, investments, net worth, reports. */
export function PlansHubScreen() {
  const { hideAmounts } = useSettings();
  const cycle = useCurrentCycle();
  const budgets = useBudgets(cycle).data ?? [];
  const goalsQ = useGoals().data;
  const bills = (useBills().data ?? []).filter((b) => b.is_active);
  const debts = (useDebts().data ?? []).filter((d) => !d.is_settled);
  const nw = useNetWorth().data;
  const now = Date.now();
  const money = (v: number) => (hideAmounts ? '••••' : formatRupiah(v));

  const bLimit = budgets.reduce((a, b) => a + b.amount, 0);
  const bSpent = budgets.reduce((a, b) => a + Math.min(b.spent, b.amount), 0);
  const over = budgets.filter((b) => budgetStatus(b.spent, b.amount).level !== 'ok').length;
  const emergency = goalsQ?.goals.find((g) => g.kind === 'EMERGENCY');
  const eTarget = emergency && goalsQ ? targetOf(emergency, goalsQ.expenses) : 0;
  const nextBill = bills[0];
  const owe = debts.filter((d) => isLiability(d.kind)).reduce((a, d) => a + d.remaining, 0);

  return (
    <PlanScreen title="Rencana">
      <View className="gap-3 pt-2">
        <Tile icon="trend" title="Kekayaan bersih" to="/kekayaan">
          {nw ? (
            <AmountText value={nw.net} sign="auto" variant="metric" hidden={hideAmounts} />
          ) : null}
          <Text variant="caption" className="text-ink-3">
            Akun + investasi + piutang − utang
          </Text>
        </Tile>

        <Tile icon="sliders" title="Anggaran" to="/anggaran">
          {budgets.length ? (
            <>
              <Text variant="caption" className={over ? 'text-transfer' : 'text-ink-3'}>
                {money(bSpent)} dari {money(bLimit)}
                {over ? ` · ${over} kategori hampir/sudah habis` : ''}
              </Text>
              <ProgressBar
                ratio={bLimit ? bSpent / bLimit : 0}
                tone={over ? 'transfer' : 'ink'}
                className="mt-2"
              />
            </>
          ) : (
            <Text variant="caption" className="text-ink-3">
              Atur batas per kategori untuk siklus gaji.
            </Text>
          )}
        </Tile>

        <Tile icon="shield" title="Tujuan & dana darurat" to="/tujuan">
          {emergency ? (
            <>
              <Text variant="caption" className="text-ink-3">
                Dana darurat {money(emergency.saved)} / {eTarget ? money(eTarget) : '—'}
              </Text>
              <ProgressBar
                ratio={eTarget ? emergency.saved / eTarget : 0}
                tone="income"
                className="mt-2"
              />
            </>
          ) : (
            <Text variant="caption" className="text-ink-3">
              {goalsQ?.goals.length
                ? `${goalsQ.goals.length} tujuan aktif`
                : 'Siapkan dana darurat & tabungan tujuan.'}
            </Text>
          )}
        </Tile>

        <Tile icon="calendar" title="Tagihan rutin" to="/tagihan">
          {nextBill ? (
            <Text variant="caption" className={TONE_TEXT[dueLabel(nextBill.next_due, now).tone]}>
              Berikutnya: {nextBill.name} · {dueLabel(nextBill.next_due, now).text}
            </Text>
          ) : (
            <Text variant="caption" className="text-ink-3">
              Listrik, BPJS, langganan, cicilan + pengingat.
            </Text>
          )}
        </Tile>

        <Tile icon="users" title="Utang & piutang" to="/utang">
          <Text variant="caption" className={owe ? 'text-expense' : 'text-ink-3'}>
            {debts.length
              ? `Harus dibayar ${money(owe)} · ${debts.length} catatan aktif`
              : 'Paylater, pinjaman, uang dipinjam teman.'}
          </Text>
        </Tile>

        <Tile icon="briefcase" title="Investasi" to="/investasi">
          <Text variant="caption" className="text-ink-3">
            {nw && nw.investments
              ? `Nilai ${money(nw.investments)}`
              : 'Reksa dana, saham, emas, deposito, SBN, kripto.'}
          </Text>
        </Tile>

        <Tile icon="receipt" title="Laporan & ekspor" to="/laporan">
          <Text variant="caption" className="text-ink-3">
            Ringkasan per siklus, CSV, PDF, rekap SPT.
          </Text>
        </Tile>
      </View>
    </PlanScreen>
  );
}
