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
  IconButton,
  IconTile,
  MoneyField,
  Pressable,
  Sheet,
  SkeletonList,
  Text,
  TextField,
  useToast,
} from '@/components';
import {
  createInvestment,
  deleteInvestment,
  listInvestmentPrices,
  recordInvestmentPrice,
  updateInvestment,
  type InvestmentView,
} from '@/db/repositories';
import { INVESTMENT_KINDS, type InvestmentKind } from '@/db/schema';
import { haptic } from '@/features/shared/haptics';
import { useDbQuery } from '@/features/shared/useDbQuery';
import { useSettings } from '@/features/shared/useSettings';
import { formatDate } from '@/lib/dates';
import { formatRupiah } from '@/lib/money';
import { formatDecimal, parsePriceE4, parseUnits, PRICE_SCALE } from '@/lib/plans';

import { useInvestments } from './data';
import { Intro, PlanScreen } from './kit';

export const INVESTMENT_LABEL: Record<InvestmentKind, { label: string; unit: string }> = {
  MUTUAL_FUND: { label: 'Reksa dana', unit: 'unit' },
  STOCK: { label: 'Saham', unit: 'lembar' },
  GOLD: { label: 'Emas', unit: 'gram' },
  DEPOSIT: { label: 'Deposito', unit: '' },
  BOND: { label: 'SBN / obligasi', unit: '' },
  CRYPTO: { label: 'Kripto', unit: 'koin' },
  OTHER: { label: 'Lainnya', unit: 'unit' },
};
/** Nominal-only kinds: one "unit" whose price is the whole value. */
const NOMINAL = (k: InvestmentKind) => k === 'DEPOSIT' || k === 'BOND';

const priceText = (e4: number) => formatDecimal(e4 / PRICE_SCALE, 4);

export function InvestmentsScreen() {
  const q = useInvestments();
  const { hideAmounts } = useSettings();
  const [form, setForm] = useState<InvestmentView | 'new' | null>(null);
  const [price, setPrice] = useState<InvestmentView | null>(null);
  const items = q.data ?? [];
  const value = items.reduce((a, i) => a + i.value, 0);
  const cost = items.reduce((a, i) => a + i.cost_basis, 0);
  const gain = value - cost;

  return (
    <PlanScreen
      title="Investasi"
      action={<IconButton icon="plus" label="Tambah investasi" onPress={() => setForm('new')} />}
    >
      <Intro>
        Catat aset dan perbarui harganya sesekali (misalnya tiap gajian). pwal hanya mencatat dan
        menghitung, bukan saran investasi.
      </Intro>
      {items.length > 0 ? (
        <Card className="mb-4 p-4">
          <Text variant="overline" className="text-ink-3">
            Nilai portofolio
          </Text>
          <AmountText value={value} sign="never" variant="metric" hidden={hideAmounts} />
          <Text variant="caption" className={gain >= 0 ? 'text-income' : 'text-expense'}>
            {gain >= 0 ? '▲ ' : '▼ '}
            <AmountText
              value={gain}
              sign="always"
              variant="caption"
              tone={gain >= 0 ? 'income' : 'expense'}
              hidden={hideAmounts}
            />
            {cost > 0 ? ` (${((gain / cost) * 100).toFixed(1).replace('.', ',')}%) dari modal` : ''}
          </Text>
        </Card>
      ) : null}

      {q.loading && !q.data ? <SkeletonList rows={3} /> : null}
      {q.data && items.length === 0 ? (
        <EmptyState
          icon="trend"
          title="Belum ada investasi"
          body="Reksa dana, saham, emas, deposito, SBN, atau kripto. Semua dicatat manual, tanpa koneksi ke broker."
          action="Tambah investasi"
          onAction={() => setForm('new')}
        />
      ) : null}

      <View className="gap-3">
        {items.map((i) => {
          const g = i.value - i.cost_basis;
          const meta = INVESTMENT_LABEL[i.kind];
          return (
            <Pressable key={i.id} onPress={() => setPrice(i)} accessibilityRole="button">
              <Card className="p-4">
                <View className="flex-row items-center gap-3">
                  <IconTile icon="trend" tone={g >= 0 ? 'income' : 'expense'} />
                  <View className="flex-1">
                    <Text variant="body" className="font-semibold" numberOfLines={1}>
                      {i.name}
                    </Text>
                    <Text variant="caption" className="text-ink-3" numberOfLines={1}>
                      {meta.label}
                      {!NOMINAL(i.kind) ? ` · ${formatDecimal(i.units, 8)} ${meta.unit}` : ''}
                      {i.platform ? ` · ${i.platform}` : ''}
                    </Text>
                  </View>
                  <View className="items-end">
                    <AmountText value={i.value} sign="never" hidden={hideAmounts} />
                    <AmountText
                      value={g}
                      sign="always"
                      variant="caption"
                      tone={g >= 0 ? 'income' : 'expense'}
                      hidden={hideAmounts}
                    />
                  </View>
                </View>
                <Text variant="caption" className="mt-2 text-ink-3">
                  {i.price_at
                    ? `Harga diperbarui ${formatDate(i.price_at)}`
                    : 'Belum ada harga · dinilai sebesar modal'}
                </Text>
              </Card>
            </Pressable>
          );
        })}
      </View>

      <InvestmentFormSheet value={form} onClose={() => setForm(null)} />
      <PriceSheet
        inv={price}
        onClose={() => setPrice(null)}
        onEdit={(i) => {
          setPrice(null);
          setForm(i);
        }}
      />
    </PlanScreen>
  );
}

function InvestmentFormSheet({
  value,
  onClose,
}: {
  value: InvestmentView | 'new' | null;
  onClose: () => void;
}) {
  const db = useSQLiteContext();
  const toast = useToast();
  const editing = value && value !== 'new' ? value : null;
  const [kind, setKind] = useState<InvestmentKind>('MUTUAL_FUND');
  const [name, setName] = useState('');
  const [units, setUnits] = useState('');
  const [cost, setCost] = useState(0);
  const [price, setPrice] = useState('');
  const [platform, setPlatform] = useState('');
  const [key, setKey] = useState<unknown>(null);
  if (key !== value) {
    setKey(value);
    setKind(editing?.kind ?? 'MUTUAL_FUND');
    setName(editing?.name ?? '');
    setUnits(editing ? formatDecimal(editing.units, 8) : '');
    setCost(editing?.cost_basis ?? 0);
    setPrice('');
    setPlatform(editing?.platform ?? '');
  }
  const nominal = NOMINAL(kind);
  const u = nominal ? 1 : parseUnits(units);
  const p = price ? parsePriceE4(price) : null;

  const save = async () => {
    try {
      if (!u) throw new Error('Isi jumlah unit dengan benar (mis. 12,5).');
      const input = {
        name,
        kind,
        units: u,
        cost_basis: cost,
        platform,
        // Nominal kinds: value = cost unless a current value was typed.
        price_e4: nominal ? (p ?? cost * PRICE_SCALE) : p,
      };
      if (editing) {
        await updateInvestment(db, editing.id, input);
        if (input.price_e4 && price) await recordInvestmentPrice(db, editing.id, input.price_e4);
      } else await createInvestment(db, input);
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
      title={editing ? 'Ubah investasi' : 'Investasi baru'}
    >
      <FieldLabel className="mt-0">Jenis</FieldLabel>
      <View className="flex-row flex-wrap gap-2">
        {INVESTMENT_KINDS.map((k) => (
          <Chip
            key={k}
            label={INVESTMENT_LABEL[k].label}
            selected={k === kind}
            onPress={() => setKind(k)}
          />
        ))}
      </View>
      <FieldLabel>Nama</FieldLabel>
      <TextField
        value={name}
        onChangeText={setName}
        placeholder="mis. RD Pasar Uang, BBCA, Antam"
        maxLength={40}
      />
      {!nominal ? (
        <>
          <FieldLabel>Jumlah {INVESTMENT_LABEL[kind].unit}</FieldLabel>
          <TextField
            value={units}
            onChangeText={setUnits}
            keyboardType="decimal-pad"
            placeholder="mis. 125,4321"
          />
        </>
      ) : null}
      <FieldLabel>Modal (total dibayar)</FieldLabel>
      <MoneyField value={cost} onChange={setCost} label="Modal investasi" />
      <FieldLabel>
        {nominal
          ? 'Nilai saat ini (opsional)'
          : `Harga terkini per ${INVESTMENT_LABEL[kind].unit} (opsional)`}
      </FieldLabel>
      <TextField
        value={price}
        onChangeText={setPrice}
        keyboardType="decimal-pad"
        placeholder={nominal ? 'kosong = sama dengan modal' : 'mis. 1.523,4567'}
      />
      <FieldLabel>Platform</FieldLabel>
      <TextField
        value={platform}
        onChangeText={setPlatform}
        placeholder="mis. Bibit, Ajaib, Pegadaian"
        maxLength={30}
      />
      <Button
        label="Simpan"
        icon="check"
        onPress={() => void save()}
        disabled={!name.trim() || !u}
        className="mt-5"
      />
    </Sheet>
  );
}

function PriceSheet({
  inv,
  onClose,
  onEdit,
}: {
  inv: InvestmentView | null;
  onClose: () => void;
  onEdit: (i: InvestmentView) => void;
}) {
  const db = useSQLiteContext();
  const toast = useToast();
  const { hideAmounts } = useSettings();
  const [text, setText] = useState('');
  const [nominal, setNominal] = useState(0);
  const history =
    useDbQuery(
      (d) => (inv ? listInvestmentPrices(d, inv.id) : Promise.resolve([])),
      [inv?.id],
      ['plans'],
    ).data ?? [];
  if (!inv)
    return (
      <Sheet visible={false} onClose={onClose} title="">
        {null}
      </Sheet>
    );
  const isNominal = NOMINAL(inv.kind);
  const p = isNominal ? (nominal ? nominal * PRICE_SCALE : null) : parsePriceE4(text);

  return (
    <Sheet visible onClose={onClose} title={inv.name}>
      <Text variant="caption" className="text-ink-3">
        Nilai sekarang
      </Text>
      <AmountText value={inv.value} sign="never" variant="metric" hidden={hideAmounts} />
      <Text variant="caption" className="mt-1 text-ink-3">
        Modal {hideAmounts ? '••••' : formatRupiah(inv.cost_basis)}
        {inv.price_e4 && !isNominal ? ` · harga ${priceText(inv.price_e4)}` : ''}
      </Text>

      <FieldLabel>
        {isNominal ? 'Nilai terbaru' : `Harga terbaru per ${INVESTMENT_LABEL[inv.kind].unit}`}
      </FieldLabel>
      {isNominal ? (
        <MoneyField value={nominal} onChange={setNominal} label="Nilai terbaru" />
      ) : (
        <TextField
          value={text}
          onChangeText={setText}
          keyboardType="decimal-pad"
          placeholder="mis. 1.523,4567"
        />
      )}
      <Button
        label="Simpan harga"
        icon="check"
        disabled={!p}
        className="mt-3"
        onPress={() =>
          p &&
          void recordInvestmentPrice(db, inv.id, p)
            .then(() => {
              haptic.success();
              setText('');
              setNominal(0);
              onClose();
            })
            .catch((e: unknown) =>
              toast({ message: e instanceof Error ? e.message : 'Gagal.', tone: 'error' }),
            )
        }
      />
      {history.length > 0 ? (
        <View className="mt-4">
          {history.slice(0, 6).map((h) => (
            <View
              key={h.id}
              className="min-h-[40px] flex-row items-center justify-between border-b border-line"
            >
              <Text variant="caption" className="text-ink-2">
                {formatDate(h.recorded_at)}
              </Text>
              <Text
                variant="caption"
                className="font-semibold"
                style={{ fontVariant: ['tabular-nums'] }}
              >
                {hideAmounts
                  ? '••••'
                  : isNominal
                    ? formatRupiah(Math.round(h.price_e4 / PRICE_SCALE))
                    : priceText(h.price_e4)}
              </Text>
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
          onPress={() => onEdit(inv)}
        />
        <Button
          label="Hapus"
          variant="danger"
          className="flex-1"
          onPress={() =>
            Alert.alert('Hapus investasi?', 'Riwayat harga ikut terhapus.', [
              { text: 'Batal', style: 'cancel' },
              {
                text: 'Hapus',
                style: 'destructive',
                onPress: () => void deleteInvestment(db, inv.id).then(onClose),
              },
            ])
          }
        />
      </View>
    </Sheet>
  );
}
