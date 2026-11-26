/**
 * src/app/api/geocoder.ts
 *
 * Free-tier area, town, and city boundary geocoder powered by OpenStreetMap Nominatim (G4).
 * Zero API keys required. Combines instant local matches from the 16 live MMR zones
 * with live Nominatim GeoJSON polygon/bbox boundary lookups across India.
 */

import type { FeatureCollection, MultiPolygon, Polygon, Position } from 'geojson';
import rawZonesData from '../map/zones.geojson';
import { findZoneAtPoint } from '../map/mask';

export interface AreaSearchResult {
  id: string;
  name: string;
  displayName: string;
  category: string;
  bbox: [number, number, number, number]; // [minLng, minLat, maxLng, maxLat]
  geometry: Polygon | MultiPolygon;
  isLiveZone: boolean;
  zoneId: string | null;
}

interface NominatimGeoJsonFeature {
  type: 'Feature';
  id?: string | number;
  bbox?: [number, number, number, number];
  properties?: {
    place_id?: number;
    osm_type?: string;
    osm_id?: number;
    display_name?: string;
    name?: string;
    category?: string;
    type?: string;
    addresstype?: string;
    address?: Record<string, string>;
  };
  geometry?: {
    type?: string;
    coordinates?: unknown;
  } | null;
}

interface NominatimGeoJsonResponse {
  type: 'FeatureCollection';
  features?: NominatimGeoJsonFeature[];
}

const zonesCollection = rawZonesData as FeatureCollection<Polygon>;

/**
 * Computes [minLng, minLat, maxLng, maxLat] bounding box for a Polygon or MultiPolygon.
 */
export function computeGeometryBbox(
  geometry: Polygon | MultiPolygon
): [number, number, number, number] {
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;

  const visitRing = (ring: Position[]) => {
    for (const pos of ring) {
      const lng = pos[0];
      const lat = pos[1];
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
    }
  };

  if (geometry.type === 'Polygon') {
    for (const ring of geometry.coordinates) {
      visitRing(ring);
    }
  } else {
    for (const poly of geometry.coordinates) {
      for (const ring of poly) {
        visitRing(ring);
      }
    }
  }

  return [minLng, minLat, maxLng, maxLat];
}

/**
 * Constructs a clean closed RFC 7946 Polygon from a [minLng, minLat, maxLng, maxLat] bbox.
 * Expands degenerate point bboxes slightly so every searched town/place renders a visible outline.
 */
export function bboxToPolygon(bbox: [number, number, number, number]): Polygon {
  let [minLng, minLat, maxLng, maxLat] = bbox;

  const minSpan = 0.008;
  if (maxLng - minLng < minSpan) {
    const midLng = (minLng + maxLng) / 2;
    minLng = midLng - minSpan / 2;
    maxLng = midLng + minSpan / 2;
  }
  if (maxLat - minLat < minSpan) {
    const midLat = (minLat + maxLat) / 2;
    minLat = midLat - minSpan / 2;
    maxLat = midLat + minSpan / 2;
  }

  return {
    type: 'Polygon',
    coordinates: [
      [
        [minLng, minLat],
        [maxLng, minLat],
        [maxLng, maxLat],
        [minLng, maxLat],
        [minLng, minLat],
      ],
    ],
  };
}

function formatCategoryLabel(raw?: string): string {
  if (!raw) return 'Area';
  return raw
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

/**
 * Builds an AreaSearchResult for one of the 16 live MMR coverage zones.
 */
export function getLocalLiveZoneResult(zoneId: string): AreaSearchResult | null {
  const feature = zonesCollection.features.find(
    (f) => String(f.properties?.id || f.id || '') === zoneId
  );
  if (!feature || !feature.geometry) return null;

  const props = (feature.properties || {}) as Record<string, unknown>;
  const id = String(props.id || feature.id || '');
  const name = String(props.name || id);
  const grp = String(props.grp || 'Mumbai MMR');

  return {
    id: `live-zone-${id}`,
    name,
    displayName: `${name}, ${grp}, Mumbai MMR`,
    category: 'Live MMR Zone',
    bbox: computeGeometryBbox(feature.geometry),
    geometry: feature.geometry,
    isLiveZone: true,
    zoneId: id,
  };
}

/**
 * Returns instant local matches from the 16 live MMR coverage zones.
 */
export function searchLocalLiveZones(query: string): AreaSearchResult[] {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return [];

  const results: AreaSearchResult[] = [];
  for (const feature of zonesCollection.features) {
    if (!feature.geometry) continue;
    const props = (feature.properties || {}) as Record<string, unknown>;
    const id = String(props.id || feature.id || '');
    const name = String(props.name || '');
    const grp = String(props.grp || '');

    const haystack = `${name} ${id} ${grp}`.toLowerCase();
    if (haystack.includes(trimmed)) {
      results.push({
        id: `live-zone-${id}`,
        name,
        displayName: `${name}, ${grp}, Mumbai MMR`,
        category: 'Live MMR Zone',
        bbox: computeGeometryBbox(feature.geometry),
        geometry: feature.geometry,
        isLiveZone: true,
        zoneId: id,
      });
    }
  }

  // Sort exact prefix matches first
  results.sort((a, b) => {
    const aStarts = a.name.toLowerCase().startsWith(trimmed) ? 0 : 1;
    const bStarts = b.name.toLowerCase().startsWith(trimmed) ? 0 : 1;
    if (aStarts !== bStarts) return aStarts - bStarts;
    return a.name.localeCompare(b.name);
  });

  return results;
}

/**
 * Normalizes a Nominatim GeoJSON feature into an AreaSearchResult.
 */
function normalizeNominatimFeature(feature: NominatimGeoJsonFeature): AreaSearchResult | null {
  const props = feature.properties || {};
  const rawDisplayName = String(props.display_name || props.name || '').trim();
  const primaryName =
    String(props.name || '').trim() || rawDisplayName.split(',')[0]?.trim() || '';

  if (!primaryName) return null;

  let geometry: Polygon | MultiPolygon | null = null;
  if (
    feature.geometry &&
    (feature.geometry.type === 'Polygon' || feature.geometry.type === 'MultiPolygon') &&
    Array.isArray(feature.geometry.coordinates)
  ) {
    geometry = feature.geometry as Polygon | MultiPolygon;
  }

  let bbox: [number, number, number, number] | null = null;
  if (
    Array.isArray(feature.bbox) &&
    feature.bbox.length === 4 &&
    feature.bbox.every((n) => typeof n === 'number' && Number.isFinite(n))
  ) {
    bbox = [feature.bbox[0], feature.bbox[1], feature.bbox[2], feature.bbox[3]];
  } else if (geometry) {
    bbox = computeGeometryBbox(geometry);
  } else if (
    feature.geometry?.type === 'Point' &&
    Array.isArray(feature.geometry.coordinates) &&
    feature.geometry.coordinates.length >= 2
  ) {
    const [lng, lat] = feature.geometry.coordinates as [number, number];
    bbox = [lng - 0.01, lat - 0.01, lng + 0.01, lat + 0.01];
  }

  if (!bbox) return null;

  if (!geometry) {
    geometry = bboxToPolygon(bbox);
  }

  const centerLng = (bbox[0] + bbox[2]) / 2;
  const centerLat = (bbox[1] + bbox[3]) / 2;
  const zoneMatch = findZoneAtPoint([centerLng, centerLat], zonesCollection);

  const osmId = props.place_id ?? props.osm_id ?? `${centerLng.toFixed(4)}_${centerLat.toFixed(4)}`;
  const rawCategory = props.addresstype || props.type || props.category || 'area';

  return {
    id: `osm-${osmId}`,
    name: primaryName,
    displayName: rawDisplayName || primaryName,
    category: formatCategoryLabel(rawCategory),
    bbox,
    geometry,
    isLiveZone: zoneMatch.isInside,
    zoneId: zoneMatch.isInside && zoneMatch.zoneId ? zoneMatch.zoneId : null,
  };
}

/**
 * Searches for area, town, neighborhood, or city boundaries across India using
 * local 16 MMR live zones first, followed by OpenStreetMap Nominatim free geocoding.
 */
export async function searchAreaBoundaries(
  query: string,
  signal?: AbortSignal
): Promise<AreaSearchResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const localMatches = searchLocalLiveZones(trimmed);

  // Skip remote Nominatim lookup for single-character inputs
  if (trimmed.length < 2) {
    return localMatches;
  }

  const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(
    trimmed
  )}&format=geojson&polygon_geojson=1&polygon_threshold=0.005&addressdetails=1&limit=8&countrycodes=in`;

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/geo+json, application/json',
      },
      signal,
    });

    if (!response.ok) {
      return localMatches;
    }

    const data = (await response.json()) as NominatimGeoJsonResponse;
    const features = Array.isArray(data?.features) ? data.features : [];

    // Prefer features that include real OSM Polygon/MultiPolygon boundaries over Point-only hits
    const rankedFeatures = [...features].sort((a, b) => {
      const aHasPoly =
        a.geometry?.type === 'Polygon' || a.geometry?.type === 'MultiPolygon' ? 0 : 1;
      const bHasPoly =
        b.geometry?.type === 'Polygon' || b.geometry?.type === 'MultiPolygon' ? 0 : 1;
      return aHasPoly - bHasPoly;
    });

    const remoteMatches: AreaSearchResult[] = [];
    const seenKeys = new Set<string>();

    for (const feature of rankedFeatures) {
      const normalized = normalizeNominatimFeature(feature);
      if (!normalized) continue;

      const dedupeKey = `${normalized.name.toLowerCase()}|${normalized.bbox
        .map((n) => n.toFixed(1))
        .join(',')}`;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);

      remoteMatches.push(normalized);
    }

    return [...localMatches, ...remoteMatches.slice(0, 5)];
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    if (err instanceof Error && err.name === 'AbortError') {
      throw err;
    }
    // Gracefully return instant local matches on network failure
    return localMatches;
  }
}
