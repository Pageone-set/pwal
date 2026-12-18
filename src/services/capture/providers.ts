/**
 * Capture providers: which Android packages may be read and how they map to accounts.
 *
 * The package names are the ONE allowlist used by the native listener (passed at startup)
 * and by the parser. They were taken from the Play Store listings and MUST be verified on
 * the phone (Setelan → Aplikasi → info aplikasi) before relying on them; edit only here.
 */

export type ProviderKey = 'MANDIRI' | 'SEABANK' | 'SHOPEEPAY' | 'DANA';

export interface ProviderInfo {
  key: ProviderKey;
  label: string;
  /** Android package names whose notifications are read. */
  packages: readonly string[];
  /** Words that name this provider inside another provider's message ("Top up ShopeePay"). */
  aliases: readonly string[];
  /** Sender addresses for the Gmail bridge (used in gas-bridge/Code.gs too). */
  emailFrom: readonly string[];
}

export const PROVIDERS: readonly ProviderInfo[] = [
  {
    key: 'MANDIRI',
    label: "Livin' by Mandiri",
    packages: ['id.bmri.livin'],
    aliases: ['livin', 'mandiri', 'bank mandiri'],
    emailFrom: ['noreply.livin@bankmandiri.co.id'],
  },
  {
    key: 'SEABANK',
    label: 'SeaBank',
    packages: ['id.co.bankbkemobile.digitalbank'],
    aliases: ['seabank', 'sea bank', 'bank seabank'],
    emailFrom: ['no-reply@seabank.co.id'],
  },
  {
    key: 'SHOPEEPAY',
    label: 'ShopeePay',
    packages: ['com.shopee.id'],
    aliases: ['shopeepay', 'shopee pay', 'spay'],
    emailFrom: ['info@mail.shopee.co.id'],
  },
  {
    key: 'DANA',
    label: 'DANA',
    packages: ['id.dana'],
    aliases: ['dana'],
    emailFrom: ['no-reply@dana.id'],
  },
];

/** Flat allowlist for the native side. */
export const ALLOWED_PACKAGES: readonly string[] = PROVIDERS.flatMap((p) => p.packages);

export function providerForPackage(pkg: string): ProviderInfo | undefined {
  return PROVIDERS.find((p) => p.packages.includes(pkg));
}

export function providerByKey(key: string | null | undefined): ProviderInfo | undefined {
  return PROVIDERS.find((p) => p.key === key);
}
