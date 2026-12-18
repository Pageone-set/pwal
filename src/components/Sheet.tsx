import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Pressable as RNPressable,
  ScrollView,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Text } from './Text';

/** Bottom sheet: scrim tap or back button closes it. Keeps the theme vars of its parent tree. */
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
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <KeyboardAvoidingView behavior="padding" className="flex-1 justify-end">
        <RNPressable
          className="absolute inset-0 bg-hero/40"
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Tutup"
        />
        <View
          className="max-h-[85%] rounded-t-[28px] bg-canvas"
          style={{ paddingBottom: insets.bottom + 16 }}
        >
          <View className="items-center pt-3">
            <View className="h-1 w-10 rounded-full bg-line" />
          </View>
          <Text
            variant="heading"
            className="px-5 pb-2 pt-4 font-bold text-[17px]"
            accessibilityRole="header"
          >
            {title}
          </Text>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="px-5 pb-2">
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
