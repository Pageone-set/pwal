import * as LocalAuthentication from 'expo-local-authentication';
import * as ScreenCapture from 'expo-screen-capture';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, AppState, View } from 'react-native';

import { Button, Icon, Text, useShake } from '@/components';
import { haptic } from '@/features/shared/haptics';
import { useSettings } from '@/features/shared/useSettings';

/** Relock after this long in the background (docs/05-security.md T1). */
export const RELOCK_AFTER_MS = 60_000;
const MAX_FAILS = 5;

export async function authenticate(reason = 'Buka pwal'): Promise<boolean> {
  const r = await LocalAuthentication.authenticateAsync({
    promptMessage: reason,
    cancelLabel: 'Batal',
    disableDeviceFallback: false,
  });
  return r.success;
}

/** True when the device can lock the app (biometrics enrolled or a device PIN/pattern). */
export async function canLock(): Promise<boolean> {
  const level = await LocalAuthentication.getEnrolledLevelAsync();
  return level !== LocalAuthentication.SecurityLevel.NONE;
}

/**
 * Covers the whole app (overlay at the root, not a route) until the user unlocks.
 * Locks on cold start and when returning after > 60 s in background. Also applies
 * FLAG_SECURE (no screenshots, blank recents thumbnail) while `screen_secure` is on.
 */
export function AppLock({ children }: { children: ReactNode }) {
  const settings = useSettings();
  const enabled = settings.ready && settings.biometricEnabled;
  const [locked, setLocked] = useState(true);
  const [fails, setFails] = useState(0);
  const [busy, setBusy] = useState(false);
  const [shakeX, shake] = useShake();
  const shakeRef = useRef(shake);
  shakeRef.current = shake;
  const backgroundAt = useRef<number | null>(null);
  const prompted = useRef(false);

  useEffect(() => {
    if (!settings.ready) return;
    if (settings.screenSecure)
      ScreenCapture.preventScreenCaptureAsync('pwal').catch(() => undefined);
    else ScreenCapture.allowScreenCaptureAsync('pwal').catch(() => undefined);
  }, [settings.ready, settings.screenSecure]);

  const unlock = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      const ok = await authenticate();
      if (ok) {
        setLocked(false);
        setFails(0);
      } else {
        setFails((n) => n + 1);
        haptic.warning();
        shakeRef.current();
      }
    } finally {
      setBusy(false);
    }
  }, [busy]);

  // Cold start: prompt once settings are known.
  useEffect(() => {
    if (!settings.ready) return;
    if (!enabled) {
      setLocked(false);
      return;
    }
    if (!prompted.current) {
      prompted.current = true;
      void unlock();
    }
  }, [settings.ready, enabled, unlock]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') backgroundAt.current = Date.now();
      if (s === 'active' && backgroundAt.current !== null) {
        const away = Date.now() - backgroundAt.current;
        backgroundAt.current = null;
        if (enabled && away > RELOCK_AFTER_MS) {
          setLocked(true);
          void unlock();
        }
      }
    });
    return () => sub.remove();
  }, [enabled, unlock]);

  const showLock = !settings.ready || (enabled && locked);

  return (
    <View className="flex-1">
      {children}
      {!settings.ready ? (
        // Settings not read yet (a few ms): plain cover so nothing leaks before we know.
        <View className="absolute inset-0 bg-hero" />
      ) : showLock ? (
        <View
          className="absolute inset-0 items-center justify-center bg-hero px-8"
          accessibilityViewIsModal
        >
          <Animated.View style={{ transform: [{ translateX: shakeX }] }}>
            <View className="mb-6 h-20 w-20 items-center justify-center rounded-full bg-on-hero/10">
              <Icon name="lock" size={32} color="on-hero" />
            </View>
          </Animated.View>
          <Text variant="title" className="text-center text-on-hero">
            pwal terkunci
          </Text>
          <Text variant="body" className="mt-2 text-center text-on-hero/70">
            {fails >= MAX_FAILS
              ? 'Terlalu banyak percobaan. Tunggu sebentar, lalu buka dengan PIN atau pola HP.'
              : fails > 0
                ? 'Belum terbuka. Coba lagi dengan sidik jari atau PIN HP.'
                : 'Buka dengan sidik jari atau PIN HP untuk melihat keuanganmu.'}
          </Text>
          <Button
            label="Buka kunci"
            icon="fingerprint"
            variant="accent"
            onPress={unlock}
            loading={busy}
            className="mt-8 self-stretch"
          />
        </View>
      ) : null}
    </View>
  );
}
