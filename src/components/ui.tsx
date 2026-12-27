import { useEffect, useRef, type ReactNode } from 'react';
import { ActivityIndicator, Animated, View } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { haptic } from '@/features/shared/haptics';
import { useTheme } from '@/theme/ThemeProvider';
import type { ColorToken } from '@/theme/tokens';

import { Icon, type IconName } from './Icon';
import { isReducedMotion, move, useAnimatedValue, useWidth } from './motion';
import { Pressable } from './Pressable';
import { Text } from './Text';

// ─── Layout ────────────────────────────────────────────────────────────────

export function Screen({ children, edges = ['top'] }: { children: ReactNode; edges?: Edge[] }) {
  return (
    <SafeAreaView edges={edges} className="flex-1 bg-canvas">
      {children}
    </SafeAreaView>
  );
}

/** White card: 1px Stone border, radius 20 (canvas). */
export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <View className={`rounded-[20px] border border-line bg-surface ${className}`}>{children}</View>
  );
}

export function SectionHeader({
  title,
  action,
  onAction,
}: {
  title: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <View className="mb-3 mt-6 flex-row items-center justify-between">
      <Text variant="heading" className="font-bold text-[17px]" accessibilityRole="header">
        {title}
      </Text>
      {action && onAction ? (
        <Pressable
          onPress={onAction}
          hitSlop={12}
          accessibilityRole="button"
          className="min-h-touch justify-center"
        >
          <Text variant="caption" className="font-semibold text-link">
            {action}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

// ─── Buttons ───────────────────────────────────────────────────────────────

type ButtonVariant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger';

const BTN: Record<ButtonVariant, { box: string; text: string; icon: ColorToken }> = {
  primary: { box: 'bg-primary', text: 'text-on-primary', icon: 'on-primary' },
  // Coral fill always takes a black label (6.7:1); white fails (3.2:1).
  accent: { box: 'bg-accent', text: 'text-hero', icon: 'hero' },
  secondary: { box: 'bg-surface border border-line', text: 'text-ink', icon: 'ink' },
  ghost: { box: 'bg-transparent', text: 'text-link', icon: 'link' },
  danger: { box: 'bg-surface border border-line', text: 'text-danger', icon: 'danger' },
};

interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  /** md: 52dp, main actions. sm: 44dp, several buttons in a row (cards, sheets). */
  size?: 'md' | 'sm';
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  /** Success state: the button turns emerald with a check and this label. */
  done?: string | null;
  className?: string;
}

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  disabled,
  loading,
  done,
  className = '',
}: ButtonProps) {
  const s = BTN[variant];
  const { colors } = useTheme();
  const ok = useAnimatedValue(0);
  useEffect(() => {
    move(ok, done ? 1 : 0).start();
  }, [done, ok]);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading || !!done}
      accessibilityRole="button"
      accessibilityLabel={done ?? label}
      accessibilityState={{ disabled: !!(disabled || loading), busy: !!loading }}
      className={`flex-row items-center justify-center rounded-full ${
        size === 'sm'
          ? `min-h-[44px] gap-1.5 ${variant === 'ghost' ? 'px-2' : 'px-4'}`
          : `min-h-[52px] gap-2 ${variant === 'ghost' ? 'px-3' : 'px-6'}`
      } ${s.box} ${disabled ? 'opacity-40' : ''} ${className}`}
    >
      {done !== undefined ? (
        <Animated.View
          pointerEvents="none"
          style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, opacity: ok }}
        >
          <View className="flex-1 rounded-full bg-income" />
        </Animated.View>
      ) : null}
      {done ? (
        <>
          <Icon name="check" size={20} color="on-primary" strokeWidth={2.6} />
          <Text
            variant="body"
            numberOfLines={1}
            className="font-semibold text-[15px] text-on-primary"
          >
            {done}
          </Text>
        </>
      ) : loading ? (
        <ActivityIndicator color={colors[s.icon]} />
      ) : (
        <>
          {icon ? <Icon name={icon} size={size === 'sm' ? 18 : 20} color={s.icon} /> : null}
          <Text
            variant="body"
            numberOfLines={1}
            className={`shrink font-semibold ${size === 'sm' ? 'text-[14px]' : 'text-[15px]'} ${s.text}`}
          >
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
}

/** 48dp circle icon button. */
export function IconButton({
  icon,
  label,
  onPress,
  tone = 'surface',
  badge,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  tone?: 'surface' | 'hero' | 'plain';
  badge?: number;
}) {
  const box =
    tone === 'surface' ? 'bg-surface border border-line' : tone === 'hero' ? 'bg-on-hero/10' : '';
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={badge ? `${label}, ${badge} baru` : label}
      className={`h-12 w-12 items-center justify-center rounded-full ${box}`}
    >
      <Icon name={icon} size={22} color={tone === 'hero' ? 'on-hero' : 'ink'} />
      {badge ? <Badge count={badge} className="absolute -right-0.5 -top-0.5" /> : null}
    </Pressable>
  );
}

/** Count badge that pops (1 → 1.35 → 1, 260 ms) when the number changes. */
export function Badge({ count, className = '' }: { count: number; className?: string }) {
  const scale = useAnimatedValue(1);
  const prev = useRef(count);
  useEffect(() => {
    if (prev.current === count) return;
    prev.current = count;
    if (isReducedMotion()) return;
    Animated.sequence([
      move(scale, 1.35, { duration: 100 }),
      move(scale, 1, { duration: 160, curve: 'spring' }),
    ]).start();
  }, [count, scale]);
  if (count <= 0) return null;
  return (
    <Animated.View
      style={{ transform: [{ scale }] }}
      className={`min-w-[18px] items-center justify-center rounded-full bg-accent px-1 ${className}`}
    >
      <Text
        variant="overline"
        className="text-[11px] text-hero"
        style={{ fontVariant: ['tabular-nums'] }}
      >
        {count > 99 ? '99+' : count}
      </Text>
    </Animated.View>
  );
}

// ─── Selection ─────────────────────────────────────────────────────────────

export function Chip({
  label,
  selected,
  onPress,
  icon,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  icon?: IconName;
}) {
  return (
    <Pressable
      onPress={() => {
        haptic.select();
        onPress();
      }}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      className={`min-h-[40px] flex-row items-center gap-1.5 rounded-full px-4 ${
        selected ? 'bg-primary' : 'border border-line bg-surface'
      }`}
      hitSlop={4}
    >
      {icon ? <Icon name={icon} size={16} color={selected ? 'on-primary' : 'ink-2'} /> : null}
      <Text
        variant="caption"
        className={`font-semibold text-[13px] ${selected ? 'text-on-primary' : 'text-ink-2'}`}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  /** Text class for the selected label (semantic color). */
  tone?: string;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (v: T) => void;
}) {
  const [width, onWidth] = useWidth();
  const item = width > 8 ? (width - 8) / options.length : 0; // p-1 on both sides
  const index = Math.max(
    0,
    options.findIndex((o) => o.value === value),
  );
  const x = useAnimatedValue(0);
  const placed = useRef(false);
  useEffect(() => {
    if (!item) return;
    // First layout: put it in place, slide only on later changes.
    if (placed.current) move(x, index * item).start();
    else x.setValue(index * item);
    placed.current = true;
  }, [index, item, x]);
  return (
    <View
      onLayout={onWidth}
      className="flex-row rounded-full bg-subtle p-1"
      accessibilityRole="tablist"
    >
      {item ? (
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 4,
            bottom: 4,
            left: 4,
            width: item,
            transform: [{ translateX: x }],
          }}
        >
          <View className="flex-1 rounded-full bg-surface" />
        </Animated.View>
      ) : null}
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            pressScale={1}
            onPress={() => {
              if (!active) haptic.select();
              onChange(o.value);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            className={`min-h-[40px] flex-1 items-center justify-center rounded-full ${active && !item ? 'bg-surface' : ''}`}
          >
            <Text
              variant="caption"
              className={`font-semibold text-[13px] ${active ? (o.tone ?? 'text-ink') : 'text-ink-2'}`}
            >
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Switch: the knob overshoots slightly (240 ms spring) while the track color crossfades. */
export function Switch({
  value,
  onChange,
  label,
}: {
  value: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <Pressable
      onPress={() => {
        haptic.select();
        onChange(!value);
      }}
      pressScale={1}
      pressDim={1}
      hitSlop={8}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={label}
    >
      <SwitchTrack value={value} />
    </Pressable>
  );
}

function SwitchTrack({ value }: { value: boolean }) {
  const knob = useAnimatedValue(value ? 1 : 0);
  const track = useAnimatedValue(value ? 1 : 0);
  useEffect(() => {
    move(knob, value ? 1 : 0, { duration: 240, curve: 'spring' }).start();
    move(track, value ? 1 : 0).start();
  }, [value, knob, track]);
  return (
    <View className="h-8 w-[52px] overflow-hidden rounded-full bg-ink-3">
      <Animated.View
        style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, opacity: track }}
      >
        <View className="flex-1 bg-primary" />
      </Animated.View>
      <Animated.View
        style={{
          position: 'absolute',
          top: 4,
          left: 4,
          transform: [
            { translateX: knob.interpolate({ inputRange: [0, 1], outputRange: [0, 20] }) },
          ],
        }}
      >
        <View className="h-6 w-6 rounded-full bg-surface" />
      </Animated.View>
    </View>
  );
}

// ─── Rows & states ─────────────────────────────────────────────────────────

const TILE: Record<string, string> = {
  income: 'bg-income-bg',
  expense: 'bg-subtle',
  transfer: 'bg-transfer-bg',
  pending: 'bg-pending-bg',
  neutral: 'bg-subtle',
};

export function IconTile({
  icon,
  tone = 'neutral',
  size = 44,
}: {
  icon: IconName;
  tone?: 'income' | 'expense' | 'transfer' | 'pending' | 'neutral';
  size?: number;
}) {
  const color: ColorToken =
    tone === 'income'
      ? 'income'
      : tone === 'transfer'
        ? 'transfer'
        : tone === 'pending'
          ? 'pending'
          : 'ink';
  return (
    <View
      style={{ width: size, height: size }}
      className={`items-center justify-center rounded-[14px] ${TILE[tone]}`}
    >
      <Icon name={icon} size={20} color={color} />
    </View>
  );
}

export function SettingRow({
  icon,
  title,
  subtitle,
  right,
  onPress,
  toggle,
}: {
  icon: IconName;
  title: string;
  subtitle?: string;
  right?: ReactNode;
  onPress?: () => void;
  /** Switch row: tapping anywhere on the row flips it. */
  toggle?: { value: boolean; onChange: (v: boolean) => void };
}) {
  const body = (
    <View className="min-h-[64px] flex-row items-center gap-3 px-4 py-3">
      <IconTile icon={icon} size={40} />
      <View className="flex-1">
        <Text variant="body" className="font-semibold">
          {title}
        </Text>
        {subtitle ? (
          <Text variant="caption" className="text-ink-3">
            {subtitle}
          </Text>
        ) : null}
      </View>
      {toggle ? <SwitchTrack value={toggle.value} /> : null}
      {right ?? (onPress ? <Icon name="chevron" size={18} color="ink-3" /> : null)}
    </View>
  );
  if (toggle)
    return (
      <Pressable
        onPress={() => {
          haptic.select();
          toggle.onChange(!toggle.value);
        }}
        pressScale={1}
        accessibilityRole="switch"
        accessibilityState={{ checked: toggle.value }}
        accessibilityLabel={title}
        accessibilityHint={subtitle}
      >
        {body}
      </Pressable>
    );
  return onPress ? (
    <Pressable onPress={onPress} pressScale={0.98} accessibilityRole="button">
      {body}
    </Pressable>
  ) : (
    body
  );
}

export function Divider({ inset = 0 }: { inset?: number }) {
  return <View style={{ marginLeft: inset }} className="h-px bg-line" />;
}

export function EmptyState({
  icon,
  title,
  body,
  action,
  onAction,
}: {
  icon: IconName;
  title: string;
  body: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <View className="items-center px-8 py-10">
      <View className="mb-4 h-16 w-16 items-center justify-center rounded-full bg-subtle">
        <Icon name={icon} size={28} color="ink-2" />
      </View>
      <Text variant="heading" className="text-center">
        {title}
      </Text>
      <Text variant="body" className="mt-1 text-center text-ink-2">
        {body}
      </Text>
      {action && onAction ? (
        <Button label={action} onPress={onAction} variant="secondary" className="mt-6" />
      ) : null}
    </View>
  );
}

export function ErrorState({ onRetry }: { onRetry: () => void }) {
  return (
    <EmptyState
      icon="alert"
      title="Data belum bisa dimuat"
      body="Coba lagi sebentar. Datamu tetap aman di HP."
      action="Coba lagi"
      onAction={onRetry}
    />
  );
}

/** Pulsing placeholder block for loading states. */
export function Skeleton({ className = '' }: { className?: string }) {
  const o = useAnimatedValue(0.5);
  useEffect(() => {
    if (isReducedMotion()) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(o, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(o, { toValue: 0.5, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [o]);
  return <Animated.View style={{ opacity: o }} className={`rounded-md bg-subtle ${className}`} />;
}

export function SkeletonList({ rows = 4 }: { rows?: number }) {
  return (
    <View className="gap-4 py-2" accessibilityLabel="Memuat">
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} className="flex-row items-center gap-3">
          <Skeleton className="h-11 w-11 rounded-[14px]" />
          <View className="flex-1 gap-2">
            <Skeleton className="h-3.5 w-2/5" />
            <Skeleton className="h-3 w-1/4" />
          </View>
          <Skeleton className="h-3.5 w-20" />
        </View>
      ))}
    </View>
  );
}
