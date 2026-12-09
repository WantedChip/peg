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
  parkPatternOpacity: number;
  waterFill: string;
  waterPattern: string;
  waterPatternOpacity: number;
  waterway: string;
  aeroway: string;
  boundary: string;
  roadMinor: string;
  roadMinorCasing: string;
  roadCasing: string;
  roadSecondary: string;
  roadPrimary: string;
  highwayGlow: string;
  highwayGlowOpacity: number;
  highwayCore: string;
  highwayCoreOpacity: number;
  rail: string;
  buildingLow: string;
  buildingMid: string;
  buildingTall: string;
  buildingOutline: string;
  buildingOutlineOpacity: number;
  buildingOutlineWidth: number;
  buildingTallAccent: string;
  buildingTallAccentOpacity: number;
  buildingTallAccentWidth: number;
  roadLabel: string;
  placeLabel: string;
  labelHalo: string;
}

const DARK_PALETTE: ThemePalette = {
  background: '#1e231c',
  landcoverGreen: '#223020',
  urbanBlock: '#252b22',
  parkFill: '#223020',
  parkPattern: PARK_GRID_DARK_ID,
  parkPatternOpacity: 0.55,
  waterFill: '#131d24',
  waterPattern: WATER_HALFTONE_DARK_ID,
  waterPatternOpacity: 0.45,
  waterway: '#131d24',
  aeroway: '#283024',
  boundary: 'rgba(155, 160, 146, 0.28)',
  roadMinor: '#323a30',
  roadMinorCasing: '#121510',
  roadCasing: '#121510',
  roadSecondary: '#434e3f',
  roadPrimary: '#434e3f',
  highwayGlow: '#d7ff58',
  highwayGlowOpacity: 0.42,
  highwayCore: '#52604c',
  highwayCoreOpacity: 1,
  rail: '#30392c',
  buildingLow: '#2e372b',
  buildingMid: '#3d4938',
  buildingTall: '#4e5d47',
  buildingOutline: '#090b08',
  buildingOutlineOpacity: 1,
  buildingOutlineWidth: 1.4,
  buildingTallAccent: '#d7ff58',
  buildingTallAccentOpacity: 0.45,
  buildingTallAccentWidth: 1.2,
  roadLabel: '#b4baab',
  placeLabel: '#fbfaf4',
  labelHalo: '#121510',
};

const LIGHT_PALETTE: ThemePalette = {
  background: '#f0eee5',
  landcoverGreen: '#e0ead4',
  urbanBlock: '#e8e5d8',
  parkFill: '#d8e6cc',
  parkPattern: PARK_GRID_LIGHT_ID,
  parkPatternOpacity: 0.45,
  waterFill: '#c9dbd5',
  waterPattern: WATER_HALFTONE_LIGHT_ID,
  waterPatternOpacity: 0.45,
  waterway: '#b6cdc5',
  aeroway: '#dad6ca',
  boundary: 'rgba(17, 20, 15, 0.22)',
  roadMinor: '#e4e0d3',
  roadMinorCasing: '#b6b0a0',
  roadCasing: '#aea796',
  roadSecondary: '#d4cfc0',
  roadPrimary: '#cbc5b4',
  highwayGlow: '#b93217',
  highwayGlowOpacity: 0.22,
  highwayCore: '#1e241a',
  highwayCoreOpacity: 0.65,
  rail: '#bcb6a6',
  buildingLow: '#fbfaf4',
  buildingMid: '#ebe7da',
  buildingTall: '#dcd7c7',
  buildingOutline: 'rgba(17, 20, 15, 0.45)',
  buildingOutlineOpacity: 1,
  buildingOutlineWidth: 1.2,
  buildingTallAccent: '#11140f',
  buildingTallAccentOpacity: 0.18,
  buildingTallAccentWidth: 1.1,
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
        'fill-opacity': p.parkPatternOpacity,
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
        'fill-opacity': p.waterPatternOpacity,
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
      id: 'peg-road-minor-casing',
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
        'line-color': p.roadMinorCasing,
        'line-width': ['interpolate', ['exponential', 1.4], ['zoom'], 12, 2.8, 17, 5.5],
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
        'line-width': ['interpolate', ['exponential', 1.4], ['zoom'], 10, 4, 16, 9],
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
        'line-width': ['interpolate', ['exponential', 1.4], ['zoom'], 9, 4.2, 16, 10.5],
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
      minzoom: 12.8,
      paint: {
        'fill-extrusion-color': [
          'interpolate',
          ['linear'],
          ['coalesce', ['get', 'render_height'], ['get', 'height'], 14],
          0,
          p.buildingLow,
          25,
          p.buildingMid,
          60,
          p.buildingTall,
        ],
        'fill-extrusion-height': [
          'interpolate',
          ['linear'],
          ['zoom'],
          12.8,
          0,
          14.0,
          ['max', 18, ['*', ['coalesce', ['get', 'render_height'], ['get', 'height'], 14], 1.8]],
        ],
        'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
        'fill-extrusion-vertical-gradient': true,
        'fill-extrusion-opacity': 0.95,
      },
    },
    {
      id: 'peg-building-outline',
      type: 'line',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'building',
      minzoom: 13.5,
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
      minzoom: 13.5,
      filter: ['>=', ['coalesce', ['get', 'render_height'], 0], 22],
      paint: {
        'line-color': p.buildingTallAccent,
        'line-opacity': p.buildingTallAccentOpacity,
        'line-width': p.buildingTallAccentWidth,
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
      filter: ['in', ['get', 'class'], ['literal', ['city', 'town', 'suburb']]],
      layout: {
        'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']],
        'text-font': [MAP_FONT_MONO],
        'text-size': ['interpolate', ['linear'], ['zoom'], 11.5, 10.5, 15, 13],
        'text-transform': 'uppercase',
        'text-letter-spacing': 0.08,
      },
      paint: {
        'text-color': p.placeLabel,
        'text-opacity': 0.55,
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
    light: {
      anchor: 'viewport',
      color: theme === 'dark' ? '#f4ffe0' : '#ffffff',
      intensity: theme === 'dark' ? 0.55 : 0.45,
      position: [1.5, 210, 35],
    },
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
