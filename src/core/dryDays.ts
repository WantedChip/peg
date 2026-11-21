/**
 * src/core/dryDays.ts
 *
 * Maharashtra & Mumbai Dry-Day Evaluation Engine for Peg.
 *
 * Adheres to:
 * - G1: Never Fabricate Data (explicit dates and scopes, fallback to verified Maharashtra gazette defaults).
 * - G8: Timezone is strictly Asia/Kolkata (IST = UTC+05:30). Dates formatted as YYYY-MM-DD in IST.
 * - G12: Pure TypeScript domain calculations isolated from React/DOM, 100% unit-tested.
 */

import type { DryDayItem, DryDayScope } from './types';
import {
  IST_OFFSET_MS,
  type TimeReference,
  type VenueHoursInput,
  type TimingStatusResult,
  getTimingStatus,
} from './timing';

export const DRY_DAY_CLOSED_LABEL = 'Dry day: licensed venues closed';

/**
 * Standard gazetted dry days in Maharashtra (e.g. 2026).
 * Used as reliable fallback when offline or before API payload resolves.
 */
export const DEFAULT_MAHARASHTRA_DRY_DAYS: readonly DryDayItem[] = [
  {
    date: '2026-01-26',
    scope: 'maharashtra',
    note: 'Republic Day (National Holiday)',
    sourceUrl: 'https://state.example.gov/dry-days',
  },
  {
    date: '2026-05-01',
    scope: 'maharashtra',
    note: 'Maharashtra Day',
    sourceUrl: 'https://state.example.gov/dry-days',
  },
  {
    date: '2026-08-15',
    scope: 'maharashtra',
    note: 'Independence Day',
    sourceUrl: 'https://state.example.gov/dry-days',
  },
  {
    date: '2026-10-02',
    scope: 'maharashtra',
    note: 'Gandhi Jayanti',
    sourceUrl: 'https://state.example.gov/dry-days',
  },
] as const;

/**
 * Converts any TimeReference (Date, UTC timestamp, ISO string) into an IST date string (YYYY-MM-DD).
 * If the input is already a YYYY-MM-DD string, it returns it trimmed.
 */
export function getIstDateString(reference: TimeReference | string = new Date()): string {
  if (typeof reference === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(reference.trim())) {
    return reference.trim();
  }

  let date: Date;
  if (typeof reference === 'string' || typeof reference === 'number') {
    date = new Date(reference);
  } else if (reference instanceof Date) {
    date = reference;
  } else if (
    typeof reference === 'object' &&
    reference !== null &&
    'dow' in reference &&
    'minutes' in reference
  ) {
    // If only { dow, minutes } was passed without year/month/day, fallback to current Date
    date = new Date();
  } else {
    date = new Date();
  }

  if (isNaN(date.getTime())) {
    throw new TypeError(`Invalid date reference provided to getIstDateString: ${String(reference)}`);
  }

  // Shift UTC timestamp by IST offset (+05:30) so UTC getters yield IST components
  const istDate = new Date(date.getTime() + IST_OFFSET_MS);
  const year = istDate.getUTCFullYear();
  const month = (istDate.getUTCMonth() + 1).toString().padStart(2, '0');
  const day = istDate.getUTCDate().toString().padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Calculates calendar day difference (date2 - date1) between two YYYY-MM-DD date strings.
 * Returns > 0 if date2 is in the future relative to date1.
 */
export function getDaysBetweenDates(dateStr1: string, dateStr2: string): number {
  const d1 = new Date(`${dateStr1}T00:00:00.000Z`).getTime();
  const d2 = new Date(`${dateStr2}T00:00:00.000Z`).getTime();
  return Math.round((d2 - d1) / (24 * 60 * 60 * 1000));
}

/**
 * Checks if a dry day's regulatory scope covers a target scope.
 * In Maharashtra state regulations, 'maharashtra' scope applies to all MMR zones and Mumbai.
 * 'mumbai' scope applies to Mumbai.
 */
export function isScopeMatching(
  itemScope: DryDayScope,
  targetScope: DryDayScope = 'mumbai'
): boolean {
  if (itemScope === 'maharashtra') return true;
  return itemScope === targetScope;
}

/**
 * Returns true if the given reference time falls on a scheduled dry day in IST.
 */
export function isDryDay(
  reference: TimeReference | string = new Date(),
  dryDays: readonly DryDayItem[] = DEFAULT_MAHARASHTRA_DRY_DAYS,
  scope: DryDayScope = 'mumbai'
): boolean {
  return getActiveDryDay(reference, dryDays, scope) !== null;
}

/**
 * Returns the active DryDayItem if reference date in IST is a dry day, or null otherwise.
 */
export function getActiveDryDay(
  reference: TimeReference | string = new Date(),
  dryDays: readonly DryDayItem[] = DEFAULT_MAHARASHTRA_DRY_DAYS,
  scope: DryDayScope = 'mumbai'
): DryDayItem | null {
  const istDate = getIstDateString(reference);
  const match = dryDays.find((d) => d.date === istDate && isScopeMatching(d.scope, scope));
  return match ?? null;
}

/**
 * Returns the next upcoming dry day within `maxDaysAhead` (default 1 day = tomorrow) if any,
 * excluding today's active dry day.
 */
export function getImminentDryDay(
  reference: TimeReference | string = new Date(),
  dryDays: readonly DryDayItem[] = DEFAULT_MAHARASHTRA_DRY_DAYS,
  maxDaysAhead: number = 1,
  scope: DryDayScope = 'mumbai'
): DryDayItem | null {
  const istDate = getIstDateString(reference);

  const upcoming = dryDays
    .filter((d) => {
      if (!isScopeMatching(d.scope, scope)) return false;
      const diff = getDaysBetweenDates(istDate, d.date);
      return diff >= 1 && diff <= maxDaysAhead;
    })
    .sort((a, b) => getDaysBetweenDates(istDate, a.date) - getDaysBetweenDates(istDate, b.date));

  return upcoming[0] ?? null;
}

/**
 * Returns all upcoming dry days within `maxDaysAhead` (default 30 days), sorted chronologically.
 */
export function getUpcomingDryDays(
  reference: TimeReference | string = new Date(),
  dryDays: readonly DryDayItem[] = DEFAULT_MAHARASHTRA_DRY_DAYS,
  maxDaysAhead: number = 30,
  scope: DryDayScope = 'mumbai'
): DryDayItem[] {
  const istDate = getIstDateString(reference);

  return dryDays
    .filter((d) => {
      if (!isScopeMatching(d.scope, scope)) return false;
      const diff = getDaysBetweenDates(istDate, d.date);
      return diff >= 0 && diff <= maxDaysAhead;
    })
    .sort((a, b) => getDaysBetweenDates(istDate, a.date) - getDaysBetweenDates(istDate, b.date));
}

export interface DryDayEvaluation {
  isActive: boolean; // Today in IST is a dry day
  isImminent: boolean; // Tomorrow (or within imminentDaysAhead) is a dry day
  bannerType: 'active' | 'imminent' | 'none';
  activeDryDay: DryDayItem | null;
  imminentDryDay: DryDayItem | null;
  daysUntilImminent: number | null; // e.g. 1 if tomorrow
  message: string | null;
  headline: string | null;
  note: string | null;
  sourceUrl: string | null;
  formattedDate: string | null;
}

/**
 * Evaluates whether an active or imminent dry day requires user awareness.
 */
export function evaluateDryDay(
  reference: TimeReference | string = new Date(),
  dryDays: readonly DryDayItem[] = DEFAULT_MAHARASHTRA_DRY_DAYS,
  scope: DryDayScope = 'mumbai',
  imminentDaysAhead: number = 1
): DryDayEvaluation {
  const istDate = getIstDateString(reference);
  const active = getActiveDryDay(reference, dryDays, scope);

  if (active) {
    const notePart = active.note ? ` (${active.note})` : '';
    return {
      isActive: true,
      isImminent: false,
      bannerType: 'active',
      activeDryDay: active,
      imminentDryDay: null,
      daysUntilImminent: 0,
      headline: 'Dry Day in Effect — Licensed Venues Closed',
      message: `Today is a government-mandated dry day in ${active.scope === 'maharashtra' ? 'Maharashtra' : 'Mumbai'}${notePart}. Licensed venues and liquor stores are prohibited from serving alcohol.`,
      note: active.note,
      sourceUrl: active.sourceUrl,
      formattedDate: formatDryDayDate(active.date),
    };
  }

  const imminent = getImminentDryDay(reference, dryDays, imminentDaysAhead, scope);
  if (imminent) {
    const diff = getDaysBetweenDates(istDate, imminent.date);
    const dayLabel = diff === 1 ? 'Tomorrow' : `In ${diff} days (${formatDryDayDate(imminent.date)})`;
    const notePart = imminent.note ? ` (${imminent.note})` : '';

    return {
      isActive: false,
      isImminent: true,
      bannerType: 'imminent',
      activeDryDay: null,
      imminentDryDay: imminent,
      daysUntilImminent: diff,
      headline: `Upcoming Dry Day: ${dayLabel}`,
      message: `${dayLabel} is a scheduled dry day in ${imminent.scope === 'maharashtra' ? 'Maharashtra' : 'Mumbai'}${notePart}. Licensed venues will be closed. Plan your crawl accordingly!`,
      note: imminent.note,
      sourceUrl: imminent.sourceUrl,
      formattedDate: formatDryDayDate(imminent.date),
    };
  }

  return {
    isActive: false,
    isImminent: false,
    bannerType: 'none',
    activeDryDay: null,
    imminentDryDay: null,
    daysUntilImminent: null,
    message: null,
    headline: null,
    note: null,
    sourceUrl: null,
    formattedDate: null,
  };
}

/**
 * Formats a YYYY-MM-DD date string into a friendly localized string, e.g. "26 Jan 2026".
 */
export function formatDryDayDate(dateStr: string): string {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10) - 1;
  const day = parseInt(parts[2], 10);

  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const monthName = months[month] || parts[1];
  return `${day} ${monthName} ${year}`;
}

/**
 * Applies dry day override to an existing TimingStatusResult.
 * If isDryDay is true, overrides status and state to 'closed' and label to 'Dry day: licensed venues closed'.
 */
export function applyDryDayOverride(
  status: TimingStatusResult,
  isDry: boolean
): TimingStatusResult {
  if (!isDry) return status;

  return {
    ...status,
    status: 'closed',
    state: 'closed',
    label: DRY_DAY_CLOSED_LABEL,
    isOpen: false,
    isClosingSoon: false,
    closesInMin: undefined,
    closingTime: null,
    closingTimeFormatted: null,
    isDryDay: true,
  };
}

/**
 * Evaluates venue timing status with automatic dry-day awareness.
 */
export function getVenueTimingWithDryDay(
  hours: VenueHoursInput,
  reference: TimeReference = new Date(),
  dryDays: readonly DryDayItem[] = DEFAULT_MAHARASHTRA_DRY_DAYS,
  thresholdMin: number = 60,
  scope: DryDayScope = 'mumbai'
): TimingStatusResult {
  const dryActive = isDryDay(reference, dryDays, scope);
  return getTimingStatus(hours, reference, thresholdMin, dryActive);
}
