import { describe, it, expect } from 'vitest';
import type { FeatureCollection, Polygon } from 'geojson';
import rawAnchors from './zoneAnchors.json';
import rawZones from './zones.geojson';
import { findZoneAtPoint } from './mask';
import {
  generateZoneBoundaries,
  mergeDynamicAreaAnchors,
  validateZoneTopology,
  type ZoneAnchorDataset,
} from './zoneBoundaries';

const anchors = rawAnchors as unknown as ZoneAnchorDataset;
const committedZones = rawZones as FeatureCollection<Polygon>;

describe('zoneBoundaries automatic non-rectangular Voronoi generator', () => {
  const generated = generateZoneBoundaries(anchors, {
    minVertices: 36,
    maxVertices: 92,
    maxSegmentLengthDeg: 0.0045,
  });
  const topology = validateZoneTopology(generated);

  it('produces 16 valid, closed, non-overlapping, non-rectangular zone polygons', () => {
    expect(generated.features).toHaveLength(16);
    expect(topology.valid).toBe(true);
    expect(topology.errors).toEqual([]);
    expect(topology.crossingPairs).toEqual([]);

    for (const [id, count] of Object.entries(topology.zoneVertexCounts)) {
      expect(count, `${id} vertex count`).toBeGreaterThanOrEqual(30);
      expect(count, `${id} vertex count`).toBeLessThanOrEqual(100);
      expect(topology.axisAlignedCounts[id], `${id} should not be boxy/rectangular`).toBeLessThanOrEqual(3);
    }
  });

  it('stitches neighboring zones edge-to-edge with zero gaps using shared seam vertices', () => {
    const seamMap = new Map<string, number>();
    for (const { pair, sharedVertices } of topology.touchingSeams) {
      const key = [...pair].sort().join('<->');
      seamMap.set(key, sharedVertices);
    }

    const expectedTouchingPairs = [
      ['lower-parel', 'worli'],
      ['bandra', 'bkc'],
      ['bkc', 'kurla'],
      ['kurla', 'vidyavihar'],
      ['kurla', 'sakinaka'],
      ['ghatkopar', 'vidyavihar'],
      ['ghatkopar', 'sakinaka'],
      ['ghatkopar', 'powai'],
      ['powai', 'sakinaka'],
      ['andheri', 'sakinaka'],
      ['andheri', 'powai'],
      ['bhandup', 'powai'],
      ['bhandup', 'mulund'],
      ['mulund', 'thane'],
      ['andheri', 'dn-nagar'],
      ['dn-nagar', 'versova'],
    ];

    for (const pair of expectedTouchingPairs) {
      const key = [...pair].sort().join('<->');
      expect(seamMap.get(key), `Missing stitched seam for ${key}`).toBeGreaterThanOrEqual(2);
    }
  });

  it('matches Google Maps & Railway/Metro station anchoring for key hubs and border corridors', () => {
    const landmarkChecks: Array<[string, number, number, string]> = [
      ['Gateway of India', 18.922, 72.8347, 'colaba'],
      ['Cuffe Parade Metro', 18.913, 72.8202, 'colaba'],
      ['Four Seasons Worli', 18.9944, 72.8203, 'worli'],
      ['Atria Mall Worli', 18.9922, 72.8208, 'worli'],
      ['Worli Metro L3', 19.0072, 72.8187, 'worli'],
      ['High Street Phoenix', 18.994, 72.8244, 'lower-parel'],
      ['Kamala Mills', 19.0025, 72.8289, 'lower-parel'],
      ['Maker Maxity BKC', 19.0534, 72.8504, 'bkc'],
      ['BKC Metro L3', 19.0603, 72.8547, 'bkc'],
      ['Equinox Business Park', 19.0714, 72.8763, 'kurla'],
      ['Kohinoor City Premier Rd', 19.0817, 72.8864, 'kurla'],
      ['Phoenix Marketcity', 19.0864, 72.8889, 'kurla'],
      ['Saroj Beer Shop (Neelkanth)', 19.0787, 72.8922, 'vidyavihar'],
      ['Vidyavihar Station', 19.0791, 72.8973, 'vidyavihar'],
      ['Somaiya Vidyavihar Campus', 19.0732, 72.8999, 'vidyavihar'],
      ['Ghatkopar Station / Metro', 19.0861, 72.9083, 'ghatkopar'],
      ['Pant Nagar', 19.0833, 72.9115, 'ghatkopar'],
      ['Garodia Nagar', 19.0751, 72.9093, 'ghatkopar'],
      ['R City Mall', 19.0908, 72.9077, 'ghatkopar'],
      ['Chandivali Studio', 19.1015, 72.9053, 'powai'],
      ['Nahar Amrit Shakti', 19.1098, 72.8995, 'powai'],
      ['Aarey JVLR L3', 19.131, 72.8843, 'andheri'],
      ['SEEPZ L3', 19.1258, 72.8734, 'andheri'],
      ['MIDC Andheri L3', 19.1174, 72.8738, 'andheri'],
      ['Lokhandwala Circle', 19.1394, 72.8256, 'dn-nagar'],
      ['Four Bungalows', 19.1247, 72.8272, 'dn-nagar'],
      ['Seven Bungalows', 19.1291, 72.817, 'versova'],
      ['Thane Station', 19.1865, 72.9755, 'thane'],
      ['Teen Haath Naka', 19.1881, 72.9636, 'thane'],
      ['Hiranandani Estate', 19.254, 72.982, 'thane'],
    ];

    for (const [label, lat, lng, expectedZone] of landmarkChecks) {
      const match = findZoneAtPoint([lng, lat], generated);
      expect(match.isInside, `${label} should be inside coverage`).toBe(true);
      expect(match.zoneId, `${label} zone mismatch`).toBe(expectedZone);
    }
  });

  it('automatically reshapes zone polygons when dynamic area anchors are added', () => {
    const expanded = mergeDynamicAreaAnchors(anchors, {
      vidyavihar: [[72.8915, 19.0772]],
    });
    const regenerated = generateZoneBoundaries(expanded, {
      minVertices: 36,
      maxVertices: 92,
      maxSegmentLengthDeg: 0.0045,
    });
    const report = validateZoneTopology(regenerated);
    expect(report.valid).toBe(true);
    expect(findZoneAtPoint([72.8915, 19.0772], regenerated).zoneId).toBe('vidyavihar');
  });

  it('keeps committed zones.geojson strictly synchronized with zoneBoundaries output', () => {
    expect(committedZones.features).toEqual(generated.features);
  });
});
