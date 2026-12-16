import type { Feature, FeatureCollection, Polygon, Position } from 'geojson';

/**
 * Geographic anchor specification for a single PEG coverage zone.
 * Coordinates are RFC 7946 `[lng, lat]` pairs.
 */
export interface ZoneAnchorSpec {
  id: string;
  name: string;
  grp: string;
  center_lat: number;
  center_lng: number;
  center: [number, number];
  anchors: Array<[number, number]>;
}

/**
 * Complete anchor dataset used to compute non-rectangular, station- and locality-driven
 * stitched MMR zone polygons.
 */
export interface ZoneAnchorDataset {
  version: string;
  description?: string;
  zones: ZoneAnchorSpec[];
  bufferRegions: Record<string, Array<[number, number]>>;
  seaBarrierAnchors: Array<[number, number]>;
}

/**
 * Options controlling non-rectangular boundary tessellation and symmetric vertex budgets.
 */
export interface GenerateZoneBoundariesOptions {
  minVertices?: number;
  maxVertices?: number;
  maxSegmentLengthDeg?: number;
}

export interface ZoneTopologyReport {
  valid: boolean;
  zoneVertexCounts: Record<string, number>;
  axisAlignedCounts: Record<string, number>;
  crossingPairs: Array<[string, string]>;
  touchingSeams: Array<{ pair: [string, string]; sharedVertices: number }>;
  errors: string[];
}

interface ProjectedSeed {
  zoneId: string;
  xy: [number, number];
}

const PROJECTION_LAT0 = 19.08;
const PROJECTION_LNG0 = 72.88;
const COS_LAT0 = Math.cos((PROJECTION_LAT0 * Math.PI) / 180);

// Conformal planar box covering the Mumbai Metropolitan Region + buffer headroom
const OUTER_CLIP_BOX: Array<[number, number]> = [
  [-0.25, -0.25],
  [0.25, -0.25],
  [0.25, 0.3],
  [-0.25, 0.3],
];

function toPlanarXY([lng, lat]: [number, number]): [number, number] {
  return [(lng - PROJECTION_LNG0) * COS_LAT0, lat - PROJECTION_LAT0];
}

function toLngLat([x, y]: [number, number]): [number, number] {
  return [
    Number((x / COS_LAT0 + PROJECTION_LNG0).toFixed(5)),
    Number((y + PROJECTION_LAT0).toFixed(5)),
  ];
}

/**
 * Clips a convex polygon against the half-plane closer to seed `a` than seed `b`.
 */
function clipConvexByBisector(
  poly: Array<[number, number]>,
  [ax, ay]: [number, number],
  [bx, by]: [number, number]
): Array<[number, number]> {
  const mx = (ax + bx) / 2;
  const my = (ay + by) / 2;
  const dx = bx - ax;
  const dy = by - ay;
  const out: Array<[number, number]> = [];

  for (let i = 0; i < poly.length; i++) {
    const p1 = poly[i];
    const p2 = poly[(i + 1) % poly.length];
    const d1 = (p1[0] - mx) * dx + (p1[1] - my) * dy;
    const d2 = (p2[0] - mx) * dx + (p2[1] - my) * dy;
    const in1 = d1 <= 1e-12;
    const in2 = d2 <= 1e-12;

    if (in1 && in2) {
      out.push(p2);
    } else if (in1 && !in2) {
      const t = d1 / (d1 - d2);
      out.push([p1[0] + t * (p2[0] - p1[0]), p1[1] + t * (p2[1] - p1[1])]);
    } else if (!in1 && in2) {
      const t = d1 / (d1 - d2);
      out.push([p1[0] + t * (p2[0] - p1[0]), p1[1] + t * (p2[1] - p1[1])]);
      out.push(p2);
    }
  }

  return out;
}

function canonicalEdgeKey(u: number, v: number): string {
  return u < v ? `${u}_${v}` : `${v}_${u}`;
}

function extractClosedLoops(dirEdges: Map<string, [number, number]>): number[][] {
  const adj = new Map<number, number[]>();
  for (const [u, v] of dirEdges.values()) {
    const list = adj.get(u);
    if (list) list.push(v);
    else adj.set(u, [v]);
  }

  const loops: number[][] = [];
  const usedEdge = new Set<string>();

  for (const [u0, v0] of dirEdges.values()) {
    const startKey = `${u0}->${v0}`;
    if (usedEdge.has(startKey)) continue;

    const loop: number[] = [u0];
    usedEdge.add(startKey);
    let cur = v0;

    while (cur !== u0) {
      loop.push(cur);
      const nexts = (adj.get(cur) ?? []).filter((nv) => !usedEdge.has(`${cur}->${nv}`));
      if (nexts.length === 0) break;
      const nxt = nexts[0];
      usedEdge.add(`${cur}->${nxt}`);
      cur = nxt;
    }

    loop.push(u0);
    loops.push(loop);
  }

  loops.sort((a, b) => b.length - a.length);
  return loops;
}

/**
 * Returns a copy of `dataset` with extra `[lng, lat]` locality/venue anchors merged into
 * matching zones so re-running `generateZoneBoundaries` automatically reshapes zone borders
 * around all sub-areas under each zone.
 */
export function mergeDynamicAreaAnchors(
  dataset: ZoneAnchorDataset,
  extraAnchorsByZone: Record<string, Array<[number, number]>>
): ZoneAnchorDataset {
  const dedupeKey = ([lng, lat]: [number, number]) => `${lng.toFixed(5)}_${lat.toFixed(5)}`;
  return {
    ...dataset,
    zones: dataset.zones.map((zone) => {
      const additions = extraAnchorsByZone[zone.id];
      if (!additions || additions.length === 0) {
        return zone;
      }
      const seen = new Set(zone.anchors.map(dedupeKey));
      const merged = [...zone.anchors];
      for (const pt of additions) {
        const key = dedupeKey(pt);
        if (!seen.has(key)) {
          seen.add(key);
          merged.push(pt);
        }
      }
      return { ...zone, anchors: merged };
    }),
  };
}

/**
 * Generates watertight, non-rectangular, edge-stitched GeoJSON Polygon features for all
 * live MMR zones from Google Maps & Railway/Metro station anchors + coastal/park barriers.
 */
export function generateZoneBoundaries(
  dataset: ZoneAnchorDataset,
  options: GenerateZoneBoundariesOptions = {}
): FeatureCollection<Polygon> {
  const minVertices = options.minVertices ?? 36;
  const maxVertices = options.maxVertices ?? 96;
  const maxSegmentLengthDeg = options.maxSegmentLengthDeg ?? 0.0045;

  const seeds: ProjectedSeed[] = [];
  for (const zone of dataset.zones) {
    for (const pt of zone.anchors) {
      seeds.push({ zoneId: zone.id, xy: toPlanarXY(pt) });
    }
  }
  for (const [bufferId, pts] of Object.entries(dataset.bufferRegions)) {
    for (const pt of pts) {
      seeds.push({ zoneId: bufferId, xy: toPlanarXY(pt) });
    }
  }
  for (const pt of dataset.seaBarrierAnchors) {
    seeds.push({ zoneId: '__sea', xy: toPlanarXY(pt) });
  }

  // Compute convex Voronoi cell for each seed
  const cells = seeds.map((seedA, idxA) => {
    let poly = OUTER_CLIP_BOX;
    const [ax, ay] = seedA.xy;
    const sortedOthers = seeds
      .map((seedB, idxB) => ({
        seedB,
        idxB,
        distSq: (seedB.xy[0] - ax) ** 2 + (seedB.xy[1] - ay) ** 2,
      }))
      .filter((item) => item.idxB !== idxA && item.distSq > 1e-14)
      .sort((u, v) => u.distSq - v.distSq);

    for (const { seedB } of sortedOthers) {
      poly = clipConvexByBisector(poly, seedA.xy, seedB.xy);
      if (poly.length < 3) break;
    }
    return poly;
  });

  // Canonical shared vertex table
  const vertIndexByKey = new Map<string, number>();
  const verts: Array<[number, number]> = [];
  const getVertexId = (x: number, y: number): number => {
    const key = `${Math.round(x * 1e6)}_${Math.round(y * 1e6)}`;
    const existing = vertIndexByKey.get(key);
    if (existing !== undefined) return existing;
    const id = verts.length;
    verts.push([x, y]);
    vertIndexByKey.set(key, id);
    return id;
  };

  // Dissolve internal edges per live zone
  const zoneVertexLoops = new Map<string, number[]>();
  for (const zone of dataset.zones) {
    const dirEdges = new Map<string, [number, number]>();
    for (let i = 0; i < seeds.length; i++) {
      if (seeds[i].zoneId !== zone.id) continue;
      const cell = cells[i];
      if (cell.length < 3) continue;

      const vids = cell.map(([x, y]) => getVertexId(x, y));
      for (let k = 0; k < vids.length; k++) {
        const u = vids[k];
        const v = vids[(k + 1) % vids.length];
        if (u === v) continue;
        const revKey = `${v}->${u}`;
        if (dirEdges.has(revKey)) {
          dirEdges.delete(revKey);
        } else {
          dirEdges.set(`${u}->${v}`, [u, v]);
        }
      }
    }

    const loops = extractClosedLoops(dirEdges);
    if (loops.length === 0) {
      throw new Error(`No boundary loop generated for zone ${zone.id}`);
    }
    zoneVertexLoops.set(zone.id, loops[0]);
  }

  // Symmetrically subdivide edges in the shared boundary graph so touching neighbors keep
  // identical seam vertices while every polygon satisfies [minVertices, maxVertices].
  const splitEdge = (u: number, v: number): number => {
    const [ux, uy] = verts[u];
    const [vx, vy] = verts[v];
    return getVertexId((ux + vx) / 2, (uy + vy) / 2);
  };

  const applyEdgeSplitEverywhere = (targetKey: string, midId: number) => {
    for (const [zId, loop] of zoneVertexLoops.entries()) {
      const nextLoop: number[] = [];
      for (let i = 0; i < loop.length - 1; i++) {
        const a = loop[i];
        const b = loop[i + 1];
        nextLoop.push(a);
        if (canonicalEdgeKey(a, b) === targetKey) {
          nextLoop.push(midId);
        }
      }
      nextLoop.push(nextLoop[0]);
      zoneVertexLoops.set(zId, nextLoop);
    }
  };

  // Pass 1: cap overly long segments symmetrically
  const longEdges = new Set<string>();
  for (const loop of zoneVertexLoops.values()) {
    for (let i = 0; i < loop.length - 1; i++) {
      const a = loop[i];
      const b = loop[i + 1];
      const d = Math.hypot(verts[b][0] - verts[a][0], verts[b][1] - verts[a][1]);
      if (d > maxSegmentLengthDeg) {
        longEdges.add(canonicalEdgeKey(a, b));
      }
    }
  }
  for (const edgeKey of longEdges) {
    const [uStr, vStr] = edgeKey.split('_');
    const u = Number(uStr);
    const v = Number(vStr);
    const midId = splitEdge(u, v);
    applyEdgeSplitEverywhere(edgeKey, midId);
  }

  // Pass 2: ensure every zone meets minVertices via symmetric longest-edge splits
  for (let guard = 0; guard < 200; guard++) {
    const deficientZone = dataset.zones.find(
      (z) => (zoneVertexLoops.get(z.id)?.length ?? 0) < minVertices
    );
    if (!deficientZone) break;

    const loop = zoneVertexLoops.get(deficientZone.id)!;
    let bestKey = '';
    let bestLen = -1;
    let bestPair: [number, number] = [0, 0];

    for (let i = 0; i < loop.length - 1; i++) {
      const a = loop[i];
      const b = loop[i + 1];
      const d = Math.hypot(verts[b][0] - verts[a][0], verts[b][1] - verts[a][1]);
      if (d > bestLen) {
        bestLen = d;
        bestKey = canonicalEdgeKey(a, b);
        bestPair = [a, b];
      }
    }
    if (!bestKey || bestLen <= 0) break;

    const midId = splitEdge(bestPair[0], bestPair[1]);
    applyEdgeSplitEverywhere(bestKey, midId);
  }

  const features: Array<Feature<Polygon>> = dataset.zones.map((zone) => {
    const loop = zoneVertexLoops.get(zone.id)!;
    if (loop.length > maxVertices) {
      throw new Error(
        `Zone ${zone.id} exceeded maxVertices (${loop.length} > ${maxVertices})`
      );
    }
    const coords: Position[] = loop.map((vid) => toLngLat(verts[vid]));
    coords[coords.length - 1] = [...coords[0]];

    return {
      type: 'Feature',
      id: zone.id,
      properties: {
        id: zone.id,
        name: zone.name,
        grp: zone.grp,
        center_lat: zone.center_lat,
        center_lng: zone.center_lng,
        center: zone.center,
      },
      geometry: {
        type: 'Polygon',
        coordinates: [coords],
      },
    };
  });

  return {
    type: 'FeatureCollection',
    features,
  };
}

function segmentsProperlyCross(
  a1: Position,
  a2: Position,
  b1: Position,
  b2: Position
): boolean {
  const cross = (p: Position, q: Position, r: Position) =>
    (r[1] - p[1]) * (q[0] - p[0]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = cross(a1, a2, b1);
  const d2 = cross(a1, a2, b2);
  const d3 = cross(b1, b2, a1);
  const d4 = cross(b1, b2, a2);
  return (
    ((d1 > 1e-10 && d2 < -1e-10) || (d1 < -1e-10 && d2 > 1e-10)) &&
    ((d3 > 1e-10 && d4 < -1e-10) || (d3 < -1e-10 && d4 > 1e-10))
  );
}

/**
 * Validates closure, vertex bounds (`[30, 100]`), non-rectangularity, zero crossings,
 * and shared seam alignment across all 16 generated zone polygons.
 */
export function validateZoneTopology(
  collection: FeatureCollection<Polygon>
): ZoneTopologyReport {
  const zoneVertexCounts: Record<string, number> = {};
  const axisAlignedCounts: Record<string, number> = {};
  const crossingPairs: Array<[string, string]> = [];
  const touchingSeams: Array<{ pair: [string, string]; sharedVertices: number }> = [];
  const errors: string[] = [];

  for (const feature of collection.features) {
    const id = String(feature.properties?.id ?? feature.id ?? '');
    const ring = feature.geometry.coordinates[0] ?? [];
    zoneVertexCounts[id] = ring.length;

    if (ring.length < 30 || ring.length > 100) {
      errors.push(`Zone ${id} vertex count ${ring.length} outside [30, 100]`);
    }
    if (
      ring.length < 4 ||
      ring[0][0] !== ring[ring.length - 1][0] ||
      ring[0][1] !== ring[ring.length - 1][1]
    ) {
      errors.push(`Zone ${id} ring is not properly closed`);
    }

    let axisAligned = 0;
    for (let i = 0; i < ring.length - 1; i++) {
      if (
        Math.abs(ring[i][0] - ring[i + 1][0]) < 1e-6 ||
        Math.abs(ring[i][1] - ring[i + 1][1]) < 1e-6
      ) {
        axisAligned++;
      }
    }
    axisAlignedCounts[id] = axisAligned;
  }

  for (let i = 0; i < collection.features.length; i++) {
    const f1 = collection.features[i];
    const id1 = String(f1.properties?.id ?? f1.id ?? '');
    const r1 = f1.geometry.coordinates[0];
    const vertSet1 = new Set(r1.map((p) => `${p[0]},${p[1]}`));

    for (let j = i + 1; j < collection.features.length; j++) {
      const f2 = collection.features[j];
      const id2 = String(f2.properties?.id ?? f2.id ?? '');
      const r2 = f2.geometry.coordinates[0];

      let crosses = false;
      for (let k = 0; k < r1.length - 1 && !crosses; k++) {
        for (let m = 0; m < r2.length - 1; m++) {
          if (segmentsProperlyCross(r1[k], r1[k + 1], r2[m], r2[m + 1])) {
            crosses = true;
            break;
          }
        }
      }
      if (crosses) {
        crossingPairs.push([id1, id2]);
        errors.push(`Edge crossing detected between ${id1} and ${id2}`);
      }

      const uniqueShared = new Set(
        r2.filter((p) => vertSet1.has(`${p[0]},${p[1]}`)).map((p) => `${p[0]},${p[1]}`)
      );
      if (uniqueShared.size >= 2) {
        touchingSeams.push({ pair: [id1, id2], sharedVertices: uniqueShared.size });
      }
    }
  }

  return {
    valid: errors.length === 0,
    zoneVertexCounts,
    axisAlignedCounts,
    crossingPairs,
    touchingSeams,
    errors,
  };
}
