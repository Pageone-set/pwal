import { requireOptionalNativeModule } from 'expo';

interface PwalCryptoNative {
  pbkdf2Sha256(
    passwordB64: string,
    saltB64: string,
    iterations: number,
    keyLength: number,
  ): Promise<string>;
}

/** Null outside an Android build (jest, web): callers fall back to JS. */
const native = requireOptionalNativeModule<PwalCryptoNative>('PwalCrypto');

export const isAvailable = native !== null;

/** Base64 in, base64 out. Throws when the native module is missing. */
export function pbkdf2Sha256(
  passwordB64: string,
  saltB64: string,
  iterations: number,
  keyLength: number,
): Promise<string> {
  if (!native) throw new Error('PwalCrypto native module not available');
  return native.pbkdf2Sha256(passwordB64, saltB64, iterations, keyLength);
}
