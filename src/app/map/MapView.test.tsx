import fs from 'node:fs';
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { FeatureCollection, Polygon } from 'geojson';
import rawZonesData from './zones.geojson';
import {
  MapView,
  MUMBAI_CENTER,
  DEFAULT_CENTER,
  DEFAULT_ZOOM,
  DEFAULT_MIN_ZOOM,
  DEFAULT_MAX_ZOOM,
  INDIA_BOUNDS,
  MMR_BOUNDS,
  DEFAULT_MAX_BOUNDS,
  VECTOR_TILE_SOURCE_ID,
  OPENFREEMAP_TILEJSON_URL,
  SELF_HOSTED_GLYPHS_PATH,
  FALLBACK_GLYPHS_URL,
  getMapGlyphsUrl,
  PEG_DARK_STYLE,
  PEG_LIGHT_STYLE,
  createPegMapStyle,
  SPRITE_IDS,
  VENUE_PILL_OPEN_ID,
  VENUE_PILL_SELECTED_ID,
  VENUE_PILL_CLOSED_ID,
  createSpriteAsset,
  registerSprites,
  COVERAGE_MASK_SOURCE_ID,
  EXPANSION_VEIL_SOURCE_ID,
  CITIES_BOUNDARY_SOURCE_ID,
  ZONES_SOURCE_ID,
  ZONES_CENTROIDS_SOURCE_ID,
  COMING_SOON_SOURCE_ID,
  GREY_MASK_LAYER_ID,
  FOG_WORLD_FILL_LAYER_ID,
  FOG_WORLD_PATTERN_LAYER_ID,
  EXPANSION_VEIL_LAYER_ID,
  CITY_FOG_BORDER_LAYER_ID,
  FOG_WORLD_OPACITY,
  ZONE_FILL_LAYER_ID,
  ZONE_BORDERS_LAYER_ID,
  ZONE_ACTIVE_FILL_LAYER_ID,
  ZONE_ACTIVE_BORDER_LAYER_ID,
  ZONE_LABELS_LAYER_ID,
  COMING_SOON_LAYER_ID,
  GREY_MASK_OPACITY,
  OUTSIDE_ZONE_TOAST_MESSAGE,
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
  useMapResizeObserver,
  setupCoverageLayers,
  updateActiveZoneHighlight,
  createSearchedAreaGeoJson,
  setupSearchedAreaLayers,
  createVenuePinsGeoJson,
  setupVenuePinsLayers,
  computeInvertedMask,
  createZonesCentroidsGeoJson,
  findZoneAtPoint,
  isPointInLiveCoverage,
  COMING_SOON_LOCATIONS,
  HOP_ROUTE_SOURCE_ID,
  HOP_STOPS_SOURCE_ID,
  HOP_ROUTE_CASING_LAYER_ID,
  HOP_ROUTE_LINE_LAYER_ID,
  HOP_ROUTE_FLOW_LAYER_ID,
  HOP_STOPS_CIRCLE_LAYER_ID,
  HOP_STOPS_LABEL_LAYER_ID,
  createHopRouteGeoJson,
  createHopStopsGeoJson,
  setupHopRouteLayers,
  applyOverlayTheme,
  computeNext3DCameraOptions,
  computeZoomAutoPitchTarget,
  computeContinuousAutoPitch,
  computeMobileCameraPadding,
} from './index';
import { AppContainer } from '../ui/AppContainer';
import { MOCK_VENUES } from '../../../fixtures';

const zones = rawZonesData as FeatureCollection<Polygon>;

describe('MapView constants & configuration specifications', () => {
  it('configures default center coordinate on Mumbai [lng, lat]', () => {
    expect(MUMBAI_CENTER).toEqual([72.8777, 19.076]);
    expect(DEFAULT_CENTER).toEqual([72.8777, 19.076]);
  });

  it('configures default zoom to ~10.5 and minZoom to 5', () => {
    expect(DEFAULT_ZOOM).toBe(10.5);
    expect(DEFAULT_MIN_ZOOM).toBe(5);
    expect(DEFAULT_MAX_ZOOM).toBe(19);
  });

  it('configures bounding boxes for India and Mumbai Metropolitan Region', () => {
    expect(INDIA_BOUNDS).toEqual([
      [68.0, 6.5],
      [97.5, 37.5],
    ]);
    expect(MMR_BOUNDS).toEqual([
      [72.65, 18.75],
      [73.25, 19.55],
    ]);
    expect(DEFAULT_MAX_BOUNDS).toEqual(INDIA_BOUNDS);
  });

  it('configures OpenFreeMap vector styles, self-hosted SDF glyphs, and dark/light diff parity', () => {
    const dark = createPegMapStyle('dark', 'https://peg.mishrasoham.com');
    const light = createPegMapStyle('light', 'https://peg.mishrasoham.com');

    expect(dark.version).toBe(8);
    expect(dark.glyphs).toBe(`https://peg.mishrasoham.com${SELF_HOSTED_GLYPHS_PATH}`);
    expect(light.glyphs).toBe(`https://peg.mishrasoham.com${SELF_HOSTED_GLYPHS_PATH}`);
    expect(getMapGlyphsUrl('')).toBe(SELF_HOSTED_GLYPHS_PATH);
    expect(FALLBACK_GLYPHS_URL).toContain('openfreemap.org/fonts/');

    for (const style of [dark, light, PEG_DARK_STYLE, PEG_LIGHT_STYLE]) {
      expect(style.sources[VECTOR_TILE_SOURCE_ID]).toEqual(
        expect.objectContaining({
          type: 'vector',
          url: OPENFREEMAP_TILEJSON_URL,
        })
      );
      expect(JSON.stringify(style)).not.toContain('tile.openstreetmap.org');
    }

    expect(PEG_DARK_STYLE.layers.map((l) => l.id)).toEqual(
      PEG_LIGHT_STYLE.layers.map((l) => l.id)
    );
    expect(dark.light).toEqual({
      anchor: 'viewport',
      color: '#f3f8ee',
      intensity: 0.72,
      position: [1.35, 222, 44],
    });
    expect(light.light).toEqual({
      anchor: 'viewport',
      color: '#ffffff',
      intensity: 0.56,
      position: [1.35, 222, 44],
    });

    const darkBg = dark.layers.find((l) => l.id === 'peg-background');
    const darkWater = dark.layers.find((l) => l.id === 'peg-water-fill');
    const darkBuilding = dark.layers.find((l) => l.id === 'peg-building-3d');
    const darkBuildingDetailed = dark.layers.find((l) => l.id === 'peg-building-3d-detailed');
    const darkTallAccent = dark.layers.find((l) => l.id === 'peg-building-tall-accent');
    const placeSuburb = dark.layers.find((l) => l.id === 'peg-place-neighborhood');

    expect(darkBg?.type === 'background' ? darkBg.paint?.['background-color'] : undefined).toBe(
      '#22281f'
    );
    expect(darkWater?.type === 'fill' ? darkWater.paint?.['fill-color'] : undefined).toBe(
      '#162733'
    );
    expect(darkBuilding?.type).toBe('fill-extrusion');
    expect(darkBuilding?.minzoom).toBe(12.8);
    expect(darkBuilding?.maxzoom).toBe(14);
    expect(darkBuildingDetailed?.type).toBe('fill-extrusion');
    expect(darkBuildingDetailed?.minzoom).toBe(14);
    expect(dark.sources['versatiles-buildings']).toEqual(
      expect.objectContaining({
        type: 'vector',
        minzoom: 14,
        maxzoom: 14,
      })
    );
    expect(darkTallAccent?.type).toBe('fill-extrusion');
    expect(placeSuburb && 'filter' in placeSuburb ? placeSuburb.filter : undefined).toEqual([
      'in',
      ['get', 'class'],
      ['literal', ['city', 'town']],
    ]);
  });

  it('registers all 9 procedural 2x DPR sprites including 9-slice pill callouts idempotently', () => {
    const images = new Set<string>();
    const mockMap = {
      hasImage: vi.fn((id: string) => images.has(id)),
      addImage: vi.fn((id: string) => {
        images.add(id);
      }),
    };

    registerSprites(mockMap as never);
    expect(SPRITE_IDS).toHaveLength(9);
    expect(mockMap.addImage).toHaveBeenCalledTimes(SPRITE_IDS.length);
    for (const id of SPRITE_IDS) {
      expect(images.has(id)).toBe(true);
    }

    for (const pillId of [VENUE_PILL_OPEN_ID, VENUE_PILL_SELECTED_ID, VENUE_PILL_CLOSED_ID]) {
      const asset = createSpriteAsset(pillId);
      expect(asset?.options.stretchX).toHaveLength(2);
      expect(asset?.options.stretchY).toHaveLength(1);
      expect(asset?.options.content).toHaveLength(4);
    }

    // Second call must skip already-registered sprites
    registerSprites(mockMap as never);
    expect(mockMap.addImage).toHaveBeenCalledTimes(SPRITE_IDS.length);
  });

  it('configures coverage layer and source identifiers', () => {
    expect(COVERAGE_MASK_SOURCE_ID).toBe('coverage-mask-source');
    expect(EXPANSION_VEIL_SOURCE_ID).toBe('expansion-veil-source');
    expect(CITIES_BOUNDARY_SOURCE_ID).toBe('cities-boundary-source');
    expect(ZONES_SOURCE_ID).toBe('zones-source');
    expect(ZONES_CENTROIDS_SOURCE_ID).toBe('zones-centroids-source');
    expect(COMING_SOON_SOURCE_ID).toBe('coming-soon-source');
    expect(FOG_WORLD_FILL_LAYER_ID).toBe('fog-world-fill');
    expect(FOG_WORLD_PATTERN_LAYER_ID).toBe('fog-world-pattern');
    expect(EXPANSION_VEIL_LAYER_ID).toBe('fog-expansion-fill');
    expect(CITY_FOG_BORDER_LAYER_ID).toBe('city-fog-border');
    expect(GREY_MASK_LAYER_ID).toBe('grey-mask-fill');
    expect(FOG_WORLD_OPACITY).toBe(0.78);
    expect(ZONE_FILL_LAYER_ID).toBe('zone-fill');
    expect(ZONE_BORDERS_LAYER_ID).toBe('zone-borders');
    expect(ZONE_LABELS_LAYER_ID).toBe('zone-labels');
    expect(COMING_SOON_LAYER_ID).toBe('coming-soon-markers');
  });

  it('configures inverted mask opacity to ~30% and outside-zone toast copy', () => {
    expect(GREY_MASK_OPACITY).toBe(0.3);
    expect(OUTSIDE_ZONE_TOAST_MESSAGE).toBe(
      'Not covered yet — PEG is currently live in 16 MMR zones.'
    );
  });
});

describe('zones.geojson 16 MMR coverage zones dataset integrity', () => {
  const expectedZones = [
    'Thane',
    'Mulund',
    'Bhandup',
    'Ghatkopar',
    'Kurla',
    'Vidyavihar',
    'Powai',
    'Sakinaka',
    'BKC',
    'Bandra',
    'Andheri',
    'DN Nagar',
    'Versova',
    'Lower Parel',
    'Worli',
    'Colaba',
  ];

  it('contains exactly 16 coverage zone features', () => {
    expect(zones.type).toBe('FeatureCollection');
    expect(zones.features).toHaveLength(16);
  });

  it('contains all 16 required coverage zones with matching names', () => {
    const presentNames = zones.features.map((f) => f.properties?.name);
    for (const name of expectedZones) {
      expect(presentNames).toContain(name);
    }
  });

  it('ensures each zone is a valid closed Polygon within MMR bounding box', () => {
    const [[minLng, minLat], [maxLng, maxLat]] = MMR_BOUNDS;

    for (const feature of zones.features) {
      expect(feature.geometry.type).toBe('Polygon');
      const coords = feature.geometry.coordinates;
      expect(coords.length).toBeGreaterThanOrEqual(1);

      const exterior = coords[0];
      // Polygon must be closed (start coord equals end coord)
      expect(exterior[0]).toEqual(exterior[exterior.length - 1]);
      // Simplified OSM boundaries should be detailed (30-100 vertices), not crude 5-6 pt boxes
      expect(exterior.length).toBeGreaterThanOrEqual(30);
      expect(exterior.length).toBeLessThanOrEqual(100);

      // Verify each point falls inside MMR geographic limits
      for (const [lng, lat] of exterior) {
        expect(lng).toBeGreaterThanOrEqual(minLng);
        expect(lng).toBeLessThanOrEqual(maxLng);
        expect(lat).toBeGreaterThanOrEqual(minLat);
        expect(lat).toBeLessThanOrEqual(maxLat);
      }
    }
  });

  it('places every zone center and every fixture venue inside its own zone polygon', () => {
    for (const feature of zones.features) {
      const props = feature.properties as { id: string; center: [number, number] };
      const match = findZoneAtPoint(props.center, zones);
      expect(match.isInside).toBe(true);
      expect(match.zoneId).toBe(props.id);
    }

    for (const venue of MOCK_VENUES) {
      const match = findZoneAtPoint([venue.lng, venue.lat], zones);
      expect(match.isInside).toBe(true);
      expect(match.zoneId).toBe(venue.zone_id);
    }
  });
});

describe('Inverted world mask generation & spatial tap queries', () => {
  it('generates an inverted world mask with 16 cut-out holes', () => {
    const mask = computeInvertedMask(zones);
    expect(mask.type).toBe('Feature');
    expect(mask.geometry.type).toBe('Polygon');
    expect(mask.geometry.coordinates).toHaveLength(17); // 1 world exterior + 16 holes
  });

  it('correctly reports points inside Bandra as inside coverage', () => {
    const bandraCenter: [number, number] = [72.836, 19.055];
    expect(isPointInLiveCoverage(bandraCenter, zones)).toBe(true);

    const match = findZoneAtPoint(bandraCenter, zones);
    expect(match.isInside).toBe(true);
    expect(match.zoneId).toBe('bandra');
    expect(match.zoneName).toBe('Bandra');
  });

  it('correctly reports points outside live coverage as on the grey mask', () => {
    // Arabian sea off Mumbai
    expect(isPointInLiveCoverage([72.7, 19.0], zones)).toBe(false);

    // Pune
    expect(isPointInLiveCoverage([73.8567, 18.5204], zones)).toBe(false);

    // Navi Mumbai / Panvel
    expect(isPointInLiveCoverage([73.1, 18.98], zones)).toBe(false);
  });

  it('defines coming soon locations for Rest of Mumbai, Pune, and Bengaluru', () => {
    const names = COMING_SOON_LOCATIONS.map((l) => l.name);
    expect(names).toEqual(['Rest of Mumbai', 'Pune', 'Bengaluru']);
  });
});

describe('MapView static rendering & DOM structure', () => {
  it('renders map container with accessible region label and testid', () => {
    const html = renderToStaticMarkup(<MapView />);
    expect(html).toContain('role="region"');
    expect(html).toContain('aria-label="Interactive Map of Mumbai"');
    expect(html).toContain('data-testid="map-view"');
    expect(html).toContain('data-testid="map-canvas"');
  });

  it('omits on-map OpenStreetMap, OpenFreeMap, and MapLibre attribution text from MapView', () => {
    const html = renderToStaticMarkup(<MapView />);
    expect(html).not.toContain('data-testid="map-attribution"');
    expect(html).not.toContain('OpenFreeMap');
    expect(html).not.toContain('OpenStreetMap contributors');
    expect(html).not.toContain('MapLibre');
  });

  it('renders the "Not covered yet" toast when initialToastMessage is provided', () => {
    const html = renderToStaticMarkup(
      <MapView initialToastMessage={OUTSIDE_ZONE_TOAST_MESSAGE} />
    );
    expect(html).toContain('data-testid="coverage-toast"');
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('Not covered yet');
    expect(html).toContain(OUTSIDE_ZONE_TOAST_MESSAGE);
    expect(html).toContain('data-testid="coverage-toast-dismiss"');
  });

  it('does not render the toast when toastMessage is null', () => {
    const html = renderToStaticMarkup(<MapView initialToastMessage={null} />);
    expect(html).not.toContain('data-testid="coverage-toast"');
  });

  it('supports custom className, data-testid, and overlays children', () => {
    const html = renderToStaticMarkup(
      <MapView className="custom-map-class" data-testid="custom-map-id">
        <div data-testid="test-overlay-marker">Overlay Content</div>
      </MapView>
    );
    expect(html).toContain('custom-map-class');
    expect(html).toContain('data-testid="custom-map-id"');
    expect(html).toContain('data-testid="test-overlay-marker"');
    expect(html).toContain('Overlay Content');
  });
});

describe('MapView.module.css styling specifications', () => {
  const css = fs.readFileSync('src/app/map/MapView.module.css', 'utf-8');

  it('enforces full-bleed absolute positioning and z-index integration', () => {
    expect(css).toContain('position: absolute;');
    expect(css).toContain('inset: 0;');
    expect(css).toContain('width: 100%;');
    expect(css).toContain('height: 100%;');
    expect(css).toContain('z-index: var(--app-z-map, 1);');
  });

  it('styles mapControls with semantic surface overlay, blur, and bottom-right placement', () => {
    expect(css).toContain('.mapControls {');
    expect(css).toContain('position: absolute;');
    expect(css).toContain('right: 8px;');
    expect(css).toContain('background-color: var(--app-surface-overlay');
    expect(css).toContain('backdrop-filter: blur(10px);');
    expect(css).toContain('font-family: var(--mono, monospace);');
  });

  it('styles coverage toast with z-index toast token, coral accent, and touch target dismiss', () => {
    expect(css).toContain('.toast {');
    expect(css).toContain('z-index: var(--app-z-toast, 100);');
    expect(css).toContain('border-left: 3px solid var(--coral');
    expect(css).toContain('.toastDismiss {');
    expect(css).toContain('min-width: var(--touch-min, 44px);');
    expect(css).toContain('min-height: var(--touch-min, 44px);');
  });

  it('guarantees zero Tailwind CSS directives or utility classes', () => {
    expect(css).not.toContain('@tailwind');
    expect(css).not.toContain('@apply');
  });
});

describe('setupCoverageLayers MapLibre integration and tap handling', () => {
  it('registers all required GeoJSON sources and MapLibre layers with correct configurations', () => {
    const sources: Record<string, unknown> = {};
    const layers: Record<string, { id: string; type: string; [key: string]: unknown }> = {};
    const listeners: Record<string, ((...args: unknown[]) => void)[]> = {};

    const mockCanvas = { style: { cursor: '' } };
    const mockMap = {
      getSource: vi.fn((id: string) => sources[id]),
      addSource: vi.fn((id: string, source: unknown) => {
        sources[id] = source;
      }),
      getLayer: vi.fn((id: string) => layers[id]),
      addLayer: vi.fn((layer: { id: string; type: string; [key: string]: unknown }) => {
        layers[layer.id] = layer;
      }),
      on: vi.fn((event: string, ...args: unknown[]) => {
        const handler = (args.length === 2 ? args[1] : args[0]) as (
          ...args: unknown[]
        ) => void;
        const key = event;
        if (!listeners[key]) listeners[key] = [];
        listeners[key].push(handler);
      }),
      off: vi.fn(),
      getCanvas: vi.fn(() => mockCanvas),
    };

    const onOutsideZoneClick = vi.fn();
    const onZoneClick = vi.fn();

    const cleanup = setupCoverageLayers(mockMap as never, {
      zones,
      onOutsideZoneClick,
      onZoneClick,
    });

    // 1. Verify sources added
    expect(mockMap.addSource).toHaveBeenCalledWith(
      COVERAGE_MASK_SOURCE_ID,
      expect.objectContaining({ type: 'geojson' })
    );
    expect(mockMap.addSource).toHaveBeenCalledWith(
      EXPANSION_VEIL_SOURCE_ID,
      expect.objectContaining({ type: 'geojson' })
    );
    expect(mockMap.addSource).toHaveBeenCalledWith(
      CITIES_BOUNDARY_SOURCE_ID,
      expect.objectContaining({ type: 'geojson' })
    );
    expect(mockMap.addSource).toHaveBeenCalledWith(
      ZONES_SOURCE_ID,
      expect.objectContaining({ type: 'geojson', data: zones })
    );
    expect(mockMap.addSource).toHaveBeenCalledWith(
      ZONES_CENTROIDS_SOURCE_ID,
      expect.objectContaining({ type: 'geojson' })
    );
    expect(mockMap.addSource).toHaveBeenCalledWith(
      COMING_SOON_SOURCE_ID,
      expect.objectContaining({ type: 'geojson' })
    );

    const centroids = createZonesCentroidsGeoJson(zones);
    expect(centroids.features).toHaveLength(16);
    for (const f of centroids.features) {
      expect(f.geometry.type).toBe('Point');
    }

    // 2. Verify layers added
    expect(layers[FOG_WORLD_FILL_LAYER_ID]).toBeDefined();
    expect(layers[FOG_WORLD_FILL_LAYER_ID].type).toBe('fill');
    expect(layers[FOG_WORLD_FILL_LAYER_ID].paint).toEqual(
      expect.objectContaining({
        'fill-opacity': FOG_WORLD_OPACITY,
      })
    );
    expect(layers[FOG_WORLD_PATTERN_LAYER_ID]).toBeDefined();
    expect(layers[EXPANSION_VEIL_LAYER_ID]).toBeDefined();
    expect(layers[CITY_FOG_BORDER_LAYER_ID]).toBeDefined();
    expect(layers[CITY_FOG_BORDER_LAYER_ID].type).toBe('line');

    expect(layers[ZONE_FILL_LAYER_ID]).toBeDefined();
    expect(layers[ZONE_FILL_LAYER_ID].type).toBe('fill');

    expect(layers[ZONE_BORDERS_LAYER_ID]).toBeDefined();
    expect(layers[ZONE_BORDERS_LAYER_ID].type).toBe('line');

    expect(layers[ZONE_LABELS_LAYER_ID]).toBeDefined();
    expect(layers[ZONE_LABELS_LAYER_ID].type).toBe('symbol');
    expect(layers[ZONE_LABELS_LAYER_ID].source).toBe(ZONES_CENTROIDS_SOURCE_ID);
    expect(layers[ZONE_LABELS_LAYER_ID].minzoom).toBe(10.2); // visible at mid-zoom

    expect(layers[COMING_SOON_LAYER_ID]).toBeDefined();
    expect(layers[COMING_SOON_LAYER_ID].type).toBe('symbol');

    // 3. Verify click outside live coverage triggers outside-zone callback
    expect(listeners['click']).toBeDefined();
    const clickHandler = listeners['click'][0];

    // Tap outside in Pune
    clickHandler({ lngLat: { lng: 73.8567, lat: 18.5204 } });
    expect(onOutsideZoneClick).toHaveBeenCalledWith([73.8567, 18.5204]);
    expect(onZoneClick).not.toHaveBeenCalled();

    // Tap inside Bandra
    clickHandler({ lngLat: { lng: 72.836, lat: 19.055 } });
    expect(onZoneClick).toHaveBeenCalledWith(
      expect.objectContaining({
        isInside: true,
        zoneId: 'bandra',
        zoneName: 'Bandra',
      })
    );

    // 4. Verify cleanup unbinds listeners
    cleanup();
    expect(mockMap.off).toHaveBeenCalledWith('click', expect.any(Function));
  });

  it('registers coverage and venue pin layers immediately on style.load even when map.isStyleLoaded() returns false', () => {
    const sources: Record<string, unknown> = {};
    const layers: Record<string, { id: string; type: string }> = {};
    const mockMap = {
      isStyleLoaded: vi.fn(() => false),
      getStyle: vi.fn(() => ({ version: 8, sources: {}, layers: [] })),
      getSource: vi.fn((id: string) => sources[id]),
      addSource: vi.fn((id: string, source: unknown) => {
        sources[id] = source;
      }),
      getLayer: vi.fn((id: string) => layers[id]),
      addLayer: vi.fn((layer: { id: string; type: string }) => {
        layers[layer.id] = layer;
      }),
      on: vi.fn(),
      off: vi.fn(),
      getCanvas: vi.fn(() => ({ style: { cursor: '' } })),
    };

    const cleanupCoverage = setupCoverageLayers(mockMap as never, { zones });
    const pinsController = setupVenuePinsLayers(mockMap as never, MOCK_VENUES);

    expect(sources[ZONES_SOURCE_ID]).toBeDefined();
    expect(layers[ZONE_BORDERS_LAYER_ID]).toBeDefined();
    expect(sources[VENUE_PINS_SOURCE_ID]).toBeDefined();
    expect(layers[VENUE_PINS_CIRCLE_LAYER_ID]).toBeDefined();
    // Must not attach stale styledata retry listeners
    expect(mockMap.on).not.toHaveBeenCalledWith('styledata', expect.any(Function));

    cleanupCoverage();
    pinsController.cleanup();
  });
});

describe('useMapResizeObserver hook functionality', () => {
  it('is exported as a callable function', () => {
    expect(typeof useMapResizeObserver).toBe('function');
  });

  it('executes cleanly inside a component when passed null map', () => {
    const TestComponent: React.FC = () => {
      useMapResizeObserver(null);
      return <div data-testid="hook-test" />;
    };
    expect(() => {
      renderToStaticMarkup(<TestComponent />);
    }).not.toThrow();
  });

  it('computes dynamic mobile camera padding for peek and mid BottomSheet snaps', () => {
    expect(computeMobileCameraPadding('peek', 800)).toEqual({
      top: 72,
      bottom: 130,
      left: 16,
      right: 16,
    });
    expect(computeMobileCameraPadding('mid', 800)).toEqual({
      top: 72,
      bottom: 424,
      left: 16,
      right: 16,
    });
  });

  it('wires state-tracked mapInstance into useMapResizeObserver inside MapView', () => {
    const mapViewSource = fs.readFileSync('src/app/map/MapView.tsx', 'utf-8');
    expect(mapViewSource).toContain('useState<Map | null>(null)');
    expect(mapViewSource).toContain('setMapInstance(instance)');
    expect(mapViewSource).toContain('useMapResizeObserver(mapInstance, containerRef)');
  });
});

describe('Theme diffing, 3D toggle camera math, and accessible controls', () => {
  it('applyOverlayTheme synchronously updates fog, border, zone, cluster, pin, and hop paint properties', () => {
    const layers = new Set([
      FOG_WORLD_FILL_LAYER_ID,
      FOG_WORLD_PATTERN_LAYER_ID,
      EXPANSION_VEIL_LAYER_ID,
      CITY_FOG_BORDER_LAYER_ID,
      ZONE_BORDERS_LAYER_ID,
      ZONE_LABELS_LAYER_ID,
      VENUE_CLUSTERS_CIRCLE_LAYER_ID,
      VENUE_PINS_CIRCLE_LAYER_ID,
      VENUE_PINS_LABEL_LAYER_ID,
      HOP_ROUTE_FLOW_LAYER_ID,
    ]);
    const paintUpdates: Array<[string, string, unknown]> = [];
    const mockMap = {
      getLayer: vi.fn((id: string) => (layers.has(id) ? { id } : undefined)),
      setPaintProperty: vi.fn((layerId: string, prop: string, val: unknown) => {
        paintUpdates.push([layerId, prop, val]);
      }),
    };

    applyOverlayTheme(mockMap as never, 'light');
    expect(paintUpdates).toContainEqual([FOG_WORLD_FILL_LAYER_ID, 'fill-color', '#e7e4d8']);
    expect(paintUpdates).toContainEqual([FOG_WORLD_FILL_LAYER_ID, 'fill-opacity', 0.72]);
    expect(paintUpdates).toContainEqual([
      CITY_FOG_BORDER_LAYER_ID,
      'line-color',
      'rgba(17, 20, 15, 0.25)',
    ]);
    expect(paintUpdates).toContainEqual([ZONE_BORDERS_LAYER_ID, 'line-color', '#11140f']);
    expect(paintUpdates).toContainEqual([VENUE_CLUSTERS_CIRCLE_LAYER_ID, 'circle-color', '#11140f']);
    expect(paintUpdates).toContainEqual([HOP_ROUTE_FLOW_LAYER_ID, 'line-color', '#fbfaf4']);

    paintUpdates.length = 0;
    applyOverlayTheme(mockMap as never, 'dark');
    expect(paintUpdates).toContainEqual([FOG_WORLD_FILL_LAYER_ID, 'fill-color', '#090b08']);
    expect(paintUpdates).toContainEqual([FOG_WORLD_FILL_LAYER_ID, 'fill-opacity', FOG_WORLD_OPACITY]);
    expect(paintUpdates).toContainEqual([
      CITY_FOG_BORDER_LAYER_ID,
      'line-color',
      'rgba(215, 255, 88, 0.35)',
    ]);
    expect(paintUpdates).toContainEqual([VENUE_CLUSTERS_CIRCLE_LAYER_ID, 'circle-color', '#d7ff58']);
    expect(paintUpdates).toContainEqual([HOP_ROUTE_FLOW_LAYER_ID, 'line-color', '#0d0f0c']);
  });

  it('computes 2D <-> isometric 3D camera pitch, bearing, and zoom targets for the 3D toggle control', () => {
    expect(computeNext3DCameraOptions(0, 12)).toEqual({
      enabled: true,
      pitch: 55,
      bearing: -18,
      zoom: 14.5,
      duration: 550,
    });
    expect(computeNext3DCameraOptions(0, 16)).toEqual({
      enabled: true,
      pitch: 55,
      bearing: -18,
      zoom: 16,
      duration: 550,
    });
    expect(computeNext3DCameraOptions(55, 15)).toEqual({
      enabled: false,
      pitch: 0,
      bearing: 0,
      duration: 450,
    });
  });

  it('applies wide zoom hysteresis and continuous live zoom-pitch ramp', () => {
    // Hysteresis deadband between 12.2 and 13.5 returns null (no jitter)
    expect(computeZoomAutoPitchTarget(13.0, 0, true)).toBeNull();
    expect(computeZoomAutoPitchTarget(12.5, 50, true)).toBeNull();
    // Auto-tilt up when zooming past 13.5 with 3D enabled
    expect(computeZoomAutoPitchTarget(13.6, 0, true)).toBe(50);
    // Respect disabled 3D state
    expect(computeZoomAutoPitchTarget(14.0, 0, false)).toBeNull();
    // Auto-flatten when zooming out below 12.2
    expect(computeZoomAutoPitchTarget(12.1, 50, true)).toBe(0);

    // Continuous smooth pitch ramp during live zoom gestures
    expect(computeContinuousAutoPitch(12.0, true)).toBe(0);
    expect(computeContinuousAutoPitch(13.25, true)).toBe(25);
    expect(computeContinuousAutoPitch(14.0, true)).toBe(50);
    expect(computeContinuousAutoPitch(14.5, false)).toBe(0);
  });

  it('renders accessible keyboard-focusable 3D toggle button with aria-pressed', () => {
    const html = renderToStaticMarkup(<MapView venues={MOCK_VENUES} />);
    const toggleMatch = html.match(/<button[^>]*data-testid="map-toggle-3d"[^>]*>/)?.[0] ?? '';
    expect(toggleMatch).toContain('type="button"');
    expect(toggleMatch).toContain('aria-pressed="true"');
    expect(toggleMatch).toContain('aria-label="Switch to 3D tilted view"');
  });
});

describe('AppContainer integration with MapView', () => {
  it('mounts MapView persistently inside AppContainer by default', () => {
    const html = renderToStaticMarkup(<AppContainer />);
    expect(html).toContain('data-testid="map-view"');
    expect(html).toContain('data-testid="map-canvas"');
  });

  it('allows disabling MapView with showMap={false}', () => {
    const html = renderToStaticMarkup(<AppContainer showMap={false} />);
    expect(html).not.toContain('data-testid="map-view"');
    expect(html).not.toContain('data-testid="map-canvas"');
  });

  it('renders child views above MapView inside AppContainer', () => {
    const html = renderToStaticMarkup(
      <AppContainer>
        <div data-testid="explore-sheet">Explore Sheet Content</div>
      </AppContainer>
    );
    expect(html).toContain('data-testid="map-view"');
    expect(html).toContain('data-testid="explore-sheet"');
    expect(html).toContain('Explore Sheet Content');
  });
});

describe('Hop route dynamic GeoJSON layers and marker generator', () => {
  const sampleStops = [
    { lat: 19.055, lng: 72.83, name: 'Doolally Taproom', id: 'doolally-bandra' },
    { lat: 19.06, lng: 72.835, name: 'The Daily', id: 'the-daily-bandra' },
    { lat: 19.065, lng: 72.84, name: 'Woodside Inn', id: 'woodside-bandra' },
  ];

  it('createHopRouteGeoJson generates a LineString feature connecting consecutive stops', () => {
    const geojson = createHopRouteGeoJson(sampleStops);
    expect(geojson.type).toBe('FeatureCollection');
    expect(geojson.features).toHaveLength(1);

    const feature = geojson.features[0];
    expect(feature.geometry.type).toBe('LineString');
    if (feature.geometry.type === 'LineString') {
      expect(feature.geometry.coordinates).toEqual([
        [72.83, 19.055],
        [72.835, 19.06],
        [72.84, 19.065],
      ]);
    }
    expect(feature.properties?.stopCount).toBe(3);
  });

  it('createHopRouteGeoJson returns empty features for fewer than 2 stops', () => {
    const emptyRoute = createHopRouteGeoJson([]);
    expect(emptyRoute.features).toHaveLength(0);

    const singleStopRoute = createHopRouteGeoJson([sampleStops[0]]);
    expect(singleStopRoute.features).toHaveLength(0);
  });

  it('createHopRouteGeoJson uses road-following LineString geometry when provided', () => {
    const roadLine = {
      type: 'LineString' as const,
      coordinates: [
        [72.83, 19.055],
        [72.832, 19.058],
        [72.835, 19.06],
        [72.84, 19.065],
      ],
    };
    const geojson = createHopRouteGeoJson(sampleStops, roadLine);
    expect(geojson.features).toHaveLength(1);
    expect(geojson.features[0].properties?.type).toBe('hop-route-road');
    if (geojson.features[0].geometry.type === 'LineString') {
      expect(geojson.features[0].geometry.coordinates).toHaveLength(4);
    }
  });

  it('createHopStopsGeoJson generates numbered Point features for each stop', () => {
    const geojson = createHopStopsGeoJson(sampleStops);
    expect(geojson.type).toBe('FeatureCollection');
    expect(geojson.features).toHaveLength(3);

    const f1 = geojson.features[0];
    expect(f1.geometry.type).toBe('Point');
    if (f1.geometry.type === 'Point') {
      expect(f1.geometry.coordinates).toEqual([72.83, 19.055]);
    }
    expect(f1.properties?.stopNumber).toBe(1);
    expect(f1.properties?.name).toBe('Doolally Taproom');
    expect(f1.properties?.venueId).toBe('doolally-bandra');
    expect(f1.properties?.isFirst).toBe(true);
    expect(f1.properties?.isLast).toBe(false);

    const f3 = geojson.features[2];
    expect(f3.properties?.stopNumber).toBe(3);
    expect(f3.properties?.isFirst).toBe(false);
    expect(f3.properties?.isLast).toBe(true);
  });

  it('setupHopRouteLayers registers route line, casing, stop circle and stop label layers', () => {
    const sources: Record<string, unknown> = {};
    const layers: Record<string, { id: string; type: string; [key: string]: unknown }> = {};
    const listeners: Record<string, ((...args: unknown[]) => void)[]> = {};

    const mockCanvas = { style: { cursor: '' } };
    const mockMap = {
      getSource: vi.fn((id: string) => sources[id]),
      addSource: vi.fn((id: string, source: unknown) => {
        sources[id] = { ...(source as object), setData: vi.fn() };
      }),
      getLayer: vi.fn((id: string) => layers[id]),
      addLayer: vi.fn((layer: { id: string; type: string; [key: string]: unknown }) => {
        layers[layer.id] = layer;
      }),
      on: vi.fn((event: string, ...args: unknown[]) => {
        const handler = (args.length === 2 ? args[1] : args[0]) as (...args: unknown[]) => void;
        if (!listeners[event]) listeners[event] = [];
        listeners[event].push(handler);
      }),
      off: vi.fn(),
      removeLayer: vi.fn((id: string) => {
        delete layers[id];
      }),
      removeSource: vi.fn((id: string) => {
        delete sources[id];
      }),
      fitBounds: vi.fn(),
      getCanvas: vi.fn(() => mockCanvas),
    };

    const onStopClick = vi.fn();
    const controller = setupHopRouteLayers(mockMap as never, sampleStops, { onStopClick });

    expect(mockMap.addSource).toHaveBeenCalledWith(
      HOP_ROUTE_SOURCE_ID,
      expect.objectContaining({ type: 'geojson' })
    );
    expect(mockMap.addSource).toHaveBeenCalledWith(
      HOP_STOPS_SOURCE_ID,
      expect.objectContaining({ type: 'geojson' })
    );

    expect(layers[HOP_ROUTE_CASING_LAYER_ID]).toBeDefined();
    expect(layers[HOP_ROUTE_LINE_LAYER_ID]).toBeDefined();
    expect(layers[HOP_ROUTE_FLOW_LAYER_ID]).toBeDefined();
    expect(layers[HOP_STOPS_CIRCLE_LAYER_ID]).toBeDefined();
    expect(layers[HOP_STOPS_LABEL_LAYER_ID]).toBeDefined();

    // Verify updateStops updates GeoJSON
    const updatedStops = [sampleStops[0], sampleStops[1]];
    controller.updateStops(updatedStops);
    const routeSource = sources[HOP_ROUTE_SOURCE_ID] as { setData: ReturnType<typeof vi.fn> };
    expect(routeSource.setData).toHaveBeenCalled();

    // Verify fitBounds
    controller.fitBounds();
    expect(mockMap.fitBounds).toHaveBeenCalled();

    // Verify cleanup
    controller.cleanup();
    expect(mockMap.removeLayer).toHaveBeenCalledWith(HOP_STOPS_LABEL_LAYER_ID);
    expect(mockMap.removeLayer).toHaveBeenCalledWith(HOP_STOPS_CIRCLE_LAYER_ID);
    expect(mockMap.removeLayer).toHaveBeenCalledWith(HOP_ROUTE_FLOW_LAYER_ID);
    expect(mockMap.removeLayer).toHaveBeenCalledWith(HOP_ROUTE_LINE_LAYER_ID);
    expect(mockMap.removeLayer).toHaveBeenCalledWith(HOP_ROUTE_CASING_LAYER_ID);
    expect(mockMap.removeSource).toHaveBeenCalledWith(HOP_STOPS_SOURCE_ID);
    expect(mockMap.removeSource).toHaveBeenCalledWith(HOP_ROUTE_SOURCE_ID);
  });
});

describe('AreaSearchBar, map controls, searched area boundary, and interactive venue pins', () => {
  it('renders floating AreaSearchBar combobox and map zoom/reset controls inside MapView', () => {
    const html = renderToStaticMarkup(<MapView venues={MOCK_VENUES} />);
    expect(html).toContain('data-testid="area-search-bar"');
    expect(html).toContain('data-testid="area-search-input"');
    expect(html).toContain('role="combobox"');
    expect(html).toContain('data-testid="map-controls"');
    expect(html).toContain('data-testid="map-toggle-3d"');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('data-testid="map-zoom-in"');
    expect(html).toContain('data-testid="map-zoom-out"');
    expect(html).toContain('data-testid="map-reset-view"');
  });

  it('AreaSearchBar.module.css uses zero Tailwind directives', () => {
    const areaCss = fs.readFileSync('src/app/map/AreaSearchBar.module.css', 'utf-8');
    expect(areaCss).not.toContain('@tailwind');
    expect(areaCss).not.toContain('@apply');
  });

  it('setupSearchedAreaLayers registers Google-Maps-style coral boundary layers and updates/cleans up', () => {
    const sources: Record<string, { setData: ReturnType<typeof vi.fn> }> = {};
    const layers: Record<string, { id: string; type: string; paint?: Record<string, unknown> }> = {};
    const mockMap = {
      getSource: vi.fn((id: string) => sources[id]),
      addSource: vi.fn((id: string, source: object) => {
        sources[id] = { ...source, setData: vi.fn() };
      }),
      getLayer: vi.fn((id: string) => layers[id]),
      addLayer: vi.fn((layer: { id: string; type: string; paint?: Record<string, unknown> }) => {
        layers[layer.id] = layer;
      }),
      removeLayer: vi.fn((id: string) => {
        delete layers[id];
      }),
      removeSource: vi.fn((id: string) => {
        delete sources[id];
      }),
    };

    const controller = setupSearchedAreaLayers(mockMap as never);
    expect(sources[SEARCHED_AREA_SOURCE_ID]).toBeDefined();
    expect(layers[SEARCHED_AREA_FILL_LAYER_ID].type).toBe('fill');
    expect(layers[SEARCHED_AREA_CASING_LAYER_ID].type).toBe('line');
    expect(layers[SEARCHED_AREA_BORDER_LAYER_ID].type).toBe('line');
    expect(layers[SEARCHED_AREA_BORDER_LAYER_ID].paint?.['line-color']).toBe('#ff7659');

    const empty = createSearchedAreaGeoJson(null);
    expect(empty.features).toHaveLength(0);

    controller.updateArea({
      id: 'osm-pune',
      name: 'Pune',
      displayName: 'Pune, Maharashtra, India',
      category: 'City',
      bbox: [73.75, 18.42, 73.98, 18.63],
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [73.75, 18.42],
            [73.98, 18.42],
            [73.98, 18.63],
            [73.75, 18.63],
            [73.75, 18.42],
          ],
        ],
      },
      isLiveZone: false,
      zoneId: null,
    });
    expect(sources[SEARCHED_AREA_SOURCE_ID].setData).toHaveBeenCalled();

    controller.cleanup();
    expect(mockMap.removeLayer).toHaveBeenCalledWith(SEARCHED_AREA_BORDER_LAYER_ID);
    expect(mockMap.removeLayer).toHaveBeenCalledWith(SEARCHED_AREA_CASING_LAYER_ID);
    expect(mockMap.removeLayer).toHaveBeenCalledWith(SEARCHED_AREA_FILL_LAYER_ID);
    expect(mockMap.removeSource).toHaveBeenCalledWith(SEARCHED_AREA_SOURCE_ID);
  });

  it('createVenuePinsGeoJson and setupVenuePinsLayers render pins, handle click/hover, and highlight active zones', async () => {
    const selectedId = MOCK_VENUES[0].id;
    const pinsGeoJson = createVenuePinsGeoJson(
      MOCK_VENUES,
      selectedId,
      new Date('2026-11-26T14:00:00.000Z')
    );
    expect(pinsGeoJson.features).toHaveLength(MOCK_VENUES.length);
    expect(pinsGeoJson.features[0].properties?.isSelected).toBe(true);
    expect(typeof pinsGeoJson.features[0].properties?.hasHappyHour).toBe('boolean');

    const sources: Record<string, { setData: ReturnType<typeof vi.fn>; cluster?: boolean }> = {};
    const layers: Record<string, { id: string; type: string }> = {};
    const listeners: Record<string, Array<(...args: unknown[]) => void>> = {};
    const mockCanvas = { style: { cursor: '' } };

    const mockMap = {
      getSource: vi.fn((id: string) => sources[id]),
      addSource: vi.fn((id: string, source: object) => {
        sources[id] = {
          ...source,
          setData: vi.fn(),
          getClusterExpansionZoom: vi.fn().mockResolvedValue(14),
        } as unknown as { setData: ReturnType<typeof vi.fn>; cluster?: boolean };
      }),
      getLayer: vi.fn((id: string) => layers[id]),
      addLayer: vi.fn((layer: { id: string; type: string }) => {
        layers[layer.id] = layer;
      }),
      setFilter: vi.fn(),
      fitBounds: vi.fn(),
      on: vi.fn((event: string, ...args: unknown[]) => {
        const layerOrHandler = args[0];
        const handler = (args.length === 2 ? args[1] : layerOrHandler) as (
          ...a: unknown[]
        ) => void;
        const key = args.length === 2 ? `${event}:${String(layerOrHandler)}` : event;
        if (!listeners[key]) listeners[key] = [];
        listeners[key].push(handler);
      }),
      off: vi.fn(),
      easeTo: vi.fn(),
      removeLayer: vi.fn((id: string) => {
        delete layers[id];
      }),
      removeSource: vi.fn((id: string) => {
        delete sources[id];
      }),
      getCanvas: vi.fn(() => mockCanvas),
    };

    const onVenueClick = vi.fn();
    const onVenueHover = vi.fn();

    const controller = setupVenuePinsLayers(mockMap as never, MOCK_VENUES, {
      selectedVenueId: selectedId,
      onVenueClick,
      onVenueHover,
    });

    expect(sources[VENUE_PINS_SOURCE_ID]).toBeDefined();
    expect(sources[VENUE_PINS_SOURCE_ID].cluster).toBe(true);
    expect(layers[VENUE_CLUSTERS_GLOW_LAYER_ID]).toBeDefined();
    expect(layers[VENUE_CLUSTERS_CIRCLE_LAYER_ID]).toBeDefined();
    expect(layers[VENUE_CLUSTERS_COUNT_LAYER_ID]).toBeDefined();
    expect(layers[VENUE_PINS_HH_PULSE_LAYER_ID]).toBeDefined();
    expect(layers[VENUE_PINS_SELECTED_RING_LAYER_ID]).toBeDefined();
    expect(layers[VENUE_PINS_CIRCLE_LAYER_ID]).toBeDefined();
    expect(layers[VENUE_PINS_LABEL_LAYER_ID]).toBeDefined();
    const labelLayer = layers[VENUE_PINS_LABEL_LAYER_ID] as {
      minzoom?: number;
      layout?: Record<string, unknown>;
    };
    expect(labelLayer.minzoom).toBe(13.5);
    expect(labelLayer.layout?.['icon-text-fit']).toBe('both');
    expect(labelLayer.layout?.['icon-image']).toBeDefined();
    expect(labelLayer.layout?.['text-allow-overlap']).toBe(false);

    // Simulate click on first venue pin
    const pinClick = listeners[`click:${VENUE_PINS_CIRCLE_LAYER_ID}`]?.[0];
    expect(pinClick).toBeDefined();
    pinClick({ features: [{ properties: { id: selectedId } }] });
    expect(onVenueClick).toHaveBeenCalledWith(MOCK_VENUES[0]);

    // Simulate hover enter & leave
    const pinEnter = listeners[`mouseenter:${VENUE_PINS_CIRCLE_LAYER_ID}`]?.[0];
    pinEnter({
      features: [
        {
          properties: {
            id: selectedId,
            zoneName: 'Bandra',
            statusLabel: 'Open',
            isOpen: true,
            isDryDay: false,
          },
        },
      ],
      point: { x: 120, y: 80 },
    });
    expect(onVenueHover).toHaveBeenCalledWith(
      expect.objectContaining({
        venue: MOCK_VENUES[0],
        zoneName: 'Bandra',
        x: 120,
        y: 80,
      })
    );

    const pinLeave = listeners[`mouseleave:${VENUE_PINS_CIRCLE_LAYER_ID}`]?.[0];
    pinLeave();
    expect(onVenueHover).toHaveBeenLastCalledWith(null);

    // Simulate click on cluster circle
    const clusterClick = listeners[`click:${VENUE_CLUSTERS_CIRCLE_LAYER_ID}`]?.[0];
    expect(clusterClick).toBeDefined();
    await clusterClick({
      features: [
        {
          properties: { cluster_id: 42 },
          geometry: { type: 'Point', coordinates: [72.836, 19.055] },
        },
      ],
    });
    expect(mockMap.easeTo).toHaveBeenCalledWith(
      expect.objectContaining({
        center: [72.836, 19.055],
        zoom: 14.6,
        pitch: 55,
        bearing: -18,
      })
    );

    // Verify active zone highlight helper
    layers[ZONE_ACTIVE_FILL_LAYER_ID] = { id: ZONE_ACTIVE_FILL_LAYER_ID, type: 'fill' };
    layers[ZONE_ACTIVE_BORDER_LAYER_ID] = { id: ZONE_ACTIVE_BORDER_LAYER_ID, type: 'line' };
    updateActiveZoneHighlight(mockMap as never, 'bandra', { fitToZone: true });
    expect(mockMap.setFilter).toHaveBeenCalledWith(ZONE_ACTIVE_FILL_LAYER_ID, [
      '==',
      ['get', 'id'],
      'bandra',
    ]);
    expect(mockMap.fitBounds).toHaveBeenCalled();

    controller.cleanup();
    expect(mockMap.removeLayer).toHaveBeenCalledWith(VENUE_PINS_LABEL_LAYER_ID);
    expect(mockMap.removeLayer).toHaveBeenCalledWith(VENUE_PINS_CIRCLE_LAYER_ID);
    expect(mockMap.removeLayer).toHaveBeenCalledWith(VENUE_PINS_SELECTED_RING_LAYER_ID);
    expect(mockMap.removeLayer).toHaveBeenCalledWith(VENUE_PINS_HH_PULSE_LAYER_ID);
    expect(mockMap.removeLayer).toHaveBeenCalledWith(VENUE_CLUSTERS_COUNT_LAYER_ID);
    expect(mockMap.removeLayer).toHaveBeenCalledWith(VENUE_CLUSTERS_CIRCLE_LAYER_ID);
    expect(mockMap.removeLayer).toHaveBeenCalledWith(VENUE_CLUSTERS_GLOW_LAYER_ID);
    expect(mockMap.removeSource).toHaveBeenCalledWith(VENUE_PINS_SOURCE_ID);
  });
});
