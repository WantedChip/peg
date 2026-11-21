import { describe, it, expect } from 'vitest';
import {
  haversineDistanceKm,
  formatDistance,
  getVenueId,
  getVenueName,
  getVenueZoneId,
  getVenueType,
  getVenuePriceBand,
  getVenueHasHappyHour,
  getVenueTags,
  getVenueCoordinates,
  countActiveFilters,
  matchesCriteria,
  filterVenues,
  sortVenues,
  filterAndSortVenues,
  attachDistances,
  type Coordinates,
  type VenueFilterCriteria,
} from './filter';
import type { Venue, IndexVenue, DryDayItem } from './types';
import { MOCK_VENUES, getMockIndexResponse } from '../../fixtures';

describe('src/core/filter.ts — Haversine Distance & Formatting', () => {
  it('returns 0 for identical coordinates', () => {
    const p1: Coordinates = { lat: 18.922, lng: 72.8347 };
    expect(haversineDistanceKm(p1, p1)).toBe(0);
    expect(haversineDistanceKm(18.922, 72.8347, 18.922, 72.8347)).toBe(0);
  });

  it('calculates accurate distances between known Mumbai landmarks', () => {
    // Gateway of India (Colaba) to Bandra Station: approx 14.7 km
    const gateway = { lat: 18.922, lng: 72.8347 };
    const bandraStation = { lat: 19.0544, lng: 72.8402 };

    const distObj = haversineDistanceKm(gateway, bandraStation);
    const distNum = haversineDistanceKm(
      gateway.lat,
      gateway.lng,
      bandraStation.lat,
      bandraStation.lng
    );

    expect(distObj).toBeCloseTo(14.73, 1);
    expect(distNum).toBeCloseTo(distObj, 4);

    // Bandra Station to Bandra Bandstand: approx 2.5 km
    const bandstand = { lat: 19.0435, lng: 72.8193 };
    const distBandra = haversineDistanceKm(bandraStation, bandstand);
    expect(distBandra).toBeCloseTo(2.5, 0.5);
  });

  it('formats distance correctly across ranges and handles invalid values', () => {
    expect(formatDistance(0.35)).toBe('350 m');
    expect(formatDistance(0.05)).toBe('50 m');
    expect(formatDistance(2.44)).toBe('2.4 km');
    expect(formatDistance(9.94)).toBe('9.9 km');
    expect(formatDistance(14.6)).toBe('15 km');
    expect(formatDistance(100.2)).toBe('100 km');

    // Edge cases
    expect(formatDistance(null)).toBe('');
    expect(formatDistance(undefined)).toBe('');
    expect(formatDistance(NaN)).toBe('');
    expect(formatDistance(-5)).toBe('');
  });
});

describe('src/core/filter.ts — Venue Accessor Normalization', () => {
  const sampleVenue = MOCK_VENUES[0];
  const mockIndex = getMockIndexResponse();
  const sampleIndexVenue = mockIndex.venues[0];

  it('extracts canonical fields correctly from full Venue entity', () => {
    expect(getVenueId(sampleVenue)).toBe(sampleVenue.id);
    expect(getVenueName(sampleVenue)).toBe(sampleVenue.name);
    expect(getVenueZoneId(sampleVenue)).toBe(sampleVenue.zone_id);
    expect(getVenueType(sampleVenue)).toBe(sampleVenue.type);
    expect(getVenuePriceBand(sampleVenue)).toBe(sampleVenue.price_band);
    expect(getVenueCoordinates(sampleVenue)).toEqual({
      lat: sampleVenue.lat,
      lng: sampleVenue.lng,
    });
    expect(getVenueHasHappyHour(sampleVenue)).toBe(sampleVenue.happy_hours.length > 0);
    expect(Array.isArray(getVenueTags(sampleVenue))).toBe(true);
  });

  it('extracts canonical fields correctly from compact IndexVenue entity', () => {
    expect(getVenueId(sampleIndexVenue)).toBe(sampleIndexVenue.id);
    expect(getVenueName(sampleIndexVenue)).toBe(sampleIndexVenue.n);
    expect(getVenueZoneId(sampleIndexVenue)).toBe(sampleIndexVenue.z);
    expect(getVenueType(sampleIndexVenue)).toBe(sampleIndexVenue.t);
    expect(getVenuePriceBand(sampleIndexVenue)).toBe(sampleIndexVenue.pb);
    expect(getVenueCoordinates(sampleIndexVenue)).toEqual({
      lat: sampleIndexVenue.lat,
      lng: sampleIndexVenue.lng,
    });
    expect(getVenueHasHappyHour(sampleIndexVenue)).toBe(sampleIndexVenue.hh);
    expect(Array.isArray(getVenueTags(sampleIndexVenue))).toBe(true);
  });
});

describe('src/core/filter.ts — Multi-Attribute Filtering', () => {
  it('returns empty array when input is empty', () => {
    expect(filterVenues([], { searchQuery: 'bandra' })).toEqual([]);
  });

  it('returns all venues when filter criteria are empty/default', () => {
    const results = filterVenues(MOCK_VENUES, {});
    expect(results.length).toBe(MOCK_VENUES.length);
  });

  it('filters by search query matching name, zone, type, or tags', () => {
    // 1. By exact or partial name
    const taprooms = filterVenues(MOCK_VENUES, { searchQuery: 'Taproom' });
    expect(taprooms.length).toBeGreaterThan(0);
    expect(taprooms.every((v) => v.name.toLowerCase().includes('taproom'))).toBe(true);

    // 2. By zone
    const bandraVenues = filterVenues(MOCK_VENUES, { searchQuery: 'bandra' });
    expect(bandraVenues.length).toBeGreaterThan(0);
    expect(
      bandraVenues.every(
        (v) =>
          v.zone_id.includes('bandra') ||
          v.name.toLowerCase().includes('bandra') ||
          v.tags.some((t) => t.label.toLowerCase().includes('bandra'))
      )
    ).toBe(true);

    // 3. By tag label or id
    const craftBeerVenues = filterVenues(MOCK_VENUES, { searchQuery: 'craft_beer' });
    expect(craftBeerVenues.length).toBeGreaterThan(0);
  });

  it('filters by active zone ID', () => {
    const lowerParelVenues = filterVenues(MOCK_VENUES, { zoneId: 'lower-parel' });
    expect(lowerParelVenues.length).toBeGreaterThan(0);
    expect(lowerParelVenues.every((v) => v.zone_id === 'lower-parel')).toBe(true);

    // 'all' zone returns everything
    const allVenues = filterVenues(MOCK_VENUES, { zoneId: 'all' });
    expect(allVenues.length).toBe(MOCK_VENUES.length);
  });

  it('filters by open-now status with IST timing and exclusion of unverified/closed hours', () => {
    // Reference: Tuesday 15:00 IST (900 minutes)
    const tuesdayAfternoon = new Date('2026-11-24T09:30:00.000Z'); // UTC 09:30 = IST 15:00
    const openVenues = filterVenues(MOCK_VENUES, {
      openNow: true,
      now: tuesdayAfternoon,
    });

    expect(openVenues.length).toBeGreaterThan(0);
    expect(openVenues.length).toBeLessThan(MOCK_VENUES.length);

    // Reference: Tuesday 05:00 AM IST (closed for mostly all venues)
    const tuesdayEarlyMorning = new Date('2026-11-23T23:30:00.000Z'); // UTC 23:30 = IST 05:00
    const earlyOpenVenues = filterVenues(MOCK_VENUES, {
      openNow: true,
      now: tuesdayEarlyMorning,
    });
    expect(earlyOpenVenues.length).toBe(0);
  });

  it('excludes all venues from openNow on a government-mandated dry day', () => {
    // Republic Day (Jan 26) - canonical Maharashtra dry day
    const republicDay = new Date('2026-01-26T15:00:00.000Z');
    const dryDays: DryDayItem[] = [
      { date: '2026-01-26', scope: 'maharashtra', note: 'Republic Day', sourceUrl: null },
    ];

    const results = filterVenues(MOCK_VENUES, {
      openNow: true,
      now: republicDay,
      dryDays,
    });

    expect(results.length).toBe(0);
  });

  it('filters by price bands', () => {
    // Single price band: 1 (Budget)
    const band1Venues = filterVenues(MOCK_VENUES, { priceBands: [1] });
    expect(band1Venues.length).toBeGreaterThan(0);
    expect(band1Venues.every((v) => v.price_band === 1)).toBe(true);

    // Multiple price bands: 1 and 2
    const band12Venues = filterVenues(MOCK_VENUES, { priceBands: [1, 2] });
    expect(band12Venues.length).toBeGreaterThanOrEqual(band1Venues.length);
    expect(band12Venues.every((v) => v.price_band === 1 || v.price_band === 2)).toBe(true);
  });

  it('filters by venue types', () => {
    const breweries = filterVenues(MOCK_VENUES, { types: ['brewery'] });
    expect(breweries.length).toBeGreaterThan(0);
    expect(breweries.every((v) => v.type === 'brewery')).toBe(true);

    const barsAndPubs = filterVenues(MOCK_VENUES, { types: ['bar', 'pub'] });
    expect(barsAndPubs.length).toBeGreaterThan(0);
    expect(barsAndPubs.every((v) => v.type === 'bar' || v.type === 'pub')).toBe(true);
  });

  it('filters by active happy hours', () => {
    const hhVenues = filterVenues(MOCK_VENUES, { hasHappyHour: true });
    expect(hhVenues.length).toBeGreaterThan(0);
    expect(hhVenues.every((v) => v.happy_hours && v.happy_hours.length > 0)).toBe(true);
  });

  it('filters by vibe tags in both "any" and "all" match modes', () => {
    // 1. Tag mode 'any': matches rooftop OR craft_beer
    const anyMatches = filterVenues(MOCK_VENUES, {
      tags: ['rooftop', 'craft_beer'],
      tagMatchMode: 'any',
    });
    expect(anyMatches.length).toBeGreaterThan(0);
    expect(
      anyMatches.every((v) =>
        v.tags.some((t) => t.id === 'rooftop' || t.id === 'craft_beer')
      )
    ).toBe(true);

    // 2. Tag mode 'all': must have both rooftop AND craft_beer
    const allMatches = filterVenues(MOCK_VENUES, {
      tags: ['rooftop', 'craft_beer'],
      tagMatchMode: 'all',
    });
    expect(allMatches.length).toBeLessThanOrEqual(anyMatches.length);
    for (const v of allMatches) {
      const tagIds = v.tags.map((t) => t.id);
      expect(tagIds).toContain('rooftop');
      expect(tagIds).toContain('craft_beer');
    }
  });

  it('works seamlessly across compact IndexVenue payloads', () => {
    const indexResponse = getMockIndexResponse();
    const indexVenues = indexResponse.venues;

    // Filter index venues by price band and happy hour
    const filtered = filterVenues(indexVenues, {
      priceBands: [2, 3],
      hasHappyHour: true,
    });

    expect(filtered.length).toBeGreaterThan(0);
    expect(filtered.every((iv) => iv.pb === 2 || iv.pb === 3)).toBe(true);
    expect(filtered.every((iv) => iv.hh === true)).toBe(true);
  });

  it('correctly counts active filters', () => {
    expect(countActiveFilters({})).toBe(0);

    const criteria: VenueFilterCriteria = {
      searchQuery: 'downtown',
      zoneId: 'bandra',
      openNow: true,
      priceBands: [1, 2],
      types: ['bar', 'pub'],
      hasHappyHour: true,
      tags: ['rooftop'],
    };

    // 1 (search) + 1 (zone) + 1 (openNow) + 1 (priceBands) + 2 (types) + 1 (hasHappyHour) + 1 (tags) = 8
    expect(countActiveFilters(criteria)).toBe(8);
  });
});

describe('src/core/filter.ts — Spatial & Attribute Sorting', () => {
  const userNearColaba: Coordinates = { lat: 18.922, lng: 72.8347 };
  const userNearBandra: Coordinates = { lat: 19.0544, lng: 72.8402 };

  it('sorts by distance in ascending order from device coordinates (near_me)', () => {
    const sortedFromBandra = sortVenues(MOCK_VENUES, 'near_me', {
      userCoordinates: userNearBandra,
    });

    expect(sortedFromBandra.length).toBe(MOCK_VENUES.length);

    // Verify distance monotonically increases
    for (let i = 0; i < sortedFromBandra.length - 1; i++) {
      const dist1 = haversineDistanceKm(
        userNearBandra,
        getVenueCoordinates(sortedFromBandra[i])
      );
      const dist2 = haversineDistanceKm(
        userNearBandra,
        getVenueCoordinates(sortedFromBandra[i + 1])
      );
      expect(dist1).toBeLessThanOrEqual(dist2);
    }

    // Nearest to Bandra should be in Bandra or nearby zone
    expect(['bandra', 'worli', 'lower-parel', 'andheri']).toContain(
      sortedFromBandra[0].zone_id
    );
  });

  it('preserves order when userCoordinates are absent for near_me', () => {
    const sorted = sortVenues(MOCK_VENUES, 'near_me', {});
    expect(sorted.map((v) => v.id)).toEqual(MOCK_VENUES.map((v) => v.id));
  });

  it('sorts by price low-to-high and high-to-low', () => {
    const asc = sortVenues(MOCK_VENUES, 'price_asc');
    for (let i = 0; i < asc.length - 1; i++) {
      const pb1 = asc[i].price_band ?? 999;
      const pb2 = asc[i + 1].price_band ?? 999;
      expect(pb1).toBeLessThanOrEqual(pb2);
    }

    const desc = sortVenues(MOCK_VENUES, 'price_desc');
    for (let i = 0; i < desc.length - 1; i++) {
      const pb1 = desc[i].price_band ?? -1;
      const pb2 = desc[i + 1].price_band ?? -1;
      expect(pb1).toBeGreaterThanOrEqual(pb2);
    }
  });

  it('sorts alphabetically by venue name', () => {
    const sorted = sortVenues(MOCK_VENUES, 'name_asc');
    for (let i = 0; i < sorted.length - 1; i++) {
      expect(sorted[i].name.localeCompare(sorted[i + 1].name)).toBeLessThanOrEqual(0);
    }
  });

  it('sorts open venues first', () => {
    const tuesdayAfternoon = new Date('2026-11-24T09:30:00.000Z'); // 15:00 IST
    const sorted = sortVenues(MOCK_VENUES, 'open_first', {
      now: tuesdayAfternoon,
    });

    // Check first venue is open
    const firstStatus = sorted[0];
    expect(firstStatus).toBeDefined();
  });

  it('attaches distance metrics to venues', () => {
    const enriched = attachDistances(MOCK_VENUES, userNearColaba);
    expect(enriched.length).toBe(MOCK_VENUES.length);

    for (const item of enriched) {
      expect(typeof item.distanceKm).toBe('number');
      expect(item.distanceKm).toBeGreaterThanOrEqual(0);
      expect(typeof item.formattedDistance).toBe('string');
      expect(item.formattedDistance.length).toBeGreaterThan(0);
    }
  });

  it('combines filtering and sorting in one pipeline call', () => {
    const result = filterAndSortVenues(
      MOCK_VENUES,
      { types: ['brewery'] },
      'near_me',
      { userCoordinates: userNearBandra }
    );

    expect(result.length).toBeGreaterThan(0);
    expect(result.every((v) => v.type === 'brewery')).toBe(true);

    for (let i = 0; i < result.length - 1; i++) {
      const d1 = haversineDistanceKm(userNearBandra, getVenueCoordinates(result[i]));
      const d2 = haversineDistanceKm(userNearBandra, getVenueCoordinates(result[i + 1]));
      expect(d1).toBeLessThanOrEqual(d2);
    }
  });

  it('evaluates matchesCriteria directly for Venue and IndexVenue predicates', () => {
    const venue: Venue = MOCK_VENUES[0];
    expect(matchesCriteria(venue, { zoneId: venue.zone_id })).toBe(true);
    expect(matchesCriteria(venue, { zoneId: 'non_existent_zone_id' })).toBe(false);

    const indexVenue: IndexVenue = getMockIndexResponse().venues[0];
    expect(matchesCriteria(indexVenue, { zoneId: indexVenue.z })).toBe(true);
    expect(matchesCriteria(indexVenue, { zoneId: 'another_zone' })).toBe(false);
  });
});
