import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Modal,
  PanResponder,
  Pressable as RNPressable,
  ScrollView,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { motion } from '@/theme/tokens';

import { move, useAnimatedValue } from './motion';
import { Text } from './Text';

const DISMISS_DISTANCE = 110;
const DISMISS_VELOCITY = 0.8;

/**
 * Bottom sheet: rises 280 ms while the scrim fades in; closes by scrim tap, back button or
 * dragging the header down. Keeps the theme vars of its parent tree.
 */
export function Sheet({
  visible,
  onClose,
  title,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [mounted, setMounted] = useState(visible);
  const y = useAnimatedValue(height);
  const scrim = useAnimatedValue(0);

  // Content usually empties when it closes; keep showing the last one while sliding out.
  const last = useRef({ title, children });
  if (visible) last.current = { title, children };

  if (visible && !mounted) setMounted(true);

  useEffect(() => {
    if (!mounted) return;
    if (visible) {
      y.setValue(height);
      // One frame later, so the modal window exists when the movement starts.
      const raf = requestAnimationFrame(() => {
        move(scrim, 1, { duration: 200 }).start();
        move(y, 0, { duration: motion.slow, curve: 'decelerate' }).start();
      });
      return () => cancelAnimationFrame(raf);
    }
    move(scrim, 0, { duration: 200 }).start();
    move(y, height, { duration: 200, curve: 'accelerate' }).start();
    // Timer, not the animation callback: the sheet must always unmount.
    const t = setTimeout(() => setMounted(false), 220);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, mounted]);

  const close = useRef(onClose);
  close.current = onClose;
  const [pan] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => g.dy > 4,
      onPanResponderMove: (_, g) => y.setValue(Math.max(0, g.dy)),
      onPanResponderRelease: (_, g) => {
        // Spring back first: a busy sheet ignores onClose and must not stay half open.
        move(y, 0, { duration: motion.base }).start();
        if (g.dy > DISMISS_DISTANCE || g.vy > DISMISS_VELOCITY) close.current();
      },
      onPanResponderTerminate: () => move(y, 0, { duration: motion.base }).start(),
    }),
  );

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <KeyboardAvoidingView behavior="padding" className="flex-1 justify-end">
        <Animated.View
          style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, opacity: scrim }}
        >
          <RNPressable
            className="flex-1 bg-hero/40"
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Tutup"
          />
        </Animated.View>
        <Animated.View style={{ maxHeight: '85%', transform: [{ translateY: y }] }}>
          <View
            className="shrink rounded-t-[28px] bg-canvas"
            style={{ paddingBottom: insets.bottom + 16 }}
          >
            <View {...pan.panHandlers}>
              <View className="items-center pt-3">
                <View className="h-1 w-10 rounded-full bg-line" />
              </View>
              <Text
                variant="heading"
                className="px-5 pb-2 pt-4 font-bold text-[17px]"
                accessibilityRole="header"
              >
                {last.current.title}
              </Text>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="px-5 pb-2">
              {last.current.children}
            </ScrollView>
          </View>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
