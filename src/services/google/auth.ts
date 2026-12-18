/**
 * Google Sign-In for Drive backup only. Scope: drive.appdata (hidden app folder); the APK
 * never asks for Gmail or the user's normal Drive files.
 * Android needs an OAuth client (type Android) with package com.pribadi.pwal + the SHA-1 of
 * the keystore that signed the APK. No webClientId: we only need an access token.
 */
import {
  GoogleSignin,
  isErrorWithCode,
  statusCodes,
  type User,
} from '@react-native-google-signin/google-signin';

export const DRIVE_APPDATA_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';

let configured = false;
function ensureConfigured() {
  if (configured) return;
  GoogleSignin.configure({ scopes: [DRIVE_APPDATA_SCOPE] });
  configured = true;
}

export interface GoogleAccount {
  email: string;
  name: string | null;
}

const toAccount = (u: User | null): GoogleAccount | null =>
  u ? { email: u.user.email, name: u.user.name } : null;

export class GoogleAuthError extends Error {
  constructor(
    message: string,
    readonly code: 'cancelled' | 'no_play_services' | 'not_signed_in' | 'config' | 'other',
  ) {
    super(message);
    this.name = 'GoogleAuthError';
  }
}

function translate(e: unknown): GoogleAuthError {
  if (e instanceof GoogleAuthError) return e;
  if (isErrorWithCode(e)) {
    if (e.code === statusCodes.SIGN_IN_CANCELLED)
      return new GoogleAuthError('Masuk dibatalkan.', 'cancelled');
    if (e.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE)
      return new GoogleAuthError('Google Play Services tidak tersedia.', 'no_play_services');
    // DEVELOPER_ERROR (10): OAuth client / SHA-1 mismatch.
    if (String(e.code) === '10' || /DEVELOPER_ERROR/i.test(String(e.message)))
      return new GoogleAuthError(
        'Konfigurasi Google belum cocok (SHA-1 keystore / OAuth client Android). Lihat docs Phase 4.',
        'config',
      );
  }
  return new GoogleAuthError('Gagal masuk ke Google. Coba lagi.', 'other');
}

/** Restores the session silently on start; null if never signed in. */
export async function restoreGoogleSession(): Promise<GoogleAccount | null> {
  ensureConfigured();
  if (!GoogleSignin.hasPreviousSignIn()) return null;
  try {
    const r = await GoogleSignin.signInSilently();
    return r.type === 'success' ? toAccount(r.data) : null;
  } catch {
    return toAccount(GoogleSignin.getCurrentUser());
  }
}

export function currentGoogleAccount(): GoogleAccount | null {
  ensureConfigured();
  return toAccount(GoogleSignin.getCurrentUser());
}

export async function signInGoogle(): Promise<GoogleAccount> {
  ensureConfigured();
  try {
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const r = await GoogleSignin.signIn();
    if (r.type !== 'success') throw new GoogleAuthError('Masuk dibatalkan.', 'cancelled');
    // Older grants might lack the Drive scope.
    if (!r.data.scopes?.includes(DRIVE_APPDATA_SCOPE)) {
      const added = await GoogleSignin.addScopes({ scopes: [DRIVE_APPDATA_SCOPE] });
      if (!added || added.type !== 'success')
        throw new GoogleAuthError('Izin Google Drive diperlukan untuk cadangan.', 'cancelled');
    }
    return toAccount(r.data)!;
  } catch (e) {
    throw translate(e);
  }
}

export async function signOutGoogle(): Promise<void> {
  ensureConfigured();
  try {
    await GoogleSignin.revokeAccess();
  } catch {
    // already revoked / offline: still sign out locally
  }
  await GoogleSignin.signOut();
}

/** Fresh access token; `stale` (from a 401) is evicted first so Play Services re-issues it. */
export async function getAccessToken(stale?: string): Promise<string> {
  ensureConfigured();
  if (stale) await GoogleSignin.clearCachedAccessToken(stale).catch(() => null);
  if (!GoogleSignin.getCurrentUser()) {
    const r = await restoreGoogleSession();
    if (!r) throw new GoogleAuthError('Belum masuk ke Google.', 'not_signed_in');
  }
  try {
    return (await GoogleSignin.getTokens()).accessToken;
  } catch (e) {
    throw translate(e);
  }
}

/** Cheap, synchronous: was the user signed in before (no network). */
export function hasGoogleSession(): boolean {
  ensureConfigured();
  return GoogleSignin.hasPreviousSignIn();
}
