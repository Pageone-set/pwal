import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { ScrollView, View } from 'react-native';

import { Chip, IconButton, Screen, Text } from '@/components';
import { formatDate } from '@/lib/dates';

/** Stack screen frame: back button, title, optional action, scrolling body. */
export function PlanScreen({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  const router = useRouter();
  return (
    <Screen edges={['top']}>
      <View className="flex-row items-center justify-between px-gutter pb-2 pt-2">
        <IconButton icon="back" label="Kembali" onPress={() => router.back()} />
        <Text variant="heading" className="font-bold text-[17px]" accessibilityRole="header">
          {title}
        </Text>
        <View className="min-w-12 items-end">{action}</View>
      </View>
      <ScrollView
        contentContainerClassName="px-gutter pb-stack-end"
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
    </Screen>
  );
}

export function Intro({ children }: { children: ReactNode }) {
  return (
    <Text variant="caption" className="mb-4 mt-1 text-ink-3">
      {children}
    </Text>
  );
}

const MONTH = 30.436875 * 86_400_000;

/** Quick relative-date chips ("Tidak ada", "3 bln", …) for deadlines and due dates. */
export function MonthsAheadChips({
  value,
  onChange,
  options = [3, 6, 12, 24],
  allowNone = true,
}: {
  value: number | null;
  onChange: (v: number | null) => void;
  options?: number[];
  allowNone?: boolean;
}) {
  const now = Date.now();
  const months = value === null ? null : Math.round((value - now) / MONTH);
  return (
    <View>
      <View className="flex-row flex-wrap gap-2">
        {allowNone ? (
          <Chip label="Tidak ada" selected={value === null} onPress={() => onChange(null)} />
        ) : null}
        {options.map((m) => (
          <Chip
            key={m}
            label={m % 12 === 0 ? `${m / 12} thn` : `${m} bln`}
            selected={months === m}
            onPress={() => onChange(now + m * MONTH)}
          />
        ))}
      </View>
      {value !== null ? (
        <Text variant="caption" className="mt-2 text-ink-3">
          Sampai {formatDate(value)}
        </Text>
      ) : null}
    </View>
  );
}

export function Stepper({
  value,
  onChange,
  min,
  max,
  label,
  format = String,
}: {
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  label: string;
  format?: (v: number) => string;
}) {
  return (
    <View className="flex-row items-center justify-between rounded-2xl border border-line bg-surface px-2">
      <IconButton
        icon="minus"
        label={`Kurangi ${label}`}
        tone="plain"
        onPress={() => onChange(Math.max(min, value - 1))}
      />
      <Text variant="body" className="font-semibold" style={{ fontVariant: ['tabular-nums'] }}>
        {format(value)}
      </Text>
      <IconButton
        icon="plus"
        label={`Tambah ${label}`}
        tone="plain"
        onPress={() => onChange(Math.min(max, value + 1))}
      />
    </View>
  );
}

/** Literal class names so Tailwind generates them (no `text-${tone}`). */
export const TONE_TEXT = {
  income: 'text-income',
  expense: 'text-expense',
  transfer: 'text-transfer',
  pending: 'text-pending',
  muted: 'text-ink-3',
} as const;
