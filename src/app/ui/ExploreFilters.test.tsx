import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ExploreFilters } from './ExploreFilters';
import {
  DEFAULT_FILTER_CRITERIA,
  POPULAR_VIBE_TAGS,
  VENUE_TYPE_OPTIONS,
  PRICE_BAND_OPTIONS,
  type VenueFilterCriteria,
} from '../../core/filter';
import { MOCK_ZONES } from '../../../fixtures';

describe('ExploreFilters Component — Static Markup & Accessibility Specifications', () => {
  it('renders all horizontal filter chips and modal trigger button', () => {
    const html = renderToStaticMarkup(
      <ExploreFilters
        criteria={DEFAULT_FILTER_CRITERIA}
        onCriteriaChange={() => {}}
      />
    );

    expect(html).toContain('data-testid="explore-filters"');
    expect(html).toContain('data-testid="venue-category-filters"');
    expect(html).toContain('data-testid="filter-chip-all"');
    expect(html).toContain('data-testid="filter-chip-near-me"');
    expect(html).toContain('data-testid="filter-chip-open-now"');
    expect(html).toContain('data-testid="filter-chip-happy_hour"');
    expect(html).toContain('data-testid="filter-chip-price"');
    expect(html).toContain('data-testid="filter-chip-vibe"');
    expect(html).toContain('data-testid="filter-button-modal"');

    // Quick venue type chips
    for (const opt of VENUE_TYPE_OPTIONS) {
      expect(html).toContain(`data-testid="filter-chip-${opt.id}"`);
    }

    // Default: no active filters count badge or clear button
    expect(html).not.toContain('data-testid="active-filters-count"');
    expect(html).not.toContain('data-testid="filter-clear-all"');
  });

  it('renders active state badges and clear button when filters are active', () => {
    const activeCriteria: VenueFilterCriteria = {
      ...DEFAULT_FILTER_CRITERIA,
      openNow: true,
      hasHappyHour: true,
      priceBands: [1, 2],
      types: ['brewery'],
      tags: ['rooftop'],
    };

    const html = renderToStaticMarkup(
      <ExploreFilters
        criteria={activeCriteria}
        onCriteriaChange={() => {}}
      />
    );

    expect(html).toContain('data-testid="active-filters-count"');
    expect(html).toContain('data-testid="filter-clear-all"');
    expect(html).toContain('Clear all');

    // Open Now and Happy Hour should have aria-pressed="true"
    expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*data-testid="filter-chip-open-now"/);
    expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*data-testid="filter-chip-happy_hour"/);
    expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*data-testid="filter-chip-brewery"/);
    expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*data-testid="filter-chip-price"/);
    expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*data-testid="filter-chip-vibe"/);

    // Displays count on Price and Vibe chips
    expect(html).toContain('Price (2)');
    expect(html).toContain('Vibe (1)');
  });

  it('renders Near me active indicator when sortBy is near_me', () => {
    const html = renderToStaticMarkup(
      <ExploreFilters
        criteria={DEFAULT_FILTER_CRITERIA}
        onCriteriaChange={() => {}}
        sortBy="near_me"
        userCoordinates={{ lat: 19.05, lng: 72.84 }}
      />
    );

    expect(html).toContain('data-testid="filter-chip-near-me"');
    expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*data-testid="filter-chip-near-me"/);
    expect(html).toContain('Near me (Active)');
  });
});

describe('ExploreFilters Component — Privacy & Geolocation Compliance (Rule G3)', () => {
  let mockGeolocation: {
    getCurrentPosition: ReturnType<typeof vi.fn>;
    watchPosition: ReturnType<typeof vi.fn>;
    clearWatch: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    mockGeolocation = {
      getCurrentPosition: vi.fn(),
      watchPosition: vi.fn(),
      clearWatch: vi.fn(),
    };
    Object.defineProperty(globalThis.navigator, 'geolocation', {
      value: mockGeolocation,
      writable: true,
      configurable: true,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('NEVER requests geolocation automatically on mount or render', () => {
    renderToStaticMarkup(
      <ExploreFilters
        criteria={DEFAULT_FILTER_CRITERIA}
        onCriteriaChange={() => {}}
      />
    );

    // Geolocation must NOT be called without user click
    expect(mockGeolocation.getCurrentPosition).not.toHaveBeenCalled();
  });
});

describe('ExploreFilters Component — Comprehensive Filter Modal Dialog', () => {
  it('renders filter modal dialog with all filter categories when initialModalOpen={true}', () => {
    const html = renderToStaticMarkup(
      <ExploreFilters
        criteria={DEFAULT_FILTER_CRITERIA}
        onCriteriaChange={() => {}}
        initialModalOpen={true}
        totalVenuesCount={25}
        filteredVenuesCount={10}
      />
    );

    expect(html).toContain('data-testid="filter-modal"');
    expect(html).toContain('data-testid="filter-modal-title"');
    expect(html).toContain('Filter Venues');
    expect(html).toContain('data-testid="filter-modal-close"');

    // Section 1: Zones
    expect(html).toContain('data-testid="filter-modal-zone-section"');
    expect(html).toContain('data-testid="filter-zone-all"');
    for (const z of MOCK_ZONES.slice(0, 5)) {
      expect(html).toContain(`data-testid="filter-zone-${z.id}"`);
    }

    // Section 2: Price Bands
    expect(html).toContain('data-testid="filter-modal-price-section"');
    for (const opt of PRICE_BAND_OPTIONS) {
      expect(html).toContain(`data-testid="price-band-${opt.id}"`);
    }

    // Section 3: Timing & Specials
    expect(html).toContain('data-testid="filter-modal-timing-section"');
    expect(html).toContain('data-testid="modal-toggle-open-now"');
    expect(html).toContain('data-testid="modal-toggle-happy-hour"');

    // Section 4: Venue Category
    expect(html).toContain('data-testid="filter-modal-types-section"');
    for (const opt of VENUE_TYPE_OPTIONS) {
      expect(html).toContain(`data-testid="modal-type-${opt.id}"`);
    }

    // Section 5: Vibe & Atmosphere Tags
    expect(html).toContain('data-testid="filter-modal-tags-section"');
    for (const tag of POPULAR_VIBE_TAGS.slice(0, 5)) {
      expect(html).toContain(`data-testid="modal-tag-${tag.id}"`);
    }

    // Footer actions
    expect(html).toContain('data-testid="filter-modal-footer"');
    expect(html).toContain('data-testid="filter-modal-reset"');
    expect(html).toContain('data-testid="filter-modal-apply"');
    expect(html).toContain('Show 10 of 25 venues');
  });

  it('reflects active selections inside modal when active criteria are passed', () => {
    const activeCriteria: VenueFilterCriteria = {
      ...DEFAULT_FILTER_CRITERIA,
      zoneId: 'bandra',
      priceBands: [2],
      openNow: true,
      hasHappyHour: true,
      types: ['pub'],
      tags: ['rooftop'],
    };

    const html = renderToStaticMarkup(
      <ExploreFilters
        criteria={activeCriteria}
        onCriteriaChange={() => {}}
        initialModalOpen={true}
      />
    );

    // Active zone
    expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*data-testid="filter-zone-bandra"/);
    // Active price band
    expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*data-testid="price-band-2"/);
    // Active timing & specials
    expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*data-testid="modal-toggle-open-now"/);
    expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*data-testid="modal-toggle-happy-hour"/);
    // Active venue category
    expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*data-testid="modal-type-pub"/);
    // Active tag
    expect(html).toMatch(/<button[^>]*aria-pressed="true"[^>]*data-testid="modal-tag-rooftop"/);
  });
});
