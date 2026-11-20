import { describe, it, expect } from 'vitest';
import {
  getIstNow,
  formatTimeMinutes,
  decodeDowMask,
  getTimingStatus,
} from './timingUtils';
import type { VenueHoursBlock } from '../../core/types';

describe('timingUtils IST timing engine & calculations', () => {
  it('converts UTC date to correct IST day-of-week and minutes from 00:00', () => {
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
  });

  it('formats minutes from 00:00 into 12-hour AM/PM string', () => {
    expect(formatTimeMinutes(0)).toBe('12:00 AM');
    expect(formatTimeMinutes(660)).toBe('11:00 AM');
    expect(formatTimeMinutes(720)).toBe('12:00 PM');
    expect(formatTimeMinutes(1080)).toBe('06:00 PM');
    expect(formatTimeMinutes(1440)).toBe('12:00 AM');
    expect(formatTimeMinutes(1530)).toBe('01:30 AM');
  });

  it('decodes DOW bitmask into friendly human-readable strings', () => {
    expect(decodeDowMask(127)).toBe('Daily');
    expect(decodeDowMask(31)).toBe('Mon–Fri');
    expect(decodeDowMask(96)).toBe('Sat–Sun');
    expect(decodeDowMask(15)).toBe('Mon–Thu');
    expect(decodeDowMask(112)).toBe('Thu–Sun');
    // Specific custom mask: Monday (1) + Friday (16) = 17
    expect(decodeDowMask(17)).toBe('Mon, Fri');
  });

  it('evaluates open status during regular daytime/evening hours', () => {
    const hours: VenueHoursBlock[] = [
      { dow: 4, open_min: 720, close_min: 1440 }, // Friday 12:00 PM - 12:00 AM
    ];

    // Friday 15:00 IST (900 min) => Open
    const testDate = new Date('2026-11-20T09:30:00.000Z'); // 15:00 IST
    const status = getTimingStatus(hours, testDate);
    expect(status.state).toBe('open');
    expect(status.label).toBe('Open');
  });

  it('evaluates closing soon status when remaining minutes <= 60', () => {
    const hours: VenueHoursBlock[] = [
      { dow: 4, open_min: 720, close_min: 1440 }, // Friday 12:00 PM - 12:00 AM (1440 min)
    ];

    // Friday 23:25 IST (1405 min) => 35 minutes left
    const testDate = new Date('2026-11-20T17:55:00.000Z'); // 23:25 IST
    const status = getTimingStatus(hours, testDate);
    expect(status.state).toBe('closing_soon');
    expect(status.label).toBe('Closes in 35 min');
    expect(status.closesInMin).toBe(35);
  });

  it('evaluates overnight spillover shifts (e.g. Wednesday shift closing 01:30 AM Thursday)', () => {
    const hours: VenueHoursBlock[] = [
      { dow: 2, open_min: 1080, close_min: 1530 }, // Wednesday 18:00 - 01:30 AM (1530 min)
      { dow: 3, open_min: 1080, close_min: 1530 }, // Thursday 18:00 - 01:30 AM
    ];

    // Thursday 01:00 AM IST (minutes = 60) -> still open from Wednesday's shift!
    // 2026-11-18 19:30:00 UTC = 2026-11-19 01:00:00 IST (Thursday 01:00 AM)
    const testDate = new Date('2026-11-18T19:30:00.000Z');
    const status = getTimingStatus(hours, testDate);
    expect(status.state).toBe('closing_soon');
    expect(status.label).toBe('Closes in 30 min');
    expect(status.closesInMin).toBe(30);

    // Thursday 02:00 AM IST (minutes = 120) -> Closed
    const closedDate = new Date('2026-11-18T20:30:00.000Z');
    const closedStatus = getTimingStatus(hours, closedDate);
    expect(closedStatus.state).toBe('closed');
    expect(closedStatus.label).toBe('Closed');
  });

  it('returns unknown status when hours are null or empty', () => {
    expect(getTimingStatus(null).state).toBe('unknown');
    expect(getTimingStatus([]).state).toBe('unknown');
    expect(getTimingStatus([[], [], [], [], [], [], []]).state).toBe('unknown');
  });
});
