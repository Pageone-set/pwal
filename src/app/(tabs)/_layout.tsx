import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Badge, Icon, Pressable, Text, type IconName } from '@/components';
import { FabMenu } from '@/features/shared/FabMenu';
import { haptic } from '@/features/shared/haptics';
import { useInboxCount } from '@/features/shared/data';

const TABS: Record<string, { label: string; icon: IconName }> = {
  index: { label: 'Dashboard', icon: 'home' },
  inbox: { label: 'Inbox', icon: 'inbox' },
  akun: { label: 'Akun', icon: 'wallet' },
  sync: { label: 'Sync', icon: 'sync' },
};

const barPadding = (inset: number) => Math.max(inset, 8);

/** Canvas nav bar: 4 tabs with a gap in the middle for the coral FAB. */
function TabBar({ state, navigateToTab, insets }: BottomTabBarProps) {
  const inbox = useInboxCount().data ?? 0;

  const tab = (index: number) => {
    const route = state.routes[index];
    if (!route) return null;
    const meta = TABS[route.name];
    if (!meta) return null;
    const active = state.index === index;
    return (
      <Pressable
        key={route.key}
        onPress={() => {
          if (!active) haptic.select();
          navigateToTab(route.key);
        }}
        accessibilityRole="tab"
        accessibilityState={{ selected: active }}
        accessibilityLabel={
          route.name === 'inbox' && inbox ? `${meta.label}, ${inbox} menunggu` : meta.label
        }
        className="min-h-[56px] flex-1 items-center justify-center gap-1"
      >
        <View>
          <Icon
            name={meta.icon}
            size={24}
            color={active ? 'ink' : 'ink-3'}
            strokeWidth={active ? 2.2 : 1.75}
          />
          {route.name === 'inbox' && inbox > 0 ? (
            <Badge count={inbox} className="absolute -right-2.5 -top-1.5" />
          ) : null}
        </View>
        <Text
          variant="caption"
          className={`text-[11px] ${active ? 'font-bold text-ink' : 'text-ink-3'}`}
        >
          {meta.label}
        </Text>
      </Pressable>
    );
  };

  return (
    <View
      className="flex-row items-center border-t border-line bg-surface px-2"
      style={{ paddingBottom: barPadding(insets.bottom) }}
    >
      {tab(0)}
      {tab(1)}
      {/* Room for the FAB (FabMenu, drawn above the bar). */}
      <View className="w-[72px]" />
      {tab(2)}
      {tab(3)}
    </View>
  );
}

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  return (
    <View className="flex-1">
      <Tabs screenOptions={{ headerShown: false }} tabBar={(p) => <TabBar {...p} />}>
        <Tabs.Screen name="index" />
        <Tabs.Screen name="inbox" />
        <Tabs.Screen name="akun" />
        <Tabs.Screen name="sync" />
      </Tabs>
      <FabMenu bottom={barPadding(insets.bottom) + 12} />
    </View>
  );
}
