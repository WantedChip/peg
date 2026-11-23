/**
 * pipeline/types.ts
 *
 * Types and interfaces for the Peg data pipeline.
 */

import type { Venue } from '../src/core/types';

/**
 * Raw element representation returned by Overpass API interpreter.
 */
export interface OverpassElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: {
    lat: number;
    lon: number;
  };
  tags?: Record<string, string>;
  nodes?: number[];
  members?: Array<{
    type: 'node' | 'way' | 'relation';
    ref: number;
    role: string;
  }>;
}

export interface OverpassResponse {
  version: number;
  generator?: string;
  osm3s?: {
    timestamp_osm_base?: string;
    copyright?: string;
  };
  elements: OverpassElement[];
}

/**
 * A draft venue record output by Stage S0, satisfying the canonical Venue schema.
 */
export type DraftVenue = Venue;

export interface SeedOptions {
  /** Target zone IDs to discover venues for (e.g. ['bandra', 'lower-parel']). Defaults to pilot zones. */
  targetZones?: string[];
  /** Path to zones GeoJSON file. Defaults to 'src/app/map/zones.geojson'. */
  zonesGeoJsonPath?: string;
  /** Directory for caching raw OSM responses. Defaults to 'dataset/raw/osm'. */
  rawCacheDir?: string;
  /** Directory for saving intermediate work files. Defaults to 'dataset/work'. */
  workOutputDir?: string;
  /** Bypass raw cache and re-query network. Defaults to false. */
  forceRefresh?: boolean;
  /** Inter-request throttle in milliseconds. Defaults to 1000ms. */
  rateLimitMs?: number;
  /** Primary Overpass API interpreter URL. */
  overpassUrl?: string;
  /** Custom fetch function, useful for offline unit test mocking. */
  fetcher?: typeof fetch;
}

export interface SeedStats {
  runId: string;
  startedAt: string;
  completedAt: string;
  zonesProcessed: number;
  elementsFetched: number;
  elementsInZone: number;
  venuesNormalized: number;
  duplicatesRemoved: number;
  venuesSaved: number;
  zoneCounts: Record<string, number>;
}

export interface SeedResult {
  success: boolean;
  venues: DraftVenue[];
  stats: SeedStats;
  outputFilePath: string;
}
