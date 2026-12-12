import type { CafePaymentMethod } from '../types';
import type { SelectOption } from '../components/ui/ThemedSelect';
import { formatLocalDateKey } from './timer';

export const EXPENSE_CATEGORIES: readonly string[] = [
  'RC Maintenance',
  'Cafe Supplies',
  'Track & Equipment',
  'Electricity',
  'Staff & Wages',
  'Rent & Facility',
  'Marketing',
  'Other'
];

export const ADMIN_EXTRA_EXPENSE_CATEGORIES: readonly string[] = [
  'Repairs & Spares',
  'Taxes & Licenses',
  'Bank & Charges',
  'Owner / Personal',
  'Inventory Bulk',
  'Miscellaneous'
];

export const ALL_ADMIN_EXPENSE_CATEGORIES: readonly string[] = [
  ...EXPENSE_CATEGORIES,
  ...ADMIN_EXTRA_EXPENSE_CATEGORIES
];

export const CATEGORY_COLORS: Record<string, string> = {
  'RC Maintenance': '#FF7A18',
  'Cafe Supplies': '#F59E0B',
  'Track & Equipment': '#00D4FF',
  Electricity: '#38BDF8',
  'Staff & Wages': '#A855F7',
  'Rent & Facility': '#EC4899',
  Marketing: '#10B981',
  'Repairs & Spares': '#FB923C',
  'Taxes & Licenses': '#F43F5E',
  'Bank & Charges': '#818CF8',
  'Owner / Personal': '#2DD4BF',
  'Inventory Bulk': '#FBBF24',
  Miscellaneous: '#CBD5E1',
  Other: '#94A3B8'
};

export const PAYMENT_METHODS: Array<{ value: CafePaymentMethod; label: string }> = [
  { value: 'CASH', label: 'Cash' },
  { value: 'UPI', label: 'UPI' },
  { value: 'CARD', label: 'Card' }
];

export const PAYMENT_OPTIONS: readonly SelectOption[] = PAYMENT_METHODS.map((pm) => ({
  value: pm.value,
  label: pm.label
}));

export const PAYMENT_FILTER_OPTIONS: readonly SelectOption[] = [
  { value: 'ALL', label: 'All Pay' },
  { value: 'CASH', label: 'Cash', dotColor: '#34d399' },
  { value: 'UPI', label: 'UPI', dotColor: '#22d3ee' },
  { value: 'CARD', label: 'Card', dotColor: '#a855f7' }
];

export const CATEGORY_OPTIONS: readonly SelectOption[] = EXPENSE_CATEGORIES.map((cat) => ({
  value: cat,
  label: cat,
  dotColor: CATEGORY_COLORS[cat] ?? '#94A3B8'
}));

export const CATEGORY_FILTER_OPTIONS: readonly SelectOption[] = [
  { value: 'ALL', label: 'All Categories' },
  ...CATEGORY_OPTIONS
];

export const expenseFullDateFormatter = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  year: 'numeric'
});

export const expenseWeekdayDateFormatter = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  year: 'numeric'
});

export type Meridiem = 'AM' | 'PM';

export interface TwelveHourTimeParts {
  hour12: string;
  minute: string;
  second: string;
  meridiem: Meridiem;
}

export function get12HourTimeParts(ms = Date.now()): TwelveHourTimeParts {
  const d = new Date(ms);
  const h24 = d.getHours();
  const h12 = h24 % 12 || 12;
  const m = d.getMinutes();
  const s = d.getSeconds();
  return {
    hour12: `${h12 < 10 ? '0' : ''}${h12}`,
    minute: `${m < 10 ? '0' : ''}${m}`,
    second: `${s < 10 ? '0' : ''}${s}`,
    meridiem: h24 >= 12 ? 'PM' : 'AM'
  };
}

export function to24HourTimeString(
  hour12Str: string,
  minuteStr: string,
  secondStr: string,
  meridiem: Meridiem
): string | null {
  if (!/^\d{1,2}$/.test(hour12Str.trim()) || !/^\d{1,2}$/.test(minuteStr.trim())) {
    return null;
  }
  const secTrimmed = secondStr.trim();
  if (secTrimmed !== '' && !/^\d{1,2}$/.test(secTrimmed)) {
    return null;
  }

  const h12 = Number(hour12Str);
  const m = Number(minuteStr);
  const s = secTrimmed === '' ? 0 : Number(secTrimmed);

  if (h12 < 1 || h12 > 12 || m < 0 || m > 59 || s < 0 || s > 59) {
    return null;
  }

  let h24 = h12 % 12;
  if (meridiem === 'PM') h24 += 12;

  return `${h24 < 10 ? '0' : ''}${h24}:${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
}

export function formatLocalTimeInputValue(ms = Date.now()): string {
  const d = new Date(ms);
  const h = d.getHours();
  const m = d.getMinutes();
  const s = d.getSeconds();
  return `${h < 10 ? '0' : ''}${h}:${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
}

/**
 * Parses local YYYY-MM-DD and HH:mm[:ss] strings into an epoch millisecond timestamp.
 * Returns null if either value is invalid or overflows calendar bounds.
 */
export function parseLocalDateTimeMs(dateStr: string, timeStr: string): number | null {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  const timeMatch = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(timeStr.trim());
  if (!dateMatch || !timeMatch) return null;

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  const second = Number(timeMatch[3] ?? '0');

  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59 || second < 0 || second > 59) return null;

  const constructed = new Date(year, month - 1, day, hour, minute, second, 0);
  if (
    Number.isNaN(constructed.getTime()) ||
    constructed.getFullYear() !== year ||
    constructed.getMonth() !== month - 1 ||
    constructed.getDate() !== day
  ) {
    return null;
  }

  return constructed.getTime();
}

export function getRelativeDayLabel(targetMs: number, referenceMs = Date.now()): string {
  const targetDate = new Date(targetMs);
  const refDate = new Date(referenceMs);
  const targetStart = new Date(
    targetDate.getFullYear(),
    targetDate.getMonth(),
    targetDate.getDate()
  ).getTime();
  const refStart = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate()).getTime();
  const diffDays = Math.round((refStart - targetStart) / (24 * 60 * 60 * 1000));

  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays > 1) return `${diffDays} days ago`;
  if (diffDays === -1) return 'Tomorrow (Future)';
  return `In ${Math.abs(diffDays)} days (Future)`;
}

export function getStartOfTodayMs(referenceMs = Date.now()): number {
  const d = new Date(referenceMs);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export function getDateKeyDaysAgo(daysAgo: number, referenceMs = Date.now()): string {
  const d = new Date(referenceMs);
  d.setDate(d.getDate() - daysAgo);
  return formatLocalDateKey(d.getTime());
}
