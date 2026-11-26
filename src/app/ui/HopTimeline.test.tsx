/**
 * src/app/ui/HopTimeline.test.tsx
 *
 * Unit and component tests for HopTimeline (v0.6.3).
 *
 * Adheres to:
 * - G12: Replaceable UI presentation testing using renderToStaticMarkup.
 * - Project convention: Zero Tailwind CSS, standard design token validation.
 */

import fs from 'node:fs';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { HopTimeline } from './HopTimeline';
import type { HopStop } from '../../core/hop';

const MOCK_STOPS: HopStop[] = [
  {
    venue: {
      id: 'doolally-bandra',
      name: 'Doolally Taproom',
      lat: 19.055,
      lng: 72.83,
    },
    order: 0,
    arrivalTime: { dow: 5, minutes: 1080 },
    arrivalFormatted: '06:00 PM',
    departureTime: { dow: 5, minutes: 1140 },
    departureFormatted: '07:00 PM',
    dwellMinutes: 60,
    happyHourActive: true,
    happyHourSummary: '20% off craft brews',
    isViolatingHours: false,
  },
  {
    venue: {
      id: 'the-daily-bandra',
      name: 'The Daily All Day',
      lat: 19.06,
      lng: 72.835,
    },
    order: 1,
    arrivalTime: { dow: 5, minutes: 1150 },
    arrivalFormatted: '07:10 PM',
    departureTime: { dow: 5, minutes: 1210 },
    departureFormatted: '08:10 PM',
    dwellMinutes: 60,
    travelFromPrevious: {
      distanceKm: 0.85,
      effectiveDistanceKm: 1.15,
      durationMinutes: 10,
      mode: 'walk',
      fromName: 'Doolally Taproom',
    },
    happyHourActive: false,
    isViolatingHours: false,
  },
  {
    venue: {
      id: 'woodside-bandra',
      name: 'Woodside Inn',
      lat: 19.065,
      lng: 72.84,
    },
    order: 2,
    arrivalTime: { dow: 5, minutes: 1222 },
    arrivalFormatted: '08:22 PM',
    departureTime: { dow: 5, minutes: 1282 },
    departureFormatted: '09:22 PM',
    dwellMinutes: 60,
    travelFromPrevious: {
      distanceKm: 1.2,
      effectiveDistanceKm: 1.62,
      durationMinutes: 12,
      mode: 'walk',
      fromName: 'The Daily All Day',
    },
    happyHourActive: false,
    isViolatingHours: true,
    violationReason: 'Woodside Inn closes at 09:00 PM',
  },
];

describe('HopTimeline component specifications & rendering', () => {
  it('renders empty state when stops array is empty', () => {
    const html = renderToStaticMarkup(<HopTimeline stops={[]} />);
    expect(html).toContain('data-testid="timeline-empty"');
    expect(html).toContain('No stops in crawl');
    expect(html).toContain('Select 2 to 5 stops');
  });

  it('renders all stops with stop numbers, venue names, and timing windows', () => {
    const html = renderToStaticMarkup(
      <HopTimeline
        stops={MOCK_STOPS}
        totalTravelMinutes={22}
        totalDistanceKm={2.1}
        happyHourStopCount={1}
      />
    );

    expect(html).toContain('data-testid="hop-timeline"');
    expect(html).toContain('Doolally Taproom');
    expect(html).toContain('The Daily All Day');
    expect(html).toContain('Woodside Inn');

    // Stop numbers
    expect(html).toContain('aria-label="Stop number 1"');
    expect(html).toContain('aria-label="Stop number 2"');
    expect(html).toContain('aria-label="Stop number 3"');

    // Arrival and departure times
    expect(html).toContain('06:00 PM');
    expect(html).toContain('07:00 PM');
    expect(html).toContain('07:10 PM');
    expect(html).toContain('08:10 PM');
    expect(html).toContain('08:22 PM');
    expect(html).toContain('09:22 PM');

    // Stats bar
    expect(html).toContain('data-testid="timeline-stats-bar"');
    expect(html).toContain('3 Stops');
    expect(html).toContain('~22 min travel');
    expect(html).toContain('2.1 km');
    expect(html).toContain('1 Happy Hour');
  });

  it('renders travel mode toggle buttons with proper checked attributes', () => {
    const htmlWalk = renderToStaticMarkup(
      <HopTimeline stops={MOCK_STOPS} travelMode="walk" />
    );
    const walkBtnInWalk = htmlWalk.match(/<button[^>]*data-testid="mode-walk-btn"[^>]*>/)?.[0] || '';
    const cabBtnInWalk = htmlWalk.match(/<button[^>]*data-testid="mode-cab-btn"[^>]*>/)?.[0] || '';
    expect(walkBtnInWalk).toContain('aria-checked="true"');
    expect(cabBtnInWalk).toContain('aria-checked="false"');

    const htmlCab = renderToStaticMarkup(
      <HopTimeline stops={MOCK_STOPS} travelMode="cab" />
    );
    const walkBtnInCab = htmlCab.match(/<button[^>]*data-testid="mode-walk-btn"[^>]*>/)?.[0] || '';
    const cabBtnInCab = htmlCab.match(/<button[^>]*data-testid="mode-cab-btn"[^>]*>/)?.[0] || '';
    expect(cabBtnInCab).toContain('aria-checked="true"');
    expect(walkBtnInCab).toContain('aria-checked="false"');
  });

  it('renders stop reordering controls with boundary disabling', () => {
    const html = renderToStaticMarkup(<HopTimeline stops={MOCK_STOPS} />);

    // Stop 0: Move Up disabled, Move Down enabled
    const up0 = html.match(/<button[^>]*data-testid="move-up-btn-0"[^>]*>/)?.[0] || '';
    const down0 = html.match(/<button[^>]*data-testid="move-down-btn-0"[^>]*>/)?.[0] || '';
    expect(up0).toContain('disabled');
    expect(down0).not.toContain('disabled');

    // Stop 2 (last): Move Down disabled, Move Up enabled
    const up2 = html.match(/<button[^>]*data-testid="move-up-btn-2"[^>]*>/)?.[0] || '';
    const down2 = html.match(/<button[^>]*data-testid="move-down-btn-2"[^>]*>/)?.[0] || '';
    expect(up2).not.toContain('disabled');
    expect(down2).toContain('disabled');

    // Remove buttons for all stops
    expect(html).toContain('data-testid="remove-stop-btn-0"');
    expect(html).toContain('data-testid="remove-stop-btn-1"');
    expect(html).toContain('data-testid="remove-stop-btn-2"');
  });

  it('renders dwell time steppers with current dwell values', () => {
    const html = renderToStaticMarkup(<HopTimeline stops={MOCK_STOPS} />);

    expect(html).toContain('data-testid="dwell-decrease-0"');
    expect(html).toContain('data-testid="dwell-increase-0"');
    expect(html).toContain('60m');
  });

  it('displays happy hour badge and summary when active', () => {
    const html = renderToStaticMarkup(<HopTimeline stops={MOCK_STOPS} />);

    expect(html).toContain('data-testid="happy-hour-badge-0"');
    expect(html).toContain('Happy Hour Active');
    expect(html).toContain('<svg');
    expect(html).toContain('20% off craft brews');
    expect(html).not.toContain('data-testid="happy-hour-badge-1"');
  });

  it('displays hours violation alert when stop violates operating hours', () => {
    const html = renderToStaticMarkup(<HopTimeline stops={MOCK_STOPS} />);

    expect(html).toContain('data-testid="hours-violation-2"');
    expect(html).toContain('Woodside Inn closes at 09:00 PM');
  });

  it('renders travel leg connectors between consecutive stops', () => {
    const html = renderToStaticMarkup(<HopTimeline stops={MOCK_STOPS} />);

    expect(html).toContain('data-testid="travel-leg-0"');
    expect(html).toContain('~10 min (850 m)');

    expect(html).toContain('data-testid="travel-leg-1"');
    expect(html).toContain('~12 min (1.2 km)');

    // No travel leg after final stop
    expect(html).not.toContain('data-testid="travel-leg-2"');
  });

  it('renders diagnostic error banner when isValid is false and error is provided', () => {
    const html = renderToStaticMarkup(
      <HopTimeline
        stops={MOCK_STOPS}
        isValid={false}
        error="Woodside Inn closes too early. Try starting earlier."
      />
    );

    expect(html).toContain('data-testid="timeline-error-banner"');
    expect(html).toContain(
      'Woodside Inn closes too early. Try starting earlier.'
    );
  });
});

describe('HopTimeline.module.css styling specifications', () => {
  const css = fs.readFileSync('src/app/ui/HopTimeline.module.css', 'utf-8');

  it('uses semantic CSS variables from tokens.css and theme.css', () => {
    expect(css).toContain('var(--app-surface-elevated');
    expect(css).toContain('var(--app-border');
    expect(css).toContain('var(--acid');
    expect(css).toContain('var(--coral');
    expect(css).toContain('var(--touch-min, 44px)');
  });

  it('guarantees zero Tailwind CSS directives', () => {
    expect(css).not.toContain('@tailwind');
    expect(css).not.toContain('@apply');
  });
});
