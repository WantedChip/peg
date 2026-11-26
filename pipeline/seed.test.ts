/**
 * pipeline/seed.test.ts
 *
 * Comprehensive unit and integration test suite for Stage S0 Overpass OSM Runner.
 * Fully isolated with mocked network responses; runs 100% offline.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

import {
  buildOverpassQuery,
  fetchOverpassData,
  extractElementCoordinates,
  convertElementToDraftVenue,
  deduplicateVenues,
  runSeedStage,
  DEFAULT_OVERPASS_ENDPOINT,
} from './seed';
import { generateUlid, generateDeterministicUlid, isValidUlid } from './utils/ulid';
import {
  isPointInPolygon,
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
import { venueSchema } from '../src/core/schemas';
import type { OverpassResponse, OverpassElement, DraftVenue } from './types';

describe('Stage S0 Pipeline — Unit & Integration Test Suite', () => {
  let tempDir: string;
  let rawCacheDir: string;
  let workOutputDir: string;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'peg-pipeline-test-'));
    rawCacheDir = path.join(tempDir, 'dataset', 'raw', 'osm');
    workOutputDir = path.join(tempDir, 'dataset', 'work');
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup error
    }
    vi.restoreAllMocks();
  });

  // -------------------------------------------------------------------------
  // 1. ULID Generator Utilities
  // -------------------------------------------------------------------------
  describe('ULID Generator (pipeline/utils/ulid.ts)', () => {
    it('generates a valid 26-character Crockford Base32 ULID', () => {
      const id = generateUlid();
      expect(typeof id).toBe('string');
      expect(id.length).toBe(26);
      expect(isValidUlid(id)).toBe(true);
      // Must not contain excluded Crockford characters: I, L, O, U
      expect(id).not.toMatch(/[ILOUilou]/);
    });

    it('generates monotonically increasing IDs when given increasing timestamps', () => {
      const id1 = generateUlid({ timestamp: 1700000000000 });
      const id2 = generateUlid({ timestamp: 1700000001000 });
      expect(id1 < id2).toBe(true);
    });

    it('generates deterministic ULIDs given a seed string', () => {
      const idA = generateDeterministicUlid('osm:node/123456');
      const idB = generateDeterministicUlid('osm:node/123456');
      const idC = generateDeterministicUlid('osm:node/999999');

      expect(idA).toBe(idB);
      expect(idA).not.toBe(idC);
      expect(isValidUlid(idA)).toBe(true);
      expect(isValidUlid(idC)).toBe(true);
    });

    it('correctly validates well-formed and malformed ULIDs', () => {
      expect(isValidUlid('01ARZ3NDEKTSV4RRFFQ69G5FAV')).toBe(true);
      expect(isValidUlid('not-a-ulid')).toBe(false);
      expect(isValidUlid('')).toBe(false);
      expect(isValidUlid('01ARZ3NDEKTSV4RRFFQ69G5FAI')).toBe(false); // contains 'I'
      expect(isValidUlid('01ARZ3NDEKTSV4RRFFQ69G5FA')).toBe(false); // 25 chars
    });
  });

  // -------------------------------------------------------------------------
  // 2. Spatial Calculations & Geometry
  // -------------------------------------------------------------------------
  describe('Spatial Calculations (pipeline/utils/geo.ts)', () => {
    const polygon: [number, number][] = [
      [72.82, 19.04],
      [72.85, 19.04],
      [72.85, 19.07],
      [72.82, 19.07],
      [72.82, 19.04],
    ];

    it('isPointInPolygon accurately detects points inside and outside', () => {
      // Point inside polygon center
      expect(isPointInPolygon([72.835, 19.055], polygon)).toBe(true);
      // Point far outside
      expect(isPointInPolygon([72.80, 19.00], polygon)).toBe(false);
      expect(isPointInPolygon([72.90, 19.10], polygon)).toBe(false);
    });

    it('isPointInGeometry validates against GeoJSON Polygon', () => {
      const geometry = {
        type: 'Polygon',
        coordinates: [polygon],
      };

      expect(isPointInGeometry(19.055, 72.835, geometry)).toBe(true);
      expect(isPointInGeometry(19.00, 72.80, geometry)).toBe(false);
    });

    it('calculates bounding box correctly', () => {
      const bbox = calculatePolygonBBox(polygon);
      expect(bbox.minLat).toBe(19.04);
      expect(bbox.maxLat).toBe(19.07);
      expect(bbox.minLng).toBe(72.82);
      expect(bbox.maxLng).toBe(72.85);
    });

    it('computes accurate Haversine distance in meters', () => {
      // Two points in Bandra ~ 100 meters apart
      const dist = haversineMeters(19.055, 72.836, 19.0559, 72.836);
      expect(dist).toBeGreaterThan(90);
      expect(dist).toBeLessThan(115);

      // Identical coordinates should yield 0 meters
      expect(haversineMeters(19.055, 72.836, 19.055, 72.836)).toBe(0);
    });
  });

  // -------------------------------------------------------------------------
  // 3. Normalizer & Extraction Utilities
  // -------------------------------------------------------------------------
  describe('Normalizer Utilities (pipeline/utils/normalizer.ts)', () => {
    it('normalizes venue name removing erratic quotes, whitespace and corporate noise', () => {
      expect(normalizeVenueName('  "The Daily All Day"  ')).toBe('The Daily All Day');
      expect(normalizeVenueName("Toit Brewpub Pvt. Ltd.")).toBe('Toit Brewpub');
      expect(normalizeVenueName('Doolally   Taproom   LLP')).toBe('Doolally Taproom');
      expect(normalizeVenueName('Monkey Bar Private Limited')).toBe('Monkey Bar');
      expect(normalizeVenueName('')).toBe('');
    });

    it('creates robust deduplication keys', () => {
      expect(createNameDedupeKey('The Daily All Day')).toBe('thedailyallday');
      expect(createNameDedupeKey('Toit & Friends')).toBe('toitandfriends');
      expect(createNameDedupeKey('Social, Bandra!')).toBe('socialbandra');
    });

    it('assembles normalized addresses from OSM tags', () => {
      const tagsWithFull = { 'addr:full': 'Plot 101, Hill Road, Bandra West, Mumbai 400050' };
      expect(normalizeAddress(tagsWithFull)).toBe(
        'Plot 101, Hill Road, Bandra West, Mumbai 400050',
      );

      const tagsComponents = {
        'addr:housenumber': '24',
        'addr:street': 'Waterfield Road',
        'addr:suburb': 'Bandra West',
        'addr:city': 'Mumbai',
        'addr:postcode': '400050',
      };
      expect(normalizeAddress(tagsComponents)).toBe(
        '24 Waterfield Road, Bandra West, Mumbai, 400050',
      );

      expect(normalizeAddress({})).toBe(null);
    });

    it('maps OSM tags to canonical VenueType', () => {
      expect(mapOsmAmenityToVenueType('pub')).toBe('pub');
      expect(mapOsmAmenityToVenueType('bar')).toBe('bar');
      expect(mapOsmAmenityToVenueType('nightclub')).toBe('club');
      expect(mapOsmAmenityToVenueType('biergarten')).toBe('pub');
      expect(mapOsmAmenityToVenueType('lounge')).toBe('lounge');
      // Microbrewery tag takes precedence
      expect(
        mapOsmAmenityToVenueType('pub', { microbrewery: 'yes' }),
      ).toBe('brewery');
      expect(
        mapOsmAmenityToVenueType('bar', { craft: 'brewery' }),
      ).toBe('brewery');
    });

    it('extracts discovery tags from OSM tags', () => {
      const tags = {
        outdoor_seating: 'yes',
        rooftop: 'yes',
        microbrewery: 'yes',
        wheelchair: 'yes',
        live_music: 'yes',
        dj: 'yes',
        air_conditioning: 'yes',
      };
      const extracted = extractTagsFromOsm(tags);
      const tagIds = extracted.map((t) => t.id);

      expect(tagIds).toContain('outdoor_seating');
      expect(tagIds).toContain('rooftop');
      expect(tagIds).toContain('craft_beer');
      expect(tagIds).toContain('wheelchair_accessible');
      expect(tagIds).toContain('live_music');
      expect(tagIds).toContain('dj');
      expect(tagIds).toContain('ac');
    });
  });

  // -------------------------------------------------------------------------
  // 4. Overpass Query Building & Network Handling
  // -------------------------------------------------------------------------
  describe('Overpass Query & Fetch Logic', () => {
    it('builds a valid Overpass QL query string with bounding box', () => {
      const query = buildOverpassQuery({
        minLat: 19.043,
        minLng: 72.822,
        maxLat: 19.069,
        maxLng: 72.852,
      });

      expect(query).toContain('[out:json]');
      expect(query).toContain('node["amenity"~"^(bar|pub|biergarten|nightclub)$"]');
      expect(query).toContain('way["amenity"~"^(bar|pub|biergarten|nightclub)$"]');
      expect(query).toContain('19.043000,72.822000,19.069000,72.852000');
    });

    it('fetchOverpassData succeeds on clean 200 response', async () => {
      const mockResponse: OverpassResponse = {
        version: 0.6,
        elements: [
          {
            type: 'node',
            id: 101,
            lat: 19.055,
            lon: 72.836,
            tags: { name: 'Toit Bandra', amenity: 'pub' },
          },
        ],
      };

      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => mockResponse,
      });

      const data = await fetchOverpassData(
        'mock_query',
        mockFetch as any,
        DEFAULT_OVERPASS_ENDPOINT,
        0,
      );
      expect(data.elements.length).toBe(1);
      expect(data.elements[0].id).toBe(101);
      expect(mockFetch).toHaveBeenCalledTimes(1);
    });

    it('fetchOverpassData retries on 429 and succeeds on subsequent try', async () => {
      const mockResponse: OverpassResponse = {
        version: 0.6,
        elements: [],
      };

      let callCount = 0;
      const mockFetch = vi.fn().mockImplementation(() => {
        callCount++;
        if (callCount === 1) {
          return Promise.resolve({ ok: false, status: 429 });
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => mockResponse,
        });
      });

      const data = await fetchOverpassData(
        'mock_query',
        mockFetch as any,
        DEFAULT_OVERPASS_ENDPOINT,
        0,
      );
      expect(data.elements).toEqual([]);
      expect(callCount).toBe(2);
    });
  });

  // -------------------------------------------------------------------------
  // 5. Element Conversion & Deduplication
  // -------------------------------------------------------------------------
  describe('Element Conversion & Deduplication', () => {
    it('extracts coordinates from node and way centers', () => {
      const nodeElem: OverpassElement = {
        type: 'node',
        id: 1,
        lat: 19.05,
        lon: 72.83,
      };
      expect(extractElementCoordinates(nodeElem)).toEqual({ lat: 19.05, lng: 72.83 });

      const wayElem: OverpassElement = {
        type: 'way',
        id: 2,
        center: { lat: 18.99, lon: 72.82 },
      };
      expect(extractElementCoordinates(wayElem)).toEqual({ lat: 18.99, lng: 72.82 });

      const invalidElem: OverpassElement = {
        type: 'way',
        id: 3,
      };
      expect(extractElementCoordinates(invalidElem)).toBe(null);
    });

    it('converts an Overpass element into a valid DraftVenue conforming to venueSchema', () => {
      const element: OverpassElement = {
        type: 'node',
        id: 123456,
        lat: 19.055,
        lon: 72.836,
        tags: {
          name: 'The Daily All Day',
          amenity: 'bar',
          'addr:street': 'SV Road',
          'addr:suburb': 'Bandra West',
          website: 'https://thedaily.example.com',
          'contact:instagram': 'thedaily_mumbai',
          outdoor_seating: 'yes',
        },
      };

      const venue = convertElementToDraftVenue(element, 'bandra');
      expect(venue).not.toBe(null);

      // Verify schema compliance
      const validated = venueSchema.parse(venue);
      expect(validated.id).toBe(venue!.id);
      expect(validated.zone_id).toBe('bandra');
      expect(validated.name).toBe('The Daily All Day');
      expect(validated.type).toBe('bar');
      expect(validated.status).toBe('draft');
      expect(validated.tax_profile).toBe('unknown');
      expect(validated.cost_for_two_inr).toBe(null);
      expect(validated.price_band).toBe(null);
      expect(validated.osm_id).toBe(123456);
      expect(validated.osm_type).toBe('node');
      expect(validated.website).toBe('https://thedaily.example.com');
      expect(validated.instagram).toBe('thedaily_mumbai');
      expect(validated.tags).toHaveLength(1);
      expect(validated.tags[0].id).toBe('outdoor_seating');
      expect(validated.hours).toEqual([]);
      expect(validated.happy_hours).toEqual([]);
      expect(validated.menu).toEqual([]);
    });

    it('rejects elements with missing name or coordinates', () => {
      const noName: OverpassElement = {
        type: 'node',
        id: 11,
        lat: 19.055,
        lon: 72.836,
        tags: { amenity: 'pub' },
      };
      expect(convertElementToDraftVenue(noName, 'bandra')).toBe(null);

      const noCoords: OverpassElement = {
        type: 'node',
        id: 12,
        tags: { name: 'Nameless Bar', amenity: 'bar' },
      };
      expect(convertElementToDraftVenue(noCoords, 'bandra')).toBe(null);
    });

    it('deduplicates venues by osm_id and by normalized name + distance < 50m', () => {
      const v1 = convertElementToDraftVenue(
        {
          type: 'node',
          id: 501,
          lat: 19.05500,
          lon: 72.83600,
          tags: { name: 'Toit Brewery', amenity: 'pub', microbrewery: 'yes' },
        },
        'bandra',
      )!;

      // Duplicate osm_id with enriched address
      const v1DupOsm = convertElementToDraftVenue(
        {
          type: 'way',
          id: 501,
          center: { lat: 19.05502, lon: 72.83601 },
          tags: {
            name: 'Toit Brewery',
            amenity: 'pub',
            'addr:street': 'Linking Road',
          },
        },
        'bandra',
      )!;

      // Duplicate physical location (< 30m away) with same name
      const v1Close = convertElementToDraftVenue(
        {
          type: 'node',
          id: 502,
          lat: 19.05510,
          lon: 72.83610,
          tags: { name: 'Toit Brewery Pvt Ltd', amenity: 'pub' },
        },
        'bandra',
      )!;

      // Distinct venue 200m away
      const v2Distinct = convertElementToDraftVenue(
        {
          type: 'node',
          id: 503,
          lat: 19.05700,
          lon: 72.83800,
          tags: { name: 'Doolally Taproom', amenity: 'pub' },
        },
        'bandra',
      )!;

      const deduped = deduplicateVenues([v1, v1DupOsm, v1Close, v2Distinct]);
      expect(deduped).toHaveLength(2);
      expect(deduped.map((v) => v.name)).toEqual(['Toit Brewery', 'Doolally Taproom']);
      // Enriched address should have been preserved
      const toit = deduped.find((v) => v.name === 'Toit Brewery')!;
      expect(toit.address).toBe('Linking Road');
    });
  });

  // -------------------------------------------------------------------------
  // 6. Stage S0 End-to-End Orchestration (runSeedStage)
  // -------------------------------------------------------------------------
  describe('Full Stage S0 Execution (runSeedStage)', () => {
    it('executes Stage S0 successfully, caches raw responses, and saves valid s0_seed.json', async () => {
      // Mock Overpass responses for Bandra and Lower Parel
      const mockBandraData: OverpassResponse = {
        version: 0.6,
        elements: [
          {
            type: 'node',
            id: 9001,
            lat: 19.055, // Inside Bandra zone
            lon: 72.836,
            tags: {
              name: 'Mock Bandra Brewpub',
              amenity: 'pub',
              microbrewery: 'yes',
              'addr:street': 'Hill Road',
              'addr:suburb': 'Bandra West',
              website: 'https://mockbandra.example.com',
            },
          },
          {
            type: 'node',
            id: 9002,
            lat: 19.000, // OUTSIDE Bandra polygon (should be excluded)
            lon: 72.800,
            tags: {
              name: 'Far Away Pub',
              amenity: 'pub',
            },
          },
        ],
      };

      const mockLowerParelData: OverpassResponse = {
        version: 0.6,
        elements: [
          {
            type: 'way',
            id: 9003,
            center: { lat: 18.995, lon: 72.83 }, // Inside Lower Parel zone
            tags: {
              name: 'Mock Lower Parel Taproom',
              amenity: 'bar',
              'addr:street': 'Senapati Bapat Marg',
              'addr:suburb': 'Lower Parel',
              outdoor_seating: 'yes',
            },
          },
        ],
      };

      let fetchCallCount = 0;
      const mockFetch = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
        fetchCallCount++;
        const body = (init?.body as string) || '';
        // Bandra bbox minLat is ~19.04 vs Lower Parel ~18.98
        if (body.includes('19.04')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => mockBandraData,
          });
        }
        // Lower Parel
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => mockLowerParelData,
        });
      });

      const result = await runSeedStage({
        targetZones: ['bandra', 'lower-parel'],
        rawCacheDir,
        workOutputDir,
        fetcher: mockFetch as any,
        rateLimitMs: 0,
      });

      expect(result.success).toBe(true);
      expect(result.venues).toHaveLength(2);
      expect(result.stats.zonesProcessed).toBe(2);
      expect(result.stats.elementsFetched).toBe(3);
      expect(result.stats.elementsInZone).toBe(2);
      expect(result.stats.venuesSaved).toBe(2);
      expect(result.stats.zoneCounts['bandra']).toBe(1);
      expect(result.stats.zoneCounts['lower-parel']).toBe(1);

      // Verify output file existence and contents
      const outputFile = path.join(workOutputDir, 's0_seed.json');
      expect(fs.existsSync(outputFile)).toBe(true);
      const savedVenues = JSON.parse(fs.readFileSync(outputFile, 'utf8')) as DraftVenue[];
      expect(savedVenues).toHaveLength(2);

      // Strict schema validation of all saved venues
      for (const v of savedVenues) {
        expect(() => venueSchema.parse(v)).not.toThrow();
        expect(v.status).toBe('draft');
        expect(v.tax_profile).toBe('unknown');
        expect(v.cost_for_two_inr).toBe(null);
        expect(isValidUlid(v.id)).toBe(true);
      }

      // Verify raw cache files were created under dataset/raw/osm/<date>/
      const currentDate = new Date().toISOString().slice(0, 10);
      const bandraCache = path.join(rawCacheDir, currentDate, 'bandra.json');
      const lowerParelCache = path.join(rawCacheDir, currentDate, 'lower-parel.json');
      expect(fs.existsSync(bandraCache)).toBe(true);
      expect(fs.existsSync(lowerParelCache)).toBe(true);

      // ---------------------------------------------------------------------
      // Second Run: Test Raw Cache Hit (Zero network fetches)
      // ---------------------------------------------------------------------
      const initialFetchCount = fetchCallCount;
      const secondResult = await runSeedStage({
        targetZones: ['bandra', 'lower-parel'],
        rawCacheDir,
        workOutputDir,
        fetcher: mockFetch as any,
        forceRefresh: false,
        rateLimitMs: 0,
      });

      // No additional network calls should have occurred
      expect(fetchCallCount).toBe(initialFetchCount);
      expect(secondResult.venues).toHaveLength(2);
      // Venue IDs should remain stable across re-runs
      expect(secondResult.venues[0].id).toBe(result.venues[0].id);
      expect(secondResult.venues[1].id).toBe(result.venues[1].id);
    });

    it('throws descriptive error if target zone is missing from GeoJSON', async () => {
      await expect(
        runSeedStage({
          targetZones: ['non-existent-zone-xyz'],
          rawCacheDir,
          workOutputDir,
          rateLimitMs: 0,
        }),
      ).rejects.toThrow(/None of the target zones/);
    });
  });
});
