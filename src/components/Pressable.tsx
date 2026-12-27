import { cssInterop } from 'nativewind';
import type { ReactNode } from 'react';
import {
  Animated,
  Pressable as RNPressable,
  type GestureResponderEvent,
  type PressableProps as RNPressableProps,
} from 'react-native';

import { motion } from '@/theme/tokens';

import { isReducedMotion, move, useAnimatedValue } from './motion';

const AnimatedPressable = Animated.createAnimatedComponent(RNPressable);
cssInterop(AnimatedPressable, { className: 'style' });

export interface PressableProps extends Omit<RNPressableProps, 'children' | 'style'> {
  className?: string;
  children?: ReactNode;
  /** Press-down scale (canvas: 0.96). 1 = only the dim. */
  pressScale?: number;
  /** Opacity while pressed. Scale alone is too subtle to notice on a quick tap. */
  pressDim?: number;
}

/**
 * Pressable with instant feedback: shrinks and dims within 100 ms, eases back on release.
 * Reduced motion keeps only the dim.
 */
export function Pressable({
  className,
  children,
  pressScale = 0.96,
  pressDim = 0.8,
  onPressIn,
  onPressOut,
  ...rest
}: PressableProps) {
  const p = useAnimatedValue(0);
  const scale = p.interpolate({
    inputRange: [0, 1],
    outputRange: [1, isReducedMotion() ? 1 : pressScale],
  });
  const dim = p.interpolate({ inputRange: [0, 1], outputRange: [1, pressDim] });

  return (
    <AnimatedPressable
      className={className}
      // Disabled controls set their own opacity through className.
      style={{ transform: [{ scale }], ...(rest.disabled ? null : { opacity: dim }) }}
      onPressIn={(e: GestureResponderEvent) => {
        move(p, 1, { duration: 60 }).start();
        onPressIn?.(e);
      }}
      onPressOut={(e: GestureResponderEvent) => {
        move(p, 0, { duration: motion.base }).start();
        onPressOut?.(e);
      }}
      {...rest}
    >
      {children}
    </AnimatedPressable>
  );
}
