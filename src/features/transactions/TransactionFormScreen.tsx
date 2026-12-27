import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Image, Keyboard, ScrollView, TextInput, View } from 'react-native';

import {
  AmountText,
  Appear,
  Button,
  categoryIcon,
  Chip,
  Icon,
  IconButton,
  Keypad,
  Pressable,
  Screen,
  Segmented,
  settle,
  Text,
  useShake,
  useToast,
  type SegmentOption,
} from '@/components';
import {
  approvePending,
  createTransaction,
  deleteTransaction,
  getPending,
  getTransaction,
  TxError,
  updateTransaction,
} from '@/db/repositories';
import type { AccountRow } from '@/db/schema';
import { ACCOUNT_IDS } from '@/db/seed';
import { AccountField, AccountSheet } from '@/features/accounts/AccountPicker';
import { haptic } from '@/features/shared/haptics';
import { useAccounts, useCategories } from '@/features/shared/data';
import { useSettings } from '@/features/shared/useSettings';
import { validateTx, VALIDATION_MESSAGES } from '@/lib/balance';
import { formatDate, shiftDays } from '@/lib/dates';
import { formatDigits, formatRupiah, MAX_AMOUNT, parseRupiahInput } from '@/lib/money';
import { startOfJakartaDay } from '@/lib/paydayCycle';
import { useTheme } from '@/theme/ThemeProvider';

type FormType = 'EXPENSE' | 'INCOME' | 'TRANSFER';

const TYPES: readonly SegmentOption<FormType>[] = [
  { value: 'EXPENSE', label: 'Pengeluaran', tone: 'text-expense' },
  { value: 'INCOME', label: 'Pemasukan', tone: 'text-income' },
  { value: 'TRANSFER', label: 'Transfer', tone: 'text-transfer' },
];

const isFormType = (v: unknown): v is FormType =>
  v === 'EXPENSE' || v === 'INCOME' || v === 'TRANSFER';

/** Picks the account the persona would use: QRIS from ShopeePay, salary into Livin', Livin' → SeaBank. */
function defaultAccounts(
  type: FormType,
  accounts: readonly AccountRow[],
): { from?: string; to?: string } {
  const has = (id: string) => accounts.some((a) => a.id === id);
  const first = accounts[0]?.id;
  const pick = (id: string) => (has(id) ? id : first);
  if (type === 'EXPENSE') return { from: pick(ACCOUNT_IDS.shopeepay) };
  if (type === 'INCOME') return { from: pick(ACCOUNT_IDS.livin) };
  const from = pick(ACCOUNT_IDS.livin);
  const to =
    has(ACCOUNT_IDS.seabank) && from !== ACCOUNT_IDS.seabank
      ? ACCOUNT_IDS.seabank
      : accounts.find((a) => a.id !== from)?.id;
  return { from, to };
}

export function TransactionFormScreen() {
  const params = useLocalSearchParams<{
    type?: string;
    id?: string;
    /** Inbox item to review: saving approves it with the corrections. */
    pendingId?: string;
    /** From the receipt scanner. */
    amount?: string;
    merchant?: string;
    date?: string;
    receiptUri?: string;
    receiptHash?: string;
  }>();
  const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined);
  const editId = str(params.id);
  const pendingId = str(params.pendingId);
  const receiptUri = str(params.receiptUri);
  const receiptHash = str(params.receiptHash);
  const prefilled = !!(editId || pendingId);
  const router = useRouter();
  const db = useSQLiteContext();
  const toast = useToast();
  const { colors } = useTheme();
  const { hideAmounts } = useSettings();
  const accounts = useAccounts().data ?? [];

  const [type, setType] = useState<FormType>(isFormType(params.type) ? params.type : 'EXPENSE');
  const [amount, setAmount] = useState(() => {
    const n = Number(str(params.amount));
    return Number.isSafeInteger(n) && n > 0 ? n : 0;
  });
  const [fee, setFee] = useState(0);
  const [accountId, setAccountId] = useState<string | undefined>();
  const [toAccountId, setToAccountId] = useState<string | undefined>();
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [merchant, setMerchant] = useState(str(params.merchant) ?? '');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(() => {
    const d = Number(str(params.date));
    return Number.isFinite(d) && d > 0 ? d : Date.now();
  });
  const [keypad, setKeypad] = useState(true);
  const [picker, setPicker] = useState<'from' | 'to' | null>(null);
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(!prefilled);
  const [saved, setSaved] = useState(false);
  const [limitHit, setLimitHit] = useState(false);
  const [shakeX, shake] = useShake();
  const limitTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(limitTimer.current), []);
  const rejectDigit = () => {
    shake();
    setLimitHit(true);
    clearTimeout(limitTimer.current);
    limitTimer.current = setTimeout(() => setLimitHit(false), 2000);
  };

  const categories = useCategories(type === 'INCOME' ? 'INCOME' : 'EXPENSE').data ?? [];

  // Edit: load once.
  useEffect(() => {
    if (!editId) return;
    void getTransaction(db, editId).then((t) => {
      if (!t || t.type === 'ADJUSTMENT') {
        router.back();
        return;
      }
      setType(t.type);
      setAmount(t.amount);
      setFee(t.admin_fee);
      setAccountId(t.account_id);
      setToAccountId(t.to_account_id ?? undefined);
      setCategoryId(t.category_id);
      setMerchant(t.merchant ?? '');
      setNote(t.note ?? '');
      setDate(t.transaction_date);
      setLoaded(true);
    });
  }, [db, editId, router]);

  // Inbox review: load the capture once.
  useEffect(() => {
    if (!pendingId) return;
    void getPending(db, pendingId).then((p) => {
      if (!p || (p.status !== 'PENDING' && p.status !== 'DUPLICATE')) {
        router.back();
        return;
      }
      setType(p.type);
      setAmount(p.amount);
      setFee(p.admin_fee);
      setAccountId(p.account_id ?? undefined);
      setToAccountId(p.to_account_id ?? undefined);
      setCategoryId(p.category_id);
      setMerchant(p.merchant ?? '');
      setNote(p.note ?? '');
      setDate(p.transaction_date);
      setLoaded(true);
    });
  }, [db, pendingId, router]);

  // New: default accounts per type once accounts are known (fills only what is empty for inbox items).
  useEffect(() => {
    if (editId || accounts.length === 0 || !loaded) return;
    if (pendingId) {
      const d = defaultAccounts(type, accounts);
      setAccountId((cur) => cur ?? d.from);
      if (type === 'TRANSFER') setToAccountId((cur) => cur ?? d.to);
      return;
    }
    const d = defaultAccounts(type, accounts);
    setAccountId((cur) =>
      cur && accounts.some((a) => a.id === cur) && type !== 'TRANSFER' ? cur : d.from,
    );
    setToAccountId(type === 'TRANSFER' ? d.to : undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, accounts.length, editId, loaded]);

  // Category belongs to the type; reset when it doesn't fit.
  useEffect(() => {
    if (categoryId && categories.length > 0 && !categories.some((c) => c.id === categoryId))
      setCategoryId(null);
  }, [categories, categoryId]);

  const account = accounts.find((a) => a.id === accountId);
  const toAccount = accounts.find((a) => a.id === toAccountId);

  const today = startOfJakartaDay(Date.now());
  const dayOptions = useMemo(
    () => [
      { label: 'Hari ini', value: 0 },
      { label: 'Kemarin', value: 1 },
      { label: '2 hari lalu', value: 2 },
    ],
    [],
  );
  const daysAgo = Math.round((today - startOfJakartaDay(date)) / 86_400_000);

  const input = {
    type,
    amount,
    admin_fee: type === 'INCOME' ? 0 : fee,
    account_id: accountId ?? '',
    to_account_id: type === 'TRANSFER' ? (toAccountId ?? null) : null,
  };
  const problem = validateTx(input);

  const save = async () => {
    if (saving || saved) return;
    if (problem) {
      haptic.warning();
      if (problem === 'amount_zero') shake();
      toast({ message: VALIDATION_MESSAGES[problem], tone: 'error' });
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...input,
        category_id: type === 'TRANSFER' ? null : categoryId,
        merchant,
        note,
        transaction_date: date,
      };
      if (pendingId) {
        await approvePending(db, pendingId, payload);
        haptic.success();
        toast({ message: 'Disetujui dan masuk ke saldo.', tone: 'success' });
      } else if (editId) {
        await updateTransaction(db, editId, payload);
        haptic.success();
        toast({ message: 'Perubahan disimpan.', tone: 'success' });
      } else {
        const id = await createTransaction(db, {
          ...payload,
          ...(receiptUri
            ? {
                source: 'OCR' as const,
                receipt_path: receiptUri,
                receipt_hash: receiptHash ?? null,
              }
            : {}),
        });
        haptic.success();
        toast({
          message: 'Transaksi tersimpan.',
          tone: 'success',
          actionLabel: 'Urungkan',
          onAction: () => void deleteTransaction(db, id),
        });
      }
      // Let the button show "Tersimpan" before the form slides away.
      setSaved(true);
      await settle(450);
      router.back();
    } catch (e) {
      haptic.warning();
      toast({
        message: e instanceof TxError ? e.message : 'Gagal menyimpan. Coba lagi.',
        tone: 'error',
      });
    } finally {
      setSaving(false);
    }
  };

  const tone = type === 'INCOME' ? 'income' : type === 'TRANSFER' ? 'transfer' : 'expense';

  return (
    <Screen edges={['top', 'bottom']}>
      {/* App bar */}
      <View className="flex-row items-center justify-between px-gutter pb-2 pt-2">
        <IconButton icon="x" label="Tutup" onPress={() => router.back()} />
        <Text variant="heading" className="font-bold text-[17px]" accessibilityRole="header">
          {pendingId
            ? 'Cek & setujui'
            : editId
              ? 'Ubah transaksi'
              : receiptUri
                ? 'Dari struk'
                : 'Tambah transaksi'}
        </Text>
        <View className="w-12" />
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="px-gutter pb-6">
        {receiptUri ? (
          <Appear from={40}>
            <View className="mb-4 flex-row items-center gap-3 rounded-2xl border border-line bg-surface p-3">
              <Image
                source={{ uri: receiptUri }}
                className="h-14 w-14 rounded-xl bg-subtle"
                accessibilityIgnoresInvertColors
              />
              <Text variant="caption" className="flex-1 text-ink-2">
                Struk tersimpan di HP. Nominal & merchant diisi otomatis; cek lagi sebelum simpan.
              </Text>
            </View>
          </Appear>
        ) : null}
        {!editId ? (
          <Segmented options={TYPES} value={type} onChange={setType} />
        ) : (
          <Text variant="caption" className="text-center text-ink-3">
            {TYPES.find((t) => t.value === type)?.label}
          </Text>
        )}

        {/* Amount */}
        <Pressable
          pressScale={1}
          onPress={() => {
            Keyboard.dismiss();
            setKeypad(true);
          }}
          accessibilityRole="button"
          accessibilityLabel="Ubah nominal"
          pressDim={1}
          className="items-center pb-3 pt-6"
        >
          <Text variant="overline" className="text-ink-3">
            Nominal
          </Text>
          <Animated.View style={{ transform: [{ translateX: shakeX }] }}>
            <AmountText
              value={type === 'EXPENSE' ? -amount : amount}
              sign={amount === 0 || type === 'TRANSFER' ? 'never' : 'always'}
              variant="display"
              tone={limitHit ? 'expense' : amount === 0 ? 'muted' : tone}
              fadeKey={type}
              className="mt-1 text-[40px] leading-[48px]"
            />
          </Animated.View>
          <View className="h-5 justify-center">
            {limitHit ? (
              <Appear duration={160}>
                <Text variant="caption" className="font-semibold text-expense">
                  Maksimal {formatRupiah(MAX_AMOUNT)}
                </Text>
              </Appear>
            ) : null}
          </View>
        </Pressable>

        {/* Accounts */}
        <View className="gap-2">
          <AccountField
            label={
              type === 'TRANSFER' ? 'Dari akun' : type === 'INCOME' ? 'Masuk ke' : 'Bayar pakai'
            }
            account={account}
            onPress={() => setPicker('from')}
          />
          {type === 'TRANSFER' ? (
            <>
              <Pressable
                onPress={() => {
                  haptic.select();
                  setAccountId(toAccountId);
                  setToAccountId(accountId);
                }}
                accessibilityRole="button"
                accessibilityLabel="Tukar akun asal dan tujuan"
                className="z-10 -my-4 h-10 w-10 items-center justify-center self-center rounded-full border border-line bg-canvas"
              >
                <Icon name="transfer" size={18} />
              </Pressable>
              <AccountField label="Ke akun" account={toAccount} onPress={() => setPicker('to')} />
            </>
          ) : null}
        </View>

        {/* Category */}
        {type !== 'TRANSFER' ? (
          <>
            <Text variant="overline" className="mb-2 mt-5 text-ink-3">
              Kategori
            </Text>
            <View className="flex-row flex-wrap gap-2">
              {categories.map((c) => (
                <Chip
                  key={c.id}
                  label={c.name}
                  icon={categoryIcon(c.icon)}
                  selected={c.id === categoryId}
                  onPress={() => setCategoryId(c.id === categoryId ? null : c.id)}
                />
              ))}
            </View>
          </>
        ) : null}

        {/* Fee */}
        {type !== 'INCOME' ? (
          <>
            <Text variant="overline" className="mb-2 mt-5 text-ink-3">
              Biaya admin
            </Text>
            <TextInput
              value={fee ? formatDigits(fee) : ''}
              onChangeText={(t) => setFee(Math.max(0, parseRupiahInput(t) ?? 0))}
              onFocus={() => setKeypad(false)}
              keyboardType="number-pad"
              placeholder="0 (SeaBank gratis)"
              placeholderTextColor={colors['ink-3']}
              accessibilityLabel="Biaya admin dalam rupiah"
              className="min-h-[52px] rounded-2xl border border-line bg-surface px-4 font-semibold text-body text-ink"
              style={{ fontVariant: ['tabular-nums'] }}
            />
          </>
        ) : null}

        {/* Merchant + note */}
        <Text variant="overline" className="mb-2 mt-5 text-ink-3">
          {type === 'INCOME' ? 'Dari' : type === 'TRANSFER' ? 'Catatan' : 'Merchant'}
        </Text>
        {type !== 'TRANSFER' ? (
          <TextInput
            value={merchant}
            onChangeText={setMerchant}
            onFocus={() => setKeypad(false)}
            placeholder={type === 'INCOME' ? 'mis. Kantor, Klien desain' : 'mis. Kopi Kenangan'}
            placeholderTextColor={colors['ink-3']}
            maxLength={60}
            className="mb-2 min-h-[52px] rounded-2xl border border-line bg-surface px-4 font-medium text-body text-ink"
          />
        ) : null}
        <TextInput
          value={note}
          onChangeText={setNote}
          onFocus={() => setKeypad(false)}
          placeholder="Catatan (opsional)"
          placeholderTextColor={colors['ink-3']}
          maxLength={200}
          className="min-h-[52px] rounded-2xl border border-line bg-surface px-4 font-medium text-body text-ink"
        />

        {/* Date */}
        <Text variant="overline" className="mb-2 mt-5 text-ink-3">
          Tanggal · {formatDate(date)}
        </Text>
        <View className="flex-row flex-wrap gap-2">
          {dayOptions.map((o) => (
            <Chip
              key={o.value}
              label={o.label}
              icon={o.value === 0 ? 'calendar' : undefined}
              selected={daysAgo === o.value}
              onPress={() => setDate(shiftDays(Date.now(), o.value))}
            />
          ))}
          {daysAgo > 2 ? (
            <Chip label={formatDate(date)} selected onPress={() => undefined} />
          ) : null}
        </View>
      </ScrollView>

      {/* Bottom: keypad + save */}
      <View className="border-t border-line bg-canvas px-gutter pb-2 pt-2">
        {keypad && loaded ? (
          <Keypad value={amount} onChange={setAmount} onReject={rejectDigit} />
        ) : null}
        <Button
          label={pendingId ? 'Setujui' : editId ? 'Simpan perubahan' : 'Simpan'}
          icon="check"
          onPress={() => void save()}
          loading={saving}
          done={saved ? (pendingId ? 'Disetujui' : 'Tersimpan') : null}
          disabled={!loaded}
          className="mx-1 mt-2"
        />
      </View>

      <AccountSheet
        visible={picker !== null}
        title={picker === 'to' ? 'Ke akun' : 'Pilih akun'}
        accounts={accounts}
        selectedId={picker === 'to' ? toAccountId : accountId}
        excludeId={type === 'TRANSFER' ? (picker === 'to' ? accountId : toAccountId) : null}
        hidden={hideAmounts}
        onSelect={(id) => (picker === 'to' ? setToAccountId(id) : setAccountId(id))}
        onClose={() => setPicker(null)}
      />
    </Screen>
  );
}
