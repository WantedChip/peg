/**
 * Typed Offline Fixture Helpers for Local Development and UI Testing
 *
 * Provides typed access to mock zones, venues, menu items, and happy hours,
 * and generates response payloads matching the canonical IndexResponse and ZoneResponse contracts.
 */

import type {
  Zone,
  Venue,
  IndexResponse,
  IndexVenue,
  ZoneResponse,
  ZoneDetailVenue,
  DryDaysResponse,
  HappyRule,
} from '../src/core/types';

import rawZones from './zones.json';
import rawVenues from './venues.json';

// Re-export canonical types for consumers importing from fixtures
export * from '../src/core/types';

// Strongly typed mock data arrays
export const MOCK_ZONES: Zone[] = rawZones as Zone[];
export const MOCK_VENUES: Venue[] = rawVenues as Venue[];

export const FIXTURE_DATA_VERSION = 1;
export const FIXTURE_BUILT_AT = '2026-11-20T12:00:00.000Z';

/**
 * Builds the compact IndexResponse matching the GET /api/index contract.
 * Used for instant map painting and venue markers list.
 */
export function getMockIndexResponse(): IndexResponse {
  const indexVenues: IndexVenue[] = MOCK_VENUES.map((v) => {
    // Construct 7-day array of [open_min, close_min] intervals for dow 0..6
    let h: [number, number][][] | null = null;
    if (v.hours && v.hours.length > 0) {
      h = [[], [], [], [], [], [], []];
      for (const block of v.hours) {
        if (block.dow >= 0 && block.dow <= 6) {
          h[block.dow].push([block.open_min, block.close_min]);
        }
      }
    }

    // Determine the most recent verified_at date across menu, happy hours, and hours
    const timestamps: string[] = [
      ...v.menu.map((m) => m.verified_at),
      ...v.happy_hours.map((hh) => hh.verified_at),
      ...(v.hours?.map((hr) => hr.verified_at).filter(Boolean) as string[]),
    ].filter(Boolean);

    timestamps.sort();
    const vd = timestamps.length > 0 ? timestamps[timestamps.length - 1] : null;

    return {
      id: v.id,
      z: v.zone_id,
      n: v.name,
      t: v.type,
      lat: v.lat,
      lng: v.lng,
      pb: v.price_band,
      h,
      hh: v.happy_hours.length > 0,
      tg: v.tags.map((t) => t.id),
      vd,
    };
  });

  return {
    dataVersion: FIXTURE_DATA_VERSION,
    builtAt: FIXTURE_BUILT_AT,
    zones: MOCK_ZONES.map((z) => ({
      id: z.id,
      name: z.name,
      status: z.status,
    })),
    venues: indexVenues,
  };
}

/**
 * Parses a happy hour rule_json string safely into a typed HappyRule object.
 */
export function parseHappyRule(ruleJson: string, summaryFallback: string): HappyRule {
  try {
    const parsed = JSON.parse(ruleJson);
    if (parsed && typeof parsed.type === 'string') {
      return parsed as HappyRule;
    }
  } catch {
    // Fall back to info_only with description from summary
  }
  return { type: 'info_only', description: summaryFallback };
}

/**
 * Builds the full ZoneResponse matching the GET /api/zones/:id contract.
 * Loaded on demand when a user expands a venue or selects a specific zone.
 */
export function getMockZoneResponse(zoneId: string): ZoneResponse | null {
  const zoneExists = MOCK_ZONES.some((z) => z.id === zoneId);
  if (!zoneExists) {
    return null;
  }

  const zoneVenues = MOCK_VENUES.filter((v) => v.zone_id === zoneId);

  const detailVenues: ZoneDetailVenue[] = zoneVenues.map((v) => ({
    id: v.id,
    address: v.address,
    website: v.website,
    instagram: v.instagram,
    costForTwoInr: v.cost_for_two_inr,
    menu: v.menu.map((m) => ({
      id: m.id,
      cat: m.category,
      name: m.name,
      serving: m.serving,
      volumeMl: m.volume_ml,
      priceInr: m.price_inr,
      inclTax: m.price_includes_tax,
      signature: Boolean(m.is_signature),
      verifiedAt: m.verified_at,
    })),
    happyHours: v.happy_hours.map((hh) => ({
      dowMask: hh.dow_mask,
      start: hh.start_min,
      end: hh.end_min,
      rule: parseHappyRule(hh.rule_json, hh.summary),
      summary: hh.summary,
    })),
    tags: v.tags.map((t) => ({ id: t.id, label: t.label })),
  }));

  return {
    dataVersion: FIXTURE_DATA_VERSION,
    zoneId,
    venues: detailVenues,
  };
}

/**
 * Pre-computes all zone responses for instant lookup or local cache seeding.
 */
export function getAllMockZoneResponses(): Record<string, ZoneResponse> {
  const result: Record<string, ZoneResponse> = {};
  for (const zone of MOCK_ZONES) {
    const res = getMockZoneResponse(zone.id);
    if (res) {
      result[zone.id] = res;
    }
  }
  return result;
}

/**
 * Lookup helper: finds a raw mock venue by ID.
 */
export function getMockVenueById(id: string): Venue | undefined {
  return MOCK_VENUES.find((v) => v.id === id);
}

/**
 * Lookup helper: returns all raw mock venues for a given zone ID.
 */
export function getMockVenuesByZone(zoneId: string): Venue[] {
  return MOCK_VENUES.filter((v) => v.zone_id === zoneId);
}

/**
 * Lookup helper: finds a zone by ID.
 */
export function getMockZoneById(id: string): Zone | undefined {
  return MOCK_ZONES.find((z) => z.id === id);
}

/**
 * Mock dry-days response for testing dry-day banner and restriction logic.
 */
export function getMockDryDaysResponse(): DryDaysResponse {
  return {
    dataVersion: FIXTURE_DATA_VERSION,
    dryDays: [
      {
        date: '2026-01-26',
        scope: 'maharashtra',
        note: 'Republic Day (National Holiday)',
        sourceUrl: 'https://state.example.gov/dry-days',
      },
      {
        date: '2026-05-01',
        scope: 'maharashtra',
        note: 'Maharashtra Day',
        sourceUrl: 'https://state.example.gov/dry-days',
      },
      {
        date: '2026-08-15',
        scope: 'maharashtra',
        note: 'Independence Day',
        sourceUrl: 'https://state.example.gov/dry-days',
      },
      {
        date: '2026-10-02',
        scope: 'maharashtra',
        note: 'Gandhi Jayanti',
        sourceUrl: 'https://state.example.gov/dry-days',
      },
    ],
  };
}
