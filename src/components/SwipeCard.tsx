import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, PanResponder, View } from 'react-native';

import { haptic } from '@/features/shared/haptics';
import { motion } from '@/theme/tokens';

import { Icon } from './Icon';
import { isReducedMotion, move, useAnimatedValue, useWidth } from './motion';
import { Text } from './Text';

export type SwipeSide = 'left' | 'right';

/** Exit (200 ms) + collapse (280 ms): wait this long before removing the row's data. */
export const SWIPE_EXIT_MS = 200 + motion.slow;
const THRESHOLD = 0.4;

/**
 * Row that can be swiped right (approve) or left (ignore). Past 40% the icon grows and the
 * phone ticks; releasing there calls `onSwipe`. The parent then sets `leaving`, which slides
 * the card out and closes the gap (also used by the buttons). Clearing `leaving` brings it back.
 */
export function SwipeCard({
  leaving,
  canApprove,
  onSwipe,
  gap = 12,
  children,
}: {
  leaving: SwipeSide | undefined;
  /** false: the card resists a right swipe (account still missing). */
  canApprove: boolean;
  onSwipe: (side: SwipeSide) => void;
  gap?: number;
  children: ReactNode;
}) {
  const [width, onWidth] = useWidth();
  const x = useAnimatedValue(0);
  const fade = useAnimatedValue(1);
  const grow = useAnimatedValue(1);
  const height = useAnimatedValue(0);
  const measured = useRef(0);
  const armed = useRef<SwipeSide | null>(null);
  const [collapsing, setCollapsing] = useState(false);

  useEffect(() => {
    if (!leaving) {
      setCollapsing(false);
      fade.setValue(1);
      move(x, 0).start();
      return;
    }
    const out = (leaving === 'right' ? 1 : -1) * (width || 400);
    move(x, out, { duration: 200, curve: 'accelerate' }).start();
    move(fade, 0, { duration: 200, curve: 'accelerate' }).start();
    const t = setTimeout(
      () => {
        height.setValue(measured.current);
        setCollapsing(true);
        move(height, 0, { duration: motion.slow, native: false }).start();
      },
      isReducedMotion() ? 0 : 200,
    );
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaving]);

  const live = useRef({ width, canApprove, onSwipe, leaving });
  live.current = { width, canApprove, onSwipe, leaving };

  const [pan] = useState(() => {
    const arm = (side: SwipeSide | null) => {
      if (armed.current === side) return;
      armed.current = side;
      if (side) haptic.tap();
      move(grow, side ? 1.35 : 1, { curve: 'spring' }).start();
    };
    const back = () => {
      arm(null);
      move(x, 0, { duration: motion.slow, curve: 'decelerate' }).start();
    };
    return PanResponder.create({
      // Only clearly horizontal drags; vertical ones stay with the list.
      onMoveShouldSetPanResponder: (_, g) =>
        !live.current.leaving && Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.8,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) => {
        const { width: w, canApprove: ok } = live.current;
        const dx = g.dx > 0 && !ok ? g.dx * 0.15 : g.dx;
        x.setValue(dx);
        arm(w > 0 && Math.abs(dx) > w * THRESHOLD ? (dx > 0 ? 'right' : 'left') : null);
      },
      onPanResponderRelease: () => {
        const side = armed.current;
        if (!side) return back();
        arm(null);
        live.current.onSwipe(side);
      },
      onPanResponderTerminate: back,
    });
  });

  const hint = (side: SwipeSide) => (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        opacity: x.interpolate({
          inputRange: [-24, 0, 24],
          outputRange: side === 'right' ? [0, 0, 1] : [1, 0, 0],
          extrapolate: 'clamp',
        }),
      }}
    >
      <View
        className={`flex-1 justify-center rounded-[20px] px-6 ${
          side === 'right' ? 'items-start bg-income-bg' : 'items-end bg-subtle'
        }`}
      >
        <View className="items-center gap-1">
          <Animated.View style={{ transform: [{ scale: grow }] }}>
            <Icon
              name={side === 'right' ? 'check' : 'x'}
              size={24}
              color={side === 'right' ? 'income' : 'ink-2'}
              strokeWidth={2.4}
            />
          </Animated.View>
          <Text
            variant="caption"
            className={`font-semibold ${side === 'right' ? 'text-income' : 'text-ink-2'}`}
          >
            {side === 'right' ? 'Setujui' : 'Abaikan'}
          </Text>
        </View>
      </View>
    </Animated.View>
  );

  return (
    <Animated.View style={collapsing ? { height, overflow: 'hidden' } : undefined}>
      <View
        style={{ paddingBottom: gap }}
        onLayout={(e) => {
          if (!live.current.leaving) measured.current = e.nativeEvent.layout.height;
        }}
      >
        <View onLayout={onWidth}>
          {hint('right')}
          {hint('left')}
          <Animated.View
            style={{ opacity: fade, transform: [{ translateX: x }] }}
            {...pan.panHandlers}
          >
            {children}
          </Animated.View>
        </View>
      </View>
    </Animated.View>
  );
}
