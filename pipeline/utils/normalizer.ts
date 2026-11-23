/**
 * pipeline/utils/normalizer.ts
 *
 * Normalization utilities for Stage S0 venue extraction:
 * - Venue name normalization and deduplication keys.
 * - Address assembly from OSM addr:* tags.
 * - Venue type mapping to canonical VenueType ('bar' | 'pub' | 'brewery' | 'lounge' | 'club' | 'shop').
 * - Discovery tag extraction from OSM attributes.
 */

import type { VenueType, Tag } from '../../src/core/types';

/**
 * Normalizes venue display name by removing erratic whitespace, surrounding quotes,
 * and noisy corporate suffixes while preserving brand integrity.
 */
export function normalizeVenueName(name: string): string {
  if (!name || typeof name !== 'string') {
    return '';
  }

  let cleaned = name.trim();

  // Strip leading/trailing matching quotes
  cleaned = cleaned.replace(/^["']+(.*)["']+$/, '$1').trim();

  // Collapse redundant whitespace
  cleaned = cleaned.replace(/\s+/g, ' ');

  // Strip corporate suffixes for display (Pvt Ltd, LLP, etc.)
  cleaned = cleaned
    .replace(/\s*,?\s*(?:pvt\.?\s*ltd\.?|private\s+limited|llp|inc\.?)\s*$/i, '')
    .trim();

  return cleaned;
}

/**
 * Creates an aggressive alphanumeric comparison key for venue deduplication.
 * Strips punctuation, spaces, and case: e.g. "Toit, Brewery & Pub" -> "toitbrewerypub"
 */
export function createNameDedupeKey(name: string): string {
  return normalizeVenueName(name)
    .toLowerCase()
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Normalizes postal address from OSM tags. Returns null if insufficient data.
 */
export function normalizeAddress(
  tags: Record<string, string | undefined>,
): string | null {
  if (tags['addr:full'] && tags['addr:full'].trim().length > 0) {
    return tags['addr:full'].trim();
  }

  const parts: string[] = [];

  const building = tags['addr:housename'] || tags['addr:building'];
  const houseNumber = tags['addr:housenumber'];
  const street = tags['addr:street'];
  const suburb = tags['addr:suburb'] || tags['addr:neighbourhood'] || tags['addr:district'];
  const city = tags['addr:city'];
  const postcode = tags['addr:postcode'];

  if (building) parts.push(building.trim());
  if (houseNumber && street) {
    parts.push(`${houseNumber.trim()} ${street.trim()}`);
  } else if (street) {
    parts.push(street.trim());
  } else if (houseNumber) {
    parts.push(houseNumber.trim());
  }

  if (suburb) parts.push(suburb.trim());
  if (city) {
    if (!parts.some((p) => p.toLowerCase().includes(city.toLowerCase()))) {
      parts.push(city.trim());
    }
  }
  if (postcode) parts.push(postcode.trim());

  // If there are no granular address parts (no building, street, houseNumber, suburb), return null
  if (!building && !houseNumber && !street && !suburb) {
    return null;
  }

  if (parts.length === 0) {
    return null;
  }

  return parts.join(', ');
}

/**
 * Maps OSM amenity and beverage tags to Peg canonical VenueType.
 */
export function mapOsmAmenityToVenueType(
  amenity: string | undefined,
  tags: Record<string, string | undefined> = {},
): VenueType {
  // Check craft brewery indicators first
  if (
    tags.brewery === 'yes' ||
    tags.microbrewery === 'yes' ||
    tags.craft === 'brewery' ||
    tags['brewery:type'] === 'microbrewery'
  ) {
    return 'brewery';
  }

  switch (amenity) {
    case 'pub':
    case 'biergarten':
      return 'pub';
    case 'nightclub':
      return 'club';
    case 'bar':
      return 'bar';
    case 'lounge':
    case 'restaurant':
      return 'lounge';
    default:
      return 'bar';
  }
}

/**
 * Extracts recognized discovery tags from OSM metadata.
 */
export function extractTagsFromOsm(
  tags: Record<string, string | undefined>,
): Tag[] {
  const result: Tag[] = [];
  const addedIds = new Set<string>();

  const addTag = (id: string, label: string, kind: Tag['kind']) => {
    if (!addedIds.has(id)) {
      addedIds.add(id);
      result.push({ id, label, kind });
    }
  };

  if (tags.outdoor_seating === 'yes') {
    addTag('outdoor_seating', 'Outdoor Seating', 'feature');
  }

  if (tags.rooftop === 'yes') {
    addTag('rooftop', 'Rooftop', 'feature');
  }

  if (
    tags.brewery === 'yes' ||
    tags.microbrewery === 'yes' ||
    tags.craft === 'brewery'
  ) {
    addTag('craft_beer', 'Craft Beer', 'offer');
  }

  if (tags.wheelchair === 'yes') {
    addTag('wheelchair_accessible', 'Wheelchair Accessible', 'feature');
  }

  if (tags.live_music === 'yes') {
    addTag('live_music', 'Live Music', 'vibe');
  }

  if (tags.dj === 'yes') {
    addTag('dj', 'DJ', 'music');
  }

  if (tags.air_conditioning === 'yes') {
    addTag('ac', 'Air Conditioned', 'feature');
  }

  if (
    tags.smoking === 'yes' ||
    tags.smoking === 'isolated' ||
    tags.smoking === 'separated'
  ) {
    addTag('smoking_area', 'Smoking Area', 'feature');
  }

  return result;
}
