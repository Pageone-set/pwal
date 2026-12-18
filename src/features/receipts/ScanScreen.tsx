import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Button, Icon, IconButton, Screen, Text, useToast } from '@/components';
import { haptic } from '@/features/shared/haptics';
import { jakartaMidnight } from '@/lib/paydayCycle';
import { processReceipt } from '@/services/receipts/pipeline';
import { useTheme } from '@/theme/ThemeProvider';

/** Scan struk: take or pick a photo, compress + OCR on the phone, then prefill the form. */
export function ScanScreen() {
  const router = useRouter();
  const toast = useToast();
  const { colors } = useTheme();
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
      <View className="flex-row items-center justify-between px-[18px] pb-2 pt-2">
        <IconButton icon="x" label="Tutup" onPress={() => router.back()} />
        <Text variant="heading" className="font-bold text-[17px]" accessibilityRole="header">
          Scan struk
        </Text>
        <View className="w-12" />
      </View>

      <View className="flex-1 items-center justify-center px-8">
        <View className="mb-6 h-40 w-32 items-center justify-center rounded-2xl border-2 border-dashed border-line bg-surface">
          {busy ? (
            <ActivityIndicator color={colors.accent} />
          ) : (
            <Icon name="receipt" size={40} color="ink-3" />
          )}
        </View>
        <Text variant="title" className="text-center">
          {busy ? 'Membaca struk…' : 'Foto struk belanja'}
        </Text>
        <Text variant="body" className="mt-2 text-center text-ink-2">
          {busy
            ? 'Dikompres dan dibaca di HP. Tidak ada yang dikirim ke internet.'
            : 'Letakkan struk di tempat terang dan rata. Total, tanggal, dan nama toko diisi otomatis.'}
        </Text>
      </View>

      <View className="gap-3 px-[18px] pb-3">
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
