/**
 * Coordinate, camera, style, and bounding box constants for MapLibre GL in PEG.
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
