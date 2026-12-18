import { View } from 'react-native';

import { AmountText, Icon, IconTile, Pressable, Sheet, Text } from '@/components';
import type { AccountRow } from '@/db/schema';
import { haptic } from '@/features/shared/haptics';

import { accountIcon, ROLE_LABEL } from './accountLook';

/** Field that opens a sheet listing accounts. */
export function AccountField({
  label,
  account,
  onPress,
}: {
  label: string;
  account: AccountRow | undefined;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      pressScale={0.99}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${account?.name ?? 'belum dipilih'}`}
      className="min-h-[64px] flex-row items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3"
    >
      {account ? <IconTile icon={accountIcon(account)} size={36} /> : null}
      <View className="flex-1">
        <Text variant="caption" className="text-ink-3">
          {label}
        </Text>
        <Text variant="body" className="font-semibold" numberOfLines={1}>
          {account?.name ?? 'Pilih akun'}
        </Text>
      </View>
      <Icon name="chevron" size={18} color="ink-3" />
    </Pressable>
  );
}

export function AccountSheet({
  visible,
  title,
  accounts,
  selectedId,
  excludeId,
  hidden,
  onSelect,
  onClose,
}: {
  visible: boolean;
  title: string;
  accounts: readonly AccountRow[];
  selectedId?: string | null;
  excludeId?: string | null;
  hidden?: boolean;
  onSelect: (id: string) => void;
  onClose: () => void;
}) {
  return (
    <Sheet visible={visible} onClose={onClose} title={title}>
      {accounts
        .filter((a) => a.id !== excludeId)
        .map((a) => {
          const selected = a.id === selectedId;
          return (
            <Pressable
              key={a.id}
              onPress={() => {
                haptic.select();
                onSelect(a.id);
                onClose();
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              pressScale={0.99}
              className={`mb-2 min-h-[64px] flex-row items-center gap-3 rounded-2xl px-4 py-3 ${
                selected ? 'border-2 border-primary bg-surface' : 'border border-line bg-surface'
              }`}
            >
              <IconTile icon={accountIcon(a)} size={36} />
              <View className="flex-1">
                <Text variant="body" className="font-semibold">
                  {a.name}
                </Text>
                <Text variant="caption" className="text-ink-3">
                  {ROLE_LABEL[a.role]}
                </Text>
              </View>
              <AmountText value={a.balance} hidden={hidden} tone="muted" />
              {selected ? <Icon name="check" size={18} strokeWidth={2.4} /> : null}
            </Pressable>
          );
        })}
    </Sheet>
  );
}
