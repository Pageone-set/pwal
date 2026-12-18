import type { IconName } from '@/components';
import type { AccountRole, AccountRow } from '@/db/schema';

export const ROLE_LABEL: Record<AccountRole, string> = {
  PAYROLL: 'Gaji',
  HUB: 'Hub transfer',
  DAILY: 'Harian',
  SECONDARY: 'Cadangan',
};

export function accountIcon(a: Pick<AccountRow, 'type'>): IconName {
  return a.type === 'BANK' ? 'bank' : a.type === 'EWALLET' ? 'phone' : 'cash';
}

export const TYPE_LABEL: Record<AccountRow['type'], string> = {
  BANK: 'Bank',
  EWALLET: 'E-wallet',
  CASH: 'Tunai',
};
