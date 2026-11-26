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
 * OpenFreeMap vector tile style endpoints.
 * Free, open, OpenStreetMap-backed vector tiles with dark mode default.
 */
export const OPENFREEMAP_DARK_STYLE = 'https://tiles.openfreemap.org/styles/dark';
export const OPENFREEMAP_LIBERTY_STYLE = 'https://tiles.openfreemap.org/styles/liberty';
export const OPENFREEMAP_POSITRON_STYLE = 'https://tiles.openfreemap.org/styles/positron';
export const DEFAULT_MAP_STYLE = OPENFREEMAP_DARK_STYLE;

/**
 * Coverage GeoJSON source IDs
 */
export const COVERAGE_MASK_SOURCE_ID = 'coverage-mask-source';
export const ZONES_SOURCE_ID = 'zones-source';
export const COMING_SOON_SOURCE_ID = 'coming-soon-source';

/**
 * Coverage MapLibre layer IDs
 */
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
export const GREY_MASK_OPACITY = 0.3;
export const ZONE_FILL_OPACITY = 0.05;
export const ZONE_BORDER_COLOR = '#d7ff58';
export const ZONE_BORDER_CASING_COLOR = 'rgba(215, 255, 88, 0.16)';
export const ZONE_FILL_COLOR = '#d7ff58';
export const ZONE_ACTIVE_FILL_OPACITY = 0.12;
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
export const HOP_STOPS_CIRCLE_LAYER_ID = 'hop-stops-circle';
export const HOP_STOPS_LABEL_LAYER_ID = 'hop-stops-label';

/**
 * Hop Route styling constants
 */
export const HOP_ROUTE_COLOR = '#d7ff58';
export const HOP_ROUTE_CASING_COLOR = '#0d0f0c';
export const HOP_ROUTE_LINE_WIDTH = 3.5;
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
export const TOAST_AUTO_DISMISS_MS = 1500;
