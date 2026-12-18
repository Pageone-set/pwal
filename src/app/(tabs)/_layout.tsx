import { useRouter } from 'expo-router';
import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import { useRef } from 'react';
import { Animated, View } from 'react-native';

import { Badge, Icon, Pressable, Text, type IconName } from '@/components';
import { haptic } from '@/features/shared/haptics';
import { useInboxCount } from '@/features/shared/data';
import { elevation } from '@/theme/tokens';

const TABS: Record<string, { label: string; icon: IconName }> = {
  index: { label: 'Dashboard', icon: 'home' },
  inbox: { label: 'Inbox', icon: 'inbox' },
  akun: { label: 'Akun', icon: 'wallet' },
  sync: { label: 'Sync', icon: 'sync' },
};

/** Canvas nav bar: 4 tabs with the coral FAB in the middle (black icon). */
function TabBar({ state, navigateToTab, insets }: BottomTabBarProps) {
  const router = useRouter();
  const inbox = useInboxCount().data ?? 0;
  const spin = useRef(new Animated.Value(0)).current;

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

  const openAdd = () => {
    haptic.tap();
    spin.setValue(0);
    Animated.timing(spin, { toValue: 1, duration: 180, useNativeDriver: true }).start(() =>
      spin.setValue(0),
    );
    router.push('/tambah');
  };

  return (
    <View
      className="flex-row items-center border-t border-line bg-surface px-2"
      style={{ paddingBottom: Math.max(insets.bottom, 8) }}
    >
      {tab(0)}
      {tab(1)}
      <View className="w-[72px] items-center">
        <View className="-mt-7 rounded-full bg-accent" style={elevation.fab}>
          <Pressable
            onPress={openAdd}
            accessibilityRole="button"
            accessibilityLabel="Tambah transaksi"
            className="h-[60px] w-[60px] items-center justify-center rounded-full"
          >
            <Animated.View
              style={{
                transform: [
                  {
                    rotate: spin.interpolate({
                      inputRange: [0, 1],
                      outputRange: ['0deg', '90deg'],
                    }),
                  },
                ],
              }}
            >
              <Icon name="plus" size={28} color="hero" strokeWidth={2.4} />
            </Animated.View>
          </Pressable>
        </View>
      </View>
      {tab(2)}
      {tab(3)}
    </View>
  );
}

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(p) => <TabBar {...p} />}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="inbox" />
      <Tabs.Screen name="akun" />
      <Tabs.Screen name="sync" />
    </Tabs>
  );
}
