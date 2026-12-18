/** Display helpers for dates in Asia/Jakarta. Pure. */

import { JAKARTA_OFFSET_MS, startOfJakartaDay, toJakartaDate } from './paydayCycle';

const DAY_MS = 24 * 60 * 60 * 1000;
export const MONTHS_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;
export const MONTHS_LONG = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
] as const;

/** "10:15" */
export function formatTime(ms: number): string {
  const d = new Date(ms + JAKARTA_OFFSET_MS);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

/** "18 Des 2026" */
export function formatDate(ms: number): string {
  const { year, month, day } = toJakartaDate(ms);
  return `${day} ${MONTHS_SHORT[month]} ${year}`;
}

/** "Hari ini", "Kemarin", or "17 Des" (with year only when not the current year). */
export function formatDayLabel(ms: number, now: number): string {
  const today = startOfJakartaDay(now);
  const day = startOfJakartaDay(ms);
  if (day === today) return 'Hari ini';
  if (day === today - DAY_MS) return 'Kemarin';
  const a = toJakartaDate(ms);
  const b = toJakartaDate(now);
  return a.year === b.year
    ? `${a.day} ${MONTHS_SHORT[a.month]}`
    : `${a.day} ${MONTHS_SHORT[a.month]} ${a.year}`;
}

/** Keeps the time of day of `base` but moves it `days` days back (for "Kemarin"). */
export function shiftDays(base: number, days: number): number {
  return base - days * DAY_MS;
}

/** "Selamat pagi" … by Jakarta hour. */
export function greeting(now: number): string {
  const h = new Date(now + JAKARTA_OFFSET_MS).getUTCHours();
  if (h < 11) return 'Selamat pagi';
  if (h < 15) return 'Selamat siang';
  if (h < 18) return 'Selamat sore';
  return 'Selamat malam';
}
