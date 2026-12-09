import type { LayerSpecification, StyleSpecification } from 'maplibre-gl';
import {
  VECTOR_TILE_SOURCE_ID,
  OPENFREEMAP_TILEJSON_URL,
  MAP_FONT_MONO,
  MAP_FONT_DISPLAY,
  getMapGlyphsUrl,
} from '../constants';
import {
  WATER_HALFTONE_DARK_ID,
  WATER_HALFTONE_LIGHT_ID,
  PARK_GRID_DARK_ID,
  PARK_GRID_LIGHT_ID,
} from '../sprites';

export type PegMapTheme = 'dark' | 'light';

interface ThemePalette {
  background: string;
  landcoverGreen: string;
  urbanBlock: string;
  parkFill: string;
  parkPattern: string;
  waterFill: string;
  waterPattern: string;
  waterway: string;
  aeroway: string;
  boundary: string;
  roadMinor: string;
  roadCasing: string;
  roadSecondary: string;
  roadPrimary: string;
  highwayGlow: string;
  highwayGlowOpacity: number;
  highwayCore: string;
  highwayCoreOpacity: number;
  rail: string;
  buildingBase: string;
  buildingHigh: string;
  buildingOutline: string;
  buildingOutlineOpacity: number;
  buildingOutlineWidth: number;
  buildingTallAccent: string;
  buildingTallAccentOpacity: number;
  roadLabel: string;
  placeLabel: string;
  labelHalo: string;
}

const DARK_PALETTE: ThemePalette = {
  background: '#0d0f0c',
  landcoverGreen: '#121811',
  urbanBlock: '#121611',
  parkFill: '#131b12',
  parkPattern: PARK_GRID_DARK_ID,
  waterFill: '#070907',
  waterPattern: WATER_HALFTONE_DARK_ID,
  waterway: '#070907',
  aeroway: '#181d16',
  boundary: 'rgba(155, 160, 146, 0.24)',
  roadMinor: '#1d231a',
  roadCasing: '#0d0f0c',
  roadSecondary: '#2b3426',
  roadPrimary: '#2b3426',
  highwayGlow: '#d7ff58',
  highwayGlowOpacity: 0.28,
  highwayCore: '#394631',
  highwayCoreOpacity: 1,
  rail: '#242a21',
  buildingBase: '#1c2219',
  buildingHigh: '#273022',
  buildingOutline: '#070907',
  buildingOutlineOpacity: 1,
  buildingOutlineWidth: 1.2,
  buildingTallAccent: '#d7ff58',
  buildingTallAccentOpacity: 0.22,
  roadLabel: '#9ba092',
  placeLabel: '#fbfaf4',
  labelHalo: '#0d0f0c',
};

const LIGHT_PALETTE: ThemePalette = {
  background: '#f0eee5',
  landcoverGreen: '#e3ebd8',
  urbanBlock: '#e9e6db',
  parkFill: '#dde8d1',
  parkPattern: PARK_GRID_LIGHT_ID,
  waterFill: '#d6e2dc',
  waterPattern: WATER_HALFTONE_LIGHT_ID,
  waterway: '#c8d7cf',
  aeroway: '#dedad0',
  boundary: 'rgba(17, 20, 15, 0.18)',
  roadMinor: '#dcd8ca',
  roadCasing: '#fbfaf4',
  roadSecondary: '#cbc6b6',
  roadPrimary: '#cbc6b6',
  highwayGlow: '#b93217',
  highwayGlowOpacity: 0.18,
  highwayCore: '#1e241a',
  highwayCoreOpacity: 0.55,
  rail: '#c7c3b4',
  buildingBase: '#fbfaf4',
  buildingHigh: '#e7e4d8',
  buildingOutline: '#11140f',
  buildingOutlineOpacity: 0.22,
  buildingOutlineWidth: 1,
  buildingTallAccent: '#11140f',
  buildingTallAccentOpacity: 0.14,
  roadLabel: '#595b52',
  placeLabel: '#11140f',
  labelHalo: '#fbfaf4',
};

/**
 * Builds the Hybrid "Nightlife Radar x Arcade 3D" MapLibre GL StyleSpecification
 * backed by OpenFreeMap OpenMapTiles vector tiles and self-hosted SDF glyphs.
 *
 * Dark and light variants share identical source IDs and layer IDs so theme
 * toggles diff seamlessly on the GPU with zero tile reloads or canvas flashes.
 */
export function createPegMapStyle(
  theme: PegMapTheme = 'dark',
  origin?: string
): StyleSpecification {
  const p = theme === 'light' ? LIGHT_PALETTE : DARK_PALETTE;

  const layers: LayerSpecification[] = [
    {
      id: 'peg-background',
      type: 'background',
      paint: {
        'background-color': p.background,
      },
    },
    {
      id: 'peg-landcover',
      type: 'fill',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'landcover',
      filter: ['in', ['get', 'class'], ['literal', ['grass', 'wood', 'wetland']]],
      paint: {
        'fill-color': p.landcoverGreen,
        'fill-opacity': 0.65,
      },
    },
    {
      id: 'peg-landuse-urban',
      type: 'fill',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'landuse',
      filter: [
        'in',
        ['get', 'class'],
        ['literal', ['residential', 'commercial', 'industrial', 'retail', 'suburb', 'neighbourhood']],
      ],
      paint: {
        'fill-color': p.urbanBlock,
        'fill-opacity': 0.85,
      },
    },
    {
      id: 'peg-park-fill',
      type: 'fill',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'park',
      paint: {
        'fill-color': p.parkFill,
      },
    },
    {
      id: 'peg-park-pattern',
      type: 'fill',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'park',
      paint: {
        'fill-pattern': p.parkPattern,
        'fill-opacity': 0.45,
      },
    },
    {
      id: 'peg-water-fill',
      type: 'fill',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'water',
      paint: {
        'fill-color': p.waterFill,
      },
    },
    {
      id: 'peg-water-pattern',
      type: 'fill',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'water',
      paint: {
        'fill-pattern': p.waterPattern,
        'fill-opacity': 0.35,
      },
    },
    {
      id: 'peg-waterway',
      type: 'line',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'waterway',
      paint: {
        'line-color': p.waterway,
        'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.6, 15, 2.5],
      },
    },
    {
      id: 'peg-aeroway',
      type: 'fill',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'aeroway',
      filter: ['==', ['geometry-type'], 'Polygon'],
      paint: {
        'fill-color': p.aeroway,
        'fill-opacity': 0.7,
      },
    },
    {
      id: 'peg-boundary',
      type: 'line',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'boundary',
      filter: ['<=', ['get', 'admin_level'], 4],
      paint: {
        'line-color': p.boundary,
        'line-width': 1,
        'line-dasharray': [4, 3],
      },
    },
    {
      id: 'peg-road-minor',
      type: 'line',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'transportation',
      minzoom: 12,
      filter: ['in', ['get', 'class'], ['literal', ['minor', 'service']]],
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
      },
      paint: {
        'line-color': p.roadMinor,
        'line-width': ['interpolate', ['exponential', 1.4], ['zoom'], 12, 0.8, 17, 3.5],
      },
    },
    {
      id: 'peg-road-secondary-casing',
      type: 'line',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'transportation',
      minzoom: 10,
      filter: ['in', ['get', 'class'], ['literal', ['secondary', 'tertiary']]],
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
      },
      paint: {
        'line-color': p.roadCasing,
        'line-width': ['interpolate', ['exponential', 1.4], ['zoom'], 10, 1.6, 16, 8],
      },
    },
    {
      id: 'peg-road-secondary',
      type: 'line',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'transportation',
      minzoom: 10,
      filter: ['in', ['get', 'class'], ['literal', ['secondary', 'tertiary']]],
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
      },
      paint: {
        'line-color': p.roadSecondary,
        'line-width': ['interpolate', ['exponential', 1.4], ['zoom'], 10, 1, 16, 6],
      },
    },
    {
      id: 'peg-road-primary-casing',
      type: 'line',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'transportation',
      minzoom: 9,
      filter: ['==', ['get', 'class'], 'primary'],
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
      },
      paint: {
        'line-color': p.roadCasing,
        'line-width': ['interpolate', ['exponential', 1.4], ['zoom'], 9, 2, 16, 10],
      },
    },
    {
      id: 'peg-road-primary',
      type: 'line',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'transportation',
      minzoom: 9,
      filter: ['==', ['get', 'class'], 'primary'],
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
      },
      paint: {
        'line-color': p.roadPrimary,
        'line-width': ['interpolate', ['exponential', 1.4], ['zoom'], 9, 1.2, 16, 7.5],
      },
    },
    {
      id: 'peg-road-rail',
      type: 'line',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'transportation',
      minzoom: 11,
      filter: ['==', ['get', 'class'], 'rail'],
      paint: {
        'line-color': p.rail,
        'line-width': 1.2,
        'line-dasharray': [3, 3],
      },
    },
    {
      id: 'peg-road-highway-glow',
      type: 'line',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'transportation',
      minzoom: 7,
      filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk']]],
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
      },
      paint: {
        'line-color': p.highwayGlow,
        'line-opacity': p.highwayGlowOpacity,
        'line-width': ['interpolate', ['exponential', 1.4], ['zoom'], 7, 3, 12, 6.5, 16, 14],
      },
    },
    {
      id: 'peg-road-highway',
      type: 'line',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'transportation',
      minzoom: 7,
      filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk']]],
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
      },
      paint: {
        'line-color': p.highwayCore,
        'line-opacity': p.highwayCoreOpacity,
        'line-width': ['interpolate', ['exponential', 1.4], ['zoom'], 7, 1.2, 12, 3.2, 16, 9],
      },
    },
    {
      id: 'peg-building-3d',
      type: 'fill-extrusion',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'building',
      minzoom: 13.5,
      paint: {
        'fill-extrusion-color': [
          'interpolate',
          ['linear'],
          ['coalesce', ['get', 'render_height'], 12],
          0,
          p.buildingBase,
          45,
          p.buildingHigh,
        ],
        'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 12],
        'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
        'fill-extrusion-vertical-gradient': true,
        'fill-extrusion-opacity': 0.92,
      },
    },
    {
      id: 'peg-building-outline',
      type: 'line',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'building',
      minzoom: 14,
      paint: {
        'line-color': p.buildingOutline,
        'line-opacity': p.buildingOutlineOpacity,
        'line-width': p.buildingOutlineWidth,
      },
    },
    {
      id: 'peg-building-tall-accent',
      type: 'line',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'building',
      minzoom: 14.5,
      filter: ['>=', ['coalesce', ['get', 'render_height'], 0], 30],
      paint: {
        'line-color': p.buildingTallAccent,
        'line-opacity': p.buildingTallAccentOpacity,
        'line-width': 1.1,
      },
    },
    {
      id: 'peg-road-label',
      type: 'symbol',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'transportation_name',
      minzoom: 12,
      filter: [
        'in',
        ['get', 'class'],
        ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary']],
      ],
      layout: {
        'symbol-placement': 'line',
        'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']],
        'text-font': [MAP_FONT_MONO],
        'text-size': ['interpolate', ['linear'], ['zoom'], 12, 9.5, 16, 11.5],
        'text-letter-spacing': 0.06,
        'text-max-angle': 30,
      },
      paint: {
        'text-color': p.roadLabel,
        'text-halo-color': p.labelHalo,
        'text-halo-width': 1.8,
      },
    },
    {
      id: 'peg-place-neighborhood',
      type: 'symbol',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'place',
      minzoom: 11.5,
      filter: ['in', ['get', 'class'], ['literal', ['suburb', 'quarter', 'neighbourhood']]],
      layout: {
        'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']],
        'text-font': [MAP_FONT_MONO],
        'text-size': ['interpolate', ['linear'], ['zoom'], 11.5, 10.5, 15, 13],
        'text-transform': 'uppercase',
        'text-letter-spacing': 0.08,
      },
      paint: {
        'text-color': p.placeLabel,
        'text-halo-color': p.labelHalo,
        'text-halo-width': 1.8,
      },
    },
    {
      id: 'peg-place-city',
      type: 'symbol',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'place',
      minzoom: 6,
      maxzoom: 13,
      filter: ['in', ['get', 'class'], ['literal', ['city', 'town']]],
      layout: {
        'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']],
        'text-font': [MAP_FONT_DISPLAY],
        'text-size': ['interpolate', ['linear'], ['zoom'], 6, 12, 11, 18],
        'text-transform': 'uppercase',
        'text-letter-spacing': 0.06,
      },
      paint: {
        'text-color': p.placeLabel,
        'text-halo-color': p.labelHalo,
        'text-halo-width': 2,
      },
    },
  ];

  return {
    version: 8,
    name: theme === 'light' ? 'peg-field-guide-light' : 'peg-nightlife-radar-dark',
    glyphs: getMapGlyphsUrl(origin),
    sources: {
      [VECTOR_TILE_SOURCE_ID]: {
        type: 'vector',
        url: OPENFREEMAP_TILEJSON_URL,
        attribution: '© OpenStreetMap contributors · OpenFreeMap',
      },
    },
    layers,
  };
}

export const PEG_DARK_STYLE: StyleSpecification = createPegMapStyle('dark');
export const PEG_LIGHT_STYLE: StyleSpecification = createPegMapStyle('light');
