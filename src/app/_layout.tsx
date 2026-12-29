import '../../global.css';

import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/plus-jakarta-sans';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { Suspense, useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ToastProvider } from '@/components';
import { DATABASE_NAME, initDatabase } from '@/db';
import { BackupScheduler } from '@/features/backup/BackupScheduler';
import { CaptureSync } from '@/features/capture/useCaptureSync';
import { PlanScheduler } from '@/features/plans/PlanScheduler';
import { AppLock } from '@/features/security/AppLock';
import { useSettings } from '@/features/shared/useSettings';
import { ThemeProvider, useTheme } from '@/theme/ThemeProvider';
import { brand } from '@/theme/tokens';

SplashScreen.preventAutoHideAsync().catch(() => undefined);

function Splash() {
  return (
    <View
      style={{
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: brand.black,
      }}
    >
      <ActivityIndicator color={brand.coral} />
    </View>
  );
}

/** Applies the persisted theme mode (Sync → Tampilan) to the provider. */
function ThemeFromSettings() {
  const { themeMode, ready } = useSettings();
  const { setMode } = useTheme();
  useEffect(() => {
    if (ready) setMode(themeMode);
  }, [ready, themeMode, setMode]);
  return null;
}

function ThemedStack() {
  const { theme, colors } = useTheme();
  return (
    <>
      <StatusBar style={theme === 'dark' ? 'light' : 'dark'} />
      <ThemeFromSettings />
      <CaptureSync />
      <BackupScheduler />
      <PlanScheduler />
      <Stack
        screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.canvas } }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen
          name="tambah"
          options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
        />
        <Stack.Screen
          name="scan"
          options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
        />
        <Stack.Screen name="riwayat" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="transaksi/[id]" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="akun/[id]" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="rencana" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="anggaran" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="tujuan" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="tagihan" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="utang" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="investasi" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="kekayaan" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="laporan" options={{ animation: 'slide_from_right' }} />
        <Stack.Screen name="tanya" options={{ animation: 'slide_from_right' }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });
  const ready = fontsLoaded || fontError != null;

  useEffect(() => {
    if (ready) SplashScreen.hideAsync().catch(() => undefined);
  }, [ready]);

  if (!ready) return <Splash />;

  return (
    <SafeAreaProvider>
      <Suspense fallback={<Splash />}>
        <SQLiteProvider databaseName={DATABASE_NAME} onInit={initDatabase} useSuspense>
          <ThemeProvider>
            <ToastProvider>
              <AppLock>
                <ThemedStack />
              </AppLock>
            </ToastProvider>
          </ThemeProvider>
        </SQLiteProvider>
      </Suspense>
    </SafeAreaProvider>
  );
}
