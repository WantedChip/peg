import type {
  Feature,
  FeatureCollection,
  Polygon,
  MultiPolygon,
  Position,
} from 'geojson';

/**
 * World exterior ring bounding box [lng, lat] in counterclockwise winding order (RFC 7946).
 * Spans from -180 to 180 longitude and -90 to 90 latitude.
 */
export const WORLD_EXTERIOR_RING: Position[] = [
  [-180, -90],
  [180, -90],
  [180, 90],
  [-180, 90],
  [-180, -90],
];

/**
 * Checks if a 2D linear ring has clockwise winding order using the shoelace formula.
 */
export function isClockwise(ring: Position[]): boolean {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const p1 = ring[i];
    const p2 = ring[i + 1];
    sum += (p2[0] - p1[0]) * (p2[1] + p1[1]);
  }
  return sum > 0;
}

/**
 * Ensures ring has the specified winding order (clockwise for holes, counterclockwise for exterior).
 */
export function enforceWinding(ring: Position[], clockwise: boolean): Position[] {
  const currentIsClockwise = isClockwise(ring);
  if (currentIsClockwise === clockwise) {
    return [...ring];
  }
  // Reverse interior points while keeping closed loop
  return [...ring].reverse();
}

/**
 * Computes an inverted GeoJSON Polygon feature covering the entire world with
 * each zone polygon cut out as an interior hole.
 *
 * MapLibre GL JS renders this as a grey overlay everywhere except over the active zones.
 */
export function computeInvertedMask(
  zonesGeoJson: FeatureCollection<Polygon | MultiPolygon>
): Feature<Polygon> {
  const holes: Position[][] = [];

  for (const feature of zonesGeoJson.features) {
    if (!feature.geometry) continue;

    if (feature.geometry.type === 'Polygon') {
      const polygonCoords = feature.geometry.coordinates;
      if (polygonCoords.length > 0) {
        // First ring is the exterior boundary of the zone, which becomes a hole in the world mask
        const exteriorRing = polygonCoords[0];
        holes.push(enforceWinding(exteriorRing, true));
      }
    } else if (feature.geometry.type === 'MultiPolygon') {
      for (const polygonCoords of feature.geometry.coordinates) {
        if (polygonCoords.length > 0) {
          holes.push(enforceWinding(polygonCoords[0], true));
        }
      }
    }
  }

  const exterior = enforceWinding(WORLD_EXTERIOR_RING, false);

  return {
    type: 'Feature',
    id: 'world-grey-mask',
    properties: {
      description: 'Inverted world coverage mask covering outside live MMR zones',
      holeCount: holes.length,
    },
    geometry: {
      type: 'Polygon',
      coordinates: [exterior, ...holes],
    },
  };
}

/**
 * Computes an interior centroid point for a polygon exterior ring (signed-area centroid
 * with scanline midpoint fallback for deeply concave shapes), ensuring labels sit strictly inside.
 */
export function computePolygonInteriorPoint(
  exteriorRing: Position[],
  preferredCenter?: [number, number]
): [number, number] {
  if (exteriorRing.length >= 3) {
    let signedArea = 0;
    let cx = 0;
    let cy = 0;
    for (let i = 0; i < exteriorRing.length - 1; i++) {
      const [x0, y0] = exteriorRing[i];
      const [x1, y1] = exteriorRing[i + 1];
      const cross = x0 * y1 - x1 * y0;
      signedArea += cross;
      cx += (x0 + x1) * cross;
      cy += (y0 + y1) * cross;
    }

    if (Math.abs(signedArea) > 1e-12) {
      const centroid: [number, number] = [cx / (3 * signedArea), cy / (3 * signedArea)];
      if (isPointInRing(centroid, exteriorRing)) {
        return centroid;
      }
    }
  }

  if (preferredCenter && isPointInRing(preferredCenter, exteriorRing)) {
    return preferredCenter;
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of exteriorRing) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  const midY = (minY + maxY) / 2;
  const intersections: number[] = [];
  for (let i = 0; i < exteriorRing.length - 1; i++) {
    const [x1, y1] = exteriorRing[i];
    const [x2, y2] = exteriorRing[i + 1];
    if ((y1 <= midY && y2 > midY) || (y2 <= midY && y1 > midY)) {
      intersections.push(x1 + ((midY - y1) * (x2 - x1)) / (y2 - y1));
    }
  }
  if (intersections.length >= 2) {
    intersections.sort((a, b) => a - b);
    return [(intersections[0] + intersections[1]) / 2, midY];
  }

  return preferredCenter ?? [(minX + maxX) / 2, midY];
}

/**
 * Generates a single Point Feature per coverage zone so MapLibre zone symbol layers
 * render each MMR zone label exactly once (avoiding polygon tile-boundary duplicates).
 */
export function createZonesCentroidsGeoJson(
  zonesGeoJson: FeatureCollection<Polygon | MultiPolygon>
): FeatureCollection {
  const features: Feature[] = [];

  for (const feature of zonesGeoJson.features) {
    if (!feature.geometry) continue;
    const props = (feature.properties || {}) as Record<string, unknown>;
    const rawCenter = props.center;
    const preferredCenter =
      Array.isArray(rawCenter) &&
      rawCenter.length >= 2 &&
      typeof rawCenter[0] === 'number' &&
      typeof rawCenter[1] === 'number'
        ? ([rawCenter[0], rawCenter[1]] as [number, number])
        : undefined;

    let ring: Position[] = [];
    if (feature.geometry.type === 'Polygon') {
      ring = feature.geometry.coordinates[0] ?? [];
    } else if (feature.geometry.type === 'MultiPolygon') {
      ring = feature.geometry.coordinates[0]?.[0] ?? [];
    }

    const point = computePolygonInteriorPoint(ring, preferredCenter);
    features.push({
      type: 'Feature',
      id: feature.id ?? String(props.id ?? ''),
      properties: {
        id: String(props.id ?? feature.id ?? ''),
        name: String(props.name ?? ''),
        group: String(props.group ?? ''),
      },
      geometry: {
        type: 'Point',
        coordinates: point,
      },
    });
  }

  return {
    type: 'FeatureCollection',
    features,
  };
}

/**
 * Tier-1 Full Fog-of-War mask covering the world outside PEG's 3 city footprints
 * (Mumbai MMR, Pune, Bengaluru).
 */
export function computeCityFogMask(
  citiesGeoJson: FeatureCollection<Polygon | MultiPolygon>
): Feature<Polygon> {
  const holes: Position[][] = [];

  for (const feature of citiesGeoJson.features) {
    if (!feature.geometry) continue;

    if (feature.geometry.type === 'Polygon') {
      const polygonCoords = feature.geometry.coordinates;
      if (polygonCoords.length > 0) {
        holes.push(enforceWinding(polygonCoords[0], true));
      }
    } else if (feature.geometry.type === 'MultiPolygon') {
      for (const polygonCoords of feature.geometry.coordinates) {
        if (polygonCoords.length > 0) {
          holes.push(enforceWinding(polygonCoords[0], true));
        }
      }
    }
  }

  const exterior = enforceWinding(WORLD_EXTERIOR_RING, false);

  return {
    type: 'Feature',
    id: 'city-fog-world-mask',
    properties: {
      description: 'Tier-1 full fog-of-war covering outside Mumbai MMR, Pune, and Bengaluru',
      holeCount: holes.length,
    },
    geometry: {
      type: 'Polygon',
      coordinates: [exterior, ...holes],
    },
  };
}

/**
 * Tier-2 Soft Coming-Soon Veil covering the unlaunched portions of Mumbai MMR
 * (with all 16 live zone polygons punched out as clockwise interior holes)
 * plus Pune and Bengaluru.
 */
export function computeExpansionVeilMask(
  citiesGeoJson: FeatureCollection<Polygon | MultiPolygon>,
  zonesGeoJson: FeatureCollection<Polygon | MultiPolygon>
): Feature<MultiPolygon> {
  const liveZoneHoles: Position[][] = [];
  for (const feature of zonesGeoJson.features) {
    if (!feature.geometry) continue;
    if (feature.geometry.type === 'Polygon' && feature.geometry.coordinates.length > 0) {
      liveZoneHoles.push(enforceWinding(feature.geometry.coordinates[0], true));
    } else if (feature.geometry.type === 'MultiPolygon') {
      for (const poly of feature.geometry.coordinates) {
        if (poly.length > 0) {
          liveZoneHoles.push(enforceWinding(poly[0], true));
        }
      }
    }
  }

  const multiPolygonCoords: Position[][][] = [];
  for (const feature of citiesGeoJson.features) {
    if (!feature.geometry) continue;
    const cityId = String((feature.properties as Record<string, unknown> | null)?.id || feature.id || '');
    const isMumbai = cityId === 'mumbai-mmr';

    if (feature.geometry.type === 'Polygon' && feature.geometry.coordinates.length > 0) {
      const exterior = enforceWinding(feature.geometry.coordinates[0], false);
      multiPolygonCoords.push(isMumbai ? [exterior, ...liveZoneHoles] : [exterior]);
    } else if (feature.geometry.type === 'MultiPolygon') {
      feature.geometry.coordinates.forEach((poly, idx) => {
        if (poly.length > 0) {
          const exterior = enforceWinding(poly[0], false);
          multiPolygonCoords.push(isMumbai && idx === 0 ? [exterior, ...liveZoneHoles] : [exterior]);
        }
      });
    }
  }

  return {
    type: 'Feature',
    id: 'expansion-veil-mask',
    properties: {
      description: 'Tier-2 soft coming-soon veil over Mumbai expansion areas, Pune, and Bengaluru',
      polygonCount: multiPolygonCoords.length,
      cutoutCount: liveZoneHoles.length,
    },
    geometry: {
      type: 'MultiPolygon',
      coordinates: multiPolygonCoords,
    },
  };
}

/**
 * Checks if a [lng, lat] point falls inside any of the 3 city footprints (Mumbai MMR, Pune, Bengaluru).
 */
export function findCityAtPoint(
  point: [number, number],
  citiesGeoJson: FeatureCollection
): { isInside: boolean; cityId?: string; cityName?: string } {
  const match = findZoneAtPoint(point, citiesGeoJson);
  if (!match.isInside) {
    return { isInside: false };
  }
  return {
    isInside: true,
    cityId: match.zoneId,
    cityName: match.zoneName,
  };
}

/**
 * Standard ray-casting point-in-polygon algorithm to check if a [lng, lat] coordinate
 * lies inside a closed linear ring.
 */
export function isPointInRing(point: [number, number], ring: Position[]): boolean {
  const [x, y] = point;
  let inside = false;

  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];

    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersect) {
      inside = !inside;
    }
  }

  return inside;
}

export interface ZoneMatchResult {
  isInside: boolean;
  zoneId?: string;
  zoneName?: string;
  feature?: Feature;
}

/**
 * Searches the zones FeatureCollection to determine if a [lng, lat] point falls
 * within any live coverage zone.
 */
export function findZoneAtPoint(
  point: [number, number],
  zones: FeatureCollection
): ZoneMatchResult {
  for (const feature of zones.features) {
    if (!feature.geometry) continue;

    if (feature.geometry.type === 'Polygon') {
      const coords = (feature.geometry as Polygon).coordinates;
      if (coords.length > 0 && isPointInRing(point, coords[0])) {
        // Check if inside any interior cutout hole within this zone
        let inHole = false;
        for (let h = 1; h < coords.length; h++) {
          if (isPointInRing(point, coords[h])) {
            inHole = true;
            break;
          }
        }
        if (!inHole) {
          const props = (feature.properties || {}) as Record<string, unknown>;
          return {
            isInside: true,
            zoneId: String(props.id || feature.id || ''),
            zoneName: String(props.name || ''),
            feature,
          };
        }
      }
    } else if (feature.geometry.type === 'MultiPolygon') {
      const multiCoords = (feature.geometry as MultiPolygon).coordinates;
      for (const polyCoords of multiCoords) {
        if (polyCoords.length > 0 && isPointInRing(point, polyCoords[0])) {
          const props = (feature.properties || {}) as Record<string, unknown>;
          return {
            isInside: true,
            zoneId: String(props.id || feature.id || ''),
            zoneName: String(props.name || ''),
            feature,
          };
        }
      }
    }
  }

  return { isInside: false };
}

/**
 * Convenience helper returning true if a [lng, lat] point is inside any live coverage zone.
 */
export function isPointInLiveCoverage(
  point: [number, number],
  zones: FeatureCollection
): boolean {
  return findZoneAtPoint(point, zones).isInside;
}

/**
 * Metadata for regions outside the initial 16 zones marked as 'Coming Soon'.
 */
export interface ComingSoonLocation {
  id: string;
  name: string;
  label: string;
  center: [number, number]; // [lng, lat]
  note: string;
}

export const COMING_SOON_LOCATIONS: ComingSoonLocation[] = [
  {
    id: 'rest-of-mumbai',
    name: 'Rest of Mumbai',
    label: 'REST OF MUMBAI · SOON',
    center: [72.92, 19.28],
    note: 'North MMR and extended suburban zones planned for future rollout',
  },
  {
    id: 'pune',
    name: 'Pune',
    label: 'PUNE · COMING SOON',
    center: [73.8567, 18.5204],
    note: 'Koregaon Park, Baner, and Kalyani Nagar rollout planned',
  },
  {
    id: 'bengaluru',
    name: 'Bengaluru',
    label: 'BENGALURU · COMING SOON',
    center: [77.5946, 12.9716],
    note: 'Indiranagar, Koramangala, and Church Street rollout planned',
  },
];

/**
 * Generates a GeoJSON FeatureCollection of Point features for coming soon locations.
 */
export function createComingSoonGeoJson(): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: COMING_SOON_LOCATIONS.map((loc) => ({
      type: 'Feature',
      id: loc.id,
      properties: {
        id: loc.id,
        name: loc.name,
        label: loc.label,
        note: loc.note,
        isComingSoon: true,
      },
      geometry: {
        type: 'Point',
        coordinates: loc.center,
      },
    })),
  };
}
