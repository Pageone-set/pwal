import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Alert, View } from 'react-native';

import {
  AmountText,
  Button,
  Card,
  EmptyState,
  FieldLabel,
  IconButton,
  IconTile,
  MoneyField,
  Pressable,
  ProgressBar,
  Segmented,
  Sheet,
  SkeletonList,
  Switch,
  Text,
  TextField,
  useToast,
} from '@/components';
import {
  addDebtPayment,
  createDebt,
  deleteDebt,
  deleteDebtPayment,
  listDebtPayments,
  updateDebt,
  type DebtView,
} from '@/db/repositories';
import type { DebtKindRow } from '@/db/schema';
import { AccountField, AccountSheet } from '@/features/accounts/AccountPicker';
import { haptic } from '@/features/shared/haptics';
import { useAccounts } from '@/features/shared/data';
import { useDbQuery } from '@/features/shared/useDbQuery';
import { useSettings } from '@/features/shared/useSettings';
import { formatDate } from '@/lib/dates';
import { formatRupiah } from '@/lib/money';
import { isLiability } from '@/lib/plans';

import { useDebts } from './data';
import { Intro, MonthsAheadChips, PlanScreen, TONE_TEXT } from './kit';
import { dueLabel } from './BillsScreen';

export const DEBT_LABEL: Record<DebtKindRow, string> = {
  DEBT: 'Utang',
  PAYLATER: 'Paylater',
  RECEIVABLE: 'Piutang',
};

export function DebtsScreen() {
  const q = useDebts();
  const { hideAmounts } = useSettings();
  const [form, setForm] = useState<DebtView | 'new' | null>(null);
  const [detail, setDetail] = useState<DebtView | null>(null);
  const [showSettled, setShowSettled] = useState(false);
  const all = q.data ?? [];
  const open = all.filter((d) => !d.is_settled);
  const owe = open.filter((d) => isLiability(d.kind)).reduce((a, d) => a + d.remaining, 0);
  const owed = open.filter((d) => !isLiability(d.kind)).reduce((a, d) => a + d.remaining, 0);
  const now = Date.now();
  const list = showSettled ? all : open;

  return (
    <PlanScreen
      title="Utang & piutang"
      action={<IconButton icon="plus" label="Tambah catatan" onPress={() => setForm('new')} />}
    >
      <Intro>
        Utang, paylater, dan uang yang dipinjam orang darimu. Sisanya masuk ke hitungan kekayaan
        bersih.
      </Intro>
      <View className="mb-4 flex-row gap-3">
        <Card className="flex-1 p-4">
          <Text variant="caption" className="text-ink-3">
            Harus dibayar
          </Text>
          <AmountText
            value={owe}
            sign="never"
            variant="heading"
            tone={owe ? 'expense' : 'muted'}
            hidden={hideAmounts}
          />
        </Card>
        <Card className="flex-1 p-4">
          <Text variant="caption" className="text-ink-3">
            Akan diterima
          </Text>
          <AmountText
            value={owed}
            sign="never"
            variant="heading"
            tone={owed ? 'income' : 'muted'}
            hidden={hideAmounts}
          />
        </Card>
      </View>

      {q.loading && !q.data ? <SkeletonList rows={3} /> : null}
      {q.data && all.length === 0 ? (
        <EmptyState
          icon="users"
          title="Bersih dari utang"
          body="Catat paylater, cicilan teman, atau pinjaman supaya tidak lupa dan kekayaan bersihmu akurat."
          action="Tambah catatan"
          onAction={() => setForm('new')}
        />
      ) : null}

      <View className="gap-3">
        {list.map((d) => {
          const due = d.due_date && !d.is_settled ? dueLabel(d.due_date, now) : null;
          return (
            <Pressable key={d.id} onPress={() => setDetail(d)} accessibilityRole="button">
              <Card className={`p-4 ${d.is_settled ? 'opacity-60' : ''}`}>
                <View className="flex-row items-center gap-3">
                  <IconTile
                    icon={isLiability(d.kind) ? 'up' : 'down'}
                    tone={isLiability(d.kind) ? 'expense' : 'income'}
                  />
                  <View className="flex-1">
                    <Text variant="body" className="font-semibold" numberOfLines={1}>
                      {d.party}
                    </Text>
                    <Text variant="caption" className={due ? TONE_TEXT[due.tone] : 'text-ink-3'}>
                      {DEBT_LABEL[d.kind]}
                      {d.is_settled ? ' · lunas' : due ? ` · ${due.text}` : ''}
                    </Text>
                  </View>
                  <AmountText
                    value={d.remaining}
                    sign="never"
                    tone={d.is_settled ? 'muted' : isLiability(d.kind) ? 'expense' : 'income'}
                    hidden={hideAmounts}
                  />
                </View>
                {!d.is_settled ? (
                  <ProgressBar ratio={d.paid / d.principal} tone="income" className="mt-3" />
                ) : null}
              </Card>
            </Pressable>
          );
        })}
      </View>
      {all.length > open.length ? (
        <Button
          label={
            showSettled
              ? 'Sembunyikan yang lunas'
              : `Tampilkan yang lunas (${all.length - open.length})`
          }
          variant="ghost"
          className="mt-3"
          onPress={() => setShowSettled(!showSettled)}
        />
      ) : null}

      <DebtFormSheet value={form} onClose={() => setForm(null)} />
      <DebtDetailSheet
        debt={detail}
        onClose={() => setDetail(null)}
        onEdit={(d) => {
          setDetail(null);
          setForm(d);
        }}
      />
    </PlanScreen>
  );
}

function DebtFormSheet({
  value,
  onClose,
}: {
  value: DebtView | 'new' | null;
  onClose: () => void;
}) {
  const db = useSQLiteContext();
  const toast = useToast();
  const editing = value && value !== 'new' ? value : null;
  const [kind, setKind] = useState<DebtKindRow>('PAYLATER');
  const [party, setParty] = useState('');
  const [principal, setPrincipal] = useState(0);
  const [installment, setInstallment] = useState(0);
  const [due, setDue] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [key, setKey] = useState<unknown>(null);
  if (key !== value) {
    setKey(value);
    setKind(editing?.kind ?? 'PAYLATER');
    setParty(editing?.party ?? '');
    setPrincipal(editing?.principal ?? 0);
    setInstallment(editing?.installment_amount ?? 0);
    setDue(editing?.due_date ?? null);
    setNote(editing?.note ?? '');
  }

  const save = async () => {
    try {
      const input = {
        kind,
        party,
        principal,
        installment_amount: installment || null,
        due_date: due,
        note,
      };
      if (editing) await updateDebt(db, editing.id, input);
      else await createDebt(db, input);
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
      title={editing ? 'Ubah catatan' : 'Catatan baru'}
    >
      <Segmented
        options={[
          { value: 'PAYLATER', label: 'Paylater', tone: 'text-expense' },
          { value: 'DEBT', label: 'Utang', tone: 'text-expense' },
          { value: 'RECEIVABLE', label: 'Piutang', tone: 'text-income' },
        ]}
        value={kind}
        onChange={setKind}
      />
      <FieldLabel>
        {kind === 'RECEIVABLE'
          ? 'Siapa yang meminjam'
          : kind === 'PAYLATER'
            ? 'Layanan'
            : 'Pinjam dari'}
      </FieldLabel>
      <TextField
        value={party}
        onChangeText={setParty}
        placeholder={kind === 'PAYLATER' ? 'mis. SPayLater, DANA PayLater' : 'Nama'}
        maxLength={40}
      />
      <FieldLabel>Total {kind === 'RECEIVABLE' ? 'dipinjamkan' : 'utang'}</FieldLabel>
      <MoneyField value={principal} onChange={setPrincipal} label="Total nominal" />
      <FieldLabel>Cicilan per bulan (opsional)</FieldLabel>
      <MoneyField value={installment} onChange={setInstallment} label="Cicilan per bulan" />
      <FieldLabel>Jatuh tempo</FieldLabel>
      <MonthsAheadChips value={due} onChange={setDue} options={[1, 3, 6, 12]} />
      <FieldLabel>Catatan</FieldLabel>
      <TextField value={note} onChangeText={setNote} placeholder="Opsional" maxLength={120} />
      <Button
        label="Simpan"
        icon="check"
        onPress={() => void save()}
        disabled={!party.trim() || !principal}
        className="mt-5"
      />
    </Sheet>
  );
}

function DebtDetailSheet({
  debt,
  onClose,
  onEdit,
}: {
  debt: DebtView | null;
  onClose: () => void;
  onEdit: (d: DebtView) => void;
}) {
  const db = useSQLiteContext();
  const toast = useToast();
  const { hideAmounts } = useSettings();
  const accounts = useAccounts().data ?? [];
  const [amount, setAmount] = useState(0);
  const [record, setRecord] = useState(true);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [picker, setPicker] = useState(false);
  const [key, setKey] = useState<unknown>(null);
  const payments =
    useDbQuery(
      (d) => (debt ? listDebtPayments(d, debt.id) : Promise.resolve([])),
      [debt?.id],
      ['plans'],
    ).data ?? [];
  if (key !== debt) {
    setKey(debt);
    setAmount(debt ? Math.min(debt.remaining, debt.installment_amount ?? debt.remaining) : 0);
    setAccountId(debt?.kind === 'PAYLATER' ? 'acc_shopeepay' : 'acc_livin');
    setRecord(true);
  }
  if (!debt)
    return (
      <Sheet visible={false} onClose={onClose} title="">
        {null}
      </Sheet>
    );
  const receivable = debt.kind === 'RECEIVABLE';

  const pay = async () => {
    try {
      await addDebtPayment(db, debt.id, amount, { accountId: record ? accountId : null });
      haptic.success();
      toast({
        message: receivable ? 'Pembayaran diterima dicatat.' : 'Pembayaran dicatat.',
        tone: 'success',
      });
      onClose();
    } catch (e) {
      haptic.warning();
      toast({ message: e instanceof Error ? e.message : 'Gagal.', tone: 'error' });
    }
  };

  return (
    <Sheet visible onClose={onClose} title={`${DEBT_LABEL[debt.kind]} · ${debt.party}`}>
      <Text variant="caption" className="text-ink-3">
        Sisa
      </Text>
      <AmountText
        value={debt.remaining}
        sign="never"
        variant="metric"
        tone={receivable ? 'income' : 'expense'}
        hidden={hideAmounts}
      />
      <Text variant="caption" className="mt-1 text-ink-3">
        dari {hideAmounts ? '••••' : formatRupiah(debt.principal)}
        {debt.due_date ? ` · jatuh tempo ${formatDate(debt.due_date)}` : ''}
        {debt.note ? ` · ${debt.note}` : ''}
      </Text>
      <ProgressBar ratio={debt.paid / debt.principal} tone="income" className="mt-3" />

      {!debt.is_settled ? (
        <>
          <FieldLabel>{receivable ? 'Terima pembayaran' : 'Bayar'}</FieldLabel>
          <MoneyField value={amount} onChange={setAmount} label="Nominal pembayaran" />
          <View className="mt-3">
            <Switch
              value={record}
              onChange={setRecord}
              label={
                receivable
                  ? 'Catat sebagai pemasukan ke akun'
                  : 'Catat sebagai pengeluaran (Cicilan)'
              }
            />
          </View>
          {record ? (
            <View className="mt-2">
              <AccountField
                label={receivable ? 'Masuk ke' : 'Bayar dari'}
                account={accounts.find((a) => a.id === accountId)}
                onPress={() => setPicker(true)}
              />
            </View>
          ) : null}
          <Button
            label={receivable ? 'Catat diterima' : 'Catat pembayaran'}
            icon="check"
            disabled={!amount || (record && !accountId)}
            onPress={() => void pay()}
            className="mt-3"
          />
        </>
      ) : (
        <Text variant="body" className="mt-4 font-semibold text-income">
          Lunas.
        </Text>
      )}

      {payments.length > 0 ? (
        <View className="mt-4">
          {payments.slice(0, 8).map((p) => (
            <View key={p.id} className="min-h-[44px] flex-row items-center border-b border-line">
              <Text variant="caption" className="flex-1 text-ink-2">
                {formatDate(p.paid_at)}
                {p.transaction_id ? ' · tercatat' : ''}
              </Text>
              <AmountText value={p.amount} sign="never" variant="caption" hidden={hideAmounts} />
              <IconButton
                icon="trash"
                tone="plain"
                label="Hapus pembayaran"
                onPress={() => void deleteDebtPayment(db, p.id)}
              />
            </View>
          ))}
        </View>
      ) : null}

      <View className="mt-5 flex-row gap-2">
        <Button
          label="Ubah"
          icon="edit"
          variant="secondary"
          className="flex-1"
          onPress={() => onEdit(debt)}
        />
        <Button
          label="Hapus"
          variant="danger"
          className="flex-1"
          onPress={() =>
            Alert.alert(
              'Hapus catatan?',
              'Riwayat pembayaran ikut terhapus. Transaksi yang sudah tercatat tetap ada.',
              [
                { text: 'Batal', style: 'cancel' },
                {
                  text: 'Hapus',
                  style: 'destructive',
                  onPress: () => void deleteDebt(db, debt.id).then(onClose),
                },
              ],
            )
          }
        />
      </View>
      <AccountSheet
        visible={picker}
        title="Pilih akun"
        accounts={accounts}
        selectedId={accountId}
        excludeId={null}
        hidden={hideAmounts}
        onSelect={setAccountId}
        onClose={() => setPicker(false)}
      />
    </Sheet>
  );
}
