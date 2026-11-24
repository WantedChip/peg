/**
 * pipeline/seed.ts
 *
 * Stage S0: Overpass OSM Fetcher & Seed Runner
 *
 * Discovers licensed bars, pubs, microbreweries, and nightclubs in Mumbai
 * Metropolitan Region (MMR) zones from OpenStreetMap via Overpass API.
 *
 * Adheres strictly to:
 * - Rule G1: Never Fabricate Data (unverified fields remain explicit null).
 * - Rule G2: Provenance on all data (stored under dataset/ with auditable source tags).
 * - Rule G4: Free tier only (Overpass public endpoints, respectful rate limiting).
 * - Rule G5: Data Isolation (Raw captures in dataset/raw/osm/, work in dataset/work/).
 * - Roadmap §7.2: Stage S0 outputs draft venues with ULIDs and osm_ids.
 * - Roadmap §7.4: Deduplication by osm_id and normalized name + distance < 50m.
 */

import fs from 'node:fs';
import path from 'node:path';
import { venueSchema } from '../src/core/schemas';
import type {
  OverpassResponse,
  OverpassElement,
  DraftVenue,
  SeedOptions,
  SeedResult,
  SeedStats,
} from './types';
import {
  isPointInGeometry,
  calculatePolygonBBox,
  haversineMeters,
} from './utils/geo';
import {
  normalizeVenueName,
  createNameDedupeKey,
  normalizeAddress,
  mapOsmAmenityToVenueType,
  extractTagsFromOsm,
} from './utils/normalizer';
import { generateDeterministicUlid, generateUlid } from './utils/ulid';

export const ALL_16_ZONES = [
  'colaba',
  'lower-parel',
  'worli',
  'bandra',
  'bkc',
  'kurla',
  'vidyavihar',
  'ghatkopar',
  'sakinaka',
  'powai',
  'bhandup',
  'mulund',
  'thane',
  'andheri',
  'dn-nagar',
  'versova',
];
export const DEFAULT_TARGET_ZONES = ALL_16_ZONES;
export const DEFAULT_OVERPASS_ENDPOINT =
  'https://overpass-api.de/api/interpreter';
export const OVERPASS_MIRRORS = [
  'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

interface GeoJsonFeature {
  type: string;
  id: string;
  properties: {
    id: string;
    name: string;
    grp: string;
    center_lat: number;
    center_lng: number;
  };
  geometry: {
    type: string;
    coordinates: any;
  };
}

interface GeoJsonFeatureCollection {
  type: string;
  features: GeoJsonFeature[];
}

/**
 * Builds an Overpass QL query string for a zone's bounding box and amenities.
 */
export function buildOverpassQuery(bbox: {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}): string {
  const { minLat, minLng, maxLat, maxLng } = bbox;
  const bboxStr = `${minLat.toFixed(6)},${minLng.toFixed(6)},${maxLat.toFixed(6)},${maxLng.toFixed(6)}`;

  return `[out:json][timeout:35];
(
  node["amenity"~"^(bar|pub|biergarten|nightclub)$"](${bboxStr});
  way["amenity"~"^(bar|pub|biergarten|nightclub)$"](${bboxStr});
  relation["amenity"~"^(bar|pub|biergarten|nightclub)$"](${bboxStr});
);
out body center;
>;
out skel qt;`;
}

/**
 * Sleep helper for rate limiting.
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Fetches Overpass API data for a zone query with retry and fallback logic.
 */
export async function fetchOverpassData(
  query: string,
  fetchFn: typeof fetch = fetch,
  primaryUrl = DEFAULT_OVERPASS_ENDPOINT,
  baseRetryDelayMs = 1000,
): Promise<OverpassResponse> {
  const endpoints = [
    primaryUrl,
    ...OVERPASS_MIRRORS.filter((m) => m !== primaryUrl),
  ];

  let lastError: Error | null = null;

  for (const endpoint of endpoints) {
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 40000);

        const response = await fetchFn(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'User-Agent':
              'PegPipeline/1.0 (+https://github.com/WantedChip/peg; data-curation)',
          },
          body: `data=${encodeURIComponent(query)}`,
          signal: controller.signal,
        });

        clearTimeout(timeoutId);

        if (response.status === 429 || response.status === 504) {
          // Rate limited or gateway timeout: back off and retry
          if (baseRetryDelayMs > 0) {
            await sleep(attempt * baseRetryDelayMs);
          }
          continue;
        }

        if (!response.ok) {
          throw new Error(
            `Overpass API HTTP error ${response.status} from ${endpoint}`,
          );
        }

        const data = (await response.json()) as OverpassResponse;
        if (!data || !Array.isArray(data.elements)) {
          throw new Error('Malformed Overpass API response: elements missing');
        }

        return data;
      } catch (err: any) {
        lastError = err;
        // Exponential backoff before retry
        if (baseRetryDelayMs > 0) {
          await sleep(attempt * baseRetryDelayMs);
        }
      }
    }
  }

  throw new Error(
    `Failed to fetch from all Overpass API endpoints: ${lastError?.message}`,
  );
}

/**
 * Loads or initializes raw OSM cache on disk.
 */
function getCachedOsmData(
  cacheDir: string,
  zoneId: string,
  dateStr: string,
): OverpassResponse | null {
  const dateDir = path.join(cacheDir, dateStr);
  const cacheFile = path.join(dateDir, `${zoneId}.json`);

  if (fs.existsSync(cacheFile)) {
    try {
      const raw = fs.readFileSync(cacheFile, 'utf8');
      return JSON.parse(raw) as OverpassResponse;
    } catch {
      return null;
    }
  }

  // Fallback: check if any recent date directory has cached this zone
  if (fs.existsSync(cacheDir)) {
    const dateDirs = fs
      .readdirSync(cacheDir)
      .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
      .sort()
      .reverse();

    for (const d of dateDirs) {
      const file = path.join(cacheDir, d, `${zoneId}.json`);
      if (fs.existsSync(file)) {
        try {
          const raw = fs.readFileSync(file, 'utf8');
          return JSON.parse(raw) as OverpassResponse;
        } catch {
          continue;
        }
      }
    }
  }

  return null;
}

/**
 * Saves raw OSM response to disk.
 */
function saveCachedOsmData(
  cacheDir: string,
  zoneId: string,
  dateStr: string,
  data: OverpassResponse,
): void {
  const dateDir = path.join(cacheDir, dateStr);
  fs.mkdirSync(dateDir, { recursive: true });
  const cacheFile = path.join(dateDir, `${zoneId}.json`);
  fs.writeFileSync(cacheFile, JSON.stringify(data, null, 2), 'utf8');
}

/**
 * Extracts coordinate pair [lat, lng] from an Overpass element.
 */
export function extractElementCoordinates(
  element: OverpassElement,
): { lat: number; lng: number } | null {
  if (typeof element.lat === 'number' && typeof element.lon === 'number') {
    return { lat: element.lat, lng: element.lon };
  }
  if (
    element.center &&
    typeof element.center.lat === 'number' &&
    typeof element.center.lon === 'number'
  ) {
    return { lat: element.center.lat, lng: element.center.lon };
  }
  return null;
}

/**
 * Converts a valid OverpassElement into a canonical DraftVenue entity.
 */
export function convertElementToDraftVenue(
  element: OverpassElement,
  zoneId: string,
  existingId?: string,
): DraftVenue | null {
  const coords = extractElementCoordinates(element);
  if (!coords) return null;

  const tags = element.tags ?? {};
  const rawName = tags.name || tags['name:en'] || tags['name:hi'] || tags.brand;
  if (!rawName) return null;

  const name = normalizeVenueName(rawName);
  if (!name || name.length === 0) return null;

  const venueType = mapOsmAmenityToVenueType(tags.amenity, tags);
  const address = normalizeAddress(tags);
  const website = tags.website || tags['contact:website'] || tags.url || null;
  const instagram = tags['contact:instagram'] || tags.instagram || null;
  const venueTags = extractTagsFromOsm(tags);

  const id =
    existingId ||
    generateDeterministicUlid(`osm:${element.type}/${element.id}`);

  const nowIso = new Date().toISOString();

  const venue: DraftVenue = {
    id,
    zone_id: zoneId,
    type: venueType,
    name,
    lat: coords.lat,
    lng: coords.lng,
    address,
    osm_type: element.type,
    osm_id: element.id,
    website,
    instagram,
    price_band: null,
    cost_for_two_inr: null,
    tax_profile: 'unknown',
    status: 'draft',
    tags: venueTags,
    hours: [],
    happy_hours: [],
    menu: [],
    created_at: nowIso,
    updated_at: nowIso,
  };

  // Validate against canonical venueSchema
  const parseResult = venueSchema.safeParse(venue);
  if (!parseResult.success) {
    return null;
  }

  return venue;
}

/**
 * Deduplicates venues according to Roadmap §7.4:
 * 1. Dedupe by osm_id (keep first/most descriptive).
 * 2. Dedupe by normalized name + distance < 50m.
 */
export function deduplicateVenues(venues: DraftVenue[]): DraftVenue[] {
  // 1. Dedupe by osm_id
  const byOsmId = new Map<number, DraftVenue>();
  const unmapped: DraftVenue[] = [];

  for (const v of venues) {
    if (v.osm_id !== null && v.osm_id !== undefined) {
      if (!byOsmId.has(v.osm_id)) {
        byOsmId.set(v.osm_id, v);
      } else {
        // Prefer way/relation over node, or venue with address
        const existing = byOsmId.get(v.osm_id)!;
        if (!existing.address && v.address) {
          byOsmId.set(v.osm_id, v);
        }
      }
    } else {
      unmapped.push(v);
    }
  }

  const step1Venues = [...Array.from(byOsmId.values()), ...unmapped];

  // 2. Dedupe by normalized name dedupe key + distance < 50m
  const step2Venues: DraftVenue[] = [];

  for (const current of step1Venues) {
    const currentKey = createNameDedupeKey(current.name);
    let isDuplicate = false;

    for (let i = 0; i < step2Venues.length; i++) {
      const existing = step2Venues[i];
      const existingKey = createNameDedupeKey(existing.name);

      if (currentKey === existingKey || currentKey.includes(existingKey) || existingKey.includes(currentKey)) {
        const dist = haversineMeters(
          current.lat,
          current.lng,
          existing.lat,
          existing.lng,
        );
        if (dist <= 50) {
          isDuplicate = true;
          // Merge metadata if current has richer data
          if (!existing.address && current.address) {
            existing.address = current.address;
          }
          if (!existing.website && current.website) {
            existing.website = current.website;
          }
          if (!existing.instagram && current.instagram) {
            existing.instagram = current.instagram;
          }
          if (existing.tags.length === 0 && current.tags.length > 0) {
            existing.tags = current.tags;
          }
          break;
        }
      }
    }

    if (!isDuplicate) {
      step2Venues.push(current);
    }
  }

  return step2Venues;
}

/**
 * Main Stage S0 Seed Execution Function.
 */
export async function runSeedStage(
  options: SeedOptions = {},
): Promise<SeedResult> {
  const startedAt = new Date().toISOString();
  const runId = generateUlid();

  let targetZoneIds = options.targetZones ?? DEFAULT_TARGET_ZONES;
  if (targetZoneIds.length === 1 && targetZoneIds[0] === 'all') {
    targetZoneIds = ALL_16_ZONES;
  }
  const zonesGeoJsonPath =
    options.zonesGeoJsonPath ??
    path.resolve(process.cwd(), 'src/app/map/zones.geojson');
  const rawCacheDir =
    options.rawCacheDir ?? path.resolve(process.cwd(), 'dataset/raw/osm');
  const workOutputDir =
    options.workOutputDir ?? path.resolve(process.cwd(), 'dataset/work');
  const forceRefresh = options.forceRefresh ?? false;
  const rateLimitMs = options.rateLimitMs ?? 1000;
  const overpassUrl = options.overpassUrl ?? DEFAULT_OVERPASS_ENDPOINT;
  const fetchFn = options.fetcher ?? fetch;

  // Ensure directories exist
  fs.mkdirSync(rawCacheDir, { recursive: true });
  fs.mkdirSync(workOutputDir, { recursive: true });

  // Load existing work file if available to preserve generated ULIDs
  const outputFilePath = path.join(workOutputDir, 's0_seed.json');
  const existingUlidByOsmId = new Map<number, string>();
  if (fs.existsSync(outputFilePath)) {
    try {
      const existingData = JSON.parse(
        fs.readFileSync(outputFilePath, 'utf8'),
      ) as DraftVenue[];
      for (const item of existingData) {
        if (item.osm_id) {
          existingUlidByOsmId.set(item.osm_id, item.id);
        }
      }
    } catch {
      // Ignore if unparseable
    }
  }

  // Fallback: preserve ULIDs from fixtures if available
  const fixturesPath = path.resolve(process.cwd(), 'fixtures/venues.json');
  if (fs.existsSync(fixturesPath)) {
    try {
      const fixturesData = JSON.parse(
        fs.readFileSync(fixturesPath, 'utf8'),
      ) as DraftVenue[];
      for (const item of fixturesData) {
        if (item.osm_id && item.id && !existingUlidByOsmId.has(item.osm_id)) {
          existingUlidByOsmId.set(item.osm_id, item.id);
        }
      }
    } catch {
      // Ignore if unparseable
    }
  }

  // Load zones GeoJSON
  if (!fs.existsSync(zonesGeoJsonPath)) {
    throw new Error(`Zones GeoJSON file not found at ${zonesGeoJsonPath}`);
  }
  const geoJsonRaw = fs.readFileSync(zonesGeoJsonPath, 'utf8');
  const featureCollection = JSON.parse(geoJsonRaw) as GeoJsonFeatureCollection;

  const targetFeatures = featureCollection.features.filter((f) =>
    targetZoneIds.includes(f.id),
  );

  if (targetFeatures.length === 0) {
    throw new Error(
      `None of the target zones [${targetZoneIds.join(', ')}] were found in ${zonesGeoJsonPath}`,
    );
  }

  const currentDateStr = startedAt.slice(0, 10);
  const discoveredVenues: DraftVenue[] = [];
  const zoneCounts: Record<string, number> = {};

  let totalElementsFetched = 0;
  let totalElementsInZone = 0;

  for (let zIdx = 0; zIdx < targetFeatures.length; zIdx++) {
    const feature = targetFeatures[zIdx];
    const zoneId = feature.id;
    zoneCounts[zoneId] = 0;

    // Throttle between requests
    if (zIdx > 0 && rateLimitMs > 0) {
      await sleep(rateLimitMs);
    }

    // 1. Check local raw cache first
    let overpassData: OverpassResponse | null = null;
    if (!forceRefresh) {
      overpassData = getCachedOsmData(rawCacheDir, zoneId, currentDateStr);
    }

    // 2. Fetch over network if not cached
    if (!overpassData) {
      const outerRing = feature.geometry.coordinates[0] as [number, number][];
      const bbox = calculatePolygonBBox(outerRing);
      const query = buildOverpassQuery(bbox);

      overpassData = await fetchOverpassData(query, fetchFn, overpassUrl);
      saveCachedOsmData(rawCacheDir, zoneId, currentDateStr, overpassData);
    }

    totalElementsFetched += overpassData.elements.length;

    // 3. Filter elements strictly inside zone polygon & convert
    for (const elem of overpassData.elements) {
      const coords = extractElementCoordinates(elem);
      if (!coords) continue;

      if (!isPointInGeometry(coords.lat, coords.lng, feature.geometry)) {
        continue;
      }

      totalElementsInZone++;
      const existingId = elem.id ? existingUlidByOsmId.get(elem.id) : undefined;
      const draft = convertElementToDraftVenue(elem, zoneId, existingId);
      if (draft) {
        discoveredVenues.push(draft);
      }
    }
  }

  const venuesNormalized = discoveredVenues.length;

  // 4. Deduplicate across entire set
  const dedupedVenues = deduplicateVenues(discoveredVenues);
  const duplicatesRemoved = venuesNormalized - dedupedVenues.length;

  // Update per-zone counts
  for (const v of dedupedVenues) {
    zoneCounts[v.zone_id] = (zoneCounts[v.zone_id] || 0) + 1;
  }

  // 5. Save output to dataset/work/s0_seed.json
  fs.writeFileSync(
    outputFilePath,
    JSON.stringify(dedupedVenues, null, 2),
    'utf8',
  );

  const completedAt = new Date().toISOString();

  const stats: SeedStats = {
    runId,
    startedAt,
    completedAt,
    zonesProcessed: targetFeatures.length,
    elementsFetched: totalElementsFetched,
    elementsInZone: totalElementsInZone,
    venuesNormalized,
    duplicatesRemoved,
    venuesSaved: dedupedVenues.length,
    zoneCounts,
  };

  return {
    success: true,
    venues: dedupedVenues,
    stats,
    outputFilePath,
  };
}

// ---------------------------------------------------------------------------
// Standalone CLI Execution Entry Point
// ---------------------------------------------------------------------------
if (process.argv[1] && process.argv[1].endsWith('seed.ts')) {
  const args = process.argv.slice(2);
  const forceRefresh = args.includes('--refresh');
  const zonesArg = args.find((a) => a.startsWith('--zones='));
  let targetZones = DEFAULT_TARGET_ZONES;
  if (zonesArg) {
    const rawVal = zonesArg.replace('--zones=', '').trim();
    targetZones = rawVal === 'all' ? ALL_16_ZONES : rawVal.split(',');
  }

  runSeedStage({
    forceRefresh,
    targetZones,
  })
    .then((result) => {
      console.log('Stage S0 Seed Execution Successful!');
      console.log(`- Run ID: ${result.stats.runId}`);
      console.log(`- Zones Processed: ${result.stats.zonesProcessed}`);
      console.log(`- Elements Fetched: ${result.stats.elementsFetched}`);
      console.log(`- Elements Inside Zone: ${result.stats.elementsInZone}`);
      console.log(`- Venues Saved: ${result.stats.venuesSaved}`);
      console.log(`- Output File: ${result.outputFilePath}`);
      console.log('- Zone Breakdown:', result.stats.zoneCounts);
    })
    .catch((err) => {
      console.error('Stage S0 Seed Execution Failed:', err);
      process.exit(1);
    });
}
