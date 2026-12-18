import { useRef } from 'react';
import { Animated, View } from 'react-native';

import { haptic } from '@/features/shared/haptics';
import { MAX_AMOUNT } from '@/lib/money';

import { Icon } from './Icon';
import { Pressable } from './Pressable';
import { Text } from './Text';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '000', '0', 'del'] as const;

/**
 * Numeric keypad for whole rupiah. Light haptic per key; a 10th digit is rejected with a
 * warning haptic and a shake (`useShake`) instead of silently doing nothing.
 */
export function Keypad({
  value,
  onChange,
  onReject,
}: {
  value: number;
  onChange: (v: number) => void;
  onReject?: () => void;
}) {
  const press = (k: (typeof KEYS)[number]) => {
    if (k === 'del') {
      haptic.tap();
      onChange(Math.floor(value / 10));
      return;
    }
    const next = Number(`${value === 0 ? '' : value}${k}`) || 0;
    if (next > MAX_AMOUNT) {
      haptic.warning();
      onReject?.();
      return;
    }
    haptic.tap();
    onChange(next);
  };

  return (
    <View className="flex-row flex-wrap">
      {KEYS.map((k) => (
        <View key={k} className="w-1/3 p-1">
          <Pressable
            onPress={() => press(k)}
            onLongPress={k === 'del' ? () => onChange(0) : undefined}
            accessibilityRole="button"
            accessibilityLabel={k === 'del' ? 'Hapus angka, tahan untuk hapus semua' : k}
            className="h-14 items-center justify-center rounded-2xl bg-surface"
          >
            {k === 'del' ? (
              <Icon name="backspace" size={24} />
            ) : (
              <Text
                variant="title"
                className="font-semibold"
                style={{ fontVariant: ['tabular-nums'] }}
              >
                {k}
              </Text>
            )}
          </Pressable>
        </View>
      ))}
    </View>
  );
}

/** Horizontal shake (rejected input). Returns [animated style value, trigger]. */
export function useShake(): [Animated.Value, () => void] {
  const x = useRef(new Animated.Value(0)).current;
  const shake = () => {
    x.setValue(0);
    Animated.sequence(
      [8, -8, 6, -6, 0].map((v) =>
        Animated.timing(x, { toValue: v, duration: 50, useNativeDriver: true }),
      ),
    ).start();
  };
  return [x, shake];
}
