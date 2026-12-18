import { View } from 'react-native';

import {
  AmountText,
  categoryIcon,
  IconTile,
  Pressable,
  Text,
  type AmountTone,
  type IconName,
} from '@/components';
import type { TxView } from '@/db/repositories';
import { formatTime } from '@/lib/dates';

interface Look {
  icon: IconName;
  tile: 'income' | 'expense' | 'transfer' | 'pending' | 'neutral';
  tone: AmountTone;
  title: string;
  subtitle: string;
  value: number;
}

/** How one transaction reads in a list. Sign and arrow always accompany color. */
export function describeTx(t: TxView): Look {
  const time = formatTime(t.transaction_date);
  switch (t.type) {
    case 'INCOME':
      return {
        icon: categoryIcon(t.category_icon),
        tile: 'income',
        tone: 'income',
        title: t.merchant ?? t.category_name ?? 'Pemasukan',
        subtitle: `${t.category_name ?? 'Pemasukan'} · ${t.account_name} · ${time}`,
        value: t.amount,
      };
    case 'EXPENSE':
      return {
        icon: categoryIcon(t.category_icon),
        tile: 'expense',
        tone: 'expense',
        title: t.merchant ?? t.category_name ?? 'Pengeluaran',
        subtitle: `${t.category_name ?? 'Pengeluaran'} · ${t.account_name} · ${time}`,
        value: -(t.amount + t.admin_fee),
      };
    case 'TRANSFER':
      return {
        icon: 'transfer',
        tile: 'transfer',
        tone: 'transfer',
        title: `${t.account_name} → ${t.to_account_name ?? '?'}`,
        subtitle: `Transfer${t.admin_fee ? ' · ada biaya admin' : ' · gratis'} · ${time}`,
        value: t.amount,
      };
    case 'ADJUSTMENT':
      return {
        icon: 'sliders',
        tile: 'neutral',
        tone: 'muted',
        title: t.note ?? 'Sesuaikan saldo',
        subtitle: `${t.account_name} · tidak dihitung statistik · ${time}`,
        value: t.amount,
      };
  }
}

export function TxRow({
  tx,
  onPress,
  hidden,
}: {
  tx: TxView;
  onPress?: () => void;
  hidden?: boolean;
}) {
  const look = describeTx(tx);
  return (
    <Pressable
      onPress={onPress}
      pressScale={0.99}
      accessibilityRole="button"
      className="min-h-[64px] flex-row items-center gap-3 py-2.5"
    >
      <IconTile icon={look.icon} tone={look.tile} />
      <View className="flex-1">
        <Text variant="body" className="font-semibold" numberOfLines={1}>
          {look.title}
        </Text>
        <Text variant="caption" className="text-ink-3" numberOfLines={1}>
          {look.subtitle}
        </Text>
      </View>
      <AmountText
        value={look.value}
        tone={look.tone}
        sign={tx.type === 'TRANSFER' ? 'never' : 'always'}
        hidden={hidden}
        className="max-w-[45%] text-right"
      />
    </Pressable>
  );
}
