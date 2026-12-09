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
  sandFill: string;
  urbanBlock: string;
  industrialBlock: string;
  pitchFill: string;
  parkFill: string;
  parkPattern: string;
  parkPatternOpacity: number;
  parkOutline: string;
  waterFill: string;
  waterPattern: string;
  waterPatternOpacity: number;
  waterShelf: string;
  waterShore: string;
  waterway: string;
  aeroway: string;
  boundary: string;
  roadPath: string;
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
  background: '#22281f',
  landcoverGreen: '#233422',
  sandFill: '#333626',
  urbanBlock: '#2b3327',
  industrialBlock: '#242b23',
  pitchFill: '#243c24',
  parkFill: '#223420',
  parkPattern: PARK_GRID_DARK_ID,
  parkPatternOpacity: 0.92,
  parkOutline: 'rgba(215, 255, 88, 0.24)',
  waterFill: '#162733',
  waterPattern: WATER_HALFTONE_DARK_ID,
  waterPatternOpacity: 0.55,
  waterShelf: '#1f3646',
  waterShore: '#0b151c',
  waterway: '#1a2f3d',
  aeroway: '#2c3428',
  boundary: 'rgba(155, 160, 146, 0.3)',
  roadPath: '#2d3529',
  roadMinor: '#384133',
  roadMinorCasing: '#11140f',
  roadCasing: '#11140f',
  roadSecondary: '#4b5645',
  roadPrimary: '#525f4c',
  highwayGlow: '#d7ff58',
  highwayGlowOpacity: 0.48,
  highwayCore: '#5c6b54',
  highwayCoreOpacity: 1,
  rail: '#343e2f',
  buildingLow: '#293226',
  buildingMid: '#374332',
  buildingTall: '#4c5d45',
  buildingOutline: '#090b08',
  buildingOutlineOpacity: 0.92,
  buildingOutlineWidth: 1.2,
  buildingTallAccent: '#78925a',
  buildingTallAccentOpacity: 0.65,
  buildingTallAccentWidth: 1.2,
  roadLabel: '#bfc5b6',
  placeLabel: '#fbfaf4',
  labelHalo: '#11140f',
};

const LIGHT_PALETTE: ThemePalette = {
  background: '#f2efe4',
  landcoverGreen: '#d9e6cc',
  sandFill: '#ede3c9',
  urbanBlock: '#eae6d8',
  industrialBlock: '#e2ded0',
  pitchFill: '#cbe2b6',
  parkFill: '#d7e5ca',
  parkPattern: PARK_GRID_LIGHT_ID,
  parkPatternOpacity: 0.92,
  parkOutline: 'rgba(17, 20, 15, 0.18)',
  waterFill: '#9ecad0',
  waterPattern: WATER_HALFTONE_LIGHT_ID,
  waterPatternOpacity: 0.55,
  waterShelf: '#b5dbdf',
  waterShore: '#5b8c93',
  waterway: '#94c2c9',
  aeroway: '#dfdace',
  boundary: 'rgba(17, 20, 15, 0.24)',
  roadPath: '#dcd7c8',
  roadMinor: '#e7e3d4',
  roadMinorCasing: '#9e9989',
  roadCasing: '#726f64',
  roadSecondary: '#d8d3c3',
  roadPrimary: '#cfc9b8',
  highwayGlow: '#2a2d25',
  highwayGlowOpacity: 0.72,
  highwayCore: '#c94d32',
  highwayCoreOpacity: 0.92,
  rail: '#b5afa0',
  buildingLow: '#fcfaf2',
  buildingMid: '#ece7d8',
  buildingTall: '#dad3c2',
  buildingOutline: 'rgba(17, 20, 15, 0.55)',
  buildingOutlineOpacity: 1,
  buildingOutlineWidth: 1.2,
  buildingTallAccent: '#ffffff',
  buildingTallAccentOpacity: 0.55,
  buildingTallAccentWidth: 1.2,
  roadLabel: '#45483f',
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
      filter: ['in', ['get', 'class'], ['literal', ['grass', 'wood', 'wetland', 'scrub', 'farmland']]],
      paint: {
        'fill-color': p.landcoverGreen,
        'fill-opacity': 0.8,
      },
    },
    {
      id: 'peg-landcover-sand',
      type: 'fill',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'landcover',
      filter: ['==', ['get', 'class'], 'sand'],
      paint: {
        'fill-color': p.sandFill,
        'fill-opacity': 0.9,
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
        ['literal', ['residential', 'commercial', 'retail', 'suburb', 'neighbourhood']],
      ],
      paint: {
        'fill-color': p.urbanBlock,
        'fill-opacity': 0.85,
      },
    },
    {
      id: 'peg-landuse-industrial',
      type: 'fill',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'landuse',
      filter: ['in', ['get', 'class'], ['literal', ['industrial', 'railway', 'military', 'hospital']]],
      paint: {
        'fill-color': p.industrialBlock,
        'fill-opacity': 0.9,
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
      id: 'peg-landuse-green',
      type: 'fill',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'landuse',
      filter: [
        'in',
        ['get', 'class'],
        ['literal', ['park', 'forest', 'grass', 'meadow', 'recreation_ground', 'village_green', 'cemetery']],
      ],
      paint: {
        'fill-color': p.parkFill,
        'fill-opacity': 0.88,
      },
    },
    {
      id: 'peg-park-pitches',
      type: 'fill',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'landuse',
      filter: ['in', ['get', 'class'], ['literal', ['pitch', 'stadium', 'recreation_ground']]],
      paint: {
        'fill-color': p.pitchFill,
        'fill-opacity': 0.92,
      },
    },
    {
      id: 'peg-forest-trees',
      type: 'fill',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'landcover',
      minzoom: 10.5,
      filter: ['in', ['get', 'class'], ['literal', ['wood', 'forest', 'grass', 'wetland', 'scrub', 'farmland']]],
      paint: {
        'fill-pattern': p.parkPattern,
        'fill-opacity': p.parkPatternOpacity,
      },
    },
    {
      id: 'peg-landuse-green-trees',
      type: 'fill',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'landuse',
      minzoom: 10.5,
      filter: [
        'in',
        ['get', 'class'],
        ['literal', ['park', 'forest', 'grass', 'meadow', 'recreation_ground', 'village_green', 'cemetery']],
      ],
      paint: {
        'fill-pattern': p.parkPattern,
        'fill-opacity': p.parkPatternOpacity,
      },
    },
    {
      id: 'peg-park-pattern',
      type: 'fill',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'park',
      minzoom: 10.5,
      paint: {
        'fill-pattern': p.parkPattern,
        'fill-opacity': p.parkPatternOpacity,
      },
    },
    {
      id: 'peg-park-outline',
      type: 'line',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'park',
      minzoom: 12,
      paint: {
        'line-color': p.parkOutline,
        'line-width': 1,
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
      id: 'peg-water-shore-shelf',
      type: 'line',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'water',
      minzoom: 9.5,
      paint: {
        'line-color': p.waterShelf,
        'line-width': ['interpolate', ['linear'], ['zoom'], 9.5, 1.5, 14, 3.2],
      },
    },
    {
      id: 'peg-water-shore',
      type: 'line',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'water',
      minzoom: 9,
      paint: {
        'line-color': p.waterShore,
        'line-width': ['interpolate', ['linear'], ['zoom'], 9, 1, 14, 1.8],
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
      id: 'peg-road-paths',
      type: 'line',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'transportation',
      minzoom: 13,
      filter: ['in', ['get', 'class'], ['literal', ['path', 'pedestrian', 'track', 'cycleway']]],
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
      },
      paint: {
        'line-color': p.roadPath,
        'line-width': ['interpolate', ['linear'], ['zoom'], 13, 0.7, 17, 1.8],
        'line-dasharray': [2, 1.5],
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
      filter: [
        'in',
        ['get', 'class'],
        ['literal', ['secondary', 'tertiary', 'secondary_link', 'tertiary_link']],
      ],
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
      filter: [
        'in',
        ['get', 'class'],
        ['literal', ['secondary', 'tertiary', 'secondary_link', 'tertiary_link']],
      ],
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
      filter: ['in', ['get', 'class'], ['literal', ['primary', 'primary_link']]],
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
      filter: ['in', ['get', 'class'], ['literal', ['primary', 'primary_link']]],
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
      filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'motorway_link', 'trunk_link']]],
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
      filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'motorway_link', 'trunk_link']]],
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
      id: 'peg-building-outline',
      type: 'line',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'building',
      minzoom: 12.8,
      paint: {
        'line-color': p.buildingOutline,
        'line-opacity': p.buildingOutlineOpacity,
        'line-width': p.buildingOutlineWidth,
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
          ['coalesce', ['get', 'render_height'], ['get', 'height'], 6],
          0,
          p.buildingLow,
          22,
          p.buildingMid,
          65,
          p.buildingTall,
        ],
        'fill-extrusion-height': [
          'interpolate',
          ['linear'],
          ['zoom'],
          12.8,
          0,
          14.0,
          ['max', 7, ['*', ['coalesce', ['get', 'render_height'], ['get', 'height'], 6], 1.45]],
        ],
        'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
        'fill-extrusion-vertical-gradient': true,
        'fill-extrusion-opacity': 1,
      },
    },
    {
      id: 'peg-building-tall-accent',
      type: 'fill-extrusion',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'building',
      minzoom: 13.5,
      filter: ['>=', ['coalesce', ['get', 'render_height'], 0], 26],
      paint: {
        'fill-extrusion-color': p.buildingTallAccent,
        'fill-extrusion-base': [
          'interpolate',
          ['linear'],
          ['zoom'],
          12.8,
          0,
          14.0,
          ['max', 7, ['*', ['coalesce', ['get', 'render_height'], ['get', 'height'], 26], 1.45]],
        ],
        'fill-extrusion-height': [
          'interpolate',
          ['linear'],
          ['zoom'],
          12.8,
          0,
          14.0,
          [
            '+',
            ['max', 7, ['*', ['coalesce', ['get', 'render_height'], ['get', 'height'], 26], 1.45]],
            1.0,
          ],
        ],
        'fill-extrusion-opacity': p.buildingTallAccentOpacity,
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
      minzoom: 8,
      maxzoom: 11.2,
      filter: ['in', ['get', 'class'], ['literal', ['city', 'town']]],
      layout: {
        'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']],
        'text-font': [MAP_FONT_MONO],
        'text-size': ['interpolate', ['linear'], ['zoom'], 8, 10, 11.2, 12],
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
      maxzoom: 12.2,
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
      color: theme === 'dark' ? '#f3f8ee' : '#ffffff',
      intensity: theme === 'dark' ? 0.78 : 0.52,
      position: [1.3, 210, 26],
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
