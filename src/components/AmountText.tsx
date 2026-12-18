import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import { formatRupiah, spokenRupiah, type FormatOptions } from '@/lib/money';
import type { TypeVariant } from '@/theme/tokens';

import { Text } from './Text';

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
  className = '',
  ...fmt
}: AmountTextProps) {
  const shown = useCountUp(value, animate && !hidden);
  return (
    <Text
      variant={variant}
      className={`${TONE[tone]} ${className}`}
      style={{ fontVariant: ['tabular-nums'] }}
      numberOfLines={1}
      adjustsFontSizeToFit
      accessibilityLabel={hidden ? 'Nominal disembunyikan' : spokenRupiah(value)}
    >
      {hidden ? MASK : formatRupiah(shown, fmt)}
    </Text>
  );
}

/** 600 ms ease-out count from the last value (motion token `emphasis`). */
function useCountUp(target: number, enabled: boolean): number {
  const [shown, setShown] = useState(target);
  const from = useRef(target);

  useEffect(() => {
    if (!enabled || from.current === target) {
      from.current = target;
      setShown(target);
      return;
    }
    let raf = 0;
    let cancelled = false;
    const start = from.current;
    AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (cancelled) return;
      if (reduced) {
        setShown(target);
        return;
      }
      const t0 = Date.now();
      const tick = () => {
        const p = Math.min(1, (Date.now() - t0) / 600);
        const eased = 1 - (1 - p) ** 3;
        setShown(Math.round(start + (target - start) * eased));
        if (p < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    });
    from.current = target;
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, [target, enabled]);

  return shown;
}
