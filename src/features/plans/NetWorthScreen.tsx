import { useRouter } from 'expo-router';
import { Animated, View } from 'react-native';

import { AmountText, Card, Divider, SettingRow, SkeletonList, Text, useGrow } from '@/components';
import { useSettings } from '@/features/shared/useSettings';
import { MONTHS_SHORT } from '@/lib/dates';
import { formatRupiah } from '@/lib/money';
import { toJakartaDate } from '@/lib/paydayCycle';

import { useNetWorth, useNetWorthHistory } from './data';
import { Intro, PlanScreen } from './kit';

/** Bar per payday cycle (snapshot kept current by PlanScheduler). Negative bars hang down. */
function NetWorthChart({
  points,
  hidden,
}: {
  points: { cycle_start: number; net: number }[];
  hidden: boolean;
}) {
  if (points.length < 2)
    return (
      <Text variant="caption" className="text-ink-3">
        Grafik muncul setelah 2 siklus gaji tercatat.
      </Text>
    );
  const max = Math.max(1, ...points.map((p) => Math.abs(p.net)));
  const hasNeg = points.some((p) => p.net < 0);
  const H = 120;
  return (
    <View accessibilityLabel={`Grafik kekayaan bersih ${points.length} siklus terakhir`}>
      <View className="flex-row items-end gap-1.5" style={{ height: hasNeg ? H * 2 : H }}>
        {points.map((p, i) => {
          const h = Math.max(3, Math.round((Math.abs(p.net) / max) * H));
          const last = i === points.length - 1;
          return (
            <View
              key={p.cycle_start}
              className="flex-1"
              style={{ height: hasNeg ? H * 2 : H, justifyContent: hasNeg ? 'center' : 'flex-end' }}
            >
              <Bar
                height={h}
                delay={i * 40}
                shift={hasNeg ? (p.net < 0 ? 0.5 : -0.5) : 0}
                label={`${MONTHS_SHORT[toJakartaDate(p.cycle_start).month]}: ${hidden ? 'disembunyikan' : formatRupiah(p.net)}`}
                className={p.net < 0 ? 'bg-expense' : last ? 'bg-accent' : 'bg-ink'}
                opacity={last ? 1 : 0.75}
              />
            </View>
          );
        })}
      </View>
      <View className="mt-2 flex-row gap-1.5">
        {points.map((p) => (
          <Text
            key={p.cycle_start}
            variant="caption"
            className="flex-1 text-center text-[10px] text-ink-3"
          >
            {MONTHS_SHORT[toJakartaDate(p.cycle_start).month]}
          </Text>
        ))}
      </View>
    </View>
  );
}

/** Grows from the baseline, one after another. `shift` moves it above/below a middle axis. */
function Bar({
  height,
  delay,
  shift,
  label,
  className,
  opacity,
}: {
  height: number;
  delay: number;
  shift: number;
  label: string;
  className: string;
  opacity: number;
}) {
  const h = useGrow(height, delay);
  return (
    <Animated.View
      accessible
      accessibilityLabel={label}
      style={{ height: h, opacity, transform: [{ translateY: Animated.multiply(h, shift) }] }}
    >
      <View className={`flex-1 rounded-md ${className}`} />
    </Animated.View>
  );
}

export function NetWorthScreen() {
  const router = useRouter();
  const { hideAmounts } = useSettings();
  const nw = useNetWorth().data;
  const history = useNetWorthHistory().data ?? [];
  const prev = history.length >= 2 ? history[history.length - 2] : undefined;
  const delta = nw && prev ? nw.net - prev.net : null;

  return (
    <PlanScreen title="Kekayaan bersih">
      <Intro>Semua saldo akun + investasi + piutang, dikurangi utang dan paylater.</Intro>
      {!nw ? (
        <SkeletonList rows={3} />
      ) : (
        <>
          <Card className="bg-hero p-5">
            <Text variant="overline" className="text-on-hero opacity-70">
              Kekayaan bersih
            </Text>
            <AmountText
              value={nw.net}
              sign="auto"
              variant="display"
              className="text-on-hero"
              hidden={hideAmounts}
            />
            {delta !== null ? (
              <Text variant="caption" className="mt-1 text-on-hero opacity-80">
                {delta >= 0 ? '▲ ' : '▼ '}
                {hideAmounts ? '••••' : formatRupiah(Math.abs(delta))} dibanding siklus lalu
              </Text>
            ) : null}
          </Card>

          <Card className="mt-3 p-4">
            <NetWorthChart points={history} hidden={hideAmounts} />
          </Card>

          <Card className="mt-3">
            {[
              {
                label: 'Kas & rekening',
                value: nw.cash,
                icon: 'wallet' as const,
                to: '/(tabs)/akun' as const,
              },
              {
                label: 'Investasi',
                value: nw.investments,
                icon: 'trend' as const,
                to: '/investasi' as const,
              },
              {
                label: 'Piutang',
                value: nw.receivables,
                icon: 'down' as const,
                to: '/utang' as const,
              },
              {
                label: 'Utang & paylater',
                value: -nw.liabilities,
                icon: 'up' as const,
                to: '/utang' as const,
              },
            ].map((r, i) => (
              <View key={r.label}>
                {i > 0 ? <Divider inset={68} /> : null}
                <SettingRow
                  icon={r.icon}
                  title={r.label}
                  right={
                    <AmountText
                      value={r.value}
                      sign={r.value < 0 ? 'auto' : 'never'}
                      tone={r.value < 0 ? 'expense' : 'neutral'}
                      hidden={hideAmounts}
                    />
                  }
                  onPress={() => router.push(r.to)}
                />
              </View>
            ))}
          </Card>
        </>
      )}
    </PlanScreen>
  );
}
