import { describe, it, expect } from 'vitest';
import {
  DRY_DAY_CLOSED_LABEL,
  DEFAULT_MAHARASHTRA_DRY_DAYS,
  getIstDateString,
  getDaysBetweenDates,
  isScopeMatching,
  isDryDay,
  getActiveDryDay,
  getImminentDryDay,
  getUpcomingDryDays,
  evaluateDryDay,
  formatDryDayDate,
  applyDryDayOverride,
  getVenueTimingWithDryDay,
} from './dryDays';
import { isVenueOpen, getTimingStatus } from './timing';
import type { DryDayItem, VenueHoursBlock } from './types';

describe('dryDays core evaluation & date boundary engine', () => {
  // Sample test venue operating hours: Open daily 12:00 PM – 01:30 AM (720 - 1530)
  const regularHours: VenueHoursBlock[] = [
    { dow: 0, open_min: 720, close_min: 1530 },
    { dow: 1, open_min: 720, close_min: 1530 },
    { dow: 2, open_min: 720, close_min: 1530 },
    { dow: 3, open_min: 720, close_min: 1530 },
    { dow: 4, open_min: 720, close_min: 1530 },
    { dow: 5, open_min: 720, close_min: 1530 },
    { dow: 6, open_min: 720, close_min: 1530 },
  ];

  describe('1. Constants & Defaults', () => {
    it('defines the standard dry day closed label per specification', () => {
      expect(DRY_DAY_CLOSED_LABEL).toBe('Dry day: licensed venues closed');
    });

    it('provides standard Maharashtra dry days in default list', () => {
      expect(DEFAULT_MAHARASHTRA_DRY_DAYS.length).toBeGreaterThanOrEqual(4);

      const republicDay = DEFAULT_MAHARASHTRA_DRY_DAYS.find((d) => d.date === '2026-01-26');
      expect(republicDay).toBeDefined();
      expect(republicDay?.scope).toBe('maharashtra');
      expect(republicDay?.note).toContain('Republic Day');

      const maharashtraDay = DEFAULT_MAHARASHTRA_DRY_DAYS.find((d) => d.date === '2026-05-01');
      expect(maharashtraDay).toBeDefined();
      expect(maharashtraDay?.note).toContain('Maharashtra Day');

      const independenceDay = DEFAULT_MAHARASHTRA_DRY_DAYS.find((d) => d.date === '2026-08-15');
      expect(independenceDay).toBeDefined();

      const gandhiJayanti = DEFAULT_MAHARASHTRA_DRY_DAYS.find((d) => d.date === '2026-10-02');
      expect(gandhiJayanti).toBeDefined();
    });
  });

  describe('2. getIstDateString & Timezone Boundaries', () => {
    it('returns exact trimmed string when YYYY-MM-DD string is provided', () => {
      expect(getIstDateString('2026-01-26')).toBe('2026-01-26');
      expect(getIstDateString('  2026-08-15  ')).toBe('2026-08-15');
    });

    it('matches exact IST midnight rollover boundaries', () => {
      // 18:29:59 UTC on Jan 25 = 23:59:59 IST on Jan 25 (1 second before Republic Day)
      const justBeforeMidnight = new Date('2026-01-25T18:29:59.000Z');
      expect(getIstDateString(justBeforeMidnight)).toBe('2026-01-25');

      // 18:30:00 UTC on Jan 25 = 00:00:00 IST on Jan 26 (Exact start of Republic Day)
      const exactMidnight = new Date('2026-01-25T18:30:00.000Z');
      expect(getIstDateString(exactMidnight)).toBe('2026-01-26');

      // 06:30:00 UTC on Jan 26 = 12:00:00 PM IST on Jan 26 (Midday Republic Day)
      const midday = new Date('2026-01-26T06:30:00.000Z');
      expect(getIstDateString(midday)).toBe('2026-01-26');

      // 18:29:59 UTC on Jan 26 = 23:59:59 IST on Jan 26 (1 second before Republic Day ends)
      const endOfDay = new Date('2026-01-26T18:29:59.000Z');
      expect(getIstDateString(endOfDay)).toBe('2026-01-26');

      // 18:30:00 UTC on Jan 26 = 00:00:00 IST on Jan 27 (Republic Day has ended)
      const nextDay = new Date('2026-01-26T18:30:00.000Z');
      expect(getIstDateString(nextDay)).toBe('2026-01-27');
    });

    it('handles epoch milliseconds and ISO string inputs', () => {
      const ms = new Date('2026-05-01T00:00:00+05:30').getTime();
      expect(getIstDateString(ms)).toBe('2026-05-01');
      expect(getIstDateString('2026-05-01T00:00:00+05:30')).toBe('2026-05-01');
    });

    it('throws TypeError on invalid date input', () => {
      expect(() => getIstDateString('invalid-date')).toThrow(TypeError);
    });
  });

  describe('3. Calendar Math & Scope Matching', () => {
    it('calculates calendar day differences accurately across months', () => {
      expect(getDaysBetweenDates('2026-01-25', '2026-01-26')).toBe(1);
      expect(getDaysBetweenDates('2026-01-26', '2026-01-26')).toBe(0);
      expect(getDaysBetweenDates('2026-01-26', '2026-01-25')).toBe(-1);
      expect(getDaysBetweenDates('2026-01-31', '2026-02-01')).toBe(1);
      expect(getDaysBetweenDates('2026-01-01', '2026-01-26')).toBe(25);
    });

    it('evaluates scope hierarchy correctly', () => {
      // Maharashtra state-wide dry days apply to all Mumbai zones
      expect(isScopeMatching('maharashtra', 'mumbai')).toBe(true);
      expect(isScopeMatching('maharashtra', 'maharashtra')).toBe(true);

      // Mumbai-specific dry days match Mumbai
      expect(isScopeMatching('mumbai', 'mumbai')).toBe(true);

      // Target scope defaults to mumbai
      expect(isScopeMatching('maharashtra')).toBe(true);
      expect(isScopeMatching('mumbai')).toBe(true);
    });
  });

  describe('4. isDryDay & getActiveDryDay', () => {
    it('detects active dry days across boundary times', () => {
      // 1 second before Jan 26 IST
      expect(isDryDay(new Date('2026-01-25T18:29:59.000Z'))).toBe(false);
      expect(getActiveDryDay(new Date('2026-01-25T18:29:59.000Z'))).toBeNull();

      // Exactly Jan 26 00:00:00 IST
      expect(isDryDay(new Date('2026-01-25T18:30:00.000Z'))).toBe(true);
      const active = getActiveDryDay(new Date('2026-01-25T18:30:00.000Z'));
      expect(active).not.toBeNull();
      expect(active?.date).toBe('2026-01-26');
      expect(active?.note).toContain('Republic Day');

      // Midday Jan 26 IST
      expect(isDryDay('2026-01-26')).toBe(true);

      // Exactly Jan 27 00:00:00 IST (Day after Republic Day)
      expect(isDryDay(new Date('2026-01-26T18:30:00.000Z'))).toBe(false);
      expect(getActiveDryDay(new Date('2026-01-26T18:30:00.000Z'))).toBeNull();
    });

    it('works with custom dry days schedule', () => {
      const customDryDays: DryDayItem[] = [
        {
          date: '2026-03-15',
          scope: 'mumbai',
          note: 'Local Election Polling Day',
          sourceUrl: 'https://mumbai.gov/elections',
        },
      ];

      expect(isDryDay('2026-03-15', customDryDays)).toBe(true);
      expect(isDryDay('2026-01-26', customDryDays)).toBe(false);
    });
  });

  describe('5. getImminentDryDay & getUpcomingDryDays', () => {
    it('detects tomorrow as imminent dry day', () => {
      // Reference: Jan 25, 2026 (Day before Republic Day)
      const refDate = '2026-01-25';
      const imminent = getImminentDryDay(refDate);

      expect(imminent).not.toBeNull();
      expect(imminent?.date).toBe('2026-01-26');
      expect(imminent?.note).toContain('Republic Day');
    });

    it('does not flag today as imminent (today is active, not imminent)', () => {
      const imminent = getImminentDryDay('2026-01-26');
      // On Jan 26, Republic Day is active, not imminent. The next default dry day is May 01.
      expect(imminent).toBeNull(); // default maxDaysAhead = 1
    });

    it('honors maxDaysAhead parameter for multi-day lookahead', () => {
      // Reference: Jan 24 (2 days before Republic Day)
      expect(getImminentDryDay('2026-01-24', DEFAULT_MAHARASHTRA_DRY_DAYS, 1)).toBeNull();
      const twoDaysAhead = getImminentDryDay('2026-01-24', DEFAULT_MAHARASHTRA_DRY_DAYS, 2);
      expect(twoDaysAhead).not.toBeNull();
      expect(twoDaysAhead?.date).toBe('2026-01-26');
    });

    it('returns upcoming dry days in chronological order within window', () => {
      const upcoming = getUpcomingDryDays('2026-01-01', DEFAULT_MAHARASHTRA_DRY_DAYS, 150);
      expect(upcoming.length).toBeGreaterThanOrEqual(2);
      expect(upcoming[0].date).toBe('2026-01-26');
      expect(upcoming[1].date).toBe('2026-05-01');
    });
  });

  describe('6. evaluateDryDay full evaluation structure', () => {
    it('evaluates active dry day with full banner metadata', () => {
      const evaluation = evaluateDryDay('2026-01-26');

      expect(evaluation.isActive).toBe(true);
      expect(evaluation.isImminent).toBe(false);
      expect(evaluation.bannerType).toBe('active');
      expect(evaluation.daysUntilImminent).toBe(0);
      expect(evaluation.headline).toContain('Dry Day in Effect');
      expect(evaluation.message).toContain('prohibited from serving alcohol');
      expect(evaluation.note).toContain('Republic Day');
      expect(evaluation.formattedDate).toBe('26 Jan 2026');
      expect(evaluation.sourceUrl).toBe('https://state.example.gov/dry-days');
    });

    it('evaluates imminent dry day with full banner metadata', () => {
      const evaluation = evaluateDryDay('2026-01-25');

      expect(evaluation.isActive).toBe(false);
      expect(evaluation.isImminent).toBe(true);
      expect(evaluation.bannerType).toBe('imminent');
      expect(evaluation.daysUntilImminent).toBe(1);
      expect(evaluation.headline).toContain('Upcoming Dry Day: Tomorrow');
      expect(evaluation.message).toContain('Tomorrow is a scheduled dry day');
      expect(evaluation.note).toContain('Republic Day');
      expect(evaluation.formattedDate).toBe('26 Jan 2026');
    });

    it('evaluates regular non-dry day to none', () => {
      const evaluation = evaluateDryDay('2026-03-01');

      expect(evaluation.isActive).toBe(false);
      expect(evaluation.isImminent).toBe(false);
      expect(evaluation.bannerType).toBe('none');
      expect(evaluation.activeDryDay).toBeNull();
      expect(evaluation.imminentDryDay).toBeNull();
      expect(evaluation.message).toBeNull();
    });
  });

  describe('7. formatDryDayDate', () => {
    it('formats YYYY-MM-DD into human-readable date strings', () => {
      expect(formatDryDayDate('2026-01-26')).toBe('26 Jan 2026');
      expect(formatDryDayDate('2026-05-01')).toBe('1 May 2026');
      expect(formatDryDayDate('2026-08-15')).toBe('15 Aug 2026');
      expect(formatDryDayDate('2026-10-02')).toBe('2 Oct 2026');
      expect(formatDryDayDate('invalid')).toBe('invalid');
    });
  });

  describe('8. Venue Open Status Overrides on Dry Days', () => {
    it('overrides open venue to closed status on active dry day', () => {
      // 2026-01-26 15:00 IST (would normally be OPEN)
      const dryDayDate = new Date('2026-01-26T09:30:00.000Z');

      // Without dry day awareness, venue is open
      const normalStatus = getTimingStatus(regularHours, dryDayDate);
      expect(normalStatus.status).toBe('open');
      expect(normalStatus.isOpen).toBe(true);

      // With dry day override applied
      const dryStatus = getVenueTimingWithDryDay(regularHours, dryDayDate);
      expect(dryStatus.status).toBe('closed');
      expect(dryStatus.state).toBe('closed');
      expect(dryStatus.label).toBe('Dry day: licensed venues closed');
      expect(dryStatus.isOpen).toBe(false);
      expect(dryStatus.isClosingSoon).toBe(false);
      expect(dryStatus.isDryDay).toBe(true);

      // isVenueOpen returns false on active dry day
      expect(isVenueOpen(regularHours, dryDayDate, true)).toBe(false);
    });

    it('overrides closing_soon venue to closed on active dry day', () => {
      // 01:00 AM on Jan 26 (would normally be closing in 30 min)
      const lateNightDry = new Date('2026-01-25T19:30:00.000Z'); // 01:00 AM IST Jan 26
      const status = getVenueTimingWithDryDay(regularHours, lateNightDry);

      expect(status.status).toBe('closed');
      expect(status.label).toBe('Dry day: licensed venues closed');
      expect(status.isOpen).toBe(false);
      expect(status.isClosingSoon).toBe(false);
      expect(status.isDryDay).toBe(true);
    });

    it('overrides venue with unverified/null hours on active dry day', () => {
      const status = getVenueTimingWithDryDay(null, '2026-01-26');

      expect(status.status).toBe('closed');
      expect(status.label).toBe('Dry day: licensed venues closed');
      expect(status.isOpen).toBe(false);
      expect(status.isDryDay).toBe(true);
    });

    it('preserves regular open timing on normal non-dry days', () => {
      // Friday 15:00 IST (Nov 20, 2026) — not a dry day
      const regularDate = new Date('2026-11-20T09:30:00.000Z');
      const status = getVenueTimingWithDryDay(regularHours, regularDate);

      expect(status.status).toBe('open');
      expect(status.label).toBe('Open');
      expect(status.isOpen).toBe(true);
      expect(status.isDryDay).toBeUndefined();
    });

    it('applyDryDayOverride handles boolean flags directly', () => {
      const baseStatus = getTimingStatus(regularHours, new Date('2026-11-20T09:30:00.000Z'));
      expect(baseStatus.isOpen).toBe(true);

      const overridden = applyDryDayOverride(baseStatus, true);
      expect(overridden.isOpen).toBe(false);
      expect(overridden.status).toBe('closed');
      expect(overridden.label).toBe(DRY_DAY_CLOSED_LABEL);
      expect(overridden.isDryDay).toBe(true);

      const noChange = applyDryDayOverride(baseStatus, false);
      expect(noChange).toEqual(baseStatus);
    });
  });
});
