import { useEffect, useRef, useState } from 'react';
import { Animated } from 'react-native';

import { formatRupiah, spokenRupiah, type FormatOptions } from '@/lib/money';
import { motion, type TypeVariant } from '@/theme/tokens';

import { isReducedMotion, move, useAnimatedValue } from './motion';
import { TEXT_VARIANT } from './Text';

export type AmountTone =
  'income' | 'expense' | 'transfer' | 'pending' | 'neutral' | 'on-hero' | 'muted';

const TONE: Record<AmountTone, string> = {
  income: 'text-income',
  expense: 'text-expense',
  transfer: 'text-transfer',
  pending: 'text-pending',
  neutral: 'text-ink',
  'on-hero': 'text-on-hero',
  muted: 'text-ink-2',
};

interface AmountTextProps extends FormatOptions {
  value: number;
  variant?: TypeVariant;
  tone?: AmountTone;
  /** Replaces the digits with dots ("sembunyikan nominal"). */
  hidden?: boolean;
  /** Count up from the previous value (hero balance). Skipped with reduced motion. */
  animate?: boolean;
  /** With `animate`: false holds the old number until the screen is visible again. */
  active?: boolean;
  /** Fades the amount in again when this changes (e.g. the transaction type). */
  fadeKey?: string;
  className?: string;
}

const MASK = 'Rp ••••••';

/** Every rupiah amount goes through here: tabular figures, U+2212 minus, semantic color. */
export function AmountText({
  value,
  variant = 'amount',
  tone = 'neutral',
  hidden = false,
  animate = false,
  active = true,
  fadeKey = '',
  className = '',
  ...fmt
}: AmountTextProps) {
  const shown = useCountUp(value, animate && !hidden, active);
  const opacity = useFadeOn(`${hidden}|${fadeKey}`);
  return (
    <Animated.Text
      className={`${TEXT_VARIANT[variant]} ${TONE[tone]} ${className}`}
      style={{ fontVariant: ['tabular-nums'], opacity }}
      maxFontSizeMultiplier={1.6}
      numberOfLines={1}
      adjustsFontSizeToFit
      accessibilityLabel={hidden ? 'Nominal disembunyikan' : spokenRupiah(value)}
    >
      {hidden ? MASK : formatRupiah(shown, fmt)}
    </Animated.Text>
  );
}

/**
 * Swaps content at once (hiding must never leave the digits readable for a moment), then
 * fades the new content in over 160 ms.
 */
function useFadeOn(key: string): Animated.Value {
  const opacity = useAnimatedValue(1);
  const prev = useRef(key);
  useEffect(() => {
    if (prev.current === key) return;
    prev.current = key;
    if (isReducedMotion()) return;
    opacity.setValue(0.1);
    move(opacity, 1, { duration: 160 }).start();
  }, [key, opacity]);
  return opacity;
}

/** 600 ms ease-out count from the last shown value (motion token `emphasis`). */
function useCountUp(target: number, enabled: boolean, active: boolean): number {
  const [shown, setShown] = useState(target);
  const current = useRef(target);

  useEffect(() => {
    if (!active) return;
    const set = (v: number) => {
      current.current = v;
      setShown(v);
    };
    const start = current.current;
    if (!enabled || start === target || isReducedMotion()) {
      set(target);
      return;
    }
    let raf = 0;
    const t0 = Date.now();
    const tick = () => {
      const p = Math.min(1, (Date.now() - t0) / motion.emphasis);
      set(p < 1 ? Math.round(start + (target - start) * (1 - (1 - p) ** 3)) : target);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, enabled, active]);

  return enabled ? shown : target;
}
