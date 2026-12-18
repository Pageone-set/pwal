import * as Haptics from 'expo-haptics';

/** Haptic map from docs/06-brand-guidelines.md §6c. Failures are ignored (no vibrator, etc.). */
const safe = (p: Promise<void>) => {
  p.catch(() => undefined);
};

export const haptic = {
  /** Switches, chips, eye toggle. */
  select: () => safe(Haptics.selectionAsync()),
  /** Keypad, FAB. */
  tap: () => safe(Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  /** Saved, approved, backup done. */
  success: () => safe(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  /** Input rejected. */
  warning: () => safe(Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
};
