import { formatInTimeZone, toZonedTime } from 'date-fns-tz';

export const DEFAULT_TIMEZONE = 'Asia/Tashkent';

const UZ_MONTHS = [
  'yanvar',
  'fevral',
  'mart',
  'aprel',
  'may',
  'iyun',
  'iyul',
  'avgust',
  'sentabr',
  'oktabr',
  'noyabr',
  'dekabr',
];

const UZ_WEEKDAYS = ['Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba', 'Yakshanba'];

/** ISO date (YYYY-MM-DD) for "now" in the given timezone. */
export function todayISO(timezone: string = DEFAULT_TIMEZONE): string {
  return formatInTimeZone(new Date(), timezone, 'yyyy-MM-dd');
}

export function isoDateInTimezone(date: Date, timezone: string = DEFAULT_TIMEZONE): string {
  return formatInTimeZone(date, timezone, 'yyyy-MM-dd');
}

/** 1 = Monday ... 7 = Sunday, evaluated in the student's timezone. */
export function isoWeekday(timezone: string = DEFAULT_TIMEZONE, date: Date = new Date()): number {
  const zoned = toZonedTime(date, timezone);
  const day = zoned.getDay();
  return day === 0 ? 7 : day;
}

export function addDaysISO(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const base = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1));
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

export function diffInDays(fromISO: string, toISO: string): number {
  const from = Date.parse(`${fromISO}T00:00:00Z`);
  const to = Date.parse(`${toISO}T00:00:00Z`);
  return Math.round((to - from) / 86_400_000);
}

/** "12 mart 2026" */
export function formatUzDate(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '—';
  return `${date.getUTCDate()} ${UZ_MONTHS[date.getUTCMonth()] ?? ''} ${date.getUTCFullYear()}`;
}

export function formatUzDateTime(value: string | Date | null | undefined, timezone = DEFAULT_TIMEZONE): string {
  if (!value) return '—';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '—';
  const day = formatInTimeZone(date, timezone, 'd');
  const monthIndex = Number(formatInTimeZone(date, timezone, 'M')) - 1;
  const year = formatInTimeZone(date, timezone, 'yyyy');
  const time = formatInTimeZone(date, timezone, 'HH:mm');
  return `${day} ${UZ_MONTHS[monthIndex] ?? ''} ${year}, ${time}`;
}

export function weekdayNameUz(isoWeekdayNumber: number): string {
  return UZ_WEEKDAYS[isoWeekdayNumber - 1] ?? '';
}

export const WEEKDAYS: ReadonlyArray<{ value: number; label: string }> = UZ_WEEKDAYS.map((label, index) => ({
  value: index + 1,
  label,
}));

/** "40 daqiqa" / "1 soat 20 daqiqa" */
export function formatMinutes(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  if (safe < 60) return `${safe} daqiqa`;
  const hours = Math.floor(safe / 60);
  const rest = safe % 60;
  return rest === 0 ? `${hours} soat` : `${hours} soat ${rest} daqiqa`;
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Start (Monday) of the current ISO week in the given timezone. */
export function startOfWeekISO(timezone = DEFAULT_TIMEZONE, date: Date = new Date()): string {
  const today = isoDateInTimezone(date, timezone);
  const weekday = isoWeekday(timezone, date);
  return addDaysISO(today, -(weekday - 1));
}

export function lastNDates(n: number, timezone = DEFAULT_TIMEZONE): string[] {
  const today = todayISO(timezone);
  return Array.from({ length: n }, (_, index) => addDaysISO(today, -(n - 1 - index)));
}
