import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AccessibilityInfo, Animated, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { motion } from '@/theme/tokens';

import { Icon } from './Icon';
import { isReducedMotion, move, useAnimatedValue } from './motion';
import { Pressable } from './Pressable';
import { Text } from './Text';

interface ToastInput {
  message: string;
  /** e.g. "Urungkan". */
  actionLabel?: string;
  onAction?: () => void;
  tone?: 'success' | 'neutral' | 'error';
}

const ToastContext = createContext<(t: ToastInput) => void>(() => undefined);

export const useToast = () => useContext(ToastContext);

/** Snackbar above the tab bar. 4 s, or 6 s when it has an action (time to undo). */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<(ToastInput & { id: number }) | null>(null);
  const y = useAnimatedValue(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const insets = useSafeAreaInsets();

  const hide = useCallback(() => {
    move(y, 0, { curve: 'accelerate' }).start(({ finished }) => {
      // A newer toast interrupts this one; don't remove it.
      if (finished) setToast(null);
    });
  }, [y]);

  const show = useCallback(
    (t: ToastInput) => {
      clearTimeout(timer.current);
      setToast({ ...t, id: Date.now() });
      AccessibilityInfo.announceForAccessibility(t.message);
      timer.current = setTimeout(hide, t.actionLabel ? 6000 : 4000);
    },
    [hide],
  );

  // After the view is mounted, otherwise the first frames of the slide are lost.
  const id = toast?.id;
  useEffect(() => {
    if (id === undefined) return;
    y.setValue(0);
    move(y, 1, { duration: motion.slow, curve: 'decelerate' }).start();
  }, [id, y]);

  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <ToastContext.Provider value={show}>
      {children}
      {toast ? (
        <Animated.View
          pointerEvents="box-none"
          style={{
            position: 'absolute',
            left: 16,
            right: 16,
            bottom: insets.bottom + 96,
            opacity: y,
            transform: [
              {
                translateY: y.interpolate({
                  inputRange: [0, 1],
                  outputRange: [isReducedMotion() ? 0 : 80, 0],
                }),
              },
            ],
          }}
        >
          <View
            className="min-h-[52px] flex-row items-center gap-3 rounded-2xl bg-hero px-4 py-3"
            accessibilityLiveRegion="polite"
          >
            {toast.tone !== 'neutral' ? (
              <View
                className={`h-6 w-6 items-center justify-center rounded-full ${
                  toast.tone === 'error' ? 'bg-expense' : 'bg-income'
                }`}
              >
                <Icon
                  name={toast.tone === 'error' ? 'x' : 'check'}
                  size={14}
                  color="on-hero"
                  strokeWidth={2.5}
                />
              </View>
            ) : null}
            <Text variant="body" className="flex-1 text-on-hero">
              {toast.message}
            </Text>
            {toast.actionLabel && toast.onAction ? (
              <Pressable
                onPress={() => {
                  toast.onAction?.();
                  hide();
                }}
                hitSlop={12}
                accessibilityRole="button"
                className="min-h-touch justify-center px-1"
              >
                <Text variant="body" className="font-bold text-accent">
                  {toast.actionLabel}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </Animated.View>
      ) : null}
    </ToastContext.Provider>
  );
}
