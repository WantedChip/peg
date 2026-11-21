/**
 * src/core/timing.ts
 *
 * Core Venue Timing & IST Rollover Engine for Peg.
 *
 * Adheres to:
 * - G1: Never Fabricate Data (unknown/missing hours explicitly return { status: 'unknown' }).
 * - G8: Time is Asia/Kolkata (IST = UTC+05:30). Timestamps stored as ISO 8601 UTC strings.
 *       Opening hours stored as local minutes from 00:00 (0 <= open_min < 1440).
 *       Post-midnight closing hours represented with close_min > 1440 (e.g. 1530 = 01:30 AM next day).
 * - G12: Pure domain calculation engine isolated from React and DOM, 100% unit tested.
 */

import type { VenueHoursBlock } from './types';
export type { VenueHoursBlock };

// ---------------------------------------------------------------------------
// 1. Constants & Types
// ---------------------------------------------------------------------------

export const IST_OFFSET_MINUTES = 330; // UTC+05:30
export const IST_OFFSET_MS = IST_OFFSET_MINUTES * 60 * 1000;
export const MINUTES_IN_DAY = 1440;
export const DOW_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export type DayOfWeek = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0=Monday ... 6=Sunday

export type CompactDayHours = [number, number][]; // Array of [open_min, close_min]
export type CompactVenueHours = CompactDayHours[]; // 7 elements, index 0..6

export type VenueHoursInput =
  | VenueHoursBlock[]
  | [number, number][][]
  | null
  | undefined;

export interface IstTime {
  dow: number; // 0=Monday ... 6=Sunday
  minutes: number; // 0 <= minutes < 1440
}

export type TimeReference =
  | Date
  | string
  | number
  | { dow: number; minutes: number };

export type TimingStatusType = 'open' | 'closing_soon' | 'closed' | 'unknown';

export interface TimingStatusResult {
  status: TimingStatusType; // 'open' | 'closing_soon' | 'closed' | 'unknown'
  state: TimingStatusType; // Backwards-compatible alias for existing UI callers
  label: string; // 'Open' | 'Closed' | 'Closes in X min' | 'Hours unverified' | 'Dry day: licensed venues closed'
  isOpen: boolean; // true for 'open' & 'closing_soon'; false for 'closed' & 'unknown'
  isClosingSoon: boolean; // true if 'closing_soon'
  closesInMin?: number; // Remaining minutes until close if open or closing soon
  closingTime?: number | null; // Close minutes on current reference timeline (e.g. 1530 or 90)
  closingTimeFormatted?: string | null; // e.g. '01:30 AM'
  todayHoursLabel?: string; // Formatted schedule string for today (e.g. '12:00 PM – 12:00 AM')
  isDryDay?: boolean; // true if closed due to government-mandated dry day
}

export interface NextOpeningTime {
  dow: number; // 0=Monday ... 6=Sunday
  minutes: number; // open_min from 00:00
  formatted: string; // e.g. '06:00 PM'
  dayName: string; // e.g. 'Mon'
  daysAway: number; // 0 for later today, 1 for tomorrow, etc.
}

// ---------------------------------------------------------------------------
// 2. Timezone & Time Formatting Helpers
// ---------------------------------------------------------------------------

/**
 * Converts a Date, timestamp, ISO string, or { dow, minutes } object into IST
 * day-of-week (0=Monday ... 6=Sunday) and minutes from 00:00 (0 <= minutes < 1440).
 */
export function getIstNow(reference: TimeReference = new Date()): IstTime {
  if (
    typeof reference === 'object' &&
    reference !== null &&
    'dow' in reference &&
    'minutes' in reference
  ) {
    const rawDow = Math.floor(reference.dow);
    const rawMinutes = Math.floor(reference.minutes);
    const dow = ((rawDow % 7) + 7) % 7;
    const minutes = ((rawMinutes % MINUTES_IN_DAY) + MINUTES_IN_DAY) % MINUTES_IN_DAY;
    return { dow, minutes };
  }

  const date =
    typeof reference === 'string' || typeof reference === 'number'
      ? new Date(reference)
      : reference;

  if (isNaN(date.getTime())) {
    throw new TypeError(`Invalid date reference provided to getIstNow: ${String(reference)}`);
  }

  const istDate = new Date(date.getTime() + IST_OFFSET_MS);
  const utcDof = istDate.getUTCDay(); // 0 is Sunday, 1 is Monday ... 6 is Saturday
  const dow = (utcDof + 6) % 7; // 0=Monday ... 6=Sunday
  const minutes = istDate.getUTCHours() * 60 + istDate.getUTCMinutes();
  return { dow, minutes };
}

/**
 * Formats minutes from 00:00 into 12-hour AM/PM string (e.g. 720 -> '12:00 PM', 1530 -> '01:30 AM').
 */
export function formatTimeMinutes(minutes: number): string {
  const normMin = ((Math.floor(minutes) % MINUTES_IN_DAY) + MINUTES_IN_DAY) % MINUTES_IN_DAY;
  const hour24 = Math.floor(normMin / 60);
  const mins = normMin % 60;
  const period = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  const minPad = mins.toString().padStart(2, '0');
  return `${hour12.toString().padStart(2, '0')}:${minPad} ${period}`;
}

/**
 * Decodes a 7-bit DOW mask into a friendly string (e.g. 127 -> 'Daily', 31 -> 'Mon–Fri').
 * Bit 0 = Monday (1), Bit 1 = Tuesday (2), ..., Bit 6 = Sunday (64).
 */
export function decodeDowMask(mask: number): string {
  if (mask === 127) return 'Daily';
  if (mask === 31) return 'Mon–Fri';
  if (mask === 96) return 'Sat–Sun';
  if (mask === 15) return 'Mon–Thu';
  if (mask === 112) return 'Thu–Sun';

  const days: string[] = [];
  for (let i = 0; i < 7; i++) {
    if ((mask & (1 << i)) !== 0) {
      days.push(DOW_NAMES[i]);
    }
  }
  return days.join(', ');
}

// ---------------------------------------------------------------------------
// 3. Operating Hours Normalization
// ---------------------------------------------------------------------------

/**
 * Normalizes either VenueHoursBlock[] or compact [number, number][][] into a unified
 * 7-day array of intervals [[open_min, close_min], ...], indexed by DOW (0=Mon ... 6=Sun).
 * Returns null if hours are null, undefined, empty, or have zero valid blocks.
 */
export function normalizeHours(hours: VenueHoursInput): [number, number][][] | null {
  if (!hours || !Array.isArray(hours) || hours.length === 0) {
    return null;
  }

  // Case A: Compact array indexed by DOW (length 7)
  if (hours.length === 7 && Array.isArray(hours[0])) {
    const compact = hours as [number, number][][];
    let totalIntervals = 0;
    const validated: [number, number][][] = [[], [], [], [], [], [], []];

    for (let d = 0; d < 7; d++) {
      const dayIntervals = compact[d];
      if (Array.isArray(dayIntervals)) {
        for (const interval of dayIntervals) {
          if (
            Array.isArray(interval) &&
            interval.length >= 2 &&
            typeof interval[0] === 'number' &&
            typeof interval[1] === 'number'
          ) {
            validated[d].push([interval[0], interval[1]]);
            totalIntervals++;
          }
        }
      }
    }

    return totalIntervals > 0 ? validated : null;
  }

  // Case B: Array of VenueHoursBlock objects
  if (typeof hours[0] === 'object' && hours[0] !== null && 'dow' in hours[0]) {
    const blocks = hours as VenueHoursBlock[];
    const result: [number, number][][] = [[], [], [], [], [], [], []];
    let validCount = 0;

    for (const b of blocks) {
      if (
        typeof b.dow === 'number' &&
        b.dow >= 0 &&
        b.dow <= 6 &&
        typeof b.open_min === 'number' &&
        typeof b.close_min === 'number'
      ) {
        result[b.dow].push([b.open_min, b.close_min]);
        validCount++;
      }
    }

    return validCount > 0 ? result : null;
  }

  return null;
}

/**
 * Formats today's hours into a human-readable string (e.g. '12:00 PM – 12:00 AM').
 * Returns undefined if hours are unknown or no intervals are scheduled for today.
 */
export function formatTodayHours(
  hours: VenueHoursInput,
  now: TimeReference = new Date()
): string | undefined {
  const schedule = normalizeHours(hours);
  if (!schedule) return undefined;

  const { dow } = getIstNow(now);
  const todayIntervals = schedule[dow] || [];
  if (todayIntervals.length === 0) return undefined;

  return todayIntervals
    .map(([open, close]) => `${formatTimeMinutes(open)} – ${formatTimeMinutes(close)}`)
    .join(', ');
}

// ---------------------------------------------------------------------------
// 4. Core Calculation Engines
// ---------------------------------------------------------------------------

interface ActiveShift {
  remainingMin: number;
  closingTimeMin: number; // minutes from reference today's 00:00 (e.g. 1530 if tonight, 90 if spillover)
  closingTimeFormatted: string;
}

/**
 * Internal evaluator that finds the currently active operating shift (if any),
 * accounting for both post-midnight spillover from yesterday and active shifts today.
 */
function findActiveShift(
  schedule: [number, number][][],
  dow: number,
  minutes: number
): ActiveShift | null {
  let activeShift: ActiveShift | null = null;

  // 1. Check yesterday's spillover (e.g. Sunday shift closing at 01:30 AM Monday)
  const prevDow = (dow + 6) % 7;
  const prevIntervals = schedule[prevDow] || [];
  for (const [, prevClose] of prevIntervals) {
    if (prevClose > MINUTES_IN_DAY) {
      const spilloverCloseMin = prevClose - MINUTES_IN_DAY;
      if (minutes < spilloverCloseMin) {
        const remainingMin = spilloverCloseMin - minutes;
        const candidate: ActiveShift = {
          remainingMin,
          closingTimeMin: spilloverCloseMin,
          closingTimeFormatted: formatTimeMinutes(prevClose),
        };
        if (!activeShift || candidate.remainingMin > activeShift.remainingMin) {
          activeShift = candidate;
        }
      }
    }
  }

  // 2. Check today's active intervals
  const todayIntervals = schedule[dow] || [];
  for (const [openMin, closeMin] of todayIntervals) {
    if (minutes >= openMin && minutes < closeMin) {
      const remainingMin = closeMin - minutes;
      const candidate: ActiveShift = {
        remainingMin,
        closingTimeMin: closeMin,
        closingTimeFormatted: formatTimeMinutes(closeMin),
      };
      if (!activeShift || candidate.remainingMin > activeShift.remainingMin) {
        activeShift = candidate;
      }
    }
  }

  return activeShift;
}

/**
 * Returns true if the venue is currently open (either during regular hours or
 * from yesterday's post-midnight rollover).
 *
 * Excludes unknown or null hours by returning false, ensuring they are excluded
 * from open-now search filters.
 *
 * If isDryDay is true, licensed venues are legally closed, returning false.
 */
export function isVenueOpen(
  hours: VenueHoursInput,
  now: TimeReference = new Date(),
  isDryDay: boolean = false
): boolean {
  if (isDryDay) return false;
  const schedule = normalizeHours(hours);
  if (!schedule) return false;

  const { dow, minutes } = getIstNow(now);
  const activeShift = findActiveShift(schedule, dow, minutes);
  return activeShift !== null;
}

/**
 * Returns the closing time in minutes from 00:00 for the currently active shift,
 * or null if the venue is currently closed or hours are unknown.
 *
 * For regular shifts closing today or tonight, returns close_min (e.g. 1440 or 1530).
 * For yesterday's spillover shifts active past midnight, returns the spillover close minute (e.g. 90).
 */
export function getVenueClosingTime(
  hours: VenueHoursInput,
  now: TimeReference = new Date()
): number | null {
  const schedule = normalizeHours(hours);
  if (!schedule) return null;

  const { dow, minutes } = getIstNow(now);
  const activeShift = findActiveShift(schedule, dow, minutes);
  return activeShift ? activeShift.closingTimeMin : null;
}

/**
 * Returns the formatted closing time string (e.g. '01:30 AM', '12:00 AM') for the
 * currently active shift, or null if the venue is closed or hours are unknown.
 */
export function getVenueClosingTimeFormatted(
  hours: VenueHoursInput,
  now: TimeReference = new Date()
): string | null {
  const schedule = normalizeHours(hours);
  if (!schedule) return null;

  const { dow, minutes } = getIstNow(now);
  const activeShift = findActiveShift(schedule, dow, minutes);
  return activeShift ? activeShift.closingTimeFormatted : null;
}

/**
 * Returns true if the venue is currently open AND will close within thresholdMin minutes
 * (default: 60 minutes). Returns false if closed, closing in > thresholdMin, or hours unknown.
 */
export function isClosingSoon(
  hours: VenueHoursInput,
  now: TimeReference = new Date(),
  thresholdMin: number = 60
): boolean {
  const schedule = normalizeHours(hours);
  if (!schedule) return false;

  const { dow, minutes } = getIstNow(now);
  const activeShift = findActiveShift(schedule, dow, minutes);
  if (!activeShift) return false;

  return activeShift.remainingMin <= thresholdMin && activeShift.remainingMin > 0;
}

/**
 * Evaluates the full timing status of a venue given its hours schedule and reference time.
 *
 * If isDryDay is true, overrides status to 'closed' and label to 'Dry day: licensed venues closed'.
 *
 * Returns:
 * - status: 'unknown' for null, undefined, or empty schedules.
 * - status: 'open' if currently open with > thresholdMin remaining.
 * - status: 'closing_soon' if currently open with <= thresholdMin remaining.
 * - status: 'closed' if outside operating shifts or active dry day.
 */
export function getTimingStatus(
  hours: VenueHoursInput,
  now: TimeReference = new Date(),
  thresholdMinOrOptions: number | { thresholdMin?: number; isDryDay?: boolean } = 60,
  isDryDayParam?: boolean
): TimingStatusResult {
  let thresholdMin = 60;
  let isDryDay = false;

  if (typeof thresholdMinOrOptions === 'number') {
    thresholdMin = thresholdMinOrOptions;
    isDryDay = Boolean(isDryDayParam);
  } else if (thresholdMinOrOptions && typeof thresholdMinOrOptions === 'object') {
    thresholdMin = thresholdMinOrOptions.thresholdMin ?? 60;
    isDryDay = Boolean(thresholdMinOrOptions.isDryDay);
  }

  const todayHoursLabel = formatTodayHours(hours, now);

  if (isDryDay) {
    return {
      status: 'closed',
      state: 'closed',
      label: 'Dry day: licensed venues closed',
      isOpen: false,
      isClosingSoon: false,
      closesInMin: undefined,
      closingTime: null,
      closingTimeFormatted: null,
      todayHoursLabel,
      isDryDay: true,
    };
  }

  const schedule = normalizeHours(hours);
  if (!schedule) {
    return {
      status: 'unknown',
      state: 'unknown',
      label: 'Hours unverified',
      isOpen: false,
      isClosingSoon: false,
      closesInMin: undefined,
      closingTime: null,
      closingTimeFormatted: null,
      todayHoursLabel,
    };
  }

  const { dow, minutes } = getIstNow(now);
  const activeShift = findActiveShift(schedule, dow, minutes);

  if (activeShift) {
    const isSoon = activeShift.remainingMin <= thresholdMin && activeShift.remainingMin > 0;
    const status: TimingStatusType = isSoon ? 'closing_soon' : 'open';
    const label = isSoon ? `Closes in ${activeShift.remainingMin} min` : 'Open';

    return {
      status,
      state: status,
      label,
      isOpen: true,
      isClosingSoon: isSoon,
      closesInMin: activeShift.remainingMin,
      closingTime: activeShift.closingTimeMin,
      closingTimeFormatted: activeShift.closingTimeFormatted,
      todayHoursLabel,
    };
  }

  return {
    status: 'closed',
    state: 'closed',
    label: 'Closed',
    isOpen: false,
    isClosingSoon: false,
    closesInMin: undefined,
    closingTime: null,
    closingTimeFormatted: null,
    todayHoursLabel,
  };
}

/**
 * Alias for getTimingStatus.
 */
export const getVenueTimingStatus = getTimingStatus;

/**
 * Finds the next upcoming opening time if the venue is currently closed,
 * scanning up to 7 days ahead. Returns null if venue is unknown or has no schedule.
 */
export function getNextOpeningTime(
  hours: VenueHoursInput,
  now: TimeReference = new Date()
): NextOpeningTime | null {
  const schedule = normalizeHours(hours);
  if (!schedule) return null;

  const { dow, minutes } = getIstNow(now);

  // 1. Check later today
  const todayIntervals = schedule[dow] || [];
  for (const [openMin] of todayIntervals) {
    if (openMin > minutes) {
      return {
        dow,
        minutes: openMin,
        formatted: formatTimeMinutes(openMin),
        dayName: DOW_NAMES[dow],
        daysAway: 0,
      };
    }
  }

  // 2. Check next 6 days
  for (let offset = 1; offset <= 7; offset++) {
    const targetDow = (dow + offset) % 7;
    const intervals = schedule[targetDow] || [];
    if (intervals.length > 0) {
      // Pick the earliest opening block on that day
      let earliestOpen = intervals[0][0];
      for (const [open] of intervals) {
        if (open < earliestOpen) earliestOpen = open;
      }
      return {
        dow: targetDow,
        minutes: earliestOpen,
        formatted: formatTimeMinutes(earliestOpen),
        dayName: DOW_NAMES[targetDow],
        daysAway: offset,
      };
    }
  }

  return null;
}

// ---------------------------------------------------------------------------
// 7. Happy Hour Timing Evaluation
// ---------------------------------------------------------------------------

export interface HappyHourTimingLike {
  id?: string;
  dow_mask?: number;
  dowMask?: number;
  start_min?: number;
  startMin?: number;
  start?: number;
  end_min?: number;
  endMin?: number;
  end?: number;
  summary?: string;
  rule_type?: string;
  ruleType?: string;
  applies_category?: string | null;
  appliesCategory?: string | null;
  verified_at?: string | null;
  verifiedAt?: string | null;
}

/**
 * Evaluates whether a happy hour rule is active at the given reference time in IST.
 * If isDryDay is true, returns false (Rule G1/G8: alcohol venues and offers closed on dry days).
 */
export function isHappyHourActive(
  hh: HappyHourTimingLike | null | undefined,
  reference: TimeReference = new Date(),
  isDryDay = false
): boolean {
  if (!hh || isDryDay) return false;

  const mask = hh.dowMask ?? hh.dow_mask ?? 0;
  const start = hh.startMin ?? hh.start_min ?? hh.start ?? 0;
  let end = hh.endMin ?? hh.end_min ?? hh.end ?? 0;

  if (mask === 0) return false;

  // Handle post-midnight representations where end < start (e.g. start=1320, end=90)
  if (end < start) {
    end += MINUTES_IN_DAY;
  }
  if (end <= start) return false;

  const { dow, minutes } = getIstNow(reference);

  // Case 1: Same-day window where end <= 1440
  if (end <= MINUTES_IN_DAY) {
    const dayMatches = (mask & (1 << dow)) !== 0;
    return dayMatches && minutes >= start && minutes < end;
  }

  // Case 2: Post-midnight window where end > 1440
  // Part A: Current time is on start day before midnight
  const todayMatches = (mask & (1 << dow)) !== 0;
  if (todayMatches && minutes >= start) {
    return true;
  }

  // Part B: Current time is on next day after midnight
  const prevDow = ((dow - 1) % 7 + 7) % 7;
  const yesterdayMatches = (mask & (1 << prevDow)) !== 0;
  const effectiveMinutes = minutes + MINUTES_IN_DAY;
  if (yesterdayMatches && effectiveMinutes < end) {
    return true;
  }

  return false;
}

/**
 * Filters a list of happy hour rules to return only those currently active in IST.
 */
export function getActiveHappyHours<T extends HappyHourTimingLike>(
  happyHours: T[] | null | undefined,
  reference: TimeReference = new Date(),
  isDryDay = false
): T[] {
  if (!happyHours || !Array.isArray(happyHours) || isDryDay) return [];
  return happyHours.filter((hh) => isHappyHourActive(hh, reference, isDryDay));
}

/**
 * Calculates remaining active minutes for an active happy hour rule.
 * Returns null if not currently active.
 */
export function getHappyHourRemainingMinutes(
  hh: HappyHourTimingLike | null | undefined,
  reference: TimeReference = new Date(),
  isDryDay = false
): number | null {
  if (!hh || !isHappyHourActive(hh, reference, isDryDay)) return null;

  const start = hh.startMin ?? hh.start_min ?? hh.start ?? 0;
  let end = hh.endMin ?? hh.end_min ?? hh.end ?? 0;
  if (end < start) end += MINUTES_IN_DAY;

  const { minutes } = getIstNow(reference);

  if (end <= MINUTES_IN_DAY) {
    return Math.max(0, end - minutes);
  }

  // If before midnight:
  if (minutes >= start) {
    return Math.max(0, end - minutes);
  }

  // If after midnight:
  return Math.max(0, end - (minutes + MINUTES_IN_DAY));
}

