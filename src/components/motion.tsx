/**
 * Motion primitives (docs/06-brand-guidelines.md §6c). Everything that moves goes through
 * here so durations, easings and "Hapus animasi" (reduced motion) behave the same everywhere.
 */
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { easing, motion } from '@/theme/tokens';

// ─── Reduced motion ────────────────────────────────────────────────────────

let reduced = false;
const listeners = new Set<() => void>();
const setReduced = (v: boolean) => {
  reduced = v;
  listeners.forEach((l) => l());
};
AccessibilityInfo.isReduceMotionEnabled()
  .then(setReduced)
  .catch(() => undefined);
AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);

export const isReducedMotion = () => reduced;

export const useReducedMotion = () =>
  useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, isReducedMotion);

// ─── Helpers ───────────────────────────────────────────────────────────────

const CURVE = {
  standard: Easing.bezier(...easing.standard),
  decelerate: Easing.bezier(...easing.decelerate),
  accelerate: Easing.bezier(...easing.accelerate),
  spring: Easing.bezier(...easing.spring),
};

interface MoveOptions {
  duration?: number;
  curve?: keyof typeof CURVE;
  delay?: number;
  /** false only for layout props (width/height). A value must always use the same driver. */
  native?: boolean;
}

/** Timing from the motion tokens; jumps to the end value with reduced motion. */
export function move(
  v: Animated.Value,
  toValue: number,
  { duration = motion.base, curve = 'standard', delay = 0, native = true }: MoveOptions = {},
): Animated.CompositeAnimation {
  return Animated.timing(v, {
    toValue,
    duration: reduced ? 0 : duration,
    delay: reduced ? 0 : delay,
    easing: CURVE[curve],
    useNativeDriver: native,
  });
}

/** Waits for an animation; no wait with reduced motion. */
export const settle = (ms: number) =>
  new Promise<void>((r) => {
    setTimeout(r, reduced ? 0 : ms);
  });

export function useAnimatedValue(initial: number): Animated.Value {
  return useState(() => new Animated.Value(initial))[0];
}

// ─── Primitives ────────────────────────────────────────────────────────────

/** Fades (and slides `from` dp vertically) in on mount. Remount with `key` to replay. */
export function Appear({
  children,
  from = 0,
  delay = 0,
  duration = motion.slow,
  style,
}: {
  children: ReactNode;
  from?: number;
  delay?: number;
  duration?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const t = useAnimatedValue(0);
  useEffect(() => {
    const a = move(t, 1, { duration, delay, curve: 'decelerate' });
    a.start();
    return () => a.stop();
    // Plays once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t]);
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: t,
          transform: [
            { translateY: t.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

/** Horizontal shake for rejected input, 320 ms. Returns [translateX, trigger]. */
export function useShake(): [Animated.Value, () => void] {
  const x = useAnimatedValue(0);
  const shake = () => {
    if (reduced) return;
    x.setValue(0);
    Animated.sequence([-9, 8, -5, 4, 0].map((v) => move(x, v, { duration: 64 }))).start();
  };
  return [x, shake];
}

/** Ratio 0..1 that grows from 0 on mount and follows changes (400 ms, JS driver: layout). */
export function useGrow(ratio: number, delay = 0): Animated.Value {
  const v = useAnimatedValue(0);
  const first = useRef(true);
  useEffect(() => {
    const a = move(v, ratio, { duration: 400, delay: first.current ? delay : 0, native: false });
    first.current = false;
    a.start();
    return () => a.stop();
  }, [v, ratio, delay]);
  return v;
}

/** Width of a view, for px-based transforms. */
export function useWidth(): [number, (e: LayoutChangeEvent) => void] {
  const [w, setW] = useState(0);
  return [w, (e) => setW(e.nativeEvent.layout.width)];
}
