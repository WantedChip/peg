/**
 * pipeline/utils/geo.ts
 *
 * Spatial utilities for Stage S0 pipeline:
 * - Ray-casting point-in-polygon verification against zone boundaries.
 * - Haversine distance calculator for venue deduplication (< 50m).
 * - Bounding box and Overpass poly filter string generators.
 */

export interface BoundingBox {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
}

/**
 * Standard ray-casting algorithm to test whether a coordinate [lng, lat] is
 * strictly inside a 2D polygon ring.
 *
 * @param point [lng, lat] coordinate of venue
 * @param ring Array of [lng, lat] vertices forming the closed polygon boundary
 */
export function isPointInPolygon(
  point: [number, number],
  ring: [number, number][],
): boolean {
  const [x, y] = point; // x = lng, y = lat
  let inside = false;

  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];

    const intersect =
      yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;

    if (intersect) {
      inside = !inside;
    }
  }

  return inside;
}

/**
 * Tests whether a point (lat, lng) falls within a GeoJSON Polygon or MultiPolygon geometry.
 */
export function isPointInGeometry(
  lat: number,
  lng: number,
  geometry: { type: string; coordinates: any },
): boolean {
  const point: [number, number] = [lng, lat];

  if (geometry.type === 'Polygon') {
    const rings = geometry.coordinates as [number, number][][];
    if (rings.length === 0) return false;
    // Must be inside outer ring
    if (!isPointInPolygon(point, rings[0])) {
      return false;
    }
    // Must be outside any inner holes
    for (let k = 1; k < rings.length; k++) {
      if (isPointInPolygon(point, rings[k])) {
        return false;
      }
    }
    return true;
  }

  if (geometry.type === 'MultiPolygon') {
    const polygons = geometry.coordinates as [number, number][][][];
    for (const poly of polygons) {
      if (poly.length === 0) continue;
      if (isPointInPolygon(point, poly[0])) {
        let inHole = false;
        for (let k = 1; k < poly.length; k++) {
          if (isPointInPolygon(point, poly[k])) {
            inHole = true;
            break;
          }
        }
        if (!inHole) return true;
      }
    }
    return false;
  }

  return false;
}

/**
 * Calculates the axis-aligned geographic bounding box for a polygon ring.
 */
export function calculatePolygonBBox(ring: [number, number][]): BoundingBox {
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;

  for (const [lng, lat] of ring) {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lng < minLng) minLng = lng;
    if (lng > maxLng) maxLng = lng;
  }

  return { minLat, maxLat, minLng, maxLng };
}

/**
 * Formats a polygon ring [lng, lat] into Overpass QL poly filter string:
 * "lat1 lon1 lat2 lon2 ... latN lonN"
 */
export function formatOverpassPolyFilter(ring: [number, number][]): string {
  return ring.map(([lng, lat]) => `${lat.toFixed(6)} ${lng.toFixed(6)}`).join(' ');
}

const EARTH_RADIUS_METERS = 6371000;

/**
 * Computes great-circle distance between two geographic coordinates in meters
 * using the Haversine formula.
 */
export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_METERS * c;
}
