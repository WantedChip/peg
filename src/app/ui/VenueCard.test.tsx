import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { VenueCard } from './VenueCard';
import { formatPriceBand } from './venueFormatters';
import { MOCK_VENUES, getMockIndexResponse } from '../../../fixtures';

describe('VenueCard component specifications & rendering', () => {
  const sampleVenue = MOCK_VENUES[0]; // Mock Bandra Craft Taproom (Test)

  it('formats numeric price band into rupee glyphs correctly', () => {
    expect(formatPriceBand(1)).toBe('₹');
    expect(formatPriceBand(2)).toBe('₹₹');
    expect(formatPriceBand(3)).toBe('₹₹₹');
    expect(formatPriceBand(4)).toBe('₹₹₹₹');
    expect(formatPriceBand(null)).toBeNull();
    expect(formatPriceBand(0)).toBeNull();
  });

  it('renders venue name, zone tag, timing status badge, price band indicator, and happy hour tag', () => {
    // 2026-11-20 09:30 UTC = Friday 15:00 IST (Open: 12:00 - 01:30 AM)
    const refDate = new Date('2026-11-20T09:30:00.000Z');
    const html = renderToStaticMarkup(
      <VenueCard venue={sampleVenue} referenceDate={refDate} />
    );

    // 1. Venue name
    expect(html).toContain('data-testid="venue-card-name"');
    expect(html).toContain(sampleVenue.name);

    // 2. Zone tag
    expect(html).toContain('data-testid="venue-card-zone-tag"');
    expect(html).toContain('Bandra');

    // 3. Timing status badge
    expect(html).toContain('data-testid="venue-card-timing-badge"');
    expect(html).toContain('data-timing-state="open"');
    expect(html).toContain('Open');

    // 4. Price band indicator (price_band = 2 -> ₹₹)
    expect(html).toContain('data-testid="venue-card-price-band"');
    expect(html).toContain('₹₹');

    // 5. Cost for two
    expect(html).toContain('data-testid="venue-card-cost-for-two"');
    expect(html).toContain('₹1,600 for two');

    // 6. Happy hour tag
    expect(html).toContain('data-testid="venue-card-hh-tag"');
    expect(html).toContain('Happy Hour');

    // 7. Verification badge
    expect(html).toContain('data-testid="venue-card-verification"');
  });

  it('renders closing soon status when venue closes within 60 minutes', () => {
    // Venue closes at 1530 min (01:30 AM Saturday). At 01:00 AM Saturday (1500 min) => 30 min left!
    // 2026-11-20 19:30:00 UTC = 2026-11-21 01:00:00 IST
    const closingDate = new Date('2026-11-20T19:30:00.000Z');
    const html = renderToStaticMarkup(
      <VenueCard venue={sampleVenue} referenceDate={closingDate} />
    );

    expect(html).toContain('data-timing-state="closing_soon"');
    expect(html).toContain('Closes in 30 min');
  });

  it('renders closed status when venue is outside opening hours', () => {
    // 04:00 AM IST (closed) => 2026-11-20 22:30:00 UTC
    const closedDate = new Date('2026-11-20T22:30:00.000Z');
    const html = renderToStaticMarkup(
      <VenueCard venue={sampleVenue} referenceDate={closedDate} />
    );

    expect(html).toContain('data-timing-state="closed"');
    expect(html).toContain('Closed');
  });

  it('renders correctly from compact IndexVenue representation', () => {
    const indexResponse = getMockIndexResponse();
    const indexVenue = indexResponse.venues[0];

    const refDate = new Date('2026-11-20T09:30:00.000Z');
    const html = renderToStaticMarkup(
      <VenueCard venue={indexVenue} referenceDate={refDate} />
    );

    expect(html).toContain(indexVenue.n);
    expect(html).toContain('Bandra');
    expect(html).toContain('data-timing-state="open"');
    expect(html).toContain('data-testid="venue-card-price-band"');
  });

  it('enforces accessible button semantics and touch target attributes', () => {
    const html = renderToStaticMarkup(<VenueCard venue={sampleVenue} />);

    expect(html).toContain('role="button"');
    expect(html).toContain('tabindex="0"');
    expect(html).toContain('aria-label=');
  });

  it('overrides venue open status to display dry day closure on active dry day', () => {
    // 2026-01-26 15:00 IST (normally open, but it is Republic Day)
    const dryDayDate = new Date('2026-01-26T09:30:00.000Z');
    const html = renderToStaticMarkup(
      <VenueCard venue={sampleVenue} referenceDate={dryDayDate} />
    );

    expect(html).toContain('data-timing-state="closed"');
    expect(html).toContain('data-is-dry-day="true"');
    expect(html).toContain('Dry day: licensed venues closed');
    expect(html).toContain('aria-label=');
    expect(html).toContain('Dry day: licensed venues closed');
  });

  it('honors explicit isDryDay={true} override prop directly', () => {
    const regularDate = new Date('2026-11-20T09:30:00.000Z'); // Normally open Friday
    const html = renderToStaticMarkup(
      <VenueCard venue={sampleVenue} referenceDate={regularDate} isDryDay={true} />
    );

    expect(html).toContain('data-timing-state="closed"');
    expect(html).toContain('data-is-dry-day="true"');
    expect(html).toContain('Dry day: licensed venues closed');
  });

  it('renders distance badge when formattedDistance prop is provided', () => {
    const html = renderToStaticMarkup(
      <VenueCard
        venue={sampleVenue}
        distanceKm={1.42}
        formattedDistance="1.4 km"
      />
    );

    expect(html).toContain('data-testid="venue-card-distance"');
    expect(html).toContain('1.4 km');
    expect(html).toContain('<svg');
    expect(html).toContain('1.4 km from your current coordinates');
  });
});
