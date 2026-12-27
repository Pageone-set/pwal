import { useRef } from 'react';
import { Animated, Pressable as RNPressable, View } from 'react-native';

import { haptic } from '@/features/shared/haptics';

import { useAnimatedValue, useWidth } from './motion';
import { Text } from './Text';

/**
 * Destructive confirm: fills up while held for 1 s, then fires. Letting go cancels. The fill
 * is the countdown itself, so it also runs with reduced motion. Screen readers activate it
 * with a normal double tap (`onAccessibilityTap`).
 */
export function HoldButton({
  label,
  onConfirm,
  disabled,
  className = '',
}: {
  label: string;
  onConfirm: () => void;
  disabled?: boolean;
  className?: string;
}) {
  const [width, onWidth] = useWidth();
  const t = useAnimatedValue(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const run = (toValue: number, duration: number) =>
    Animated.timing(t, { toValue, duration, useNativeDriver: true }).start();
  return (
    <View className={className}>
      <RNPressable
        disabled={disabled}
        onLayout={onWidth}
        onPressIn={() => {
          haptic.tap();
          run(1, 1000);
          timer.current = setTimeout(() => {
            haptic.warning();
            onConfirm();
          }, 1000);
        }}
        onPressOut={() => {
          clearTimeout(timer.current);
          run(0, 180);
        }}
        onAccessibilityTap={onConfirm}
        accessibilityRole="button"
        accessibilityLabel={label}
        className={`min-h-[52px] items-center justify-center overflow-hidden rounded-full border border-danger bg-surface px-6 ${disabled ? 'opacity-40' : ''}`}
      >
        <Animated.View
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: 0,
            width,
            transform: [
              { translateX: t.interpolate({ inputRange: [0, 1], outputRange: [-width, 0] }) },
            ],
          }}
        >
          <View className="flex-1 bg-danger/25" />
        </Animated.View>
        <Text variant="body" className="font-semibold text-[15px] text-danger">
          {label}
        </Text>
      </RNPressable>
    </View>
  );
}
