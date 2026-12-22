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
      ['kurla', 'ghatkopar'],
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
      ['Atria Mall Worli', 18.99116, 72.81444, 'worli'],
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
      ['Chandivali Studio', 19.1137, 72.8948, 'powai'],
      ['Nahar Amrit Shakti', 19.1091, 72.8973, 'powai'],
      ['Aarey JVLR L3', 19.131, 72.8843, 'andheri'],
      ['SEEPZ L3', 19.1258, 72.8734, 'andheri'],
      ['MIDC Andheri L3', 19.1174, 72.8738, 'andheri'],
      ['Lokhandwala Circle', 19.134, 72.8266, 'dn-nagar'],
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

  it('protects fixed nightlife corridors and keeps water/runway/neighbor buffers excluded', () => {
    const insideChecks: Array<[string, number, number, string]> = [
      // Bandra Hill Road / Chimbai / Carter Rd S
      ['Mehboob Studios', 19.0524, 72.825, 'bandra'],
      ['Hill Rd W', 19.0528, 72.824, 'bandra'],
      ['Hill Rd / BJ Rd', 19.0532, 72.8235, 'bandra'],
      ["St. Andrew's Church", 19.055, 72.8244, 'bandra'],
      ['Hill Rd / Chimbai', 19.0555, 72.824, 'bandra'],
      ['Hill Rd / Turner Rd', 19.055, 72.8255, 'bandra'],
      ['Chimbai Village', 19.0582, 72.8225, 'bandra'],
      ['Carter Rd South', 19.06, 72.822, 'bandra'],
      ['Bandra Reclamation', 19.0505, 72.829, 'bandra'],
      // Colaba waterfront
      ['Sea Palace Hotel', 18.919, 72.8321, 'colaba'],
      ['Gulf Hotel / Koyla', 18.9183, 72.8309, 'colaba'],
      ['Radio Club', 18.91741, 72.83157, 'colaba'],
      ['Apollo Bunder', 18.9186, 72.8333, 'colaba'],
      // Worli & Lower Parel
      ['NSCI Dome Worli', 18.9865, 72.8157, 'worli'],
      ['Lotus Colony', 18.9868, 72.8143, 'worli'],
      ['Worli Dairy', 18.9987, 72.8126, 'worli'],
      ['Worli Sea Face S', 19.004, 72.8152, 'worli'],
      ['Worli Sea Face mid', 19.0125, 72.8148, 'worli'],
      ['Worli Sea Face N', 19.017, 72.8155, 'worli'],
      ['Century Bazaar', 19.011, 72.822, 'worli'],
      ['Century Bhavan', 19.01288, 72.8236, 'worli'],
      ['The Bombay Canteen', 19.0016, 72.8234, 'lower-parel'],
      // Ghatkopar / Sakinaka / Kurla / Powai
      ['Ghatkopar W Station Rd S', 19.082, 72.905, 'ghatkopar'],
      ['Jagruti Nagar Metro', 19.09258, 72.90187, 'ghatkopar'],
      ['Asalpha Metro', 19.09635, 72.89488, 'sakinaka'],
      ['Safed Pul', 19.09858, 72.88123, 'sakinaka'],
      ['Jarimari', 19.09205, 72.8821, 'sakinaka'],
      ['L&T Business Park', 19.1281, 72.8943, 'powai'],
      ['Chandivali Farm Rd', 19.1091, 72.8946, 'powai'],
      // Versova / DN Nagar / Andheri
      ['Versova Beach mid', 19.1285, 72.8135, 'versova'],
      ['Yari Rd N', 19.14034, 72.80646, 'versova'],
      ['Versova Jetty', 19.1436, 72.8034, 'versova'],
      ['Versova Social', 19.1278, 72.8239, 'versova'],
      ['Lokhandwala Complex', 19.1431, 72.8246, 'dn-nagar'],
      ['Lokhandwala Back Rd W', 19.14231, 72.82097, 'dn-nagar'],
      ['Oshiwara Metro L2A', 19.146, 72.834, 'dn-nagar'],
      ['Bulldogs Veera Desai', 19.1301, 72.8375, 'dn-nagar'],
      ['Road House Bluez', 19.1274, 72.8361, 'dn-nagar'],
      ['Veera Desai mid', 19.1396, 72.8372, 'dn-nagar'],
      ['Sahar Rd Metro L3', 19.1021, 72.8648, 'andheri'],
      ['Times Square / Marol Naka', 19.1083, 72.8841, 'andheri'],
      ['Marol Naka Metro', 19.1082, 72.8795, 'andheri'],
      // Bhandup / Mulund / Thane
      ['Sonapur LBS', 19.161, 72.9357, 'bhandup'],
      ['Fortis Hospital Mulund', 19.1605, 72.9446, 'mulund'],
      ['Cypress / Vasant Garden', 19.1807, 72.9393, 'mulund'],
      ['Gavanpada E', 19.1645, 72.969, 'mulund'],
      ['Wagle Estate W', 19.1985, 72.948, 'thane'],
      ['Waghbil', 19.266, 72.9848, 'thane'],
      ['Anand Nagar GB Rd', 19.2665, 72.971, 'thane'],
      ['Kasarvadavali Metro', 19.2713, 72.9689, 'thane'],
    ];

    for (const [label, lat, lng, expectedZone] of insideChecks) {
      const match = findZoneAtPoint([lng, lat], generated);
      expect(match.isInside, `${label} should be inside ${expectedZone}`).toBe(true);
      expect(match.zoneId, `${label} zone mismatch`).toBe(expectedZone);
    }

    const outsideChecks: Array<[string, number, number]> = [
      ['Arabian Sea off Bandra 19.055', 19.055, 72.8185],
      ['Arabian Sea off Bandra 19.058', 19.058, 72.8185],
      ['Arabian Sea off Bandra 19.061', 19.061, 72.8185],
      ['Khar Social', 19.068, 72.836],
      ['Mahim Creek South', 19.0455, 72.837],
      ['Mumbai Harbour E of Colaba', 18.921, 72.8395],
      ['Worli NW water spike apex', 19.03183, 72.80476],
      ['Worli NW Mahim Bay', 19.028, 72.81],
      ['Haji Ali Dargah', 18.9825, 72.8088],
      ['Siddhivinayak', 19.01692, 72.83041],
      ['CSMIA Runway 32 threshold', 19.08172, 72.87543],
      ['Vikhroli Parksite', 19.1042, 72.9162],
      ['Malad Creek mid', 19.15, 72.81],
      ['Bar Stock Exchange Juhu/VP W', 19.1152, 72.8351],
      ['Kanjurmarg East Station', 19.1352, 72.9357],
      ['Mulund outer salt pans', 19.168, 72.976],
      ['Kalwa Station', 19.19606, 72.99757],
      ['Yeoor Hills buffer', 19.24, 72.938],
    ];

    for (const [label, lat, lng] of outsideChecks) {
      const match = findZoneAtPoint([lng, lat], generated);
      expect(match.isInside, `${label} should be outside all live zones`).toBe(false);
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
