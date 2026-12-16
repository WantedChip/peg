import type { Map as MapLibreMap, MapMouseEvent, PaddingOptions } from 'maplibre-gl';
import type { FeatureCollection, LineString, Polygon, MultiPolygon } from 'geojson';
import rawZonesData from './zones.geojson';
import rawCitiesData from './cities.geojson';
import type { Venue, DryDayItem } from '../../core/types';
import { MOCK_ZONES } from '../../../fixtures';
import { getTimingStatus, isDryDay } from '../ui/timingUtils';
import { computeGeometryBbox, type AreaSearchResult } from '../api/geocoder';
import {
  FOG_HATCH_DARK_ID,
  FOG_HATCH_LIGHT_ID,
  VENUE_PILL_OPEN_ID,
  VENUE_PILL_SELECTED_ID,
  VENUE_PILL_CLOSED_ID,
} from './sprites';
import {
  COVERAGE_MASK_SOURCE_ID,
  EXPANSION_VEIL_SOURCE_ID,
  CITIES_BOUNDARY_SOURCE_ID,
  ZONES_SOURCE_ID,
  ZONES_CENTROIDS_SOURCE_ID,
  COMING_SOON_SOURCE_ID,
  FOG_WORLD_FILL_LAYER_ID,
  FOG_WORLD_PATTERN_LAYER_ID,
  EXPANSION_VEIL_LAYER_ID,
  CITY_FOG_BORDER_LAYER_ID,
  ZONE_FILL_LAYER_ID,
  ZONE_BORDER_CASING_LAYER_ID,
  ZONE_BORDERS_LAYER_ID,
  ZONE_ACTIVE_FILL_LAYER_ID,
  ZONE_ACTIVE_BORDER_LAYER_ID,
  ZONE_LABELS_LAYER_ID,
  COMING_SOON_LAYER_ID,
  FOG_WORLD_OPACITY,
  FOG_WORLD_PATTERN_OPACITY,
  EXPANSION_VEIL_OPACITY,
  ZONE_FILL_OPACITY,
  ZONE_BORDER_COLOR,
  ZONE_BORDER_CASING_COLOR,
  ZONE_FILL_COLOR,
  ZONE_ACTIVE_FILL_OPACITY,
  ZONE_LABEL_COLOR,
  COMING_SOON_COLOR,
  SEARCHED_AREA_SOURCE_ID,
  SEARCHED_AREA_FILL_LAYER_ID,
  SEARCHED_AREA_CASING_LAYER_ID,
  SEARCHED_AREA_BORDER_LAYER_ID,
  VENUE_PINS_SOURCE_ID,
  VENUE_CLUSTERS_GLOW_LAYER_ID,
  VENUE_CLUSTERS_CIRCLE_LAYER_ID,
  VENUE_CLUSTERS_COUNT_LAYER_ID,
  VENUE_PINS_HH_PULSE_LAYER_ID,
  VENUE_PINS_SELECTED_RING_LAYER_ID,
  VENUE_PINS_CIRCLE_LAYER_ID,
  VENUE_PINS_LABEL_LAYER_ID,
  HOP_ROUTE_SOURCE_ID,
  HOP_STOPS_SOURCE_ID,
  HOP_ROUTE_CASING_LAYER_ID,
  HOP_ROUTE_LINE_LAYER_ID,
  HOP_ROUTE_FLOW_LAYER_ID,
  HOP_STOPS_CIRCLE_LAYER_ID,
  HOP_STOPS_LABEL_LAYER_ID,
  HOP_ROUTE_COLOR,
  HOP_ROUTE_CASING_COLOR,
  HOP_ROUTE_LINE_WIDTH,
  HOP_ROUTE_CASING_WIDTH,
  HOP_STOP_CIRCLE_RADIUS,
  HOP_STOP_CIRCLE_COLOR,
  HOP_STOP_STROKE_COLOR,
  HOP_STOP_LABEL_COLOR,
  MAP_FONT_MONO,
  MAP_FONT_DISPLAY,
} from './constants';
import {
  computeCityFogMask,
  computeExpansionVeilMask,
  createComingSoonGeoJson,
  createZonesCentroidsGeoJson,
  findZoneAtPoint,
  type ZoneMatchResult,
} from './mask';

export interface CoverageLayersOptions {
  zones?: FeatureCollection<Polygon>;
  cities?: FeatureCollection<Polygon>;
  onOutsideZoneClick?: (coords: [number, number]) => void;
  onZoneClick?: (zone: ZoneMatchResult) => void;
}

/**
 * Checks whether the MapLibre style JSON has been parsed (`getStyle().layers` exists),
 * regardless of whether external network tiles have finished downloading.
 * Falls back to `true` for lightweight unit-test mocks that omit `getStyle()`.
 */
export function isMapStyleReady(map: MapLibreMap): boolean {
  try {
    if (typeof map.getStyle === 'function') {
      const style = map.getStyle();
      return Boolean(style && Array.isArray(style.layers));
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Updates paint properties on all PEG custom overlay layers so theme switches
 * apply synchronously alongside the base map style without stale dark/light hexes.
 */
export function applyOverlayTheme(map: MapLibreMap, theme: 'dark' | 'light'): void {
  if (typeof map.getLayer !== 'function' || typeof map.setPaintProperty !== 'function') {
    return;
  }

  const isLight = theme === 'light';
  const setPaint = (
    layerId: string,
    prop: Parameters<MapLibreMap['setPaintProperty']>[1],
    value: Parameters<MapLibreMap['setPaintProperty']>[2]
  ) => {
    try {
      if (map.getLayer(layerId)) {
        map.setPaintProperty(layerId, prop, value);
      }
    } catch {
      // Ignore non-fatal style races
    }
  };

  setPaint(FOG_WORLD_FILL_LAYER_ID, 'fill-color', isLight ? '#e7e4d8' : '#090b08');
  setPaint(FOG_WORLD_FILL_LAYER_ID, 'fill-opacity', isLight ? 0.72 : FOG_WORLD_OPACITY);
  setPaint(
    FOG_WORLD_PATTERN_LAYER_ID,
    'fill-pattern',
    isLight ? FOG_HATCH_LIGHT_ID : FOG_HATCH_DARK_ID
  );
  setPaint(EXPANSION_VEIL_LAYER_ID, 'fill-color', isLight ? '#f0eee5' : '#0d0f0c');
  setPaint(
    CITY_FOG_BORDER_LAYER_ID,
    'line-color',
    isLight ? 'rgba(17, 20, 15, 0.25)' : 'rgba(215, 255, 88, 0.35)'
  );
  setPaint(
    ZONE_BORDER_CASING_LAYER_ID,
    'line-color',
    isLight ? 'rgba(251, 250, 244, 0.7)' : ZONE_BORDER_CASING_COLOR
  );
  setPaint(ZONE_BORDERS_LAYER_ID, 'line-color', isLight ? '#11140f' : ZONE_BORDER_COLOR);
  setPaint(ZONE_ACTIVE_FILL_LAYER_ID, 'fill-color', isLight ? '#11140f' : ZONE_FILL_COLOR);
  setPaint(ZONE_ACTIVE_FILL_LAYER_ID, 'fill-opacity', isLight ? 0.02 : 0.055);
  setPaint(ZONE_ACTIVE_BORDER_LAYER_ID, 'line-color', isLight ? '#11140f' : ZONE_BORDER_COLOR);
  setPaint(ZONE_LABELS_LAYER_ID, 'text-color', ZONE_LABEL_COLOR);
  setPaint(ZONE_LABELS_LAYER_ID, 'text-halo-color', isLight ? '#11140f' : '#0d0f0c');
  setPaint(COMING_SOON_LAYER_ID, 'text-color', isLight ? '#595b52' : COMING_SOON_COLOR);
  setPaint(COMING_SOON_LAYER_ID, 'text-halo-color', isLight ? '#fbfaf4' : '#0d0f0c');
  setPaint(VENUE_CLUSTERS_GLOW_LAYER_ID, 'circle-color', isLight ? '#11140f' : '#d7ff58');
  setPaint(VENUE_CLUSTERS_GLOW_LAYER_ID, 'circle-opacity', isLight ? 0.14 : 0.22);
  setPaint(VENUE_CLUSTERS_CIRCLE_LAYER_ID, 'circle-color', isLight ? '#11140f' : '#d7ff58');
  setPaint(
    VENUE_CLUSTERS_CIRCLE_LAYER_ID,
    'circle-stroke-color',
    isLight ? '#d7ff58' : '#0d0f0c'
  );
  setPaint(VENUE_CLUSTERS_COUNT_LAYER_ID, 'text-color', isLight ? '#d7ff58' : '#0d0f0c');
  setPaint(VENUE_PINS_HH_PULSE_LAYER_ID, 'circle-stroke-color', isLight ? '#b93217' : '#d7ff58');
  setPaint(VENUE_PINS_CIRCLE_LAYER_ID, 'circle-stroke-color', isLight ? '#11140f' : '#0d0f0c');
  setPaint(VENUE_PINS_CIRCLE_LAYER_ID, 'circle-color', [
    'case',
    ['==', ['get', 'isSelected'], true],
    '#ff7659',
    ['==', ['get', 'pinState'], 'open'],
    '#d7ff58',
    ['==', ['get', 'pinState'], 'closed'],
    '#77796f',
    isLight ? '#595b52' : '#9ba092',
  ]);
  setPaint(VENUE_PINS_LABEL_LAYER_ID, 'text-color', [
    'case',
    ['==', ['get', 'isSelected'], true],
    '#0d0f0c',
    ['==', ['get', 'pinState'], 'open'],
    '#0d0f0c',
    '#9ba092',
  ]);
  setPaint(HOP_ROUTE_CASING_LAYER_ID, 'line-color', isLight ? '#11140f' : HOP_ROUTE_CASING_COLOR);
  setPaint(HOP_ROUTE_FLOW_LAYER_ID, 'line-color', isLight ? '#fbfaf4' : '#0d0f0c');
  setPaint(HOP_STOPS_CIRCLE_LAYER_ID, 'circle-stroke-color', isLight ? '#11140f' : HOP_STOP_STROKE_COLOR);
}

/**
 * Computes a smooth continuous 3D pitch angle directly from zoom level during
 * interactive zoom gestures (`0°` at <= 12.5 ramping smoothly to `50°` at >= 14.0).
 */
export function computeContinuousAutoPitch(currentZoom: number, is3DEnabled: boolean): number {
  if (!is3DEnabled) return 0;
  const t = Math.max(0, Math.min(1, (currentZoom - 12.5) / 1.5));
  const smoothT = t * t * (3 - 2 * t);
  return Math.round(smoothT * 50 * 10) / 10;
}

/**
 * Computes the next automatic 3D pitch transition on zoom-end with wide hysteresis
 * (tilting up at >= 13.5 and flattening at <= 12.2) without rotating bearing on scroll wheel.
 */
export function computeZoomAutoPitchTarget(
  currentZoom: number,
  currentPitch: number,
  is3DEnabled: boolean
): number | null {
  if (currentZoom >= 13.5 && is3DEnabled && currentPitch < 5) {
    return 50;
  }
  if (currentZoom <= 12.2 && currentPitch > 5) {
    return 0;
  }
  return null;
}

/**
 * Computes the next MapLibre camera transition for toggling between flat 2D and tilted isometric 3D mode.
 */
export function computeNext3DCameraOptions(
  currentPitch: number,
  currentZoom: number
):
  | { enabled: false; pitch: 0; bearing: 0; duration: number }
  | { enabled: true; pitch: 55; bearing: -18; zoom: number; duration: number } {
  if (currentPitch > 5) {
    return {
      enabled: false,
      pitch: 0,
      bearing: 0,
      duration: 450,
    };
  }
  return {
    enabled: true,
    pitch: 55,
    bearing: -18,
    zoom: Math.max(currentZoom, 14.5),
    duration: 550,
  };
}

/**
 * Registers the 16 MMR coverage zones, inverted world mask, and coming soon layers
 * onto an active MapLibre GL instance.
 */
export function setupCoverageLayers(
  map: MapLibreMap,
  options: CoverageLayersOptions = {}
): () => void {
  if (!isMapStyleReady(map)) {
    return () => {};
  }
  const zonesData = (options.zones || rawZonesData) as FeatureCollection<Polygon>;
  const citiesData = (options.cities || rawCitiesData) as FeatureCollection<Polygon>;
  const maskData = computeCityFogMask(citiesData);
  const expansionVeilData = computeExpansionVeilMask(citiesData, zonesData);
  const comingSoonData = createComingSoonGeoJson();

  const labelBeforeId =
    typeof map.getLayer === 'function' && map.getLayer('peg-road-label')
      ? 'peg-road-label'
      : undefined;

  const addLayerOrdered = (layer: Parameters<MapLibreMap['addLayer']>[0], beforeId?: string) => {
    if (beforeId) {
      map.addLayer(layer, beforeId);
    } else {
      map.addLayer(layer);
    }
  };

  // 1. Tier-1 Full Fog-of-War (Rest of India / World outside Mumbai MMR, Pune & Bengaluru)
  if (!map.getSource(COVERAGE_MASK_SOURCE_ID)) {
    map.addSource(COVERAGE_MASK_SOURCE_ID, {
      type: 'geojson',
      data: maskData,
    });
  }

  if (!map.getLayer(FOG_WORLD_FILL_LAYER_ID)) {
    addLayerOrdered(
      {
        id: FOG_WORLD_FILL_LAYER_ID,
        type: 'fill',
        source: COVERAGE_MASK_SOURCE_ID,
        paint: {
          'fill-color': '#090b08',
          'fill-opacity': FOG_WORLD_OPACITY,
        },
      },
      labelBeforeId
    );
  }

  if (!map.getLayer(FOG_WORLD_PATTERN_LAYER_ID)) {
    addLayerOrdered(
      {
        id: FOG_WORLD_PATTERN_LAYER_ID,
        type: 'fill',
        source: COVERAGE_MASK_SOURCE_ID,
        paint: {
          'fill-pattern': FOG_HATCH_DARK_ID,
          'fill-opacity': FOG_WORLD_PATTERN_OPACITY,
        },
      },
      labelBeforeId
    );
  }

  // 2. Tier-2 Soft Coming-Soon Veil (Unlaunched Mumbai MMR + Pune + Bengaluru)
  if (!map.getSource(EXPANSION_VEIL_SOURCE_ID)) {
    map.addSource(EXPANSION_VEIL_SOURCE_ID, {
      type: 'geojson',
      data: expansionVeilData,
    });
  }

  if (!map.getLayer(EXPANSION_VEIL_LAYER_ID)) {
    addLayerOrdered(
      {
        id: EXPANSION_VEIL_LAYER_ID,
        type: 'fill',
        source: EXPANSION_VEIL_SOURCE_ID,
        paint: {
          'fill-color': '#0d0f0c',
          'fill-opacity': EXPANSION_VEIL_OPACITY,
        },
      },
      labelBeforeId
    );
  }

  // Subtle dashed perimeter along Mumbai MMR / Pune / Bengaluru fog cutout edge
  if (!map.getSource(CITIES_BOUNDARY_SOURCE_ID)) {
    map.addSource(CITIES_BOUNDARY_SOURCE_ID, {
      type: 'geojson',
      data: citiesData,
    });
  }

  if (!map.getLayer(CITY_FOG_BORDER_LAYER_ID)) {
    addLayerOrdered(
      {
        id: CITY_FOG_BORDER_LAYER_ID,
        type: 'line',
        source: CITIES_BOUNDARY_SOURCE_ID,
        layout: {
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': 'rgba(215, 255, 88, 0.35)',
          'line-width': ['interpolate', ['linear'], ['zoom'], 6, 1.2, 11, 2.0],
          'line-dasharray': [3, 3],
        },
      },
      labelBeforeId
    );
  }

  // 3. Tier-3 16 Live MMR Zones (Clear of fog, dotted/dashed glowing outlines)
  if (!map.getSource(ZONES_SOURCE_ID)) {
    map.addSource(ZONES_SOURCE_ID, {
      type: 'geojson',
      data: zonesData,
    });
  }

  const zonesCentroidsData = createZonesCentroidsGeoJson(zonesData);
  if (!map.getSource(ZONES_CENTROIDS_SOURCE_ID)) {
    map.addSource(ZONES_CENTROIDS_SOURCE_ID, {
      type: 'geojson',
      data: zonesCentroidsData,
    });
  }

  if (!map.getLayer(ZONE_FILL_LAYER_ID)) {
    addLayerOrdered(
      {
        id: ZONE_FILL_LAYER_ID,
        type: 'fill',
        source: ZONES_SOURCE_ID,
        paint: {
          'fill-color': ZONE_FILL_COLOR,
          'fill-opacity': ZONE_FILL_OPACITY,
        },
      },
      labelBeforeId
    );
  }

  if (!map.getLayer(ZONE_ACTIVE_FILL_LAYER_ID)) {
    addLayerOrdered(
      {
        id: ZONE_ACTIVE_FILL_LAYER_ID,
        type: 'fill',
        source: ZONES_SOURCE_ID,
        filter: ['==', ['get', 'id'], ''],
        paint: {
          'fill-color': ZONE_FILL_COLOR,
          'fill-opacity': ZONE_ACTIVE_FILL_OPACITY,
        },
      },
      labelBeforeId
    );
  }

  if (!map.getLayer(ZONE_BORDER_CASING_LAYER_ID)) {
    addLayerOrdered(
      {
        id: ZONE_BORDER_CASING_LAYER_ID,
        type: 'line',
        source: ZONES_SOURCE_ID,
        layout: {
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': ZONE_BORDER_CASING_COLOR,
          'line-width': ['interpolate', ['linear'], ['zoom'], 8, 4.5, 12, 6.5, 16, 8.5],
          'line-dasharray': [0.15, 2.1],
        },
      },
      labelBeforeId
    );
  }

  if (!map.getLayer(ZONE_BORDERS_LAYER_ID)) {
    addLayerOrdered(
      {
        id: ZONE_BORDERS_LAYER_ID,
        type: 'line',
        source: ZONES_SOURCE_ID,
        layout: {
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': ZONE_BORDER_COLOR,
          'line-width': ['interpolate', ['linear'], ['zoom'], 8, 1.8, 12, 2.4, 16, 3.0],
          'line-opacity': 0.94,
          'line-dasharray': [0.15, 2.1],
        },
      },
      labelBeforeId
    );
  }

  if (!map.getLayer(ZONE_ACTIVE_BORDER_LAYER_ID)) {
    addLayerOrdered(
      {
        id: ZONE_ACTIVE_BORDER_LAYER_ID,
        type: 'line',
        source: ZONES_SOURCE_ID,
        filter: ['==', ['get', 'id'], ''],
        layout: {
          'line-cap': 'round',
          'line-join': 'round',
        },
        paint: {
          'line-color': ZONE_BORDER_COLOR,
          'line-width': ['interpolate', ['linear'], ['zoom'], 8, 2.2, 12, 2.9, 16, 3.8],
          'line-opacity': 0.98,
          'line-dasharray': [0.2, 1.8],
        },
      },
      labelBeforeId
    );
  }

  if (!map.getLayer(ZONE_LABELS_LAYER_ID)) {
    map.addLayer({
      id: ZONE_LABELS_LAYER_ID,
      type: 'symbol',
      source: ZONES_CENTROIDS_SOURCE_ID,
      minzoom: 10.2,
      maxzoom: 16.5,
      layout: {
        'symbol-sort-key': 0,
        'text-field': ['get', 'name'],
        'text-font': [MAP_FONT_DISPLAY],
        'text-size': ['interpolate', ['linear'], ['zoom'], 10.2, 13, 14, 19],
        'text-transform': 'uppercase',
        'text-letter-spacing': 0.08,
        'text-anchor': 'center',
        'text-allow-overlap': false,
      },
      paint: {
        'text-color': ZONE_LABEL_COLOR,
        'text-halo-color': '#0d0f0c',
        'text-halo-width': 2.8,
      },
    });
  }

  // 4. Coming Soon Source & Markers for Rest of Mumbai, Pune, and Bengaluru
  if (!map.getSource(COMING_SOON_SOURCE_ID)) {
    map.addSource(COMING_SOON_SOURCE_ID, {
      type: 'geojson',
      data: comingSoonData,
    });
  }

  if (!map.getLayer(COMING_SOON_LAYER_ID)) {
    map.addLayer({
      id: COMING_SOON_LAYER_ID,
      type: 'symbol',
      source: COMING_SOON_SOURCE_ID,
      layout: {
        'text-field': ['get', 'label'],
        'text-font': [MAP_FONT_DISPLAY],
        'text-size': 12,
        'text-letter-spacing': 0.08,
        'text-anchor': 'center',
        'text-allow-overlap': true,
      },
      paint: {
        'text-color': COMING_SOON_COLOR,
        'text-halo-color': '#0d0f0c',
        'text-halo-width': 1.8,
      },
    });
  }

  // 4. Interactive pointer feedback on hoverable live zones
  const onZoneEnter = () => {
    try {
      map.getCanvas().style.cursor = 'pointer';
    } catch {
      // Ignore if canvas is not attached in mock environments
    }
  };

  const onZoneLeave = () => {
    try {
      map.getCanvas().style.cursor = '';
    } catch {
      // Ignore
    }
  };

  map.on('mouseenter', ZONE_FILL_LAYER_ID, onZoneEnter);
  map.on('mouseleave', ZONE_FILL_LAYER_ID, onZoneLeave);

  // 5. Global click handler detecting taps inside vs. outside live coverage
  const onMapClick = (e: MapMouseEvent) => {
    // Yield to venue pin clicks when a pin sits directly under the pointer
    try {
      const pinHitLayers = [
        VENUE_PINS_CIRCLE_LAYER_ID,
        VENUE_CLUSTERS_CIRCLE_LAYER_ID,
        HOP_STOPS_CIRCLE_LAYER_ID,
      ].filter((id) => Boolean(map.getLayer(id)));
      if (typeof map.queryRenderedFeatures === 'function' && pinHitLayers.length > 0 && e.point) {
        const pinHits = map.queryRenderedFeatures(e.point, {
          layers: pinHitLayers,
        });
        if (pinHits && pinHits.length > 0) {
          return;
        }
      }
    } catch {
      // Ignore if layer not mounted
    }

    const coords: [number, number] = [e.lngLat.lng, e.lngLat.lat];
    const match = findZoneAtPoint(coords, zonesData);

    if (match.isInside) {
      options.onZoneClick?.(match);
    } else {
      options.onOutsideZoneClick?.(coords);
    }
  };

  map.on('click', onMapClick);

  // Return cleanup teardown
  return () => {
    try {
      map.off('mouseenter', ZONE_FILL_LAYER_ID, onZoneEnter);
      map.off('mouseleave', ZONE_FILL_LAYER_ID, onZoneLeave);
      map.off('click', onMapClick);
    } catch {
      // Clean up silently if map is already destroyed
    }
  };
}

/**
 * Highlights the active zone polygon and optionally fits camera bounds to it.
 */
export function updateActiveZoneHighlight(
  map: MapLibreMap,
  activeZoneId: string | null,
  options: {
    fitToZone?: boolean;
    zones?: FeatureCollection<Polygon | MultiPolygon>;
    pitch?: number;
    bearing?: number;
    padding?: number | PaddingOptions;
  } = {}
): void {
  const filterExpr: ['==', ['get', string], string] = ['==', ['get', 'id'], activeZoneId || ''];
  try {
    if (typeof map.setFilter === 'function') {
      if (map.getLayer(ZONE_ACTIVE_FILL_LAYER_ID)) {
        map.setFilter(ZONE_ACTIVE_FILL_LAYER_ID, filterExpr);
      }
      if (map.getLayer(ZONE_ACTIVE_BORDER_LAYER_ID)) {
        map.setFilter(ZONE_ACTIVE_BORDER_LAYER_ID, filterExpr);
      }
    }
  } catch {
    // Ignore non-fatal style race
  }

  if (options.fitToZone && activeZoneId) {
    const zonesCollection = (options.zones || rawZonesData) as FeatureCollection<
      Polygon | MultiPolygon
    >;
    const feature = zonesCollection.features.find(
      (f) => String(f.properties?.id || f.id || '') === activeZoneId
    );
    if (feature?.geometry && typeof map.fitBounds === 'function') {
      const [minLng, minLat, maxLng, maxLat] = computeGeometryBbox(feature.geometry);
      try {
        map.fitBounds(
          [
            [minLng, minLat],
            [maxLng, maxLat],
          ],
          {
            padding: options.padding ?? 64,
            maxZoom: 14,
            pitch: options.pitch ?? 0,
            bearing: options.bearing ?? 0,
            duration: 750,
          }
        );
      } catch {
        // Ignore in mock environments
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Google-Maps-Style Searched Area Boundary Overlay
// ---------------------------------------------------------------------------

export interface SearchedAreaLayersController {
  updateArea: (area: AreaSearchResult | null) => void;
  cleanup: () => void;
}

/**
 * Creates a GeoJSON FeatureCollection for the currently searched area boundary.
 */
export function createSearchedAreaGeoJson(area: AreaSearchResult | null): FeatureCollection {
  if (!area) {
    return {
      type: 'FeatureCollection',
      features: [],
    };
  }

  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        id: area.id,
        geometry: area.geometry,
        properties: {
          id: area.id,
          name: area.name,
          isLiveZone: area.isLiveZone,
          zoneId: area.zoneId ?? '',
        },
      },
    ],
  };
}

/**
 * Registers Google-Maps-style boundary highlight layers for searched areas/towns/cities.
 */
export function setupSearchedAreaLayers(
  map: MapLibreMap,
  initialArea: AreaSearchResult | null = null
): SearchedAreaLayersController {
  const ensureLayers = (area: AreaSearchResult | null) => {
    if (!isMapStyleReady(map)) return;

    try {
      const geojson = createSearchedAreaGeoJson(area);
      const existingSource = map.getSource(SEARCHED_AREA_SOURCE_ID) as
        | { setData: (data: unknown) => void }
        | undefined;
      if (existingSource && typeof existingSource.setData === 'function') {
        existingSource.setData(geojson);
      } else if (!map.getSource(SEARCHED_AREA_SOURCE_ID)) {
        map.addSource(SEARCHED_AREA_SOURCE_ID, {
          type: 'geojson',
          data: geojson,
        });
      }

      if (!map.getLayer(SEARCHED_AREA_FILL_LAYER_ID) && map.getSource(SEARCHED_AREA_SOURCE_ID)) {
        map.addLayer({
          id: SEARCHED_AREA_FILL_LAYER_ID,
          type: 'fill',
          source: SEARCHED_AREA_SOURCE_ID,
          paint: {
            'fill-color': 'rgba(255, 118, 89, 0.09)',
            'fill-opacity': 1,
          },
        });
      }

      if (!map.getLayer(SEARCHED_AREA_CASING_LAYER_ID) && map.getSource(SEARCHED_AREA_SOURCE_ID)) {
        map.addLayer({
          id: SEARCHED_AREA_CASING_LAYER_ID,
          type: 'line',
          source: SEARCHED_AREA_SOURCE_ID,
          layout: {
            'line-cap': 'round',
            'line-join': 'round',
          },
          paint: {
            'line-color': 'rgba(255, 118, 89, 0.28)',
            'line-width': 6,
          },
        });
      }

      if (!map.getLayer(SEARCHED_AREA_BORDER_LAYER_ID) && map.getSource(SEARCHED_AREA_SOURCE_ID)) {
        map.addLayer({
          id: SEARCHED_AREA_BORDER_LAYER_ID,
          type: 'line',
          source: SEARCHED_AREA_SOURCE_ID,
          layout: {
            'line-cap': 'round',
            'line-join': 'round',
          },
          paint: {
            'line-color': '#ff7659',
            'line-width': 2.5,
            'line-dasharray': [4, 2],
            'line-opacity': 0.95,
          },
        });
      }
    } catch {
      // Ignore non-fatal style races
    }
  };

  ensureLayers(initialArea);

  const cleanup = () => {
    try {
      if (map.getLayer(SEARCHED_AREA_BORDER_LAYER_ID)) {
        map.removeLayer(SEARCHED_AREA_BORDER_LAYER_ID);
      }
      if (map.getLayer(SEARCHED_AREA_CASING_LAYER_ID)) {
        map.removeLayer(SEARCHED_AREA_CASING_LAYER_ID);
      }
      if (map.getLayer(SEARCHED_AREA_FILL_LAYER_ID)) {
        map.removeLayer(SEARCHED_AREA_FILL_LAYER_ID);
      }
      if (map.getSource(SEARCHED_AREA_SOURCE_ID)) {
        map.removeSource(SEARCHED_AREA_SOURCE_ID);
      }
    } catch {
      // Ignore during teardown
    }
  };

  return {
    updateArea: (area: AreaSearchResult | null) => ensureLayers(area),
    cleanup,
  };
}

// ---------------------------------------------------------------------------
// Interactive Venue Pins Layers
// ---------------------------------------------------------------------------

export interface VenueHoverInfo {
  venue: Venue;
  zoneName: string;
  statusLabel: string;
  isOpen: boolean;
  isDryDay: boolean;
  x: number;
  y: number;
}

export interface SetupVenuePinsOptions {
  selectedVenueId?: string | null;
  referenceDate?: Date;
  dryDays?: DryDayItem[];
  is3DEnabled?: () => boolean;
  onVenueClick?: (venue: Venue) => void;
  onVenueHover?: (hoverInfo: VenueHoverInfo | null) => void;
}

export interface VenuePinsLayersController {
  updateVenues: (venues: Venue[], selectedVenueId?: string | null) => void;
  cleanup: () => void;
}

function resolveZoneDisplayName(zoneId: string): string {
  const match = MOCK_ZONES.find((z) => z.id === zoneId);
  if (match) return match.name;
  return zoneId.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Formats a concise single-line pill callout label so venue badges remain sleek
 * horizontal capsules rather than wrapping into tall multi-line rectangles.
 */
export function formatVenuePillLabel(name: string): string {
  const cleaned = name.replace(/\s*\(Test\)\s*/gi, '').trim();
  if (cleaned.length <= 20) return cleaned;
  const truncated = cleaned.slice(0, 19);
  const lastSpace = truncated.lastIndexOf(' ');
  if (lastSpace >= 10) {
    return `${truncated.slice(0, lastSpace)}…`;
  }
  return `${truncated.trimEnd()}…`;
}

/**
 * Creates a GeoJSON FeatureCollection of venue Point features with status & selection metadata.
 */
export function createVenuePinsGeoJson(
  venues: Venue[],
  selectedVenueId?: string | null,
  referenceDate?: Date,
  dryDays?: DryDayItem[]
): FeatureCollection {
  const isDryActive = isDryDay(referenceDate ?? new Date(), dryDays);

  const features = venues
    .filter(
      (v) =>
        typeof v.lat === 'number' &&
        typeof v.lng === 'number' &&
        Number.isFinite(v.lat) &&
        Number.isFinite(v.lng) &&
        v.lat >= -90 &&
        v.lat <= 90 &&
        v.lng >= -180 &&
        v.lng <= 180
    )
    .map((venue) => {
      const timing = getTimingStatus(venue.hours, referenceDate, 60, isDryActive);
      const hasHappyHour = Boolean(venue.happy_hours && venue.happy_hours.length > 0);
      const pinState =
        timing.isOpen || (hasHappyHour && timing.status === 'unknown')
          ? 'open'
          : timing.status === 'closed' || timing.isDryDay
            ? 'closed'
            : 'unknown';

      return {
        type: 'Feature' as const,
        id: venue.id,
        geometry: {
          type: 'Point' as const,
          coordinates: [venue.lng, venue.lat],
        },
        properties: {
          id: venue.id,
          name: venue.name,
          pillLabel: formatVenuePillLabel(venue.name),
          zoneId: venue.zone_id,
          zoneName: resolveZoneDisplayName(venue.zone_id),
          type: venue.type,
          costForTwoInr: venue.cost_for_two_inr ?? null,
          isSelected: venue.id === selectedVenueId,
          pinState,
          hasHappyHour,
          statusLabel: timing.label,
          isOpen: timing.isOpen,
          isDryDay: Boolean(timing.isDryDay),
        },
      };
    });

  return {
    type: 'FeatureCollection',
    features,
  };
}

/**
 * Registers interactive venue pin layers (circle markers, selected coral halo, zoom-gated labels)
 * and click/hover listeners onto an active MapLibre GL instance.
 */
export function setupVenuePinsLayers(
  map: MapLibreMap,
  initialVenues: Venue[] = [],
  options: SetupVenuePinsOptions = {}
): VenuePinsLayersController {
  let venuesById = new globalThis.Map<string, Venue>(initialVenues.map((v) => [v.id, v]));
  let currentVenues = [...initialVenues];
  let currentSelectedId = options.selectedVenueId ?? null;
  const onVenueClickRef = { current: options.onVenueClick };
  const onVenueHoverRef = { current: options.onVenueHover };

  const ensureLayers = (venues: Venue[], selectedVenueId: string | null = currentSelectedId) => {
    currentVenues = [...venues];
    currentSelectedId = selectedVenueId;
    venuesById = new globalThis.Map(venues.map((v) => [v.id, v]));

    if (!isMapStyleReady(map)) return;

    try {
      const pinsData = createVenuePinsGeoJson(
        venues,
        selectedVenueId,
        options.referenceDate,
        options.dryDays
      );

      const existingSource = map.getSource(VENUE_PINS_SOURCE_ID) as
        | { setData: (data: unknown) => void }
        | undefined;
      if (existingSource && typeof existingSource.setData === 'function') {
        existingSource.setData(pinsData);
      } else if (!map.getSource(VENUE_PINS_SOURCE_ID)) {
        map.addSource(VENUE_PINS_SOURCE_ID, {
          type: 'geojson',
          data: pinsData,
          cluster: true,
          clusterMaxZoom: 13,
          clusterRadius: 46,
          clusterProperties: {
            openCount: ['+', ['case', ['==', ['get', 'pinState'], 'open'], 1, 0]],
            happyHourCount: ['+', ['case', ['==', ['get', 'hasHappyHour'], true], 1, 0]],
          },
        });
      }

      if (!map.getLayer(VENUE_CLUSTERS_GLOW_LAYER_ID) && map.getSource(VENUE_PINS_SOURCE_ID)) {
        map.addLayer({
          id: VENUE_CLUSTERS_GLOW_LAYER_ID,
          type: 'circle',
          source: VENUE_PINS_SOURCE_ID,
          filter: ['has', 'point_count'],
          paint: {
            'circle-color': '#d7ff58',
            'circle-radius': ['step', ['get', 'point_count'], 22, 10, 26, 25, 30],
            'circle-opacity': 0.22,
            'circle-blur': 0.6,
          },
        });
      }

      if (!map.getLayer(VENUE_CLUSTERS_CIRCLE_LAYER_ID) && map.getSource(VENUE_PINS_SOURCE_ID)) {
        map.addLayer({
          id: VENUE_CLUSTERS_CIRCLE_LAYER_ID,
          type: 'circle',
          source: VENUE_PINS_SOURCE_ID,
          filter: ['has', 'point_count'],
          paint: {
            'circle-color': '#d7ff58',
            'circle-radius': ['step', ['get', 'point_count'], 15, 10, 18, 25, 22],
            'circle-stroke-width': 2.5,
            'circle-stroke-color': '#0d0f0c',
          },
        });
      }

      if (!map.getLayer(VENUE_CLUSTERS_COUNT_LAYER_ID) && map.getSource(VENUE_PINS_SOURCE_ID)) {
        map.addLayer({
          id: VENUE_CLUSTERS_COUNT_LAYER_ID,
          type: 'symbol',
          source: VENUE_PINS_SOURCE_ID,
          filter: ['has', 'point_count'],
          layout: {
            'text-field': ['get', 'point_count_abbreviated'],
            'text-font': [MAP_FONT_MONO],
            'text-size': 13,
            'text-allow-overlap': true,
            'text-ignore-placement': true,
          },
          paint: {
            'text-color': '#0d0f0c',
          },
        });
      }

      if (!map.getLayer(VENUE_PINS_HH_PULSE_LAYER_ID) && map.getSource(VENUE_PINS_SOURCE_ID)) {
        map.addLayer({
          id: VENUE_PINS_HH_PULSE_LAYER_ID,
          type: 'circle',
          source: VENUE_PINS_SOURCE_ID,
          filter: [
            'all',
            ['!', ['has', 'point_count']],
            ['==', ['get', 'hasHappyHour'], true],
            ['==', ['get', 'isOpen'], true],
          ],
          paint: {
            'circle-radius': 12,
            'circle-color': 'rgba(215, 255, 88, 0)',
            'circle-stroke-width': 2,
            'circle-stroke-color': '#d7ff58',
            'circle-stroke-opacity': 0.5,
          },
        });
      }

      if (
        !map.getLayer(VENUE_PINS_SELECTED_RING_LAYER_ID) &&
        map.getSource(VENUE_PINS_SOURCE_ID)
      ) {
        map.addLayer({
          id: VENUE_PINS_SELECTED_RING_LAYER_ID,
          type: 'circle',
          source: VENUE_PINS_SOURCE_ID,
          filter: ['all', ['!', ['has', 'point_count']], ['==', ['get', 'isSelected'], true]],
          paint: {
            'circle-radius': 16,
            'circle-color': 'rgba(255, 118, 89, 0.24)',
            'circle-stroke-width': 2.5,
            'circle-stroke-color': '#ff7659',
          },
        });
      }

      if (!map.getLayer(VENUE_PINS_CIRCLE_LAYER_ID) && map.getSource(VENUE_PINS_SOURCE_ID)) {
        map.addLayer({
          id: VENUE_PINS_CIRCLE_LAYER_ID,
          type: 'circle',
          source: VENUE_PINS_SOURCE_ID,
          filter: ['!', ['has', 'point_count']],
          paint: {
            'circle-radius': [
              'case',
              ['==', ['get', 'isSelected'], true],
              9.5,
              ['==', ['get', 'pinState'], 'open'],
              7.5,
              ['==', ['get', 'pinState'], 'closed'],
              5.5,
              6.5,
            ],
            'circle-color': [
              'case',
              ['==', ['get', 'isSelected'], true],
              '#ff7659',
              ['==', ['get', 'pinState'], 'open'],
              '#d7ff58',
              ['==', ['get', 'pinState'], 'closed'],
              '#77796f',
              '#9ba092',
            ],
            'circle-stroke-width': 2.5,
            'circle-stroke-color': '#0d0f0c',
            'circle-opacity': 0.96,
          },
        });
      }

      if (!map.getLayer(VENUE_PINS_LABEL_LAYER_ID) && map.getSource(VENUE_PINS_SOURCE_ID)) {
        map.addLayer({
          id: VENUE_PINS_LABEL_LAYER_ID,
          type: 'symbol',
          source: VENUE_PINS_SOURCE_ID,
          minzoom: 13.5,
          filter: ['!', ['has', 'point_count']],
          layout: {
            'symbol-sort-key': [
              'case',
              ['==', ['get', 'isSelected'], true],
              0,
              ['==', ['get', 'pinState'], 'open'],
              1,
              2,
            ],
            'icon-image': [
              'case',
              ['==', ['get', 'isSelected'], true],
              VENUE_PILL_SELECTED_ID,
              ['==', ['get', 'pinState'], 'open'],
              VENUE_PILL_OPEN_ID,
              VENUE_PILL_CLOSED_ID,
            ],
            'icon-text-fit': 'both',
            'icon-text-fit-padding': [3, 9, 5, 9],
            'text-field': ['coalesce', ['get', 'pillLabel'], ['get', 'name']],
            'text-font': [MAP_FONT_MONO],
            'text-size': 10,
            'text-max-width': 40,
            'text-transform': 'uppercase',
            'text-letter-spacing': 0.04,
            'text-anchor': 'bottom',
            'text-offset': [0, -1.1],
            'text-allow-overlap': false,
            'text-optional': true,
          },
          paint: {
            'text-color': [
              'case',
              ['==', ['get', 'isSelected'], true],
              '#0d0f0c',
              ['==', ['get', 'pinState'], 'open'],
              '#0d0f0c',
              '#b4baab',
            ],
          },
        });
      }
    } catch {
      // Ignore non-fatal style races
    }
  };

  ensureLayers(initialVenues, currentSelectedId);

  const emitHoverFromEvent = (
    e: MapMouseEvent & { features?: Array<{ properties?: Record<string, unknown> }> }
  ) => {
    const feature = e.features?.[0];
    if (!feature?.properties) return;
    const id = String(feature.properties.id || '');
    const venue = venuesById.get(id);
    if (!venue) return;

    onVenueHoverRef.current?.({
      venue,
      zoneName: String(feature.properties.zoneName || resolveZoneDisplayName(venue.zone_id)),
      statusLabel: String(feature.properties.statusLabel || ''),
      isOpen: Boolean(feature.properties.isOpen),
      isDryDay: Boolean(feature.properties.isDryDay),
      x: e.point?.x ?? 0,
      y: e.point?.y ?? 0,
    });
  };

  const onPinEnter = (
    e: MapMouseEvent & { features?: Array<{ properties?: Record<string, unknown> }> }
  ) => {
    try {
      map.getCanvas().style.cursor = 'pointer';
    } catch {
      // Ignore
    }
    emitHoverFromEvent(e);
  };

  const onPinMove = (
    e: MapMouseEvent & { features?: Array<{ properties?: Record<string, unknown> }> }
  ) => {
    emitHoverFromEvent(e);
  };

  const onPinLeave = () => {
    try {
      map.getCanvas().style.cursor = '';
    } catch {
      // Ignore
    }
    onVenueHoverRef.current?.(null);
  };

  const onPinClick = (
    e: MapMouseEvent & { features?: Array<{ properties?: Record<string, unknown> }> }
  ) => {
    const feature = e.features?.[0];
    if (!feature?.properties) return;
    const id = String(feature.properties.id || '');
    const venue = venuesById.get(id) ?? currentVenues.find((v) => v.id === id);
    if (venue) {
      onVenueClickRef.current?.(venue);
    }
  };

  const onClusterEnter = () => {
    try {
      map.getCanvas().style.cursor = 'pointer';
    } catch {
      // Ignore
    }
  };

  const onClusterLeave = () => {
    try {
      map.getCanvas().style.cursor = '';
    } catch {
      // Ignore
    }
  };

  const onClusterClick = async (
    e: MapMouseEvent & {
      features?: Array<{
        properties?: Record<string, unknown>;
        geometry?: { type: string; coordinates?: unknown };
      }>;
    }
  ) => {
    const feature = e.features?.[0];
    if (!feature?.properties) return;
    const clusterId = Number(feature.properties.cluster_id);
    if (!Number.isFinite(clusterId)) return;

    const rawCoords = feature.geometry?.type === 'Point' ? feature.geometry.coordinates : undefined;
    const coords =
      Array.isArray(rawCoords) &&
      rawCoords.length >= 2 &&
      typeof rawCoords[0] === 'number' &&
      typeof rawCoords[1] === 'number'
        ? ([rawCoords[0], rawCoords[1]] as [number, number])
        : undefined;

    const source = map.getSource(VENUE_PINS_SOURCE_ID) as
      | { getClusterExpansionZoom?: (id: number) => Promise<number> }
      | undefined;

    if (!source || typeof source.getClusterExpansionZoom !== 'function') return;

    try {
      const expansionZoom = await source.getClusterExpansionZoom(clusterId);
      const is3D = options.is3DEnabled ? options.is3DEnabled() : true;
      const shouldTilt = is3D && expansionZoom >= 13;
      if (coords && typeof map.easeTo === 'function') {
        map.easeTo({
          center: coords,
          zoom: Math.min(expansionZoom + 0.6, 15.5),
          pitch: shouldTilt ? 55 : 0,
          bearing: shouldTilt ? -18 : 0,
          duration: 550,
        });
      }
    } catch {
      // Ignore non-fatal cluster expansion failures
    }
  };

  try {
    map.on('mouseenter', VENUE_PINS_CIRCLE_LAYER_ID, onPinEnter);
    map.on('mousemove', VENUE_PINS_CIRCLE_LAYER_ID, onPinMove);
    map.on('mouseleave', VENUE_PINS_CIRCLE_LAYER_ID, onPinLeave);
    map.on('click', VENUE_PINS_CIRCLE_LAYER_ID, onPinClick);
    map.on('mouseenter', VENUE_CLUSTERS_CIRCLE_LAYER_ID, onClusterEnter);
    map.on('mouseleave', VENUE_CLUSTERS_CIRCLE_LAYER_ID, onClusterLeave);
    map.on('click', VENUE_CLUSTERS_CIRCLE_LAYER_ID, onClusterClick);
  } catch {
    // Ignore in mock/non-DOM environments
  }

  // Lightweight Happy Hour radar pulse animation loop
  let rafId: number | null = null;
  let pulseCleanedUp = false;
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const shouldAnimatePulse =
    !prefersReducedMotion &&
    typeof window !== 'undefined' &&
    typeof requestAnimationFrame === 'function' &&
    typeof map.setPaintProperty === 'function' &&
    typeof map.getLayer === 'function';

  if (shouldAnimatePulse) {
    const PERIOD_MS = 2000;
    const stepPulse = (now: number) => {
      if (pulseCleanedUp) return;
      if (typeof document === 'undefined' || !document.hidden) {
        const t = (now % PERIOD_MS) / PERIOD_MS;
        const radius = 9 + t * 9;
        const opacity = Math.max(0, 0.65 * (1 - t));
        try {
          if (map.getLayer(VENUE_PINS_HH_PULSE_LAYER_ID)) {
            map.setPaintProperty(VENUE_PINS_HH_PULSE_LAYER_ID, 'circle-radius', radius);
            map.setPaintProperty(VENUE_PINS_HH_PULSE_LAYER_ID, 'circle-stroke-opacity', opacity);
          }
        } catch {
          // Ignore non-fatal style races
        }
      }
      rafId = requestAnimationFrame(stepPulse);
    };
    rafId = requestAnimationFrame(stepPulse);
  }

  const cleanup = () => {
    pulseCleanedUp = true;
    if (rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    try {
      map.off('mouseenter', VENUE_PINS_CIRCLE_LAYER_ID, onPinEnter);
      map.off('mousemove', VENUE_PINS_CIRCLE_LAYER_ID, onPinMove);
      map.off('mouseleave', VENUE_PINS_CIRCLE_LAYER_ID, onPinLeave);
      map.off('click', VENUE_PINS_CIRCLE_LAYER_ID, onPinClick);
      map.off('mouseenter', VENUE_CLUSTERS_CIRCLE_LAYER_ID, onClusterEnter);
      map.off('mouseleave', VENUE_CLUSTERS_CIRCLE_LAYER_ID, onClusterLeave);
      map.off('click', VENUE_CLUSTERS_CIRCLE_LAYER_ID, onClusterClick);

      if (map.getLayer(VENUE_PINS_LABEL_LAYER_ID)) {
        map.removeLayer(VENUE_PINS_LABEL_LAYER_ID);
      }
      if (map.getLayer(VENUE_PINS_CIRCLE_LAYER_ID)) {
        map.removeLayer(VENUE_PINS_CIRCLE_LAYER_ID);
      }
      if (map.getLayer(VENUE_PINS_SELECTED_RING_LAYER_ID)) {
        map.removeLayer(VENUE_PINS_SELECTED_RING_LAYER_ID);
      }
      if (map.getLayer(VENUE_PINS_HH_PULSE_LAYER_ID)) {
        map.removeLayer(VENUE_PINS_HH_PULSE_LAYER_ID);
      }
      if (map.getLayer(VENUE_CLUSTERS_COUNT_LAYER_ID)) {
        map.removeLayer(VENUE_CLUSTERS_COUNT_LAYER_ID);
      }
      if (map.getLayer(VENUE_CLUSTERS_CIRCLE_LAYER_ID)) {
        map.removeLayer(VENUE_CLUSTERS_CIRCLE_LAYER_ID);
      }
      if (map.getLayer(VENUE_CLUSTERS_GLOW_LAYER_ID)) {
        map.removeLayer(VENUE_CLUSTERS_GLOW_LAYER_ID);
      }
      if (map.getSource(VENUE_PINS_SOURCE_ID)) {
        map.removeSource(VENUE_PINS_SOURCE_ID);
      }
    } catch {
      // Ignore during teardown
    }
  };

  return {
    updateVenues: (venues: Venue[], selectedVenueId?: string | null) =>
      ensureLayers(venues, selectedVenueId),
    cleanup,
  };
}

// ---------------------------------------------------------------------------
// Hop Route & Numbered Stop Markers Layers
// ---------------------------------------------------------------------------

export interface HopStopLocation {
  lat: number;
  lng: number;
  name?: string;
  id?: string;
}

export interface SetupHopRouteOptions {
  routeGeometry?: LineString | null;
  onStopClick?: (stopIndex: number, venueId?: string) => void;
}

export interface HopRouteLayersController {
  updateStops: (stops: HopStopLocation[], routeGeometry?: LineString | null) => void;
  fitBounds: (stops?: HopStopLocation[]) => void;
  cleanup: () => void;
}

/**
 * Validates whether a location has finite, valid numeric latitude and longitude.
 */
function isValidLocation(loc: HopStopLocation): boolean {
  return (
    typeof loc.lat === 'number' &&
    typeof loc.lng === 'number' &&
    !Number.isNaN(loc.lat) &&
    !Number.isNaN(loc.lng) &&
    loc.lat >= -90 &&
    loc.lat <= 90 &&
    loc.lng >= -180 &&
    loc.lng <= 180
  );
}

/**
 * Creates GeoJSON FeatureCollection for the hop crawl route line.
 * Prefers road-following routeGeometry when available, falling back to a straight connector.
 */
export function createHopRouteGeoJson(
  stops: HopStopLocation[],
  routeGeometry?: LineString | null
): FeatureCollection {
  const validStops = stops.filter(isValidLocation);

  if (validStops.length < 2) {
    return {
      type: 'FeatureCollection',
      features: [],
    };
  }

  const hasRoadGeometry =
    Boolean(routeGeometry) &&
    routeGeometry?.type === 'LineString' &&
    Array.isArray(routeGeometry.coordinates) &&
    routeGeometry.coordinates.length >= 2;

  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        geometry: hasRoadGeometry
          ? (routeGeometry as LineString)
          : {
              type: 'LineString',
              coordinates: validStops.map((s) => [s.lng, s.lat]),
            },
        properties: {
          type: hasRoadGeometry ? 'hop-route-road' : 'hop-route-connector',
          stopCount: validStops.length,
        },
      },
    ],
  };
}

/**
 * Creates GeoJSON FeatureCollection for numbered stop pins on the map.
 * Each point feature includes 1-based stop number, name, and venueId.
 */
export function createHopStopsGeoJson(stops: HopStopLocation[]): FeatureCollection {
  const validStops = stops.filter(isValidLocation);

  return {
    type: 'FeatureCollection',
    features: validStops.map((stop, index) => ({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [stop.lng, stop.lat],
      },
      properties: {
        stopNumber: index + 1,
        stopNumberStr: String(index + 1),
        name: stop.name || `Stop ${index + 1}`,
        venueId: stop.id || '',
        isFirst: index === 0,
        isLast: index === validStops.length - 1,
      },
    })),
  };
}

/**
 * Registers dynamic GeoJSON line layer and numbered stop pins on an active MapLibre map.
 * Provides updateStops, fitBounds, and cleanup controller handles.
 */
export function setupHopRouteLayers(
  map: MapLibreMap,
  initialStops: HopStopLocation[] = [],
  options: SetupHopRouteOptions = {}
): HopRouteLayersController {
  let currentStops = [...initialStops];
  let currentGeometry: LineString | null | undefined = options.routeGeometry;

  // 1. Initialize or update sources & layers
  const ensureLayers = (
    stops: HopStopLocation[],
    routeGeometry: LineString | null | undefined = currentGeometry
  ) => {
    currentStops = [...stops];
    currentGeometry = routeGeometry;

    if (!isMapStyleReady(map)) return;

    try {
      const routeData = createHopRouteGeoJson(stops, routeGeometry);
      const stopsData = createHopStopsGeoJson(stops);

      // Route line source
      const existingRouteSource = map.getSource(HOP_ROUTE_SOURCE_ID) as
        | { setData: (data: unknown) => void }
        | undefined;
      if (existingRouteSource && typeof existingRouteSource.setData === 'function') {
        existingRouteSource.setData(routeData);
      } else if (!map.getSource(HOP_ROUTE_SOURCE_ID)) {
        map.addSource(HOP_ROUTE_SOURCE_ID, {
          type: 'geojson',
          data: routeData,
        });
      }

      // Route casing line layer (dark background border)
      if (!map.getLayer(HOP_ROUTE_CASING_LAYER_ID) && map.getSource(HOP_ROUTE_SOURCE_ID)) {
        map.addLayer({
          id: HOP_ROUTE_CASING_LAYER_ID,
          type: 'line',
          source: HOP_ROUTE_SOURCE_ID,
          layout: {
            'line-cap': 'round',
            'line-join': 'round',
          },
          paint: {
            'line-color': HOP_ROUTE_CASING_COLOR,
            'line-width': HOP_ROUTE_CASING_WIDTH,
            'line-opacity': 0.85,
          },
        });
      }

      // Route primary line layer (acid accent)
      if (!map.getLayer(HOP_ROUTE_LINE_LAYER_ID) && map.getSource(HOP_ROUTE_SOURCE_ID)) {
        map.addLayer({
          id: HOP_ROUTE_LINE_LAYER_ID,
          type: 'line',
          source: HOP_ROUTE_SOURCE_ID,
          layout: {
            'line-cap': 'round',
            'line-join': 'round',
          },
          paint: {
            'line-color': HOP_ROUTE_COLOR,
            'line-width': HOP_ROUTE_LINE_WIDTH,
            'line-opacity': 0.95,
          },
        });
      }

      // Directional flow dash overlay showing crawl direction from Stop 1 -> Stop N
      if (!map.getLayer(HOP_ROUTE_FLOW_LAYER_ID) && map.getSource(HOP_ROUTE_SOURCE_ID)) {
        map.addLayer({
          id: HOP_ROUTE_FLOW_LAYER_ID,
          type: 'line',
          source: HOP_ROUTE_SOURCE_ID,
          layout: {
            'line-cap': 'butt',
            'line-join': 'round',
          },
          paint: {
            'line-color': '#0d0f0c',
            'line-width': 2,
            'line-opacity': 0.65,
            'line-dasharray': [0, 4, 3],
          },
        });
      }

      // Stops pin source
      const existingStopsSource = map.getSource(HOP_STOPS_SOURCE_ID) as
        | { setData: (data: unknown) => void }
        | undefined;
      if (existingStopsSource && typeof existingStopsSource.setData === 'function') {
        existingStopsSource.setData(stopsData);
      } else if (!map.getSource(HOP_STOPS_SOURCE_ID)) {
        map.addSource(HOP_STOPS_SOURCE_ID, {
          type: 'geojson',
          data: stopsData,
        });
      }

      // Stop pin circle layer
      if (!map.getLayer(HOP_STOPS_CIRCLE_LAYER_ID) && map.getSource(HOP_STOPS_SOURCE_ID)) {
        map.addLayer({
          id: HOP_STOPS_CIRCLE_LAYER_ID,
          type: 'circle',
          source: HOP_STOPS_SOURCE_ID,
          paint: {
            'circle-radius': HOP_STOP_CIRCLE_RADIUS,
            'circle-color': HOP_STOP_CIRCLE_COLOR,
            'circle-stroke-width': 2.5,
            'circle-stroke-color': HOP_STOP_STROKE_COLOR,
          },
        });
      }

      // Stop pin numbered label layer
      if (!map.getLayer(HOP_STOPS_LABEL_LAYER_ID) && map.getSource(HOP_STOPS_SOURCE_ID)) {
        map.addLayer({
          id: HOP_STOPS_LABEL_LAYER_ID,
          type: 'symbol',
          source: HOP_STOPS_SOURCE_ID,
          layout: {
            'text-field': ['to-string', ['get', 'stopNumber']],
            'text-font': [MAP_FONT_MONO],
            'text-size': 12,
            'text-anchor': 'center',
            'text-allow-overlap': true,
            'text-ignore-placement': true,
          },
          paint: {
            'text-color': HOP_STOP_LABEL_COLOR,
          },
        });
      }
    } catch {
      // Catch non-fatal style loading race conditions
    }
  };

  ensureLayers(initialStops);

  // 2. Interactive hover cursor feedback on stop markers
  const onStopEnter = () => {
    try {
      map.getCanvas().style.cursor = 'pointer';
    } catch {
      // Ignore in mock/non-DOM environments
    }
  };

  const onStopLeave = () => {
    try {
      map.getCanvas().style.cursor = '';
    } catch {
      // Ignore
    }
  };

  // 3. Stop pin click handler
  const onStopPinClick = (e: MapMouseEvent & { features?: Array<{ properties?: Record<string, unknown> }> }) => {
    const feature = e.features?.[0];
    if (feature?.properties) {
      const stopNum = Number(feature.properties.stopNumber);
      const stopIndex = !Number.isNaN(stopNum) ? stopNum - 1 : 0;
      const venueId = String(feature.properties.venueId || '');
      options.onStopClick?.(stopIndex, venueId);
    }
  };

  try {
    map.on('mouseenter', HOP_STOPS_CIRCLE_LAYER_ID, onStopEnter);
    map.on('mouseleave', HOP_STOPS_CIRCLE_LAYER_ID, onStopLeave);
    map.on('click', HOP_STOPS_CIRCLE_LAYER_ID, onStopPinClick);
  } catch {
    // Ignore in non-DOM/mock environments
  }

  // 4. Fit bounds helper
  const fitBounds = (stopsToFit: HopStopLocation[] = currentStops) => {
    const valid = stopsToFit.filter(isValidLocation);
    if (valid.length < 2) return;

    let minLng = valid[0].lng;
    let maxLng = valid[0].lng;
    let minLat = valid[0].lat;
    let maxLat = valid[0].lat;

    for (let i = 1; i < valid.length; i++) {
      const s = valid[i];
      if (s.lng < minLng) minLng = s.lng;
      if (s.lng > maxLng) maxLng = s.lng;
      if (s.lat < minLat) minLat = s.lat;
      if (s.lat > maxLat) maxLat = s.lat;
    }

    try {
      if (typeof map.fitBounds === 'function') {
        map.fitBounds(
          [
            [minLng, minLat],
            [maxLng, maxLat],
          ],
          { padding: 60, maxZoom: 16 }
        );
      }
    } catch {
      // Ignore in mock environments
    }
  };

  // 5. Animated directional dash sequence for crawl flow
  const DASH_SEQUENCE: number[][] = [
    [0, 4, 3],
    [0.5, 4, 2.5],
    [1, 4, 2],
    [1.5, 4, 1.5],
    [2, 4, 1],
    [2.5, 4, 0.5],
    [3, 4, 0],
    [0, 0.5, 3, 3.5],
    [0, 1, 3, 3],
    [0, 1.5, 3, 2.5],
    [0, 2, 3, 2],
    [0, 2.5, 3, 1.5],
    [0, 3, 3, 1],
    [0, 3.5, 3, 0.5],
  ];
  let hopFlowRafId: number | null = null;
  let hopFlowCleanedUp = false;
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (
    !prefersReducedMotion &&
    typeof window !== 'undefined' &&
    typeof requestAnimationFrame === 'function' &&
    typeof map.setPaintProperty === 'function' &&
    typeof map.getLayer === 'function'
  ) {
    let lastStep = -1;
    const animateFlow = (ts: number) => {
      if (hopFlowCleanedUp) return;
      if (typeof document === 'undefined' || !document.hidden) {
        const step = Math.floor((ts / 90) % DASH_SEQUENCE.length);
        if (step !== lastStep) {
          lastStep = step;
          try {
            if (map.getLayer(HOP_ROUTE_FLOW_LAYER_ID)) {
              map.setPaintProperty(HOP_ROUTE_FLOW_LAYER_ID, 'line-dasharray', DASH_SEQUENCE[step]);
            }
          } catch {
            // Ignore non-fatal style races
          }
        }
      }
      hopFlowRafId = requestAnimationFrame(animateFlow);
    };
    hopFlowRafId = requestAnimationFrame(animateFlow);
  }

  // 6. Cleanup function
  const cleanup = () => {
    hopFlowCleanedUp = true;
    if (hopFlowRafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(hopFlowRafId);
      hopFlowRafId = null;
    }
    try {
      map.off('mouseenter', HOP_STOPS_CIRCLE_LAYER_ID, onStopEnter);
      map.off('mouseleave', HOP_STOPS_CIRCLE_LAYER_ID, onStopLeave);
      map.off('click', HOP_STOPS_CIRCLE_LAYER_ID, onStopPinClick);

      if (map.getLayer(HOP_STOPS_LABEL_LAYER_ID)) map.removeLayer(HOP_STOPS_LABEL_LAYER_ID);
      if (map.getLayer(HOP_STOPS_CIRCLE_LAYER_ID)) map.removeLayer(HOP_STOPS_CIRCLE_LAYER_ID);
      if (map.getLayer(HOP_ROUTE_FLOW_LAYER_ID)) map.removeLayer(HOP_ROUTE_FLOW_LAYER_ID);
      if (map.getLayer(HOP_ROUTE_LINE_LAYER_ID)) map.removeLayer(HOP_ROUTE_LINE_LAYER_ID);
      if (map.getLayer(HOP_ROUTE_CASING_LAYER_ID)) map.removeLayer(HOP_ROUTE_CASING_LAYER_ID);

      if (map.getSource(HOP_STOPS_SOURCE_ID)) map.removeSource(HOP_STOPS_SOURCE_ID);
      if (map.getSource(HOP_ROUTE_SOURCE_ID)) map.removeSource(HOP_ROUTE_SOURCE_ID);
    } catch {
      // Ignore during teardown
    }
  };

  return {
    updateStops: (newStops: HopStopLocation[], routeGeometry?: LineString | null) =>
      ensureLayers(newStops, routeGeometry),
    fitBounds,
    cleanup,
  };
}
