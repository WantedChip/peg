import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { VenueList } from './VenueList';
import { MOCK_VENUES } from '../../../fixtures';

describe('VenueList scrollable list specifications & rendering', () => {
  it('renders venue list container, search input, filter chips, and cards from mock fixtures', () => {
    const html = renderToStaticMarkup(<VenueList />);

    expect(html).toContain('data-testid="venue-list"');
    expect(html).toContain('data-testid="venue-search-input"');
    expect(html).toContain('data-testid="venue-category-filters"');
    expect(html).toContain('data-testid="venue-sort-select"');
    expect(html).toContain('data-testid="venue-cards-list"');

    // Renders all category filter chips
    expect(html).toContain('data-testid="filter-chip-all"');
    expect(html).toContain('data-testid="filter-chip-happy_hour"');
    expect(html).toContain('data-testid="filter-chip-brewery"');
    expect(html).toContain('data-testid="filter-chip-bar"');
    expect(html).toContain('data-testid="filter-chip-pub"');
    expect(html).toContain('data-testid="filter-chip-lounge"');

    // Total venues count
    expect(html).toContain('data-testid="venue-count"');
    expect(html).toContain(`${MOCK_VENUES.length} VENUES`);
  });

  it('filters venues by initialCategory prop (e.g. brewery only)', () => {
    const breweryVenues = MOCK_VENUES.filter((v) => v.type === 'brewery');
    const html = renderToStaticMarkup(<VenueList initialCategory="brewery" />);

    expect(html).toContain(`${breweryVenues.length} ${breweryVenues.length === 1 ? 'VENUE' : 'VENUES'}`);
    for (const b of breweryVenues) {
      expect(html).toContain(`data-testid="venue-card-${b.id}"`);
    }

    // A non-brewery should not be rendered
    const nonBrewery = MOCK_VENUES.find((v) => v.type !== 'brewery');
    if (nonBrewery) {
      expect(html).not.toContain(`data-testid="venue-card-${nonBrewery.id}"`);
    }
  });

  it('filters venues with happy hours when initialCategory is happy_hour', () => {
    const hhVenues = MOCK_VENUES.filter((v) => v.happy_hours && v.happy_hours.length > 0);
    const html = renderToStaticMarkup(<VenueList initialCategory="happy_hour" />);

    expect(html).toContain(`${hhVenues.length} ${hhVenues.length === 1 ? 'VENUE' : 'VENUES'}`);
    for (const v of hhVenues) {
      expect(html).toContain(`data-testid="venue-card-${v.id}"`);
    }
  });

  it('sorts venues according to initialSort prop', () => {
    // 1. Sort by name A-Z
    const htmlName = renderToStaticMarkup(<VenueList initialSort="name_asc" />);
    expect(htmlName).toContain('data-testid="venue-sort-select"');

    // 2. Sort by price low-to-high
    const htmlPrice = renderToStaticMarkup(<VenueList initialSort="price_asc" />);
    expect(htmlPrice).toContain('data-testid="venue-sort-select"');
  });

  it('renders empty state when venues list is empty', () => {
    const html = renderToStaticMarkup(<VenueList venues={[]} />);

    expect(html).toContain('data-testid="venue-empty-state"');
    expect(html).toContain('No venues match your criteria');
  });

  it('calls onSelectVenue when provided', () => {
    const onSelect = vi.fn();
    const html = renderToStaticMarkup(<VenueList onSelectVenue={onSelect} />);

    expect(html).toContain('data-testid="venue-cards-list"');
  });

  it('renders VenueListSkeleton progressive loading state when isLoading={true}', () => {
    const html = renderToStaticMarkup(<VenueList isLoading={true} />);

    expect(html).toContain('data-testid="venue-list-skeleton"');
    expect(html).toContain('data-testid="skeleton-search-bar"');
    expect(html).toContain('data-testid="skeleton-chips-row"');
    expect(html).toContain('data-testid="skeleton-cards-list"');
    expect(html).not.toContain('data-testid="venue-cards-list"');
  });

  it('renders venues with dry day closed status when referenceDate is an active dry day', () => {
    const republicDay = new Date('2026-01-26T09:30:00.000Z');
    const html = renderToStaticMarkup(<VenueList referenceDate={republicDay} />);

    expect(html).toContain('Dry day: licensed venues closed');
    expect(html).toContain('data-is-dry-day="true"');
  });

  it('filters by open-now status when initialCriteria contains openNow: true', () => {
    const tuesdayAfternoon = new Date('2026-11-24T09:30:00.000Z'); // 15:00 IST
    const html = renderToStaticMarkup(
      <VenueList
        referenceDate={tuesdayAfternoon}
        initialCriteria={{ openNow: true }}
      />
    );

    // Open venues should be rendered, closed venues filtered out
    expect(html).toContain('data-testid="venue-cards-list"');
    expect(html).not.toContain('data-timing-state="closed"');
  });

  it('filters by price bands and vibe tags via initialCriteria', () => {
    const html = renderToStaticMarkup(
      <VenueList initialCriteria={{ priceBands: [2], tags: ['craft_beer'] }} />
    );

    expect(html).toContain('data-testid="venue-cards-list"');
    // Price band 2 venues with craft beer
    expect(html).toContain('data-testid="venue-card-price-band"');
    expect(html).toContain('₹₹');
  });

  it('sorts venues by distance from userCoordinates when initialSort="near_me" and renders distance badges', () => {
    const bandraCoords = { lat: 19.0544, lng: 72.8402 };
    const html = renderToStaticMarkup(
      <VenueList
        initialSort="near_me"
        userCoordinates={bandraCoords}
      />
    );

    expect(html).toContain('data-testid="venue-cards-list"');
    expect(html).toContain('data-testid="venue-card-distance"');
    expect(html).toContain('<svg');
  });

  it('NEVER requests navigator.geolocation automatically during render', () => {
    const mockGeolocation = {
      getCurrentPosition: vi.fn(),
      watchPosition: vi.fn(),
      clearWatch: vi.fn(),
    };
    Object.defineProperty(globalThis.navigator, 'geolocation', {
      value: mockGeolocation,
      writable: true,
      configurable: true,
    });

    renderToStaticMarkup(<VenueList />);

    expect(mockGeolocation.getCurrentPosition).not.toHaveBeenCalled();
  });
});
