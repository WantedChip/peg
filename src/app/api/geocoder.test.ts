import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  bboxToPolygon,
  computeGeometryBbox,
  getLocalLiveZoneResult,
  searchLocalLiveZones,
  searchAreaBoundaries,
} from './geocoder';

describe('Nominatim free-tier area geocoder (src/app/api/geocoder.ts)', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('bboxToPolygon constructs a valid closed RFC 7946 Polygon from a bbox', () => {
    const poly = bboxToPolygon([73.75, 18.42, 73.98, 18.63]);
    expect(poly.type).toBe('Polygon');
    expect(poly.coordinates).toHaveLength(1);
    const ring = poly.coordinates[0];
    expect(ring).toHaveLength(5);
    expect(ring[0]).toEqual([73.75, 18.42]);
    expect(ring[ring.length - 1]).toEqual(ring[0]);
  });

  it('bboxToPolygon expands degenerate point bboxes to a visible boundary', () => {
    const poly = bboxToPolygon([73.406, 18.755, 73.406, 18.755]);
    const [minLng, minLat, maxLng, maxLat] = computeGeometryBbox(poly);
    expect(maxLng - minLng).toBeGreaterThanOrEqual(0.0079);
    expect(maxLat - minLat).toBeGreaterThanOrEqual(0.0079);
  });

  it('searchLocalLiveZones returns instant matches from the 16 live MMR zones', () => {
    const bandraResults = searchLocalLiveZones('bandra');
    expect(bandraResults.length).toBeGreaterThanOrEqual(1);
    expect(bandraResults[0]).toMatchObject({
      id: 'live-zone-bandra',
      name: 'Bandra',
      isLiveZone: true,
      zoneId: 'bandra',
    });
    expect(bandraResults[0].geometry.type).toBe('Polygon');
    expect(bandraResults[0].bbox).toHaveLength(4);

    const thane = getLocalLiveZoneResult('thane');
    expect(thane?.isLiveZone).toBe(true);
    expect(thane?.zoneId).toBe('thane');
  });

  it('searchAreaBoundaries combines local MMR zones with mocked Nominatim Polygon and Point results', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            bbox: [73.75, 18.42, 73.98, 18.63],
            properties: {
              place_id: 1001,
              name: 'Pune',
              display_name: 'Pune, Pune District, Maharashtra, India',
              addresstype: 'city',
            },
            geometry: {
              type: 'Polygon',
              coordinates: [
                [
                  [73.75, 18.42],
                  [73.98, 18.42],
                  [73.98, 18.63],
                  [73.75, 18.63],
                  [73.75, 18.42],
                ],
              ],
            },
          },
          {
            type: 'Feature',
            bbox: [73.39, 18.74, 73.42, 18.77],
            properties: {
              place_id: 1002,
              name: 'Lonavala',
              display_name: 'Lonavala, Pune District, Maharashtra, India',
              type: 'town',
            },
            geometry: {
              type: 'Point',
              coordinates: [73.407, 18.755],
            },
          },
        ],
      }),
    });
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    const results = await searchAreaBoundaries('Pune');

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const calledUrl = String(mockFetch.mock.calls[0][0]);
    expect(calledUrl).toContain('https://nominatim.openstreetmap.org/search?q=Pune');
    expect(calledUrl).toContain('format=geojson');
    expect(calledUrl).toContain('polygon_geojson=1');
    expect(calledUrl).toContain('countrycodes=in');

    expect(results).toHaveLength(2);
    expect(results[0]).toMatchObject({
      name: 'Pune',
      category: 'City',
      isLiveZone: false,
      zoneId: null,
    });
    expect(results[0].geometry.type).toBe('Polygon');

    // Point geometry normalized into a bbox Polygon
    expect(results[1]).toMatchObject({
      name: 'Lonavala',
      category: 'Town',
      isLiveZone: false,
      zoneId: null,
    });
    expect(results[1].geometry.type).toBe('Polygon');
    expect(results[1].geometry.coordinates[0]).toHaveLength(5);
  });

  it('returns local live zone results first and gracefully handles network failures', async () => {
    const mockFetch = vi.fn().mockRejectedValue(new Error('Offline'));
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    const results = await searchAreaBoundaries('Bandra');
    expect(results.length).toBeGreaterThanOrEqual(1);
    expect(results[0].isLiveZone).toBe(true);
    expect(results[0].zoneId).toBe('bandra');
  });

  it('rethrows AbortError when request is cancelled', async () => {
    const abortErr = new Error('Aborted');
    abortErr.name = 'AbortError';
    const mockFetch = vi.fn().mockRejectedValue(abortErr);
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    const controller = new AbortController();
    await expect(searchAreaBoundaries('Navi Mumbai', controller.signal)).rejects.toThrow('Aborted');
  });
});
