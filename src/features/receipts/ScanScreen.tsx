import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Animated, View } from 'react-native';

import {
  Button,
  Icon,
  IconButton,
  isReducedMotion,
  move,
  Screen,
  Text,
  useAnimatedValue,
  useToast,
} from '@/components';
import { haptic } from '@/features/shared/haptics';
import { jakartaMidnight } from '@/lib/paydayCycle';
import { processReceipt } from '@/services/receipts/pipeline';

/** Scan struk: take or pick a photo, compress + OCR on the phone, then prefill the form. */
export function ScanScreen() {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  const handle = async (from: 'camera' | 'gallery') => {
    try {
      if (from === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          toast({
            message: 'Izin kamera ditolak. Pakai galeri atau aktifkan di Setelan.',
            tone: 'error',
          });
          return;
        }
      }
      const opts: ImagePicker.ImagePickerOptions = {
        mediaTypes: ['images'],
        quality: 1,
        exif: false,
      };
      const res =
        from === 'camera'
          ? await ImagePicker.launchCameraAsync(opts)
          : await ImagePicker.launchImageLibraryAsync(opts);
      const asset = res.canceled ? undefined : res.assets[0];
      if (!asset) return;

      setBusy(true);
      const r = await processReceipt(asset.uri, asset.width);
      haptic.success();
      const d = r.parsed.date;
      // Receipt dates have no time: use noon Jakarta so the day never shifts.
      const date = d ? jakartaMidnight(d.year, d.month, d.day) + 12 * 3_600_000 : Date.now();
      if (!r.ocrOk)
        toast({
          message: 'Teks struk belum terbaca. Isi nominal manual, foto tetap tersimpan.',
          tone: 'neutral',
        });
      else if (!r.parsed.total)
        toast({ message: 'Total tidak ketemu. Isi nominal manual.', tone: 'neutral' });
      router.replace({
        pathname: '/tambah',
        params: {
          type: 'EXPENSE',
          amount: r.parsed.total ? String(r.parsed.total) : '',
          merchant: r.parsed.merchant ?? '',
          date: String(date > Date.now() ? Date.now() : date),
          receiptUri: r.uri,
          receiptHash: r.hash,
        },
      });
    } catch {
      haptic.warning();
      toast({ message: 'Foto tidak bisa diproses. Coba lagi.', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen edges={['top', 'bottom']}>
      <View className="flex-row items-center justify-between px-gutter pb-2 pt-2">
        <IconButton icon="x" label="Tutup" onPress={() => router.back()} />
        <Text variant="heading" className="font-bold text-[17px]" accessibilityRole="header">
          Scan struk
        </Text>
        <View className="w-12" />
      </View>

      <View className="flex-1 items-center justify-center px-8">
        <ScanFrame busy={busy} />
        <Text variant="title" className="text-center">
          {busy ? 'Membaca struk…' : 'Foto struk belanja'}
        </Text>
        <Text variant="body" className="mt-2 text-center text-ink-2">
          {busy
            ? 'Dikompres dan dibaca di HP. Tidak ada yang dikirim ke internet.'
            : 'Letakkan struk di tempat terang dan rata. Total, tanggal, dan nama toko diisi otomatis.'}
        </Text>
      </View>

      <View className="gap-3 px-gutter pb-3">
        <Button
          label="Ambil foto"
          icon="camera"
          variant="accent"
          onPress={() => void handle('camera')}
          disabled={busy}
        />
        <Button
          label="Pilih dari galeri"
          icon="receipt"
          variant="secondary"
          onPress={() => void handle('gallery')}
          disabled={busy}
        />
      </View>
    </Screen>
  );
}

/** Receipt frame; while reading it pulses and a coral line sweeps over it. */
function ScanFrame({ busy }: { busy: boolean }) {
  const pulse = useAnimatedValue(0);
  const sweep = useAnimatedValue(0);
  useEffect(() => {
    if (!busy || isReducedMotion()) {
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.parallel([
        Animated.sequence([move(pulse, 1, { duration: 600 }), move(pulse, 0, { duration: 600 })]),
        Animated.sequence([move(sweep, 1, { duration: 600 }), move(sweep, 0, { duration: 600 })]),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [busy, pulse, sweep]);
  return (
    <Animated.View
      style={{
        marginBottom: 24,
        transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.04] }) }],
      }}
    >
      <View
        className={`h-40 w-32 items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed bg-surface ${busy ? 'border-accent' : 'border-line'}`}
        accessibilityState={{ busy }}
      >
        <Icon name="receipt" size={40} color="ink-3" />
        {busy ? (
          <Animated.View
            style={{
              position: 'absolute',
              top: 0,
              left: 8,
              right: 8,
              transform: [
                { translateY: sweep.interpolate({ inputRange: [0, 1], outputRange: [8, 144] }) },
              ],
            }}
          >
            <View className="h-0.5 rounded-full bg-accent" />
          </Animated.View>
        ) : null}
      </View>
    </Animated.View>
  );
}
