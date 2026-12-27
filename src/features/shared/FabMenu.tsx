import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Animated, BackHandler, Pressable as RNPressable, View } from 'react-native';

import { Icon, move, Pressable, Text, useAnimatedValue, type IconName } from '@/components';
import { elevation } from '@/theme/tokens';

import { haptic } from './haptics';

const ACTIONS: { label: string; icon: IconName; go: 'manual' | 'scan' | 'transfer' }[] = [
  { label: 'Manual', icon: 'edit', go: 'manual' },
  { label: 'Scan struk', icon: 'scan', go: 'scan' },
  { label: 'Transfer', icon: 'transfer', go: 'transfer' },
];

/**
 * Coral FAB over the tab bar. Tap: plus turns into × and three actions pop up (40 ms apart).
 * Long press: straight to the receipt scanner. Lives above the tabs, not inside the bar:
 * Android ignores touches outside a parent's bounds, and half the FAB sticks out of the bar.
 */
export function FabMenu({ bottom }: { bottom: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const rotate = useAnimatedValue(0);
  const scrim = useAnimatedValue(0);

  useEffect(() => {
    move(rotate, open ? 1 : 0, { duration: 200 }).start();
    move(scrim, open ? 1 : 0, { duration: 200 }).start();
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setOpen(false);
      return true;
    });
    return () => sub.remove();
  }, [open, rotate, scrim]);

  const go = (to: (typeof ACTIONS)[number]['go']) => {
    setOpen(false);
    if (to === 'scan') router.push('/scan');
    else if (to === 'transfer') router.push({ pathname: '/tambah', params: { type: 'TRANSFER' } });
    else router.push('/tambah');
  };

  return (
    <View pointerEvents="box-none" className="absolute inset-0">
      <Animated.View
        pointerEvents={open ? 'auto' : 'none'}
        style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, opacity: scrim }}
      >
        <RNPressable
          className="flex-1 bg-hero/50"
          onPress={() => setOpen(false)}
          accessible={open}
          accessibilityRole="button"
          accessibilityLabel="Tutup menu tambah"
        />
      </Animated.View>

      <View
        pointerEvents={open ? 'box-none' : 'none'}
        importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
        className="absolute left-0 right-0 flex-row justify-center gap-2 px-gutter"
        style={{ bottom: bottom + 76 }}
      >
        {ACTIONS.map((a, i) => (
          <FabAction key={a.go} {...a} index={i} open={open} onPress={() => go(a.go)} />
        ))}
      </View>

      <View
        pointerEvents="box-none"
        className="absolute left-0 right-0 items-center"
        style={{ bottom }}
      >
        <View className="rounded-full bg-accent" style={elevation.fab}>
          <Pressable
            onPress={() => {
              haptic.tap();
              setOpen(!open);
            }}
            onLongPress={() => {
              haptic.success();
              go('scan');
            }}
            pressDim={1}
            pressScale={0.92}
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            accessibilityLabel={open ? 'Tutup menu tambah' : 'Tambah transaksi'}
            accessibilityHint="Tahan untuk langsung scan struk"
            className="h-[60px] w-[60px] items-center justify-center rounded-full"
          >
            <Animated.View
              style={{
                transform: [
                  {
                    rotate: rotate.interpolate({
                      inputRange: [0, 1],
                      outputRange: ['0deg', '45deg'],
                    }),
                  },
                ],
              }}
            >
              <Icon name="plus" size={28} color="hero" strokeWidth={2.4} />
            </Animated.View>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function FabAction({
  label,
  icon,
  index,
  open,
  onPress,
}: {
  label: string;
  icon: IconName;
  index: number;
  open: boolean;
  onPress: () => void;
}) {
  const pop = useAnimatedValue(0);
  const fade = useAnimatedValue(0);
  useEffect(() => {
    const delay = open ? index * 40 : 0;
    move(fade, open ? 1 : 0, { delay }).start();
    move(pop, open ? 1 : 0, {
      delay,
      duration: open ? 240 : 180,
      curve: open ? 'spring' : 'accelerate',
    }).start();
  }, [open, index, pop, fade]);
  return (
    <Animated.View
      style={{
        opacity: fade,
        transform: [
          { translateY: pop.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) },
          { scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) },
        ],
      }}
    >
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        className="min-h-touch flex-row items-center gap-2 rounded-full bg-surface px-4"
      >
        <Icon name={icon} size={18} />
        <Text variant="caption" className="font-bold text-[13px]">
          {label}
        </Text>
      </Pressable>
    </Animated.View>
  );
}
