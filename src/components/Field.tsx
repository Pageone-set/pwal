import type { ReactNode } from 'react';
import { TextInput, View, type TextInputProps } from 'react-native';

import { formatDigits, parseRupiahInput } from '@/lib/money';
import { useTheme } from '@/theme/ThemeProvider';

import { Text } from './Text';

const INPUT =
  'min-h-[52px] rounded-2xl border border-line bg-surface px-4 font-medium text-body text-ink';

export function FieldLabel({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <Text variant="overline" className={`mb-2 mt-5 text-ink-3 ${className}`}>
      {children}
    </Text>
  );
}

export function TextField(props: TextInputProps & { className?: string }) {
  const { colors } = useTheme();
  const { className = '', ...rest } = props;
  return (
    <TextInput
      placeholderTextColor={colors['ink-3']}
      className={`${INPUT} ${className}`}
      {...rest}
    />
  );
}

/** Rupiah input (integer, grouped with dots). `value` 0 shows empty. */
export function MoneyField({
  value,
  onChange,
  placeholder = '0',
  label,
}: {
  value: number;
  onChange: (v: number) => void;
  placeholder?: string;
  label: string;
}) {
  const { colors } = useTheme();
  return (
    <View className="flex-row items-center rounded-2xl border border-line bg-surface px-4">
      <Text variant="body" className="mr-1 font-semibold text-ink-3">
        Rp
      </Text>
      <TextInput
        value={value ? formatDigits(value) : ''}
        onChangeText={(t) => onChange(Math.max(0, parseRupiahInput(t) ?? 0))}
        keyboardType="number-pad"
        placeholder={placeholder}
        placeholderTextColor={colors['ink-3']}
        accessibilityLabel={label}
        className="min-h-[52px] flex-1 font-semibold text-body text-ink"
        style={{ fontVariant: ['tabular-nums'] }}
      />
    </View>
  );
}

/** Thin progress bar; tone by level. Width is a ratio 0..1 (clamped). */
export function ProgressBar({
  ratio,
  tone = 'income',
  className = '',
}: {
  ratio: number;
  tone?: 'income' | 'expense' | 'transfer' | 'pending' | 'ink';
  className?: string;
}) {
  const fill = {
    income: 'bg-income',
    expense: 'bg-expense',
    transfer: 'bg-transfer',
    pending: 'bg-pending',
    ink: 'bg-ink',
  }[tone];
  const pct = Math.round(Math.min(1, Math.max(0, ratio)) * 100);
  return (
    <View
      className={`h-2 overflow-hidden rounded-full bg-subtle ${className}`}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: pct }}
    >
      <View className={`h-2 rounded-full ${fill}`} style={{ width: `${pct}%` }} />
    </View>
  );
}
