import type { PaddingOptions, StyleSpecification } from 'maplibre-gl';
import type { SheetSnap } from '../ui/snapCalculations';

/**
 * Coordinate, camera, style, layer, and bounding box constants for MapLibre GL in PEG.
 */

/**
 * Default Mumbai camera center [longitude, latitude].
 */
export const MUMBAI_CENTER: [number, number] = [72.8777, 19.076];
export const DEFAULT_CENTER = MUMBAI_CENTER;

/**
 * Default zoom levels.
 */
export const DEFAULT_ZOOM = 10.5;
export const DEFAULT_MIN_ZOOM = 5;
export const DEFAULT_MAX_ZOOM = 19;

/**
 * India national bounding box [South-West [lng, lat], North-East [lng, lat]].
 * Restricts panning outside India while preserving zoom-out headroom down to minZoom 5.
 */
export const INDIA_BOUNDS: [[number, number], [number, number]] = [
  [68.0, 6.5],
  [97.5, 37.5],
];

/**
 * Mumbai Metropolitan Region (MMR) bounds covering South Mumbai through Thane and Navi Mumbai.
 */
export const MMR_BOUNDS: [[number, number], [number, number]] = [
  [72.65, 18.75],
  [73.25, 19.55],
];

export const DEFAULT_MAX_BOUNDS = INDIA_BOUNDS;

/**
 * OpenFreeMap vector tile source & self-hosted SDF glyph font endpoints.
 * Documented fallback glyphs URL: https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf
 */
export const VECTOR_TILE_SOURCE_ID = 'openmaptiles';
export const OPENFREEMAP_TILEJSON_URL = 'https://tiles.openfreemap.org/planet';
export const VERSATILES_BUILDINGS_SOURCE_ID = 'versatiles-buildings';
export const VERSATILES_BUILDINGS_TILE_URL = 'https://tiles.versatiles.org/tiles/osm/{z}/{x}/{y}';
export const SELF_HOSTED_GLYPHS_PATH = '/fonts/glyphs/{fontstack}/{range}.pbf';
export const FALLBACK_GLYPHS_URL = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';

export const MAP_FONT_MONO = 'JetBrains Mono Bold';
export const MAP_FONT_DISPLAY = 'Anton Regular';

/**
 * Resolves the self-hosted MapLibre SDF glyph endpoint against the current origin
 * (falling back to a relative path in SSR/test contexts).
 */
export function getMapGlyphsUrl(origin?: string): string {
  const resolvedOrigin =
    origin ??
    (typeof window !== 'undefined' && window.location?.origin && window.location.origin !== 'null'
      ? window.location.origin
      : '');
  return resolvedOrigin ? `${resolvedOrigin}${SELF_HOSTED_GLYPHS_PATH}` : SELF_HOSTED_GLYPHS_PATH;
}

/**
 * Legacy OpenStreetMap Standard raster tile constants (superseded by pegStyle vector style).
 */
export const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const OSM_GLYPHS_URL = 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf';
export const OSM_RASTER_SOURCE_ID = 'osm-raster';
export const OSM_BACKGROUND_LAYER_ID = 'osm-background';
export const OSM_RASTER_LAYER_ID = 'osm-tiles';

function createOsmStyle(options: {
  backgroundColor: string;
  brightnessMax: number;
  contrast: number;
  saturation: number;
}): StyleSpecification {
  return {
    version: 8,
    glyphs: OSM_GLYPHS_URL,
    sources: {
      [OSM_RASTER_SOURCE_ID]: {
        type: 'raster',
        tiles: [OSM_TILE_URL],
        tileSize: 256,
        maxzoom: DEFAULT_MAX_ZOOM,
        attribution: '© OpenStreetMap contributors',
      },
    },
    layers: [
      {
        id: OSM_BACKGROUND_LAYER_ID,
        type: 'background',
        paint: {
          'background-color': options.backgroundColor,
        },
      },
      {
        id: OSM_RASTER_LAYER_ID,
        type: 'raster',
        source: OSM_RASTER_SOURCE_ID,
        paint: {
          'raster-fade-duration': 100,
          'raster-brightness-max': options.brightnessMax,
          'raster-contrast': options.contrast,
          'raster-saturation': options.saturation,
        },
      },
    ],
  };
}

export const OSM_DARK_STYLE: StyleSpecification = createOsmStyle({
  backgroundColor: '#141712',
  brightnessMax: 0.82,
  contrast: 0.06,
  saturation: -0.08,
});

export const OSM_LIGHT_STYLE: StyleSpecification = createOsmStyle({
  backgroundColor: '#f2efe9',
  brightnessMax: 1,
  contrast: 0,
  saturation: 0,
});

export const DEFAULT_MAP_STYLE = OSM_DARK_STYLE;

/**
 * Coverage GeoJSON source IDs
 */
export const COVERAGE_MASK_SOURCE_ID = 'coverage-mask-source';
export const EXPANSION_VEIL_SOURCE_ID = 'expansion-veil-source';
export const CITIES_BOUNDARY_SOURCE_ID = 'cities-boundary-source';
export const ZONES_SOURCE_ID = 'zones-source';
export const ZONES_CENTROIDS_SOURCE_ID = 'zones-centroids-source';
export const COMING_SOON_SOURCE_ID = 'coming-soon-source';

/**
 * Coverage MapLibre layer IDs
 */
export const FOG_WORLD_FILL_LAYER_ID = 'fog-world-fill';
export const FOG_WORLD_PATTERN_LAYER_ID = 'fog-world-pattern';
export const EXPANSION_VEIL_LAYER_ID = 'fog-expansion-fill';
export const CITY_FOG_BORDER_LAYER_ID = 'city-fog-border';
export const GREY_MASK_LAYER_ID = 'grey-mask-fill';
export const ZONE_FILL_LAYER_ID = 'zone-fill';
export const ZONE_BORDER_CASING_LAYER_ID = 'zone-borders-casing';
export const ZONE_BORDERS_LAYER_ID = 'zone-borders';
export const ZONE_ACTIVE_FILL_LAYER_ID = 'zone-active-fill';
export const ZONE_ACTIVE_BORDER_LAYER_ID = 'zone-active-border';
export const ZONE_LABELS_LAYER_ID = 'zone-labels';
export const COMING_SOON_LAYER_ID = 'coming-soon-markers';

/**
 * Visual styling constants
 */
export const FOG_WORLD_OPACITY = 0.78;
export const FOG_WORLD_PATTERN_OPACITY = 0.45;
export const EXPANSION_VEIL_OPACITY = 0.26;
export const GREY_MASK_OPACITY = 0.3;
export const ZONE_FILL_OPACITY = 0.015;
export const ZONE_BORDER_COLOR = '#d7ff58';
export const ZONE_BORDER_CASING_COLOR = 'rgba(215, 255, 88, 0.34)';
export const ZONE_FILL_COLOR = '#d7ff58';
export const ZONE_ACTIVE_FILL_OPACITY = 0.045;
export const ZONE_LABEL_COLOR = '#fbfaf4';
export const COMING_SOON_COLOR = '#9ba092';

/**
 * Searched Area Boundary GeoJSON source & layer IDs (Google-Maps-style outline)
 */
export const SEARCHED_AREA_SOURCE_ID = 'searched-area-source';
export const SEARCHED_AREA_FILL_LAYER_ID = 'searched-area-fill';
export const SEARCHED_AREA_CASING_LAYER_ID = 'searched-area-casing';
export const SEARCHED_AREA_BORDER_LAYER_ID = 'searched-area-border';

/**
 * Venue Pins GeoJSON source & layer IDs
 */
export const VENUE_PINS_SOURCE_ID = 'venue-pins-source';
export const VENUE_CLUSTERS_GLOW_LAYER_ID = 'venue-clusters-glow';
export const VENUE_CLUSTERS_CIRCLE_LAYER_ID = 'venue-clusters-circle';
export const VENUE_CLUSTERS_COUNT_LAYER_ID = 'venue-clusters-count';
export const VENUE_PINS_HH_PULSE_LAYER_ID = 'venue-pins-hh-pulse';
export const VENUE_PINS_SELECTED_RING_LAYER_ID = 'venue-pins-selected-ring';
export const VENUE_PINS_CIRCLE_LAYER_ID = 'venue-pins-circle';
export const VENUE_PINS_LABEL_LAYER_ID = 'venue-pins-label';

/**
 * Hop Route & Stops GeoJSON source IDs
 */
export const HOP_ROUTE_SOURCE_ID = 'hop-route-source';
export const HOP_STOPS_SOURCE_ID = 'hop-stops-source';

/**
 * Hop Route & Stops MapLibre layer IDs
 */
export const HOP_ROUTE_CASING_LAYER_ID = 'hop-route-casing';
export const HOP_ROUTE_LINE_LAYER_ID = 'hop-route-line';
export const HOP_ROUTE_FLOW_LAYER_ID = 'hop-route-flow';
export const HOP_STOPS_CIRCLE_LAYER_ID = 'hop-stops-circle';
export const HOP_STOPS_LABEL_LAYER_ID = 'hop-stops-label';

/**
 * Hop Route styling constants
 */
export const HOP_ROUTE_COLOR = '#d7ff58';
export const HOP_ROUTE_CASING_COLOR = '#0d0f0c';
export const HOP_ROUTE_LINE_WIDTH = 4;
export const HOP_ROUTE_CASING_WIDTH = 7;
export const HOP_STOP_CIRCLE_RADIUS = 14;
export const HOP_STOP_CIRCLE_COLOR = '#d7ff58';
export const HOP_STOP_STROKE_COLOR = '#0d0f0c';
export const HOP_STOP_LABEL_COLOR = '#0d0f0c';

/**
 * Toast notification constants
 */
export const OUTSIDE_ZONE_TOAST_MESSAGE =
  'Not covered yet — PEG is currently live in 16 MMR zones.';
export const TIER1_FOG_TOAST_MESSAGE =
  'Not available here yet — PEG is live in Mumbai MMR, with Pune & Bengaluru coming soon.';
export const TOAST_AUTO_DISMISS_MS = 1500;

/**
 * Computes MapLibre viewport padding above the mobile BottomSheet for peek and mid snap points.
 */
export function computeMobileCameraPadding(
  sheetSnap: Exclude<SheetSnap, 'full'>,
  viewportHeight: number
): PaddingOptions {
  if (sheetSnap === 'peek') {
    return { top: 72, bottom: 130, left: 16, right: 16 };
  }
  return {
    top: 72,
    bottom: Math.round(viewportHeight * 0.45) + 64,
    left: 16,
    right: 16,
  };
}
