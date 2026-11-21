/**
 * src/core/filter.ts
 *
 * Pure Multi-Attribute Venue Filtering, Spatial Distance & Sorting Engine for Peg.
 *
 * Adheres to:
 * - G1: Never Fabricate Data (unverified/missing hours explicitly excluded from openNow).
 * - G3: Verified Technical Specifics (Haversine distance calculated client-side on-device).
 * - G8: Time is Asia/Kolkata (IST = UTC+05:30).
 * - G12: Pure domain algorithms isolated from React and DOM, 100% unit tested.
 */

import type {
  IndexVenue,
  Venue,
  PriceBand,
  VenueType,
  DryDayItem,
} from './types';
import {
  isVenueOpen,
  getTimingStatus,
  type TimeReference,
  type VenueHoursInput,
} from './timing';
import { isDryDay } from './dryDays';

// ---------------------------------------------------------------------------
// 1. Haversine Spatial Distance Calculations
// ---------------------------------------------------------------------------

export const EARTH_RADIUS_KM = 6371;

export interface Coordinates {
  lat: number;
  lng: number;
}

/**
 * Calculates great-circle distance between two geographic coordinates using the Haversine formula.
 * Returns distance in kilometers.
 *
 * Accepts either:
 * - Two Coordinates objects: haversineDistanceKm({ lat: 18.922, lng: 72.834 }, { lat: 19.076, lng: 72.877 })
 * - Four coordinate numbers: haversineDistanceKm(18.922, 72.834, 19.076, 72.877)
 */
export function haversineDistanceKm(
  arg1: Coordinates | number,
  arg2: Coordinates | number,
  lat2?: number,
  lon2?: number
): number {
  let c1: Coordinates;
  let c2: Coordinates;

  if (typeof arg1 === 'number') {
    c1 = { lat: arg1, lng: arg2 as number };
    c2 = { lat: lat2 as number, lng: lon2 as number };
  } else {
    c1 = arg1;
    c2 = arg2 as Coordinates;
  }

  // Handle identical coordinates immediately
  if (c1.lat === c2.lat && c1.lng === c2.lng) {
    return 0;
  }

  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(c2.lat - c1.lat);
  const dLon = toRad(c2.lng - c1.lng);
  const rLat1 = toRad(c1.lat);
  const rLat2 = toRad(c2.lat);

  const sinDlat2 = Math.sin(dLat / 2);
  const sinDlon2 = Math.sin(dLon / 2);

  const a =
    sinDlat2 * sinDlat2 +
    Math.cos(rLat1) * Math.cos(rLat2) * sinDlon2 * sinDlon2;

  // Clamp a between 0 and 1 to prevent NaN from floating-point rounding
  const clampedA = Math.max(0, Math.min(1, a));
  const c = 2 * Math.atan2(Math.sqrt(clampedA), Math.sqrt(1 - clampedA));

  return EARTH_RADIUS_KM * c;
}

/**
 * Formats a distance in kilometers into a human-readable string:
 * - Distance < 1 km: formatted in meters (e.g. "450 m")
 * - Distance < 10 km: formatted with 1 decimal place (e.g. "2.4 km")
 * - Distance >= 10 km: rounded to nearest integer (e.g. "14 km")
 */
export function formatDistance(distanceKm: number | null | undefined): string {
  if (
    distanceKm === null ||
    distanceKm === undefined ||
    isNaN(distanceKm) ||
    distanceKm < 0
  ) {
    return '';
  }

  if (distanceKm < 1) {
    return `${Math.round(distanceKm * 1000)} m`;
  }
  if (distanceKm < 10) {
    return `${distanceKm.toFixed(1)} km`;
  }
  return `${Math.round(distanceKm)} km`;
}

// ---------------------------------------------------------------------------
// 2. Venue Type Normalization & Accessor Helpers
// ---------------------------------------------------------------------------

export type FilterableVenue = IndexVenue | Venue;

export function getVenueId(venue: FilterableVenue): string {
  return venue.id;
}

export function getVenueName(venue: FilterableVenue): string {
  return 'n' in venue ? venue.n : venue.name;
}

export function getVenueZoneId(venue: FilterableVenue): string {
  return 'z' in venue ? venue.z : venue.zone_id;
}

export function getVenueType(venue: FilterableVenue): string {
  return 't' in venue ? venue.t : venue.type;
}

export function getVenuePriceBand(venue: FilterableVenue): number | null {
  return 'pb' in venue ? venue.pb : venue.price_band;
}

export function getVenueHours(venue: FilterableVenue): VenueHoursInput {
  return 'h' in venue ? venue.h : venue.hours;
}

export function getVenueHasHappyHour(venue: FilterableVenue): boolean {
  if ('hh' in venue) return Boolean(venue.hh);
  return Boolean(venue.happy_hours && venue.happy_hours.length > 0);
}

export function getVenueTags(venue: FilterableVenue): string[] {
  if ('tg' in venue && Array.isArray(venue.tg)) {
    return venue.tg.map((t) => t.toLowerCase());
  }
  if ('tags' in venue && Array.isArray(venue.tags)) {
    return venue.tags.map((t: unknown) => {
      if (typeof t === 'string') return t.toLowerCase();
      return (t as { id: string }).id.toLowerCase();
    });
  }
  return [];
}

export function getVenueTagLabels(venue: FilterableVenue): string[] {
  if ('tags' in venue && Array.isArray(venue.tags)) {
    return venue.tags.flatMap((t: unknown) => {
      if (typeof t === 'string') {
        const s = t.toLowerCase();
        return [s, s.replace(/_/g, ' ')];
      }
      const tagObj = t as { id: string; label?: string };
      const id = (tagObj.id || '').toLowerCase();
      const label = (tagObj.label || '').toLowerCase();
      return [id, id.replace(/_/g, ' '), label];
    });
  }
  if ('tg' in venue && Array.isArray(venue.tg)) {
    return venue.tg.flatMap((t) => [
      t.toLowerCase(),
      t.toLowerCase().replace(/_/g, ' '),
    ]);
  }
  return [];
}

export function getVenueCoordinates(venue: FilterableVenue): Coordinates {
  return { lat: venue.lat, lng: venue.lng };
}

// ---------------------------------------------------------------------------
// 3. Multi-Attribute Filter Criteria
// ---------------------------------------------------------------------------

export interface VenueFilterCriteria {
  searchQuery?: string;
  zoneId?: string | null;
  openNow?: boolean;
  priceBands?: (PriceBand | number)[];
  types?: (VenueType | string)[];
  hasHappyHour?: boolean;
  tags?: string[];
  tagMatchMode?: 'any' | 'all';
  now?: TimeReference;
  isDryDay?: boolean;
  dryDays?: DryDayItem[];
}

export const POPULAR_VIBE_TAGS: { id: string; label: string }[] = [
  { id: 'craft_beer', label: 'Craft Beer' },
  { id: 'rooftop', label: 'Rooftop' },
  { id: 'cocktails', label: 'Cocktails' },
  { id: 'outdoor_seating', label: 'Outdoor' },
  { id: 'speakeasy', label: 'Speakeasy' },
  { id: 'live_music', label: 'Live Music' },
  { id: 'sports_screening', label: 'Live Sports' },
  { id: 'late_night', label: 'Late Night' },
  { id: 'pocket_friendly', label: 'Budget Friendly' },
  { id: 'sea_view', label: 'Sea View' },
  { id: 'dj_night', label: 'DJ Night' },
];

export const VENUE_TYPE_OPTIONS: { id: VenueType; label: string }[] = [
  { id: 'brewery', label: 'Breweries' },
  { id: 'bar', label: 'Bars' },
  { id: 'pub', label: 'Pubs' },
  { id: 'lounge', label: 'Lounges' },
  { id: 'club', label: 'Clubs' },
];

export const PRICE_BAND_OPTIONS: { id: PriceBand; label: string; range: string }[] = [
  { id: 1, label: '₹', range: '< ₹1,000' },
  { id: 2, label: '₹₹', range: '₹1,000–2,000' },
  { id: 3, label: '₹₹₹', range: '₹2,000–3,500' },
  { id: 4, label: '₹₹₹₹', range: '₹3,500+' },
];

export const DEFAULT_FILTER_CRITERIA: VenueFilterCriteria = {
  searchQuery: '',
  zoneId: null,
  openNow: false,
  priceBands: [],
  types: [],
  hasHappyHour: false,
  tags: [],
  tagMatchMode: 'any',
};

/**
 * Counts how many active non-default filters are set in criteria.
 */
export function countActiveFilters(criteria: VenueFilterCriteria): number {
  let count = 0;
  if (criteria.zoneId && criteria.zoneId !== 'all') count++;
  if (criteria.openNow) count++;
  if (criteria.hasHappyHour) count++;
  if (criteria.priceBands && criteria.priceBands.length > 0) count++;
  if (criteria.types && criteria.types.length > 0) count += criteria.types.length;
  if (criteria.tags && criteria.tags.length > 0) count += criteria.tags.length;
  if (criteria.searchQuery?.trim()) count++;
  return count;
}

/**
 * Determines whether a single venue matches the provided filter criteria.
 */
export function matchesCriteria(
  venue: FilterableVenue,
  criteria: VenueFilterCriteria,
  options?: { effectiveIsDryDay?: boolean }
): boolean {
  // 1. Text Search Query (searches name, zone, tags, venue type)
  if (criteria.searchQuery && criteria.searchQuery.trim()) {
    const q = criteria.searchQuery.trim().toLowerCase();
    const nameMatch = getVenueName(venue).toLowerCase().includes(q);
    const zoneMatch = getVenueZoneId(venue).toLowerCase().includes(q);
    const typeMatch = getVenueType(venue).toLowerCase().includes(q);
    const tagMatch = getVenueTagLabels(venue).some((t) => t.includes(q));

    if (!nameMatch && !zoneMatch && !typeMatch && !tagMatch) {
      return false;
    }
  }

  // 2. Active Zone Filter
  if (criteria.zoneId && criteria.zoneId !== 'all' && criteria.zoneId.trim() !== '') {
    if (getVenueZoneId(venue).toLowerCase() !== criteria.zoneId.toLowerCase()) {
      return false;
    }
  }

  // 3. Open Now Filter
  if (criteria.openNow) {
    const isDry =
      options?.effectiveIsDryDay !== undefined
        ? options.effectiveIsDryDay
        : criteria.isDryDay !== undefined
          ? criteria.isDryDay
          : isDryDay(criteria.now ?? new Date(), criteria.dryDays);

    const open = isVenueOpen(getVenueHours(venue), criteria.now ?? new Date(), isDry);
    if (!open) {
      return false;
    }
  }

  // 4. Price Bands Filter
  if (criteria.priceBands && criteria.priceBands.length > 0) {
    const pb = getVenuePriceBand(venue);
    if (pb === null || !criteria.priceBands.includes(pb)) {
      return false;
    }
  }

  // 5. Venue Types Filter
  if (criteria.types && criteria.types.length > 0) {
    const t = getVenueType(venue).toLowerCase();
    const allowed = criteria.types.map((x) => x.toLowerCase());
    if (!allowed.includes(t)) {
      return false;
    }
  }

  // 6. Active Happy Hour Filter
  if (criteria.hasHappyHour) {
    if (!getVenueHasHappyHour(venue)) {
      return false;
    }
  }

  // 7. Vibe Tags Filter
  if (criteria.tags && criteria.tags.length > 0) {
    const venueTags = getVenueTags(venue);
    const queryTags = criteria.tags.map((t) => t.toLowerCase());

    if (criteria.tagMatchMode === 'all') {
      const allMatch = queryTags.every((qt) => venueTags.includes(qt));
      if (!allMatch) return false;
    } else {
      const anyMatch = queryTags.some((qt) => venueTags.includes(qt));
      if (!anyMatch) return false;
    }
  }

  return true;
}

/**
 * Filters an array of venues using the provided multi-attribute criteria.
 */
export function filterVenues<T extends FilterableVenue>(
  venues: T[],
  criteria: VenueFilterCriteria
): T[] {
  if (!venues || venues.length === 0) return [];

  // Pre-calculate dry day once across the entire batch if openNow is requested
  const effectiveIsDryDay = criteria.openNow
    ? criteria.isDryDay !== undefined
      ? criteria.isDryDay
      : isDryDay(criteria.now ?? new Date(), criteria.dryDays)
    : false;

  return venues.filter((venue) =>
    matchesCriteria(venue, criteria, { effectiveIsDryDay })
  );
}

// ---------------------------------------------------------------------------
// 4. Spatial & Attribute Sorting Engine
// ---------------------------------------------------------------------------

export type VenueSortOption =
  | 'recommended'
  | 'near_me'
  | 'distance_asc'
  | 'price_asc'
  | 'price_desc'
  | 'name_asc'
  | 'open_first';

export interface SortOptions {
  userCoordinates?: Coordinates | null;
  now?: TimeReference;
  isDryDay?: boolean;
  dryDays?: DryDayItem[];
}

/**
 * Sorts an array of venues by the specified sorting strategy.
 */
export function sortVenues<T extends FilterableVenue>(
  venues: T[],
  sortOption: VenueSortOption | string = 'recommended',
  options?: SortOptions
): T[] {
  if (!venues || venues.length <= 1) return [...venues];

  const sorted = [...venues];

  switch (sortOption) {
    case 'near_me':
    case 'distance_asc': {
      if (!options?.userCoordinates) {
        return sorted;
      }
      const uCoords = options.userCoordinates;
      return sorted.sort((a, b) => {
        const distA = haversineDistanceKm(uCoords, getVenueCoordinates(a));
        const distB = haversineDistanceKm(uCoords, getVenueCoordinates(b));
        return distA - distB;
      });
    }

    case 'price_asc': {
      return sorted.sort((a, b) => {
        const pbA =
          getVenuePriceBand(a) ??
          ('cost_for_two_inr' in a && a.cost_for_two_inr
            ? a.cost_for_two_inr / 1000
            : 999);
        const pbB =
          getVenuePriceBand(b) ??
          ('cost_for_two_inr' in b && b.cost_for_two_inr
            ? b.cost_for_two_inr / 1000
            : 999);
        return pbA - pbB;
      });
    }

    case 'price_desc': {
      return sorted.sort((a, b) => {
        const pbA =
          getVenuePriceBand(a) ??
          ('cost_for_two_inr' in a && a.cost_for_two_inr
            ? a.cost_for_two_inr / 1000
            : -1);
        const pbB =
          getVenuePriceBand(b) ??
          ('cost_for_two_inr' in b && b.cost_for_two_inr
            ? b.cost_for_two_inr / 1000
            : -1);
        return pbB - pbA;
      });
    }

    case 'name_asc': {
      return sorted.sort((a, b) =>
        getVenueName(a).localeCompare(getVenueName(b))
      );
    }

    case 'open_first': {
      const isDry =
        options?.isDryDay !== undefined
          ? options.isDryDay
          : isDryDay(options?.now ?? new Date(), options?.dryDays);

      return sorted.sort((a, b) => {
        const statusA = getTimingStatus(getVenueHours(a), options?.now, 60, isDry);
        const statusB = getTimingStatus(getVenueHours(b), options?.now, 60, isDry);
        const score = (st: string) =>
          st === 'open' ? 2 : st === 'closing_soon' ? 1 : 0;
        return score(statusB.state) - score(statusA.state);
      });
    }

    case 'recommended':
    default:
      return sorted;
  }
}

// ---------------------------------------------------------------------------
// 5. Combined Pipeline & Spatial Enrichment Helpers
// ---------------------------------------------------------------------------

export interface VenueWithDistance {
  distanceKm: number;
  formattedDistance: string;
}

/**
 * Attaches calculated distanceKm and formattedDistance to each venue from the user's coordinates.
 */
export function attachDistances<T extends FilterableVenue>(
  venues: T[],
  userCoordinates: Coordinates
): Array<T & VenueWithDistance> {
  return venues.map((v) => {
    const dist = haversineDistanceKm(userCoordinates, getVenueCoordinates(v));
    return {
      ...v,
      distanceKm: dist,
      formattedDistance: formatDistance(dist),
    };
  });
}

/**
 * Convenience pipeline helper executing both filtering and sorting in one pass.
 */
export function filterAndSortVenues<T extends FilterableVenue>(
  venues: T[],
  criteria: VenueFilterCriteria,
  sortOption: VenueSortOption | string = 'recommended',
  options?: SortOptions
): T[] {
  const filtered = filterVenues(venues, criteria);
  return sortVenues(filtered, sortOption, options);
}
