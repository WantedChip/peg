/**
 * src/core/timing.test.ts
 *
 * Comprehensive unit test suite for Peg's Core Venue Timing & IST Rollover Engine.
 *
 * Verifies:
 * - 100% code coverage across src/core/timing.ts.
 * - Accurate IST conversion (UTC+05:30), day-of-week indexing (0=Mon ... 6=Sun), and time formatting.
 * - Regular daytime and evening operating blocks.
 * - Post-midnight hours (close_min > 1440, e.g. 1530 = 01:30 AM next day).
 * - Sunday-to-Monday and cross-day rollover transitions.
 * - Multi-block split shifts (e.g. lunch + dinner/nightclub).
 * - Exact boundary minute checks (inclusive open_min, exclusive close_min, 60-min threshold).
 * - Strict handling of null, undefined, empty, and unverified hours:
 *   returns { status: 'unknown' } and evaluates to false in isVenueOpen (excluded from open-now filters).
 */

import { describe, it, expect } from 'vitest';
import {
  getIstNow,
  formatTimeMinutes,
  decodeDowMask,
  normalizeHours,
  formatTodayHours,
  isVenueOpen,
  getVenueClosingTime,
  getVenueClosingTimeFormatted,
  isClosingSoon,
  getTimingStatus,
  getVenueTimingStatus,
  getNextOpeningTime,
  isHappyHourActive,
  getActiveHappyHours,
  getHappyHourRemainingMinutes,
  IST_OFFSET_MINUTES,
  IST_OFFSET_MS,
  MINUTES_IN_DAY,
  DOW_NAMES,
  type VenueHoursInput,
} from './timing';
import type { VenueHoursBlock } from './types';

describe('src/core/timing.ts — Core Venue Timing & IST Rollover Engine', () => {
  // -------------------------------------------------------------------------
  // 1. Constants & Basic Verification
  // -------------------------------------------------------------------------
  describe('Constants', () => {
    it('defines standard IST offset and day constants', () => {
      expect(IST_OFFSET_MINUTES).toBe(330);
      expect(IST_OFFSET_MS).toBe(330 * 60 * 1000);
      expect(MINUTES_IN_DAY).toBe(1440);
      expect(DOW_NAMES).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    });
  });

  // -------------------------------------------------------------------------
  // 2. getIstNow — Timezone & Reference Normalization
  // -------------------------------------------------------------------------
  describe('getIstNow', () => {
    it('converts UTC Date to IST day-of-week and minutes from 00:00', () => {
      // 2026-11-18 18:30:00 UTC = 2026-11-19 00:00:00 IST (Thursday midnight)
      const d1 = new Date('2026-11-18T18:30:00.000Z');
      const ist1 = getIstNow(d1);
      expect(ist1.dow).toBe(3); // Thursday (Mon=0, Tue=1, Wed=2, Thu=3)
      expect(ist1.minutes).toBe(0);

      // 2026-11-20 06:30:00 UTC = 2026-11-20 12:00:00 IST (Friday noon)
      const d2 = new Date('2026-11-20T06:30:00.000Z');
      const ist2 = getIstNow(d2);
      expect(ist2.dow).toBe(4); // Friday
      expect(ist2.minutes).toBe(720); // 12 * 60

      // 2026-11-22 18:30:00 UTC = 2026-11-23 00:00:00 IST (Monday midnight)
      const d3 = new Date('2026-11-22T18:30:00.000Z');
      const ist3 = getIstNow(d3);
      expect(ist3.dow).toBe(0); // Monday
      expect(ist3.minutes).toBe(0);

      // 2026-11-22 18:29:00 UTC = 2026-11-22 23:59:00 IST (Sunday 23:59)
      const d4 = new Date('2026-11-22T18:29:00.000Z');
      const ist4 = getIstNow(d4);
      expect(ist4.dow).toBe(6); // Sunday
      expect(ist4.minutes).toBe(1439);
    });

    it('accepts ISO 8601 strings and numeric epoch timestamps', () => {
      const iso = '2026-11-20T06:30:00.000Z';
      expect(getIstNow(iso)).toEqual({ dow: 4, minutes: 720 });

      const timestamp = new Date('2026-11-20T06:30:00.000Z').getTime();
      expect(getIstNow(timestamp)).toEqual({ dow: 4, minutes: 720 });
    });

    it('accepts direct { dow, minutes } reference object with modulo normalization', () => {
      expect(getIstNow({ dow: 1, minutes: 600 })).toEqual({ dow: 1, minutes: 600 });
      // Negative dow / wrap-around
      expect(getIstNow({ dow: -1, minutes: 600 })).toEqual({ dow: 6, minutes: 600 });
      // Out of bounds minutes wrap-around
      expect(getIstNow({ dow: 2, minutes: 1500 })).toEqual({ dow: 2, minutes: 60 });
      expect(getIstNow({ dow: 2, minutes: -60 })).toEqual({ dow: 2, minutes: 1380 });
    });

    it('defaults to current system time when called without arguments', () => {
      const now = getIstNow();
      expect(now.dow).toBeGreaterThanOrEqual(0);
      expect(now.dow).toBeLessThanOrEqual(6);
      expect(now.minutes).toBeGreaterThanOrEqual(0);
      expect(now.minutes).toBeLessThan(1440);
    });

    it('throws TypeError on invalid date strings', () => {
      expect(() => getIstNow('not-a-date')).toThrow(TypeError);
    });
  });

  // -------------------------------------------------------------------------
  // 3. formatTimeMinutes & decodeDowMask
  // -------------------------------------------------------------------------
  describe('formatTimeMinutes', () => {
    it('formats minutes from 00:00 into 12-hour AM/PM string', () => {
      expect(formatTimeMinutes(0)).toBe('12:00 AM');
      expect(formatTimeMinutes(60)).toBe('01:00 AM');
      expect(formatTimeMinutes(660)).toBe('11:00 AM');
      expect(formatTimeMinutes(720)).toBe('12:00 PM');
      expect(formatTimeMinutes(780)).toBe('01:00 PM');
      expect(formatTimeMinutes(1080)).toBe('06:00 PM');
      expect(formatTimeMinutes(1439)).toBe('11:59 PM');
      expect(formatTimeMinutes(1440)).toBe('12:00 AM');
      expect(formatTimeMinutes(1530)).toBe('01:30 AM'); // post-midnight
      expect(formatTimeMinutes(90)).toBe('01:30 AM');
      expect(formatTimeMinutes(-30)).toBe('11:30 PM'); // negative wrap
    });
  });

  describe('decodeDowMask', () => {
    it('decodes bitmasks into friendly human-readable strings', () => {
      expect(decodeDowMask(127)).toBe('Daily');
      expect(decodeDowMask(31)).toBe('Mon–Fri');
      expect(decodeDowMask(96)).toBe('Sat–Sun');
      expect(decodeDowMask(15)).toBe('Mon–Thu');
      expect(decodeDowMask(112)).toBe('Thu–Sun');
      expect(decodeDowMask(1)).toBe('Mon');
      expect(decodeDowMask(2)).toBe('Tue');
      expect(decodeDowMask(4)).toBe('Wed');
      expect(decodeDowMask(8)).toBe('Thu');
      expect(decodeDowMask(16)).toBe('Fri');
      expect(decodeDowMask(32)).toBe('Sat');
      expect(decodeDowMask(64)).toBe('Sun');
      expect(decodeDowMask(17)).toBe('Mon, Fri');
      expect(decodeDowMask(0)).toBe('');
    });
  });

  // -------------------------------------------------------------------------
  // 4. normalizeHours
  // -------------------------------------------------------------------------
  describe('normalizeHours', () => {
    it('normalizes compact [number, number][][] array format', () => {
      const compact: [number, number][][] = [
        [[720, 1440]],
        [],
        [[1080, 1530]],
        [],
        [],
        [],
        [],
      ];
      const normalized = normalizeHours(compact);
      expect(normalized).not.toBeNull();
      expect(normalized?.[0]).toEqual([[720, 1440]]);
      expect(normalized?.[1]).toEqual([]);
      expect(normalized?.[2]).toEqual([[1080, 1530]]);
    });

    it('normalizes VenueHoursBlock[] objects', () => {
      const blocks: VenueHoursBlock[] = [
        { dow: 0, open_min: 720, close_min: 1440 },
        { dow: 4, open_min: 1080, close_min: 1530 },
      ];
      const normalized = normalizeHours(blocks);
      expect(normalized).not.toBeNull();
      expect(normalized?.[0]).toEqual([[720, 1440]]);
      expect(normalized?.[4]).toEqual([[1080, 1530]]);
      expect(normalized?.[1]).toEqual([]);
    });

    it('returns null for null, undefined, empty array, or zero valid blocks', () => {
      expect(normalizeHours(null)).toBeNull();
      expect(normalizeHours(undefined)).toBeNull();
      expect(normalizeHours([])).toBeNull();
      expect(normalizeHours([[], [], [], [], [], [], []])).toBeNull();
      // Invalid dow blocks
      expect(
        normalizeHours([
          { dow: 99, open_min: 720, close_min: 1440 },
        ] as unknown as VenueHoursBlock[])
      ).toBeNull();
      // Not an array
      expect(normalizeHours('invalid' as unknown as VenueHoursInput)).toBeNull();
    });
  });

  // -------------------------------------------------------------------------
  // 5. formatTodayHours
  // -------------------------------------------------------------------------
  describe('formatTodayHours', () => {
    it('formats today hours correctly for single and multi-block days', () => {
      const hours: VenueHoursBlock[] = [
        { dow: 4, open_min: 720, close_min: 930 }, // Lunch: 12:00 PM – 03:30 PM
        { dow: 4, open_min: 1140, close_min: 1530 }, // Dinner: 07:00 PM – 01:30 AM
      ];

      // On Friday (dow 4)
      const friday = { dow: 4, minutes: 800 };
      expect(formatTodayHours(hours, friday)).toBe(
        '12:00 PM – 03:30 PM, 07:00 PM – 01:30 AM'
      );

      // On Thursday (dow 3) with no hours
      const thursday = { dow: 3, minutes: 800 };
      expect(formatTodayHours(hours, thursday)).toBeUndefined();

      // Null hours
      expect(formatTodayHours(null, friday)).toBeUndefined();
    });
  });

  // -------------------------------------------------------------------------
  // 6. Regular Daytime & Evening Operating Hours
  // -------------------------------------------------------------------------
  describe('Regular daytime and evening operating blocks', () => {
    const regularHours: VenueHoursBlock[] = [
      { dow: 4, open_min: 720, close_min: 1440 }, // Friday 12:00 PM - 12:00 AM (midnight)
    ];

    it('evaluates open status during regular hours', () => {
      // Friday 15:00 IST (900 min) -> Open
      const friday15 = { dow: 4, minutes: 900 };
      expect(isVenueOpen(regularHours, friday15)).toBe(true);
      expect(isClosingSoon(regularHours, friday15, 60)).toBe(false);
      expect(getVenueClosingTime(regularHours, friday15)).toBe(1440);
      expect(getVenueClosingTimeFormatted(regularHours, friday15)).toBe('12:00 AM');

      const status = getTimingStatus(regularHours, friday15);
      expect(status.status).toBe('open');
      expect(status.state).toBe('open');
      expect(status.isOpen).toBe(true);
      expect(status.isClosingSoon).toBe(false);
      expect(status.closesInMin).toBe(540); // 1440 - 900
      expect(status.label).toBe('Open');
      expect(status.todayHoursLabel).toBe('12:00 PM – 12:00 AM');
    });

    it('evaluates closing soon status when remaining minutes <= thresholdMin', () => {
      // Friday 23:25 IST (1405 min) -> 35 minutes left before 1440
      const friday2325 = { dow: 4, minutes: 1405 };
      expect(isVenueOpen(regularHours, friday2325)).toBe(true);
      expect(isClosingSoon(regularHours, friday2325, 60)).toBe(true);
      expect(getVenueClosingTime(regularHours, friday2325)).toBe(1440);
      expect(getVenueClosingTimeFormatted(regularHours, friday2325)).toBe('12:00 AM');

      const status = getTimingStatus(regularHours, friday2325);
      expect(status.status).toBe('closing_soon');
      expect(status.state).toBe('closing_soon');
      expect(status.isOpen).toBe(true);
      expect(status.isClosingSoon).toBe(true);
      expect(status.closesInMin).toBe(35);
      expect(status.label).toBe('Closes in 35 min');
    });

    it('evaluates closed status when outside operating hours', () => {
      // Friday 10:00 IST (600 min) -> Before opening
      const friday10 = { dow: 4, minutes: 600 };
      expect(isVenueOpen(regularHours, friday10)).toBe(false);
      expect(isClosingSoon(regularHours, friday10, 60)).toBe(false);
      expect(getVenueClosingTime(regularHours, friday10)).toBeNull();
      expect(getVenueClosingTimeFormatted(regularHours, friday10)).toBeNull();

      const status = getTimingStatus(regularHours, friday10);
      expect(status.status).toBe('closed');
      expect(status.state).toBe('closed');
      expect(status.isOpen).toBe(false);
      expect(status.isClosingSoon).toBe(false);
      expect(status.closesInMin).toBeUndefined();
      expect(status.label).toBe('Closed');
    });
  });

  // -------------------------------------------------------------------------
  // 7. Post-Midnight Operating Blocks (close_min > 1440, e.g. 1530 = 01:30 AM)
  // -------------------------------------------------------------------------
  describe('Post-midnight hours (close_min > 1440)', () => {
    // Wednesday 18:00 (1080) to Thursday 01:30 AM (1530)
    const lateNightHours: VenueHoursBlock[] = [
      { dow: 2, open_min: 1080, close_min: 1530 }, // Wednesday
    ];

    it('calculates accurately before midnight on the starting day', () => {
      // Wednesday 22:00 IST (1320 min) -> Open, closes at 1530 (01:30 AM)
      const wed22 = { dow: 2, minutes: 1320 };
      expect(isVenueOpen(lateNightHours, wed22)).toBe(true);
      expect(isClosingSoon(lateNightHours, wed22, 60)).toBe(false);
      expect(getVenueClosingTime(lateNightHours, wed22)).toBe(1530);
      expect(getVenueClosingTimeFormatted(lateNightHours, wed22)).toBe('01:30 AM');

      const status = getTimingStatus(lateNightHours, wed22);
      expect(status.status).toBe('open');
      expect(status.closesInMin).toBe(210); // 1530 - 1320
    });

    it('calculates accurately in the post-midnight spillover period (Thursday 00:00 to 01:30)', () => {
      // Thursday 00:00 IST (0 min) -> Open from Wednesday's shift! Closes at 01:30 AM (90 min)
      const thu0000 = { dow: 3, minutes: 0 };
      expect(isVenueOpen(lateNightHours, thu0000)).toBe(true);
      expect(isClosingSoon(lateNightHours, thu0000, 60)).toBe(false); // 90 min remaining > 60
      expect(getVenueClosingTime(lateNightHours, thu0000)).toBe(90);
      expect(getVenueClosingTimeFormatted(lateNightHours, thu0000)).toBe('01:30 AM');

      // Thursday 00:45 IST (45 min) -> Open, closes in 45 min -> closing soon!
      const thu0045 = { dow: 3, minutes: 45 };
      expect(isVenueOpen(lateNightHours, thu0045)).toBe(true);
      expect(isClosingSoon(lateNightHours, thu0045, 60)).toBe(true);
      expect(getVenueClosingTime(lateNightHours, thu0045)).toBe(90);

      const status45 = getTimingStatus(lateNightHours, thu0045);
      expect(status45.status).toBe('closing_soon');
      expect(status45.closesInMin).toBe(45);
      expect(status45.label).toBe('Closes in 45 min');
      expect(status45.closingTimeFormatted).toBe('01:30 AM');

      // Thursday 01:00 IST (60 min) -> Open, closes in 30 min
      const thu0100 = { dow: 3, minutes: 60 };
      expect(isVenueOpen(lateNightHours, thu0100)).toBe(true);
      expect(isClosingSoon(lateNightHours, thu0100, 60)).toBe(true);
      expect(getTimingStatus(lateNightHours, thu0100).closesInMin).toBe(30);

      // Thursday 01:29 IST (89 min) -> Open, closes in 1 min
      const thu0129 = { dow: 3, minutes: 89 };
      expect(isVenueOpen(lateNightHours, thu0129)).toBe(true);
      expect(isClosingSoon(lateNightHours, thu0129, 60)).toBe(true);
      expect(getTimingStatus(lateNightHours, thu0129).closesInMin).toBe(1);
    });

    it('evaluates as closed once spillover period ends', () => {
      // Thursday 01:30 IST (90 min) -> Closed (boundary: 90 is not < 90)
      const thu0130 = { dow: 3, minutes: 90 };
      expect(isVenueOpen(lateNightHours, thu0130)).toBe(false);
      expect(isClosingSoon(lateNightHours, thu0130, 60)).toBe(false);
      expect(getVenueClosingTime(lateNightHours, thu0130)).toBeNull();
      expect(getVenueClosingTimeFormatted(lateNightHours, thu0130)).toBeNull();
      expect(getTimingStatus(lateNightHours, thu0130).status).toBe('closed');

      // Thursday 02:00 IST (120 min) -> Closed
      const thu0200 = { dow: 3, minutes: 120 };
      expect(isVenueOpen(lateNightHours, thu0200)).toBe(false);
      expect(getTimingStatus(lateNightHours, thu0200).status).toBe('closed');
    });
  });

  // -------------------------------------------------------------------------
  // 8. Sunday-to-Monday Day Index Transitions (0 = Mon, 6 = Sun)
  // -------------------------------------------------------------------------
  describe('Sunday-to-Monday Day Index Transitions', () => {
    // Sunday (6) opens 18:00 (1080) and closes Monday 01:30 AM (1530)
    // Monday (0) opens 18:00 (1080) and closes Monday 24:00 (1440)
    const weekendHours: VenueHoursBlock[] = [
      { dow: 6, open_min: 1080, close_min: 1530 }, // Sunday
      { dow: 0, open_min: 1080, close_min: 1440 }, // Monday
    ];

    it('correctly accounts for Sunday night shift active on Monday early morning', () => {
      // Monday 00:30 IST (dow 0, minutes 30) -> Open from Sunday night (dow 6)
      const mon0030 = { dow: 0, minutes: 30 };
      expect(isVenueOpen(weekendHours, mon0030)).toBe(true);
      expect(isClosingSoon(weekendHours, mon0030, 60)).toBe(true); // 90 - 30 = 60 min remaining <= 60
      expect(getVenueClosingTime(weekendHours, mon0030)).toBe(90);
      expect(getVenueClosingTimeFormatted(weekendHours, mon0030)).toBe('01:30 AM');

      const status = getTimingStatus(weekendHours, mon0030);
      expect(status.status).toBe('closing_soon');
      expect(status.closesInMin).toBe(60);
      expect(status.label).toBe('Closes in 60 min');
      expect(status.todayHoursLabel).toBe('06:00 PM – 12:00 AM'); // Monday's own schedule
    });

    it('evaluates Monday daytime between Sunday spillover and Monday evening opening', () => {
      // Monday 02:00 IST (120 min) -> Closed
      const mon0200 = { dow: 0, minutes: 120 };
      expect(isVenueOpen(weekendHours, mon0200)).toBe(false);
      expect(getTimingStatus(weekendHours, mon0200).status).toBe('closed');

      // Monday 17:59 IST (1079 min) -> Closed
      const mon1759 = { dow: 0, minutes: 1079 };
      expect(isVenueOpen(weekendHours, mon1759)).toBe(false);

      // Monday 18:00 IST (1080 min) -> Open (Monday evening shift starts)
      const mon1800 = { dow: 0, minutes: 1080 };
      expect(isVenueOpen(weekendHours, mon1800)).toBe(true);
      expect(isClosingSoon(weekendHours, mon1800, 60)).toBe(false);
      expect(getVenueClosingTime(weekendHours, mon1800)).toBe(1440);
      expect(getVenueClosingTimeFormatted(weekendHours, mon1800)).toBe('12:00 AM');
      expect(getTimingStatus(weekendHours, mon1800).status).toBe('open');
    });

    it('correctly transitions from Saturday to Sunday', () => {
      const satSunHours: VenueHoursBlock[] = [
        { dow: 5, open_min: 1080, close_min: 1530 }, // Saturday night to Sunday 01:30 AM
      ];
      // Sunday 00:50 IST (dow 6, minutes 50)
      const sun0050 = { dow: 6, minutes: 50 };
      expect(isVenueOpen(satSunHours, sun0050)).toBe(true);
      expect(isClosingSoon(satSunHours, sun0050, 60)).toBe(true);
      expect(getTimingStatus(satSunHours, sun0050).closesInMin).toBe(40);
    });
  });

  // -------------------------------------------------------------------------
  // 9. Multi-Block Days (Split Shifts) & Overlapping Blocks
  // -------------------------------------------------------------------------
  describe('Multi-block days and overlapping shifts', () => {
    // Friday: Lunch 12:00 PM – 03:30 PM (720-930), Dinner 07:00 PM – 01:30 AM (1140-1530)
    const splitShiftHours: VenueHoursBlock[] = [
      { dow: 4, open_min: 720, close_min: 930 },
      { dow: 4, open_min: 1140, close_min: 1530 },
    ];

    it('handles multiple shifts on the same day correctly', () => {
      // 1. Before lunch: 11:30 AM (690 min) -> Closed
      expect(isVenueOpen(splitShiftHours, { dow: 4, minutes: 690 })).toBe(false);

      // 2. During lunch: 01:00 PM (780 min) -> Open
      expect(isVenueOpen(splitShiftHours, { dow: 4, minutes: 780 })).toBe(true);
      expect(getVenueClosingTime(splitShiftHours, { dow: 4, minutes: 780 })).toBe(930);
      expect(getVenueClosingTimeFormatted(splitShiftHours, { dow: 4, minutes: 780 })).toBe(
        '03:30 PM'
      );

      // 3. Lunch closing soon: 03:10 PM (910 min) -> Closing soon (20 min left)
      expect(isClosingSoon(splitShiftHours, { dow: 4, minutes: 910 }, 60)).toBe(true);
      expect(getTimingStatus(splitShiftHours, { dow: 4, minutes: 910 }).closesInMin).toBe(20);

      // 4. Between shifts: 04:30 PM (990 min) -> Closed
      expect(isVenueOpen(splitShiftHours, { dow: 4, minutes: 990 })).toBe(false);
      expect(getTimingStatus(splitShiftHours, { dow: 4, minutes: 990 }).status).toBe('closed');

      // 5. During dinner: 08:00 PM (1200 min) -> Open
      expect(isVenueOpen(splitShiftHours, { dow: 4, minutes: 1200 })).toBe(true);
      expect(getVenueClosingTime(splitShiftHours, { dow: 4, minutes: 1200 })).toBe(1530);
      expect(getVenueClosingTimeFormatted(splitShiftHours, { dow: 4, minutes: 1200 })).toBe(
        '01:30 AM'
      );

      // 6. Saturday 01:00 AM (dow 5, minutes 60) -> Open from Friday dinner spillover
      expect(isVenueOpen(splitShiftHours, { dow: 5, minutes: 60 })).toBe(true);
      expect(getTimingStatus(splitShiftHours, { dow: 5, minutes: 60 }).closesInMin).toBe(30);
    });

    it('selects latest active close if shifts overlap', () => {
      const overlapping: [number, number][][] = [
        [],
        [],
        [],
        [],
        [
          [600, 1000],
          [700, 1200],
        ], // Friday: overlapping
        [],
        [],
      ];
      // At 800 min: both are active; latest close is 1200
      expect(isVenueOpen(overlapping, { dow: 4, minutes: 800 })).toBe(true);
      expect(getVenueClosingTime(overlapping, { dow: 4, minutes: 800 })).toBe(1200);
      expect(getTimingStatus(overlapping, { dow: 4, minutes: 800 }).closesInMin).toBe(400);
    });

    it('selects latest active close if multiple spillover shifts from yesterday exist', () => {
      const multiSpillover: [number, number][][] = [
        [],
        [],
        [],
        [],
        [
          [1000, 1500], // closes at 1500 (01:00 AM Saturday)
          [1100, 1560], // closes at 1560 (02:00 AM Saturday)
        ],
        [],
        [],
      ];
      // Saturday 00:30 AM (dow 5, minutes 30) -> both spillovers active; latest closes at 120 min (02:00 AM)
      const sat0030 = { dow: 5, minutes: 30 };
      expect(isVenueOpen(multiSpillover, sat0030)).toBe(true);
      expect(getVenueClosingTime(multiSpillover, sat0030)).toBe(120);
      expect(getVenueClosingTimeFormatted(multiSpillover, sat0030)).toBe('02:00 AM');
      expect(getTimingStatus(multiSpillover, sat0030).closesInMin).toBe(90); // 120 - 30
    });
  });

  // -------------------------------------------------------------------------
  // 10. Exact Boundary Minutes & Thresholds
  // -------------------------------------------------------------------------
  describe('Boundary minutes and thresholds', () => {
    const hours: VenueHoursBlock[] = [
      { dow: 1, open_min: 720, close_min: 1440 }, // Tuesday 12:00 PM - 12:00 AM
    ];

    it('treats open_min as inclusive (venue opens at exact minute)', () => {
      // 11:59 AM (719 min) -> Closed
      expect(isVenueOpen(hours, { dow: 1, minutes: 719 })).toBe(false);
      // 12:00 PM (720 min) -> Open!
      expect(isVenueOpen(hours, { dow: 1, minutes: 720 })).toBe(true);
    });

    it('treats close_min as exclusive (venue closes at exact minute)', () => {
      // 11:59 PM (1439 min) -> Open (closes in 1 min)
      expect(isVenueOpen(hours, { dow: 1, minutes: 1439 })).toBe(true);
      expect(isClosingSoon(hours, { dow: 1, minutes: 1439 }, 60)).toBe(true);
      expect(getTimingStatus(hours, { dow: 1, minutes: 1439 }).closesInMin).toBe(1);

      // 12:00 AM midnight (1440 min / next day 0 min) -> Closed
      expect(isVenueOpen(hours, { dow: 2, minutes: 0 })).toBe(false);
      expect(isClosingSoon(hours, { dow: 2, minutes: 0 }, 60)).toBe(false);
    });

    it('honors custom thresholdMin in isClosingSoon and getTimingStatus', () => {
      // 1440 - 1400 = 40 minutes remaining
      const ref = { dow: 1, minutes: 1400 };

      // Default threshold (60 min) -> closing soon
      expect(isClosingSoon(hours, ref)).toBe(true);

      // Custom threshold (30 min) -> not closing soon yet
      expect(isClosingSoon(hours, ref, 30)).toBe(false);
      expect(getTimingStatus(hours, ref, 30).status).toBe('open');

      // Custom threshold (40 min) -> exact match is closing soon (<= 40)
      expect(isClosingSoon(hours, ref, 40)).toBe(true);
      expect(getTimingStatus(hours, ref, 40).status).toBe('closing_soon');
    });
  });

  // -------------------------------------------------------------------------
  // 11. Missing, Null, and Unverified Hours (Definition of Done)
  // -------------------------------------------------------------------------
  describe('Missing, null, and unverified hours handling', () => {
    it('returns { status: "unknown" } and state: "unknown" for null hours', () => {
      const status = getTimingStatus(null);
      expect(status.status).toBe('unknown');
      expect(status.state).toBe('unknown');
      expect(status.label).toBe('Hours unverified');
      expect(status.isOpen).toBe(false);
      expect(status.isClosingSoon).toBe(false);
      expect(status.closesInMin).toBeUndefined();
      expect(status.closingTime).toBeNull();
      expect(status.closingTimeFormatted).toBeNull();
    });

    it('returns { status: "unknown" } for undefined, empty array, or empty 7-day array', () => {
      expect(getTimingStatus(undefined).status).toBe('unknown');
      expect(getTimingStatus([]).status).toBe('unknown');
      expect(getTimingStatus([[], [], [], [], [], [], []]).status).toBe('unknown');
    });

    it('alias getVenueTimingStatus produces identical output to getTimingStatus', () => {
      expect(getVenueTimingStatus(null)).toEqual(getTimingStatus(null));
    });

    it('excludes unknown/null venues from open-now search filters', () => {
      const testVenues = [
        {
          id: 'v1',
          name: 'Known Open Bar',
          h: [[[0, 1440]], [], [], [], [], [], []] as [number, number][][],
        },
        { id: 'v2', name: 'Known Closed Bar', h: [[], [], [], [], [], [], []] as [number, number][][] },
        { id: 'v3', name: 'Null Hours Bar', h: null },
        { id: 'v4', name: 'Undefined Hours Bar', h: undefined },
      ];

      // Monday noon
      const mondayNoon = { dow: 0, minutes: 720 };
      const openVenues = testVenues.filter((v) => isVenueOpen(v.h, mondayNoon));

      // ONLY v1 is returned; v2, v3, v4 are all excluded!
      expect(openVenues.map((v) => v.id)).toEqual(['v1']);
    });

    it('returns null for getVenueClosingTime and false for isClosingSoon with null/empty hours', () => {
      expect(getVenueClosingTime(null)).toBeNull();
      expect(getVenueClosingTime(undefined)).toBeNull();
      expect(getVenueClosingTime([])).toBeNull();
      expect(getVenueClosingTime([[], [], [], [], [], [], []])).toBeNull();

      expect(getVenueClosingTimeFormatted(null)).toBeNull();
      expect(getVenueClosingTimeFormatted([])).toBeNull();

      expect(isClosingSoon(null)).toBe(false);
      expect(isClosingSoon(undefined)).toBe(false);
      expect(isClosingSoon([])).toBe(false);
      expect(isClosingSoon([[], [], [], [], [], [], []])).toBe(false);
    });
  });

  // -------------------------------------------------------------------------
  // 12. getNextOpeningTime
  // -------------------------------------------------------------------------
  describe('getNextOpeningTime', () => {
    const weeklySchedule: VenueHoursBlock[] = [
      { dow: 0, open_min: 1080, close_min: 1440 }, // Monday 06:00 PM
      { dow: 4, open_min: 720, close_min: 1440 }, // Friday 12:00 PM
      { dow: 4, open_min: 1140, close_min: 1530 }, // Friday 07:00 PM
    ];

    it('finds next opening shift later today', () => {
      // Monday 10:00 AM (600 min) -> opens at 06:00 PM today
      const next = getNextOpeningTime(weeklySchedule, { dow: 0, minutes: 600 });
      expect(next).not.toBeNull();
      expect(next?.dow).toBe(0);
      expect(next?.minutes).toBe(1080);
      expect(next?.formatted).toBe('06:00 PM');
      expect(next?.dayName).toBe('Mon');
      expect(next?.daysAway).toBe(0);
    });

    it('finds next opening shift several days away', () => {
      // Tuesday 10:00 AM (dow 1, 600 min) -> next opens Friday 12:00 PM (3 days away)
      const next = getNextOpeningTime(weeklySchedule, { dow: 1, minutes: 600 });
      expect(next).not.toBeNull();
      expect(next?.dow).toBe(4);
      expect(next?.minutes).toBe(720);
      expect(next?.formatted).toBe('12:00 PM');
      expect(next?.dayName).toBe('Fri');
      expect(next?.daysAway).toBe(3);
    });

    it('picks earliest opening block when upcoming day has unordered multiple intervals', () => {
      const unorderedSchedule: [number, number][][] = [
        [],
        [
          [1200, 1440], // Dinner: 8:00 PM
          [720, 960], // Lunch: 12:00 PM (earlier in day)
        ],
        [],
        [],
        [],
        [],
        [],
      ];
      // Monday 10:00 AM (dow 0, 600 min) -> next day is Tuesday (dow 1), earliest is 720 (12:00 PM)
      const next = getNextOpeningTime(unorderedSchedule, { dow: 0, minutes: 600 });
      expect(next).not.toBeNull();
      expect(next?.dow).toBe(1);
      expect(next?.minutes).toBe(720);
      expect(next?.formatted).toBe('12:00 PM');
      expect(next?.daysAway).toBe(1);
    });

    it('wraps around to same day next week if today shift already passed and no other days have hours', () => {
      const mondayOnlySchedule: VenueHoursBlock[] = [
        { dow: 0, open_min: 720, close_min: 900 }, // Monday 12:00 PM – 03:00 PM only
      ];
      // Monday 04:00 PM IST (minutes 960, after close)
      // Later today has no more shifts, upcoming offset 1..6 are empty, offset 7 is next Monday!
      const next = getNextOpeningTime(mondayOnlySchedule, { dow: 0, minutes: 960 });
      expect(next).not.toBeNull();
      expect(next?.dow).toBe(0);
      expect(next?.minutes).toBe(720);
      expect(next?.daysAway).toBe(7);
    });

    it('returns null for unknown hours or venues with no scheduled intervals', () => {
      expect(getNextOpeningTime(null)).toBeNull();
      expect(getNextOpeningTime([])).toBeNull();
      expect(getNextOpeningTime([[], [], [], [], [], [], []])).toBeNull();
    });
  });

  // -------------------------------------------------------------------------
  // 12. Happy Hour Timing Evaluation
  // -------------------------------------------------------------------------
  describe('Happy Hour Timing Evaluation', () => {
    // Weekday happy hour: Mon-Fri (mask 31) 16:00 (960) to 20:00 (1200)
    const weekdayHh = {
      id: 'hh_weekday',
      dowMask: 31,
      startMin: 960,
      endMin: 1200,
      summary: 'Buy 1 Get 1 on all craft beers',
    };

    // Late night weekend happy hour: Fri-Sat (mask 48 = 16 | 32) 22:00 (1320) to 01:30 (1530)
    const lateNightHh = {
      id: 'hh_latenight',
      dow_mask: 48,
      start_min: 1320,
      end_min: 1530,
      summary: 'Late night 20% off cocktails',
    };

    it('correctly evaluates active happy hour within normal same-day window', () => {
      // Monday 17:30 IST (dow 0, minutes 1050) -> inside 960..1200
      expect(isHappyHourActive(weekdayHh, { dow: 0, minutes: 1050 })).toBe(true);

      // Boundary check: exactly at 16:00 (960) -> active (inclusive start)
      expect(isHappyHourActive(weekdayHh, { dow: 0, minutes: 960 })).toBe(true);

      // Boundary check: exactly at 20:00 (1200) -> inactive (exclusive end)
      expect(isHappyHourActive(weekdayHh, { dow: 0, minutes: 1200 })).toBe(false);

      // Before start: 15:59 (959) -> inactive
      expect(isHappyHourActive(weekdayHh, { dow: 0, minutes: 959 })).toBe(false);

      // Day mismatch: Saturday 17:30 (dow 5) -> inactive
      expect(isHappyHourActive(weekdayHh, { dow: 5, minutes: 1050 })).toBe(false);
    });

    it('handles post-midnight rollover happy hours correctly', () => {
      // Friday 23:00 IST (dow 4, minutes 1380) -> active before midnight
      expect(isHappyHourActive(lateNightHh, { dow: 4, minutes: 1380 })).toBe(true);

      // Saturday 00:45 AM IST (dow 5, minutes 45) -> active after midnight from Friday's session
      // prevDow is 4 (Friday), effective minutes = 1485 < 1530
      expect(isHappyHourActive(lateNightHh, { dow: 5, minutes: 45 })).toBe(true);

      // Saturday 01:30 AM IST (dow 5, minutes 90) -> inactive (end reached)
      expect(isHappyHourActive(lateNightHh, { dow: 5, minutes: 90 })).toBe(false);

      // Sunday 00:30 AM IST (dow 6, minutes 30) -> active after midnight from Saturday's session
      expect(isHappyHourActive(lateNightHh, { dow: 6, minutes: 30 })).toBe(true);
    });

    it('returns false when isDryDay is true', () => {
      // Active timing but dry day is in effect
      expect(isHappyHourActive(weekdayHh, { dow: 0, minutes: 1050 }, true)).toBe(false);
      expect(isHappyHourActive(lateNightHh, { dow: 4, minutes: 1380 }, true)).toBe(false);
    });

    it('handles null, undefined, or invalid inputs safely without throwing', () => {
      expect(isHappyHourActive(null)).toBe(false);
      expect(isHappyHourActive(undefined)).toBe(false);
      expect(isHappyHourActive({ dowMask: 0, startMin: 500, endMin: 600 })).toBe(false);
      expect(isHappyHourActive({ dowMask: 127, startMin: 600, endMin: 600 })).toBe(false);
    });

    it('filters active happy hours with getActiveHappyHours', () => {
      const allHh = [weekdayHh, lateNightHh];

      // Monday 17:30 IST: weekdayHh is active, lateNightHh is not
      const activeMon = getActiveHappyHours(allHh, { dow: 0, minutes: 1050 });
      expect(activeMon).toHaveLength(1);
      expect(activeMon[0].id).toBe('hh_weekday');

      // Friday 23:30 IST: lateNightHh is active, weekdayHh is not
      const activeFri = getActiveHappyHours(allHh, { dow: 4, minutes: 1410 });
      expect(activeFri).toHaveLength(1);
      expect(activeFri[0].id).toBe('hh_latenight');

      // Sunday 12:00 PM IST: neither is active
      const activeSun = getActiveHappyHours(allHh, { dow: 6, minutes: 720 });
      expect(activeSun).toHaveLength(0);

      // On dry day: returns empty array
      expect(getActiveHappyHours(allHh, { dow: 0, minutes: 1050 }, true)).toHaveLength(0);
      expect(getActiveHappyHours(null)).toHaveLength(0);
    });

    it('calculates remaining active minutes correctly with getHappyHourRemainingMinutes', () => {
      // Monday 17:30 (1050 min): weekdayHh ends at 1200 -> 1200 - 1050 = 150 min
      expect(getHappyHourRemainingMinutes(weekdayHh, { dow: 0, minutes: 1050 })).toBe(150);

      // Friday 23:00 (1380 min): lateNightHh ends at 1530 -> 1530 - 1380 = 150 min
      expect(getHappyHourRemainingMinutes(lateNightHh, { dow: 4, minutes: 1380 })).toBe(150);

      // Saturday 00:30 (30 min): lateNightHh ends at 1530 -> 1530 - (30 + 1440) = 60 min
      expect(getHappyHourRemainingMinutes(lateNightHh, { dow: 5, minutes: 30 })).toBe(60);

      // Inactive: returns null
      expect(getHappyHourRemainingMinutes(weekdayHh, { dow: 0, minutes: 1300 })).toBeNull();
      expect(getHappyHourRemainingMinutes(null)).toBeNull();
    });
  });
});
