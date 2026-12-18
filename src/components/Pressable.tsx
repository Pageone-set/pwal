import { cssInterop } from 'nativewind';
import { useRef, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Pressable as RNPressable,
  type GestureResponderEvent,
  type PressableProps as RNPressableProps,
} from 'react-native';

import { motion } from '@/theme/tokens';

const AnimatedPressable = Animated.createAnimatedComponent(RNPressable);
cssInterop(AnimatedPressable, { className: 'style' });

let reduceMotion = false;
AccessibilityInfo.isReduceMotionEnabled().then((v) => {
  reduceMotion = v;
});
AccessibilityInfo.addEventListener('reduceMotionChanged', (v) => {
  reduceMotion = v;
});

export interface PressableProps extends Omit<RNPressableProps, 'children' | 'style'> {
  className?: string;
  children?: ReactNode;
  /** Press-down scale (canvas: 0.97). 1 disables it. */
  pressScale?: number;
}

/** Pressable with the 100 ms press-scale micro-interaction. */
export function Pressable({
  className,
  children,
  pressScale = 0.97,
  onPressIn,
  onPressOut,
  ...rest
}: PressableProps) {
  const scale = useRef(new Animated.Value(1)).current;
  const to = (v: number) =>
    Animated.timing(scale, { toValue: v, duration: motion.fast, useNativeDriver: true }).start();

  return (
    <AnimatedPressable
      className={className}
      style={{ transform: [{ scale }] }}
      onPressIn={(e: GestureResponderEvent) => {
        if (!reduceMotion && pressScale !== 1) to(pressScale);
        onPressIn?.(e);
      }}
      onPressOut={(e: GestureResponderEvent) => {
        to(1);
        onPressOut?.(e);
      }}
      {...rest}
    >
      {children}
    </AnimatedPressable>
  );
}
