import type { Map, MapMouseEvent } from 'maplibre-gl';
import type { FeatureCollection, Polygon } from 'geojson';
import rawZonesData from './zones.geojson';
import {
  COVERAGE_MASK_SOURCE_ID,
  ZONES_SOURCE_ID,
  COMING_SOON_SOURCE_ID,
  GREY_MASK_LAYER_ID,
  ZONE_FILL_LAYER_ID,
  ZONE_BORDERS_LAYER_ID,
  ZONE_LABELS_LAYER_ID,
  COMING_SOON_LAYER_ID,
  GREY_MASK_OPACITY,
  ZONE_FILL_OPACITY,
  ZONE_BORDER_COLOR,
  ZONE_FILL_COLOR,
  ZONE_LABEL_COLOR,
  COMING_SOON_COLOR,
  HOP_ROUTE_SOURCE_ID,
  HOP_STOPS_SOURCE_ID,
  HOP_ROUTE_CASING_LAYER_ID,
  HOP_ROUTE_LINE_LAYER_ID,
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
} from './constants';
import {
  computeInvertedMask,
  createComingSoonGeoJson,
  findZoneAtPoint,
  type ZoneMatchResult,
} from './mask';

export interface CoverageLayersOptions {
  zones?: FeatureCollection<Polygon>;
  onOutsideZoneClick?: (coords: [number, number]) => void;
  onZoneClick?: (zone: ZoneMatchResult) => void;
}

/**
 * Registers the 16 MMR coverage zones, inverted world mask, and coming soon layers
 * onto an active MapLibre GL instance.
 */
export function setupCoverageLayers(
  map: Map,
  options: CoverageLayersOptions = {}
): () => void {
  try {
    if (typeof map.isStyleLoaded === 'function' && !map.isStyleLoaded()) {
      return () => {};
    }
  } catch {
    // Ignore in non-DOM environments
  }
  const zonesData = (options.zones || rawZonesData) as FeatureCollection<Polygon>;
  const maskData = computeInvertedMask(zonesData);
  const comingSoonData = createComingSoonGeoJson();

  // 1. Coverage Mask Source & Inverted Grey Fill Layer (~30% opacity)
  if (!map.getSource(COVERAGE_MASK_SOURCE_ID)) {
    map.addSource(COVERAGE_MASK_SOURCE_ID, {
      type: 'geojson',
      data: maskData,
    });
  }

  if (!map.getLayer(GREY_MASK_LAYER_ID)) {
    map.addLayer({
      id: GREY_MASK_LAYER_ID,
      type: 'fill',
      source: COVERAGE_MASK_SOURCE_ID,
      paint: {
        'fill-color': '#0d0f0c',
        'fill-opacity': GREY_MASK_OPACITY,
      },
    });
  }

  // 2. 16 Live Zones Source, Subtle Fill, Outline Borders, and Labels
  if (!map.getSource(ZONES_SOURCE_ID)) {
    map.addSource(ZONES_SOURCE_ID, {
      type: 'geojson',
      data: zonesData,
    });
  }

  if (!map.getLayer(ZONE_FILL_LAYER_ID)) {
    map.addLayer({
      id: ZONE_FILL_LAYER_ID,
      type: 'fill',
      source: ZONES_SOURCE_ID,
      paint: {
        'fill-color': ZONE_FILL_COLOR,
        'fill-opacity': ZONE_FILL_OPACITY,
      },
    });
  }

  if (!map.getLayer(ZONE_BORDERS_LAYER_ID)) {
    map.addLayer({
      id: ZONE_BORDERS_LAYER_ID,
      type: 'line',
      source: ZONES_SOURCE_ID,
      paint: {
        'line-color': ZONE_BORDER_COLOR,
        'line-width': [
          'interpolate',
          ['linear'],
          ['zoom'],
          8,
          1,
          12,
          1.5,
          16,
          2.5,
        ],
        'line-opacity': 0.8,
      },
    });
  }

  if (!map.getLayer(ZONE_LABELS_LAYER_ID)) {
    map.addLayer({
      id: ZONE_LABELS_LAYER_ID,
      type: 'symbol',
      source: ZONES_SOURCE_ID,
      minzoom: 10,
      layout: {
        'text-field': ['get', 'name'],
        'text-font': ['Open Sans Regular', 'Arial Unicode MS Regular'],
        'text-size': [
          'interpolate',
          ['linear'],
          ['zoom'],
          10,
          11,
          14,
          15,
        ],
        'text-transform': 'uppercase',
        'text-letter-spacing': 0.08,
        'text-anchor': 'center',
        'text-allow-overlap': false,
      },
      paint: {
        'text-color': ZONE_LABEL_COLOR,
        'text-halo-color': '#0d0f0c',
        'text-halo-width': 1.5,
      },
    });
  }

  // 3. Coming Soon Source & Markers for Rest of Mumbai, Pune, and Bengaluru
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
        'text-font': ['Open Sans Regular', 'Arial Unicode MS Regular'],
        'text-size': 11,
        'text-anchor': 'center',
        'text-allow-overlap': true,
      },
      paint: {
        'text-color': COMING_SOON_COLOR,
        'text-halo-color': '#0d0f0c',
        'text-halo-width': 1.5,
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
  onStopClick?: (stopIndex: number, venueId?: string) => void;
}

export interface HopRouteLayersController {
  updateStops: (stops: HopStopLocation[]) => void;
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
 * Creates GeoJSON FeatureCollection for the hop crawl connector line.
 * Connects consecutive stops in sequence with a straight LineString.
 */
export function createHopRouteGeoJson(stops: HopStopLocation[]): FeatureCollection {
  const validStops = stops.filter(isValidLocation);

  if (validStops.length < 2) {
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
        geometry: {
          type: 'LineString',
          coordinates: validStops.map((s) => [s.lng, s.lat]),
        },
        properties: {
          type: 'hop-route-connector',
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
  map: Map,
  initialStops: HopStopLocation[] = [],
  options: SetupHopRouteOptions = {}
): HopRouteLayersController {
  let currentStops = [...initialStops];

  // 1. Initialize or update sources & layers
  const ensureLayers = (stops: HopStopLocation[]) => {
    currentStops = [...stops];

    try {
      if (typeof map.isStyleLoaded === 'function' && !map.isStyleLoaded()) {
        const onStyleData = () => {
          if (map.isStyleLoaded()) {
            map.off('styledata', onStyleData);
            ensureLayers(stops);
          }
        };
        map.on('styledata', onStyleData);
        return;
      }
    } catch {
      // Ignore in mock/non-DOM environments
    }

    try {
      const routeData = createHopRouteGeoJson(stops);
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
            'text-font': ['Open Sans Regular', 'Arial Unicode MS Regular'],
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

  // 5. Cleanup function
  const cleanup = () => {
    try {
      map.off('mouseenter', HOP_STOPS_CIRCLE_LAYER_ID, onStopEnter);
      map.off('mouseleave', HOP_STOPS_CIRCLE_LAYER_ID, onStopLeave);
      map.off('click', HOP_STOPS_CIRCLE_LAYER_ID, onStopPinClick);

      if (map.getLayer(HOP_STOPS_LABEL_LAYER_ID)) map.removeLayer(HOP_STOPS_LABEL_LAYER_ID);
      if (map.getLayer(HOP_STOPS_CIRCLE_LAYER_ID)) map.removeLayer(HOP_STOPS_CIRCLE_LAYER_ID);
      if (map.getLayer(HOP_ROUTE_LINE_LAYER_ID)) map.removeLayer(HOP_ROUTE_LINE_LAYER_ID);
      if (map.getLayer(HOP_ROUTE_CASING_LAYER_ID)) map.removeLayer(HOP_ROUTE_CASING_LAYER_ID);

      if (map.getSource(HOP_STOPS_SOURCE_ID)) map.removeSource(HOP_STOPS_SOURCE_ID);
      if (map.getSource(HOP_ROUTE_SOURCE_ID)) map.removeSource(HOP_ROUTE_SOURCE_ID);
    } catch {
      // Ignore during teardown
    }
  };

  return {
    updateStops: (newStops: HopStopLocation[]) => ensureLayers(newStops),
    fitBounds,
    cleanup,
  };
}
