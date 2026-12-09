import { describe, it, expect } from 'vitest';
import type { FeatureCollection, Polygon } from 'geojson';
import zonesData from './zones.geojson';
import citiesData from './cities.geojson';
import fixtureVenuesData from '../../../fixtures/venues.json';
import { MOCK_VENUES } from '../../../fixtures';
import {
  WORLD_EXTERIOR_RING,
  isClockwise,
  enforceWinding,
  computeInvertedMask,
  computeCityFogMask,
  computeExpansionVeilMask,
  findCityAtPoint,
  isPointInRing,
  findZoneAtPoint,
  isPointInLiveCoverage,
  COMING_SOON_LOCATIONS,
  createComingSoonGeoJson,
} from './mask';

const zones = zonesData as FeatureCollection<Polygon>;
const cities = citiesData as FeatureCollection<Polygon>;

describe('mask.ts winding order and geometric utilities', () => {
  it('correctly detects clockwise and counterclockwise rings', () => {
    // Clockwise ring in standard [x, y] screen coordinates
    const cwRing: [number, number][] = [
      [0, 0],
      [0, 10],
      [10, 10],
      [10, 0],
      [0, 0],
    ];
    // Counter-clockwise ring
    const ccwRing: [number, number][] = [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
      [0, 0],
    ];

    expect(isClockwise(cwRing)).toBe(true);
    expect(isClockwise(ccwRing)).toBe(false);
  });

  it('enforces specified winding order on rings', () => {
    const ring: [number, number][] = [
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
      [0, 0],
    ];

    const cw = enforceWinding(ring, true);
    expect(isClockwise(cw)).toBe(true);

    const ccw = enforceWinding(cw, false);
    expect(isClockwise(ccw)).toBe(false);
  });

  it('validates WORLD_EXTERIOR_RING spans global bounds and is counter-clockwise', () => {
    expect(WORLD_EXTERIOR_RING).toHaveLength(5);
    expect(WORLD_EXTERIOR_RING[0]).toEqual([-180, -90]);
    expect(WORLD_EXTERIOR_RING[2]).toEqual([180, 90]);
    expect(WORLD_EXTERIOR_RING[0]).toEqual(WORLD_EXTERIOR_RING[4]);
    expect(isClockwise(WORLD_EXTERIOR_RING)).toBe(false);
  });
});

describe('computeInvertedMask utility', () => {
  it('computes inverted world mask containing all 16 MMR zone polygons as cut-out holes', () => {
    const maskFeature = computeInvertedMask(zones);

    expect(maskFeature.type).toBe('Feature');
    expect(maskFeature.geometry.type).toBe('Polygon');
    expect(maskFeature.properties?.holeCount).toBe(16);

    // 1 exterior world ring + 16 interior zone holes = 17 rings
    const rings = maskFeature.geometry.coordinates;
    expect(rings).toHaveLength(17);

    // First ring is the world exterior
    expect(rings[0]).toEqual(WORLD_EXTERIOR_RING);
    expect(isClockwise(rings[0])).toBe(false);

    // Remaining 16 rings are the holes, each verified clockwise per RFC 7946
    for (let i = 1; i <= 16; i++) {
      expect(isClockwise(rings[i])).toBe(true);
      // Ring must be closed
      expect(rings[i][0]).toEqual(rings[i][rings[i].length - 1]);
    }
  });
});

describe('isPointInRing and spatial zone matching', () => {
  const squareRing: [number, number][] = [
    [10, 10],
    [20, 10],
    [20, 20],
    [10, 20],
    [10, 10],
  ];

  it('returns true for points inside the linear ring', () => {
    expect(isPointInRing([15, 15], squareRing)).toBe(true);
  });

  it('returns false for points outside the linear ring', () => {
    expect(isPointInRing([5, 5], squareRing)).toBe(false);
    expect(isPointInRing([25, 15], squareRing)).toBe(false);
  });

  it('correctly matches points inside live Mumbai coverage zones', () => {
    // Bandra center point
    const bandraMatch = findZoneAtPoint([72.836, 19.055], zones);
    expect(bandraMatch.isInside).toBe(true);
    expect(bandraMatch.zoneId).toBe('bandra');
    expect(bandraMatch.zoneName).toBe('Bandra');

    // Colaba center point
    const colabaMatch = findZoneAtPoint([72.828, 18.918], zones);
    expect(colabaMatch.isInside).toBe(true);
    expect(colabaMatch.zoneId).toBe('colaba');

    // Thane center point
    const thaneMatch = findZoneAtPoint([72.976, 19.202], zones);
    expect(thaneMatch.isInside).toBe(true);
    expect(thaneMatch.zoneId).toBe('thane');

    // Powai center point
    const powaiMatch = findZoneAtPoint([72.908, 19.123], zones);
    expect(powaiMatch.isInside).toBe(true);
    expect(powaiMatch.zoneId).toBe('powai');
  });

  it('matches every zone center and every mock venue coordinate to its exact zone', () => {
    for (const feature of zones.features) {
      const props = feature.properties as { id: string; center: [number, number] };
      const match = findZoneAtPoint(props.center, zones);
      expect(match.isInside, `Zone center for ${props.id} should be inside`).toBe(true);
      expect(match.zoneId).toBe(props.id);
    }

    for (const venue of MOCK_VENUES) {
      const match = findZoneAtPoint([venue.lng, venue.lat], zones);
      expect(match.isInside, `Venue ${venue.id} should lie inside ${venue.zone_id}`).toBe(true);
      expect(match.zoneId).toBe(venue.zone_id);
    }
  });

  it('returns false and empty match for points outside coverage (on grey mask)', () => {
    // Pune coordinates
    const puneMatch = findZoneAtPoint([73.8567, 18.5204], zones);
    expect(puneMatch.isInside).toBe(false);
    expect(isPointInLiveCoverage([73.8567, 18.5204], zones)).toBe(false);

    // Arabian sea off the coast of Mumbai
    const seaMatch = findZoneAtPoint([72.7, 19.0], zones);
    expect(seaMatch.isInside).toBe(false);
    expect(isPointInLiveCoverage([72.7, 19.0], zones)).toBe(false);

    // Navi Mumbai / Panvel (outside 16 zones)
    const panvelMatch = findZoneAtPoint([73.1, 18.98], zones);
    expect(panvelMatch.isInside).toBe(false);
    expect(isPointInLiveCoverage([73.1, 18.98], zones)).toBe(false);
  });
});

describe('Coming soon locations metadata', () => {
  it('defines the 3 planned locations: Rest of Mumbai, Pune, and Bengaluru', () => {
    expect(COMING_SOON_LOCATIONS).toHaveLength(3);
    const names = COMING_SOON_LOCATIONS.map((l) => l.name);
    expect(names).toContain('Rest of Mumbai');
    expect(names).toContain('Pune');
    expect(names).toContain('Bengaluru');
  });

  it('generates a valid Point FeatureCollection for coming soon markers', () => {
    const geojson = createComingSoonGeoJson();
    expect(geojson.type).toBe('FeatureCollection');
    expect(geojson.features).toHaveLength(3);

    for (const f of geojson.features) {
      expect(f.geometry.type).toBe('Point');
      expect(f.properties?.isComingSoon).toBe(true);
      expect(String(f.properties?.label)).toMatch(/soon/i);
    }
  });
});

describe('2-Tier Fog-of-War & zero-orphan zone integrity', () => {
  it('builds Tier-1 city fog mask with valid RFC 7946 winding rings for Mumbai MMR, Pune & Bengaluru', () => {
    const cityFog = computeCityFogMask(cities);
    expect(cityFog.geometry.type).toBe('Polygon');
    expect(cityFog.geometry.coordinates).toHaveLength(4); // 1 world exterior + 3 city cutouts
    expect(isClockwise(cityFog.geometry.coordinates[0])).toBe(false);
    for (let i = 1; i <= 3; i++) {
      expect(isClockwise(cityFog.geometry.coordinates[i])).toBe(true);
    }
  });

  it('builds Tier-2 expansion veil MultiPolygon with 16 live MMR zones punched out as clockwise holes', () => {
    const veil = computeExpansionVeilMask(cities, zones);
    expect(veil.geometry.type).toBe('MultiPolygon');
    expect(veil.geometry.coordinates).toHaveLength(3);

    // Mumbai MMR polygon has CCW exterior + 16 clockwise zone holes
    const mumbaiPoly = veil.geometry.coordinates[0];
    expect(mumbaiPoly).toHaveLength(17);
    expect(isClockwise(mumbaiPoly[0])).toBe(false);
    for (let i = 1; i <= 16; i++) {
      expect(isClockwise(mumbaiPoly[i])).toBe(true);
    }
  });

  it('places 100% of fixtures/venues.json inside their declared zone polygon and inside mumbai-mmr', () => {
    const fixtureVenues = fixtureVenuesData as Array<{
      id: string;
      zone_id: string;
      lat: number;
      lng: number;
    }>;
    expect(fixtureVenues.length).toBeGreaterThan(0);

    for (const venue of fixtureVenues) {
      const zoneMatch = findZoneAtPoint([venue.lng, venue.lat], zones);
      expect(zoneMatch.isInside, `Venue ${venue.id} should lie inside ${venue.zone_id}`).toBe(true);
      expect(zoneMatch.zoneId).toBe(venue.zone_id);

      const cityMatch = findCityAtPoint([venue.lng, venue.lat], cities);
      expect(cityMatch.isInside).toBe(true);
      expect(cityMatch.cityId).toBe('mumbai-mmr');
    }
  });
});
