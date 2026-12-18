import { requireOptionalNativeModule, type EventSubscription } from 'expo';

export interface NativeCapture {
  packageName: string;
  /** Epoch ms. */
  postTime: number;
  title: string;
  text: string;
}

interface PwalNotificationsNative {
  isEnabled(): boolean;
  setAllowedPackages(packages: string[]): void;
  drain(): NativeCapture[];
  openSettings(): void;
  openAppInfo(): void;
  addListener(event: 'onCapture', listener: () => void): EventSubscription;
}

/** Null outside an Android dev/release build (e.g. jest, web). */
const native = requireOptionalNativeModule<PwalNotificationsNative>('PwalNotifications');

export const isAvailable = native !== null;

export function isEnabled(): boolean {
  return native?.isEnabled() ?? false;
}

export function setAllowedPackages(packages: readonly string[]): void {
  native?.setAllowedPackages([...packages]);
}

/** Returns and clears queued captures. */
export function drain(): NativeCapture[] {
  return native?.drain() ?? [];
}

export function openSettings(): void {
  native?.openSettings();
}

export function openAppInfo(): void {
  native?.openAppInfo();
}

export function addCaptureListener(listener: () => void): EventSubscription | null {
  return native?.addListener('onCapture', listener) ?? null;
}
