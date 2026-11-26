/**
 * src/app/ui/HappyHourCard.test.tsx
 *
 * Test suite for HappyHourCard component.
 * Verifies:
 * - v0.4.3 Step 3: Render active happy hour alert card if current time falls within happy hour window.
 * - Inactive happy hour display (schedule, summary, rules).
 * - Multi-rule rendering.
 * - Dry-day suppression of active happy hour alert.
 * - Single vs array props normalization.
 */

import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { HappyHourCard } from './HappyHourCard';
import type { HappyHour } from '../../core/types';

describe('HappyHourCard component specifications & rendering', () => {
  // Mon-Fri (dowMask=31) 16:00 (960) to 20:00 (1200)
  const sampleHh: HappyHour = {
    id: 'mock_hh_1',
    dow_mask: 31,
    start_min: 960,
    end_min: 1200,
    rule_type: 'bogo',
    rule_json: '{"type":"bogo"}',
    summary: 'Buy 1 Get 1 on all craft draft beers Mon-Fri 16:00-20:00',
    applies_category: 'beer',
    verified_at: '2026-11-20T12:00:00.000Z',
  };

  // Weekend late night 22:00 (1320) to 01:30 (1530) Fri-Sat (mask=48)
  const lateNightHh: HappyHour = {
    id: 'mock_hh_2',
    dow_mask: 48,
    start_min: 1320,
    end_min: 1530,
    rule_type: 'percent_off',
    rule_json: '{"type":"percent_off","percent":25}',
    summary: '25% off all craft cocktails Fri-Sat 22:00-01:30',
    applies_category: 'cocktail',
    verified_at: '2026-11-20T12:00:00.000Z',
  };

  it('renders active happy hour alert card when current time falls within window (Step 3)', () => {
    // Monday 17:30 IST (dow 0, minutes 1050) -> Inside 16:00..20:00 window
    const insideTime = { dow: 0, minutes: 1050 };

    const html = renderToStaticMarkup(
      <HappyHourCard happyHour={sampleHh} referenceDate={insideTime} />
    );

    // Active alert card container
    expect(html).toContain('data-testid="happy-hour-active-alert"');
    expect(html).toContain('Happy Hour Active');
    expect(html).toContain('<svg');
    expect(html).toContain('Ends in 150m (08:00 PM)');
    expect(html).toContain('Buy 1 Get 1 on all craft draft beers Mon-Fri 16:00-20:00');

    // Individual card has active badge
    expect(html).toContain('data-testid="venue-happy-hour-card"');
    expect(html).toContain('data-testid="hh-active-now-badge"');
    expect(html).toContain('Active Now');
  });

  it('does NOT render active alert card when outside happy hour window', () => {
    // Monday 14:00 IST (dow 0, minutes 840) -> Before 16:00
    const outsideTime = { dow: 0, minutes: 840 };

    const html = renderToStaticMarkup(
      <HappyHourCard happyHour={sampleHh} referenceDate={outsideTime} />
    );

    // No active alert card
    expect(html).not.toContain('data-testid="happy-hour-active-alert"');
    expect(html).not.toContain('data-testid="hh-active-now-badge"');

    // But regular card is displayed
    expect(html).toContain('data-testid="venue-happy-hour-card"');
    expect(html).toContain('Mon–Fri • 04:00 PM – 08:00 PM');
    expect(html).toContain('Buy 1 Get 1 on all craft draft beers Mon-Fri 16:00-20:00');
  });

  it('suppresses active alert card on government-mandated dry days', () => {
    // Monday 17:30 IST, but isDryDay is true
    const insideTime = { dow: 0, minutes: 1050 };

    const html = renderToStaticMarkup(
      <HappyHourCard happyHour={sampleHh} referenceDate={insideTime} isDryDay={true} />
    );

    expect(html).not.toContain('data-testid="happy-hour-active-alert"');
    expect(html).not.toContain('data-testid="hh-active-now-badge"');
    // Regular terms are still visible for reference
    expect(html).toContain('data-testid="venue-happy-hour-card"');
  });

  it('renders multiple happy hour rules with active alert card for the active rule', () => {
    // Friday 23:30 IST (dow 4, minutes 1410) -> lateNightHh is active, sampleHh is not
    const friLateNight = { dow: 4, minutes: 1410 };

    const html = renderToStaticMarkup(
      <HappyHourCard happyHours={[sampleHh, lateNightHh]} referenceDate={friLateNight} />
    );

    // Active alert card displays lateNightHh
    expect(html).toContain('data-testid="happy-hour-active-alert"');
    expect(html).toContain('25% off all craft cocktails Fri-Sat 22:00-01:30');

    // Both cards rendered
    expect(html).toContain('Buy 1 Get 1 on all craft draft beers Mon-Fri 16:00-20:00');
    expect(html).toContain('25% off all craft cocktails Fri-Sat 22:00-01:30');
  });

  it('returns null when no happy hours are provided or list is empty', () => {
    expect(renderToStaticMarkup(<HappyHourCard happyHour={null} />)).toBe('');
    expect(renderToStaticMarkup(<HappyHourCard happyHours={[]} />)).toBe('');
    expect(renderToStaticMarkup(<HappyHourCard happyHours={null} />)).toBe('');
  });

  it('displays verified date when available on happy hour item', () => {
    const html = renderToStaticMarkup(<HappyHourCard happyHour={sampleHh} />);
    expect(html).toContain('Verified Nov 2026');
  });
});
