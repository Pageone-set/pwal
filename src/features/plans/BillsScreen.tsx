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
  Segmented,
  Sheet,
  SkeletonList,
  Switch,
  Text,
  TextField,
  useToast,
} from '@/components';
import {
  createBill,
  deleteBill,
  payBill,
  setBillActive,
  updateBill,
  type BillView,
} from '@/db/repositories';
import type { BillFrequency } from '@/db/schema';
import { AccountField, AccountSheet } from '@/features/accounts/AccountPicker';
import { haptic } from '@/features/shared/haptics';
import { useAccounts, useCategories } from '@/features/shared/data';
import { useSettings } from '@/features/shared/useSettings';
import { formatDate, MONTHS_LONG, MONTHS_SHORT } from '@/lib/dates';
import { dueStatus } from '@/lib/plans';

import { useBills } from './data';
import { Intro, PlanScreen, Stepper, TONE_TEXT } from './kit';

export function dueLabel(due: number, now: number): { text: string; tone: keyof typeof TONE_TEXT } {
  const { status, days } = dueStatus(due, now);
  if (status === 'overdue') return { text: `Telat ${-days} hari`, tone: 'expense' };
  if (status === 'today') return { text: 'Jatuh tempo hari ini', tone: 'expense' };
  if (status === 'soon') return { text: `${days} hari lagi`, tone: 'transfer' };
  return { text: formatDate(due), tone: 'muted' };
}

export function BillsScreen() {
  const q = useBills();
  const { hideAmounts } = useSettings();
  const [form, setForm] = useState<BillView | 'new' | null>(null);
  const [pay, setPay] = useState<BillView | null>(null);
  const bills = q.data ?? [];
  const now = Date.now();
  const monthly = bills
    .filter((b) => b.is_active)
    .reduce((a, b) => a + (b.frequency === 'MONTHLY' ? b.amount : Math.round(b.amount / 12)), 0);

  return (
    <PlanScreen
      title="Tagihan rutin"
      action={<IconButton icon="plus" label="Tambah tagihan" onPress={() => setForm('new')} />}
    >
      <Intro>
        Listrik, BPJS, cicilan, langganan. Pengingat muncul H-3 dan di hari jatuh tempo jam 08.00.
        "Lunas" mencatat pengeluarannya sekalian.
      </Intro>
      {bills.length > 0 ? (
        <Card className="mb-4 flex-row items-center justify-between p-4">
          <Text variant="caption" className="text-ink-3">
            Beban tetap per bulan
          </Text>
          <AmountText value={monthly} sign="never" variant="heading" hidden={hideAmounts} />
        </Card>
      ) : null}

      {q.loading && !q.data ? <SkeletonList rows={3} /> : null}
      {q.data && bills.length === 0 ? (
        <EmptyState
          icon="calendar"
          title="Belum ada tagihan"
          body="Tambahkan tagihan bulanan supaya tidak telat bayar dan pengeluaran tetap terlihat."
          action="Tambah tagihan"
          onAction={() => setForm('new')}
        />
      ) : null}

      <View className="gap-3">
        {bills.map((b) => {
          const due = dueLabel(b.next_due, now);
          return (
            <Pressable key={b.id} onPress={() => setForm(b)} accessibilityRole="button">
              <Card className={`p-4 ${b.is_active ? '' : 'opacity-60'}`}>
                <View className="flex-row items-center gap-3">
                  <IconTile icon="receipt" tone="neutral" />
                  <View className="flex-1">
                    <Text variant="body" className="font-semibold" numberOfLines={1}>
                      {b.name}
                    </Text>
                    <Text
                      variant="caption"
                      className={b.is_active ? TONE_TEXT[due.tone] : 'text-ink-3'}
                    >
                      {b.is_active ? due.text : 'Nonaktif'}
                      {' · '}
                      {b.frequency === 'MONTHLY'
                        ? `tiap tgl ${b.due_day}`
                        : `tiap ${b.due_day} ${MONTHS_SHORT[b.due_month ?? 0]}`}
                    </Text>
                  </View>
                  <AmountText value={b.amount} sign="never" hidden={hideAmounts} />
                </View>
                {b.is_active ? (
                  <Button
                    label="Tandai lunas"
                    icon="check"
                    variant="secondary"
                    size="sm"
                    className="mt-3"
                    onPress={() => setPay(b)}
                  />
                ) : null}
              </Card>
            </Pressable>
          );
        })}
      </View>

      <BillFormSheet value={form} onClose={() => setForm(null)} />
      <PayBillSheet bill={pay} onClose={() => setPay(null)} />
    </PlanScreen>
  );
}

function BillFormSheet({
  value,
  onClose,
}: {
  value: BillView | 'new' | null;
  onClose: () => void;
}) {
  const db = useSQLiteContext();
  const toast = useToast();
  const { hideAmounts } = useSettings();
  const accounts = useAccounts().data ?? [];
  const categories = useCategories('EXPENSE').data ?? [];
  const editing = value && value !== 'new' ? value : null;
  const [name, setName] = useState('');
  const [amount, setAmount] = useState(0);
  const [freq, setFreq] = useState<BillFrequency>('MONTHLY');
  const [day, setDay] = useState(20);
  const [month, setMonth] = useState(0);
  const [categoryId, setCategoryId] = useState<string | null>('cat_exp_bills');
  const [accountId, setAccountId] = useState<string | null>(null);
  const [remind, setRemind] = useState(true);
  const [picker, setPicker] = useState(false);
  const [key, setKey] = useState<unknown>(null);
  if (key !== value) {
    setKey(value);
    setName(editing?.name ?? '');
    setAmount(editing?.amount ?? 0);
    setFreq(editing?.frequency ?? 'MONTHLY');
    setDay(editing?.due_day ?? 20);
    setMonth(editing?.due_month ?? 0);
    setCategoryId(editing ? editing.category_id : 'cat_exp_bills');
    setAccountId(editing?.account_id ?? 'acc_livin');
    setRemind(editing ? editing.remind === 1 : true);
  }

  const save = async () => {
    try {
      const input = {
        name,
        amount,
        frequency: freq,
        due_day: day,
        due_month: month,
        category_id: categoryId,
        account_id: accountId,
        remind,
      };
      if (editing) await updateBill(db, editing.id, input);
      else await createBill(db, input);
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
      title={editing ? 'Ubah tagihan' : 'Tagihan baru'}
    >
      <FieldLabel className="mt-0">Nama</FieldLabel>
      <TextField
        value={name}
        onChangeText={setName}
        placeholder="mis. Listrik PLN, BPJS, Netflix"
        maxLength={40}
      />
      <FieldLabel>Perkiraan nominal</FieldLabel>
      <MoneyField value={amount} onChange={setAmount} label="Nominal tagihan" />
      <FieldLabel>Jatuh tempo</FieldLabel>
      <Segmented
        options={[
          { value: 'MONTHLY', label: 'Bulanan' },
          { value: 'YEARLY', label: 'Tahunan' },
        ]}
        value={freq}
        onChange={setFreq}
      />
      <View className="mt-2 gap-2">
        <Stepper
          value={day}
          onChange={setDay}
          min={1}
          max={31}
          label="tanggal"
          format={(v) => `Tanggal ${v}`}
        />
        {freq === 'YEARLY' ? (
          <Stepper
            value={month}
            onChange={setMonth}
            min={0}
            max={11}
            label="bulan"
            format={(v) => MONTHS_LONG[v] ?? ''}
          />
        ) : null}
      </View>
      <FieldLabel>Kategori</FieldLabel>
      <View className="flex-row flex-wrap gap-2">
        {categories.map((c) => (
          <Chip
            key={c.id}
            label={c.name}
            icon={categoryIcon(c.icon)}
            selected={c.id === categoryId}
            onPress={() => setCategoryId(c.id)}
          />
        ))}
      </View>
      <FieldLabel>Biasanya dibayar dari</FieldLabel>
      <AccountField
        label="Akun"
        account={accounts.find((a) => a.id === accountId)}
        onPress={() => setPicker(true)}
      />
      <View className="mt-4">
        <Switch value={remind} onChange={setRemind} label="Ingatkan H-3 dan hari H" />
      </View>
      <Button
        label="Simpan"
        icon="check"
        onPress={() => void save()}
        disabled={!name.trim() || !amount}
        className="mt-6"
      />
      {editing ? (
        <View className="mt-2 flex-row gap-2">
          <Button
            label={editing.is_active ? 'Nonaktifkan' : 'Aktifkan'}
            variant="secondary"
            className="flex-1"
            onPress={() => void setBillActive(db, editing.id, !editing.is_active).then(onClose)}
          />
          <Button
            label="Hapus"
            variant="danger"
            className="flex-1"
            onPress={() =>
              Alert.alert('Hapus tagihan?', 'Transaksi yang sudah tercatat tidak ikut terhapus.', [
                { text: 'Batal', style: 'cancel' },
                {
                  text: 'Hapus',
                  style: 'destructive',
                  onPress: () => void deleteBill(db, editing.id).then(onClose),
                },
              ])
            }
          />
        </View>
      ) : null}
      <AccountSheet
        visible={picker}
        title="Bayar dari"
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

function PayBillSheet({ bill, onClose }: { bill: BillView | null; onClose: () => void }) {
  const db = useSQLiteContext();
  const toast = useToast();
  const { hideAmounts } = useSettings();
  const accounts = useAccounts().data ?? [];
  const [amount, setAmount] = useState(0);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [record, setRecord] = useState(true);
  const [picker, setPicker] = useState(false);
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState<unknown>(null);
  if (key !== bill) {
    setKey(bill);
    setAmount(bill?.amount ?? 0);
    setAccountId(bill?.account_id ?? null);
    setRecord(true);
  }
  if (!bill)
    return (
      <Sheet visible={false} onClose={onClose} title="">
        {null}
      </Sheet>
    );

  const confirm = async () => {
    setBusy(true);
    try {
      await payBill(db, bill.id, { accountId: record ? accountId : null, amount });
      haptic.success();
      toast({
        message: record ? 'Lunas dan tercatat sebagai pengeluaran.' : 'Ditandai lunas.',
        tone: 'success',
      });
      onClose();
    } catch (e) {
      haptic.warning();
      toast({ message: e instanceof Error ? e.message : 'Gagal.', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible onClose={onClose} title={`Lunas: ${bill.name}`}>
      <Text variant="caption" className="text-ink-3">
        Jatuh tempo {formatDate(bill.next_due)}. Setelah ini pengingat pindah ke periode berikutnya.
      </Text>
      <View className="mt-4">
        <Switch value={record} onChange={setRecord} label="Catat sebagai pengeluaran" />
      </View>
      {record ? (
        <>
          <FieldLabel>Nominal dibayar</FieldLabel>
          <MoneyField value={amount} onChange={setAmount} label="Nominal dibayar" />
          <FieldLabel>Dari akun</FieldLabel>
          <AccountField
            label="Akun"
            account={accounts.find((a) => a.id === accountId)}
            onPress={() => setPicker(true)}
          />
        </>
      ) : (
        <Text variant="caption" className="mt-3 text-ink-2">
          Pilih ini kalau pembayarannya sudah tercatat (misalnya dari notifikasi bank di Inbox).
        </Text>
      )}
      <Button
        label="Tandai lunas"
        icon="check"
        loading={busy}
        disabled={record && (!amount || !accountId)}
        onPress={() => void confirm()}
        className="mt-6"
      />
      <AccountSheet
        visible={picker}
        title="Bayar dari"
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
