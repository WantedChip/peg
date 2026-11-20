/**
 * src/app/ui/timingUtils.ts
 *
 * IST (Asia/Kolkata, UTC+05:30) timing calculation utilities for PEG venue cards & detail modals.
 * Adheres to G8 (Time is Asia/Kolkata, minutes from 00:00).
 */

import type { VenueHoursBlock } from '../../core/types';

export interface TimingStatusResult {
  state: 'open' | 'closing_soon' | 'closed' | 'unknown';
  label: string; // 'Open' | 'Closed' | 'Closes in X min' | 'Hours unverified'
  closesInMin?: number;
  todayHoursLabel?: string;
}

const DOW_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/**
 * Converts a Date object into IST day-of-week (0=Mon ... 6=Sun) and minutes from 00:00.
 */
export function getIstNow(date: Date = new Date()): { dow: number; minutes: number } {
  // IST is UTC+05:30 (330 minutes)
  const istOffsetMs = 330 * 60 * 1000;
  const istDate = new Date(date.getTime() + istOffsetMs);
  const utcDof = istDate.getUTCDay(); // 0 is Sunday, 1 is Monday ...
  const dow = (utcDof + 6) % 7; // 0=Monday ... 6=Sunday
  const minutes = istDate.getUTCHours() * 60 + istDate.getUTCMinutes();
  return { dow, minutes };
}

/**
 * Formats minutes from 00:00 into 12-hour AM/PM string (e.g. 720 -> '12:00 PM', 1530 -> '01:30 AM').
 */
export function formatTimeMinutes(minutes: number): string {
  const normMin = ((minutes % 1440) + 1440) % 1440;
  const hour24 = Math.floor(normMin / 60);
  const mins = normMin % 60;
  const period = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  const minPad = mins.toString().padStart(2, '0');
  return `${hour12.toString().padStart(2, '0')}:${minPad} ${period}`;
}

/**
 * Decodes a 7-bit DOW mask into a friendly string (e.g. 127 -> 'Daily', 31 -> 'Mon–Fri').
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

/**
 * Normalizes either VenueHoursBlock[] or IndexVenue.h into a unified 7-day array of intervals.
 */
function normalizeHours(
  hours: VenueHoursBlock[] | [number, number][][] | null | undefined
): [number, number][][] | null {
  if (!hours) return null;

  if (Array.isArray(hours) && hours.length === 7 && Array.isArray(hours[0])) {
    return hours as [number, number][][];
  }

  if (Array.isArray(hours) && hours.length > 0 && 'dow' in hours[0]) {
    const blocks = hours as VenueHoursBlock[];
    const result: [number, number][][] = [[], [], [], [], [], [], []];
    for (const b of blocks) {
      if (b.dow >= 0 && b.dow <= 6) {
        result[b.dow].push([b.open_min, b.close_min]);
      }
    }
    return result;
  }

  return null;
}

/**
 * Evaluates the current timing status of a venue given its hours schedule and reference date.
 */
export function getTimingStatus(
  hours: VenueHoursBlock[] | [number, number][][] | null | undefined,
  referenceDate: Date = new Date()
): TimingStatusResult {
  const schedule = normalizeHours(hours);
  if (!schedule || schedule.every((day) => day.length === 0)) {
    return {
      state: 'unknown',
      label: 'Hours unverified',
    };
  }

  const { dow, minutes } = getIstNow(referenceDate);

  // Check today's formatted hours for display
  const todayIntervals = schedule[dow] || [];
  const todayHoursLabel =
    todayIntervals.length > 0
      ? todayIntervals
          .map(([open, close]) => `${formatTimeMinutes(open)} – ${formatTimeMinutes(close)}`)
          .join(', ')
      : undefined;

  // 1. Check if open from PREVIOUS day's spillover (e.g. Wednesday night shift closing 01:30 AM Thursday)
  const prevDow = (dow + 6) % 7;
  const prevIntervals = schedule[prevDow] || [];
  for (const [, prevClose] of prevIntervals) {
    if (prevClose > 1440) {
      const spilloverCloseMin = prevClose - 1440;
      if (minutes < spilloverCloseMin) {
        const remainingMin = spilloverCloseMin - minutes;
        if (remainingMin <= 60) {
          return {
            state: 'closing_soon',
            label: `Closes in ${remainingMin} min`,
            closesInMin: remainingMin,
            todayHoursLabel,
          };
        }
        return {
          state: 'open',
          label: 'Open',
          closesInMin: remainingMin,
          todayHoursLabel,
        };
      }
    }
  }

  // 2. Check today's active intervals
  for (const [openMin, closeMin] of todayIntervals) {
    if (minutes >= openMin && minutes < closeMin) {
      const remainingMin = closeMin - minutes;
      if (remainingMin <= 60) {
        return {
          state: 'closing_soon',
          label: `Closes in ${remainingMin} min`,
          closesInMin: remainingMin,
          todayHoursLabel,
        };
      }
      return {
        state: 'open',
        label: 'Open',
        closesInMin: remainingMin,
        todayHoursLabel,
      };
    }
  }

  // 3. Venue is currently closed
  return {
    state: 'closed',
    label: 'Closed',
    todayHoursLabel,
  };
}
