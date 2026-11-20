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
