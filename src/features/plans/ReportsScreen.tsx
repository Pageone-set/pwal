import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { View } from 'react-native';

import {
  AmountText,
  Card,
  Divider,
  IconButton,
  ProgressBar,
  SettingRow,
  SkeletonList,
  Text,
  useToast,
} from '@/components';
import { haptic } from '@/features/shared/haptics';
import { useDbQuery } from '@/features/shared/useDbQuery';
import { useSettings } from '@/features/shared/useSettings';
import { formatCycleLabel, getCycleForDate, previousCycle, toJakartaDate } from '@/lib/paydayCycle';
import {
  buildCycleReport,
  exportCyclePdf,
  exportSptRecap,
  exportTransactionsCsv,
} from '@/services/export/export';

import { Intro, PlanScreen } from './kit';

export function ReportsScreen() {
  const db = useSQLiteContext();
  const toast = useToast();
  const { payday, hideAmounts } = useSettings();
  const now = Date.now();
  const current = getCycleForDate(now, payday);
  const [back, setBack] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);

  let cycle = current;
  for (let i = 0; i < back; i++) cycle = previousCycle(cycle, payday);
  const q = useDbQuery(
    (d) => buildCycleReport(d, cycle),
    [cycle.start, cycle.end],
    ['transactions', 'plans'],
  );
  const r = q.data;
  const maxCat = Math.max(1, ...(r?.byCategory.map((c) => c.total) ?? [1]));
  const year = toJakartaDate(now).year;
  // In Jan–Mar people file for last year; otherwise offer the running year too.
  const sptYear = toJakartaDate(now).month <= 3 ? year - 1 : year;

  const run = async (id: string, fn: () => Promise<unknown>) => {
    setBusy(id);
    try {
      await fn();
      haptic.success();
    } catch (e) {
      haptic.warning();
      toast({ message: e instanceof Error ? e.message : 'Ekspor gagal.', tone: 'error' });
    } finally {
      setBusy(null);
    }
  };
  const stamp = (ms: number) => {
    const d = toJakartaDate(ms);
    return `${d.year}-${String(d.month + 1).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`;
  };

  return (
    <PlanScreen title="Laporan">
      <Intro>
        Ringkasan per siklus gaji. Transfer antar akun sendiri dan penyesuaian saldo tidak dihitung.
      </Intro>

      <View className="mb-3 flex-row items-center justify-between">
        <IconButton icon="back" label="Siklus sebelumnya" onPress={() => setBack(back + 1)} />
        <View className="items-center">
          <Text variant="body" className="font-semibold">
            {formatCycleLabel(cycle)}
          </Text>
          <Text variant="caption" className="text-ink-3">
            {back === 0 ? 'Siklus ini' : `${back} siklus lalu`}
          </Text>
        </View>
        <View style={{ transform: [{ scaleX: -1 }], opacity: back === 0 ? 0.3 : 1 }}>
          <IconButton
            icon="back"
            label="Siklus berikutnya"
            onPress={() => setBack(Math.max(0, back - 1))}
          />
        </View>
      </View>

      {!r ? (
        <SkeletonList rows={3} />
      ) : (
        <>
          <View className="flex-row gap-3">
            <Card className="flex-1 p-4">
              <Text variant="caption" className="text-ink-3">
                ↓ Pemasukan
              </Text>
              <AmountText
                value={r.income}
                sign="never"
                variant="heading"
                tone="income"
                hidden={hideAmounts}
              />
            </Card>
            <Card className="flex-1 p-4">
              <Text variant="caption" className="text-ink-3">
                ↑ Pengeluaran
              </Text>
              <AmountText
                value={r.expense}
                sign="never"
                variant="heading"
                tone="expense"
                hidden={hideAmounts}
              />
            </Card>
          </View>
          <Card className="mt-3 flex-row items-center justify-between p-4">
            <Text variant="body" className="font-semibold">
              Selisih
            </Text>
            <AmountText
              value={r.income - r.expense}
              sign="always"
              variant="heading"
              tone={r.income >= r.expense ? 'income' : 'expense'}
              hidden={hideAmounts}
            />
          </Card>

          {r.byCategory.length > 0 ? (
            <Card className="mt-3 p-4">
              <Text variant="overline" className="mb-3 text-ink-3">
                Pengeluaran per kategori
              </Text>
              <View className="gap-3">
                {r.byCategory.slice(0, 8).map((c, i) => (
                  <View key={c.name}>
                    <View className="flex-row justify-between">
                      <Text variant="caption" className="text-ink-2">
                        {c.name}
                      </Text>
                      <AmountText
                        value={c.total}
                        sign="never"
                        variant="caption"
                        hidden={hideAmounts}
                      />
                    </View>
                    <ProgressBar
                      ratio={c.total / maxCat}
                      tone="ink"
                      delay={i * 40}
                      className="mt-1.5"
                    />
                  </View>
                ))}
              </View>
            </Card>
          ) : null}

          {r.topMerchants.length > 0 ? (
            <Card className="mt-3 p-4">
              <Text variant="overline" className="mb-2 text-ink-3">
                Merchant teratas
              </Text>
              {r.topMerchants.slice(0, 5).map((m) => (
                <View key={m.name} className="min-h-[40px] flex-row items-center">
                  <Text variant="body" className="flex-1" numberOfLines={1}>
                    {m.name}
                  </Text>
                  <Text variant="caption" className="mr-3 text-ink-3">
                    {m.count}×
                  </Text>
                  <AmountText value={m.total} sign="never" variant="caption" hidden={hideAmounts} />
                </View>
              ))}
            </Card>
          ) : null}
        </>
      )}

      <Text variant="overline" className="mb-2 mt-6 px-1 text-ink-3">
        Ekspor
      </Text>
      <Card>
        <SettingRow
          icon="receipt"
          title="Ringkasan siklus (PDF)"
          subtitle={busy === 'pdf' ? 'Membuat PDF…' : formatCycleLabel(cycle)}
          onPress={busy ? undefined : () => void run('pdf', () => exportCyclePdf(db, cycle))}
        />
        <Divider inset={68} />
        <SettingRow
          icon="sliders"
          title="Transaksi siklus ini (CSV)"
          subtitle={busy === 'csv' ? 'Menyiapkan…' : 'Untuk Excel / Google Sheets'}
          onPress={
            busy
              ? undefined
              : () =>
                  void run('csv', () =>
                    exportTransactionsCsv(db, {
                      from: cycle.start,
                      to: cycle.end,
                      label: stamp(cycle.start),
                    }),
                  )
          }
        />
        <Divider inset={68} />
        <SettingRow
          icon="archive"
          title="Semua transaksi (CSV)"
          subtitle={busy === 'all' ? 'Menyiapkan…' : 'Seluruh riwayat'}
          onPress={
            busy
              ? undefined
              : () =>
                  void run('all', () => exportTransactionsCsv(db, { label: `semua-${stamp(now)}` }))
          }
        />
        <Divider inset={68} />
        <SettingRow
          icon="briefcase"
          title={`Rekap harta & utang ${sptYear} (PDF)`}
          subtitle={
            busy === 'spt'
              ? 'Menghitung posisi 31 Desember…'
              : 'Bantu isi lampiran harta SPT tahunan'
          }
          onPress={busy ? undefined : () => void run('spt', () => exportSptRecap(db, sptYear))}
        />
      </Card>
      <Text variant="caption" className="mt-2 px-1 text-ink-3">
        File dibuat di HP lalu dibagikan lewat menu Android. Isinya data keuangan pribadi; kirim
        hanya ke tempat yang kamu percaya.
      </Text>
    </PlanScreen>
  );
}
