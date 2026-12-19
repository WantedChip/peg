import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl';
import {
  VECTOR_TILE_SOURCE_ID,
  OPENFREEMAP_TILEJSON_URL,
  VERSATILES_BUILDINGS_SOURCE_ID,
  VERSATILES_BUILDINGS_TILE_URL,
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
  highwayCenterline: string;
  highwayCenterlineOpacity: number;
  rail: string;
  buildingShadow: string;
  buildingLow: string;
  buildingMid: string;
  buildingTall: string;
  buildingShades: [string, string, string, string, string];
  buildingMidShades: [string, string, string];
  buildingTallShades: [string, string];
  buildingOutline: string;
  buildingOutlineOpacity: number;
  buildingTallAccent: string;
  buildingTallAccentOpacity: number;
  roadLabel: string;
  placeLabel: string;
  labelHalo: string;
}

const DARK_PALETTE: ThemePalette = {
  background: '#22281f',
  landcoverGreen: '#1e2c1c',
  sandFill: '#2c3022',
  urbanBlock: '#272f23',
  industrialBlock: '#20261d',
  pitchFill: '#20371e',
  parkFill: '#1b291a',
  parkPattern: PARK_GRID_DARK_ID,
  parkPatternOpacity: 0.95,
  parkOutline: 'rgba(155, 215, 95, 0.24)',
  waterFill: '#162733',
  waterPattern: WATER_HALFTONE_DARK_ID,
  waterPatternOpacity: 0.8,
  waterShelf: '#213b4c',
  waterShore: '#070f15',
  waterway: '#182d3b',
  aeroway: '#2a3226',
  boundary: 'rgba(155, 160, 146, 0.3)',
  roadPath: '#3c4b36',
  roadMinor: '#353e30',
  roadMinorCasing: '#0d100c',
  roadCasing: '#0a0c09',
  roadSecondary: '#434f3d',
  roadPrimary: '#4d5b46',
  highwayGlow: '#d7ff58',
  highwayGlowOpacity: 0.36,
  highwayCore: '#4f5e48',
  highwayCoreOpacity: 1,
  highwayCenterline: '#8da86c',
  highwayCenterlineOpacity: 0.72,
  rail: '#4a5743',
  buildingShadow: 'rgba(4, 6, 4, 0.56)',
  buildingLow: '#313c2d',
  buildingMid: '#41503b',
  buildingTall: '#566b52',
  buildingShades: ['#232b20', '#303c2c', '#3e4c38', '#334747', '#4a5a41'],
  buildingMidShades: ['#3c4c38', '#384b49', '#495b42'],
  buildingTallShades: ['#4c5f48', '#566b52'],
  buildingOutline: '#060806',
  buildingOutlineOpacity: 0.95,
  buildingTallAccent: '#c4ef4f',
  buildingTallAccentOpacity: 0.26,
  roadLabel: '#bfc5b6',
  placeLabel: '#fbfaf4',
  labelHalo: '#11140f',
};

const LIGHT_PALETTE: ThemePalette = {
  background: '#ede9dc',
  landcoverGreen: '#d8e6cc',
  sandFill: '#e9ddb9',
  urbanBlock: '#e6e1d2',
  industrialBlock: '#ddd7c7',
  pitchFill: '#c6deb2',
  parkFill: '#cee0c0',
  parkPattern: PARK_GRID_LIGHT_ID,
  parkPatternOpacity: 0.92,
  parkOutline: 'rgba(56, 72, 48, 0.25)',
  waterFill: '#a4ccd0',
  waterPattern: WATER_HALFTONE_LIGHT_ID,
  waterPatternOpacity: 0.78,
  waterShelf: '#c2e1e3',
  waterShore: '#48696e',
  waterway: '#94c2c8',
  aeroway: '#ddd7c7',
  boundary: 'rgba(17, 20, 15, 0.24)',
  roadPath: 'rgba(66, 78, 58, 0.48)',
  roadMinor: '#f1ede1',
  roadMinorCasing: '#8b8677',
  roadCasing: '#56534a',
  roadSecondary: '#e6e0d0',
  roadPrimary: '#dfd8c6',
  highwayGlow: '#47453c',
  highwayGlowOpacity: 0.92,
  highwayCore: '#dbd4c2',
  highwayCoreOpacity: 1,
  highwayCenterline: '#c94d32',
  highwayCenterlineOpacity: 0.95,
  rail: '#6d6a5f',
  buildingShadow: 'rgba(20, 26, 30, 0.20)',
  buildingLow: '#dfd9c9',
  buildingMid: '#b5c1c4',
  buildingTall: '#8da3b3',
  buildingShades: ['#ede7da', '#dbd5c5', '#c9c6b9', '#b8c4c7', '#a7b7bf'],
  buildingMidShades: ['#a4b6c0', '#b4c2c8', '#95a9b6'],
  buildingTallShades: ['#8fa5b5', '#7c94a5'],
  buildingOutline: 'rgba(24, 28, 30, 0.68)',
  buildingOutlineOpacity: 1,
  buildingTallAccent: '#eef5f7',
  buildingTallAccentOpacity: 0.65,
  roadLabel: '#45483f',
  placeLabel: '#11140f',
  labelHalo: '#fbfaf4',
};

/**
 * Builds a deterministic bucket index (`0..buckets-1`) from a VersaTiles OSM building
 * feature ID (stripping the trailing type digit and mixing prime factors so adjacent
 * sequential OSM ways never stripe into identical shades).
 */
function buildingShadeBucket(buckets: number): ExpressionSpecification {
  return [
    '%',
    [
      'floor',
      [
        '*',
        ['%', ['floor', ['/', ['coalesce', ['to-number', ['id']], 0], 10]], 997],
        37,
      ],
    ],
    buckets,
  ];
}

/**
 * Scales building height in meters with 1:1 visual fidelity across low/mid-rises
 * (0–50m) while smoothly compressing extreme OSM outliers (e.g. 450m typos).
 */
function scaledBuildingHeight(
  sourceProp: 'render_height' | 'height',
  fallback: number
): ExpressionSpecification {
  const rawHeight: ExpressionSpecification =
    sourceProp === 'render_height'
      ? ['coalesce', ['get', 'render_height'], ['get', 'height'], fallback]
      : ['coalesce', ['get', 'height'], fallback];
  return [
    'interpolate',
    ['linear'],
    rawHeight,
    0,
    7,
    5,
    7.25,
    20,
    29,
    50,
    72.5,
    100,
    130,
    250,
    175,
    500,
    190,
  ];
}

/**
 * Builds the Hybrid "Nightlife Radar x Arcade 3D" MapLibre GL StyleSpecification
 * backed by OpenFreeMap OpenMapTiles vector tiles, VersaTiles unmerged 3D buildings,
 * and self-hosted SDF glyphs.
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
        'fill-opacity': ['interpolate', ['linear'], ['zoom'], 10.5, 0.32, 13.0, p.parkPatternOpacity],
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
        'fill-opacity': ['interpolate', ['linear'], ['zoom'], 10.5, 0.36, 13.0, p.parkPatternOpacity],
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
        'fill-opacity': ['interpolate', ['linear'], ['zoom'], 10.5, 0.38, 13.0, p.parkPatternOpacity],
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
      id: 'peg-road-rail-bed',
      type: 'line',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'transportation',
      minzoom: 11,
      filter: ['==', ['get', 'class'], 'rail'],
      paint: {
        'line-color': p.rail,
        'line-opacity': 0.55,
        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.9, 15, 1.4],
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
        'line-opacity': 0.85,
        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 2.0, 15, 3.6],
        'line-dasharray': [1.2, 3.6],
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
        'line-width': ['interpolate', ['exponential', 1.4], ['zoom'], 7, 3.2, 12, 7.0, 16, 14.5],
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
        'line-width': ['interpolate', ['exponential', 1.4], ['zoom'], 7, 1.6, 12, 4.2, 16, 10.5],
      },
    },
    {
      id: 'peg-road-highway-centerline',
      type: 'line',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'transportation',
      minzoom: 8,
      filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'motorway_link', 'trunk_link']]],
      layout: {
        'line-cap': 'round',
        'line-join': 'round',
      },
      paint: {
        'line-color': p.highwayCenterline,
        'line-opacity': p.highwayCenterlineOpacity,
        'line-width': ['interpolate', ['exponential', 1.4], ['zoom'], 8, 0.8, 12, 1.4, 16, 2.8],
      },
    },
    {
      id: 'peg-building-shadow',
      type: 'fill',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'building',
      minzoom: 12.8,
      paint: {
        'fill-color': p.buildingShadow,
        'fill-translate': [3.5, 3.5],
        'fill-translate-anchor': 'viewport',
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
        'line-width': ['interpolate', ['linear'], ['zoom'], 12.8, 1.0, 15.5, 2.3],
      },
    },
    {
      id: 'peg-building-3d',
      type: 'fill-extrusion',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'building',
      minzoom: 12.8,
      maxzoom: 14,
      filter: ['!=', ['get', 'hide_3d'], true],
      paint: {
        'fill-extrusion-color': [
          'step',
          ['coalesce', ['get', 'render_height'], ['get', 'height'], 5],
          p.buildingShades[0],
          4,
          p.buildingShades[1],
          5,
          p.buildingShades[2],
          8,
          p.buildingShades[3],
          11,
          p.buildingShades[4],
          15,
          p.buildingMidShades[0],
          19,
          p.buildingMidShades[1],
          26,
          p.buildingMidShades[2],
          35,
          p.buildingTallShades[0],
          50,
          p.buildingTallShades[1],
        ],
        'fill-extrusion-height': [
          'interpolate',
          ['linear'],
          ['zoom'],
          12.8,
          0,
          14.0,
          scaledBuildingHeight('render_height', 5),
        ],
        'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
        'fill-extrusion-vertical-gradient': true,
        'fill-extrusion-opacity': 1,
      },
    },
    {
      id: 'peg-building-3d-detailed',
      type: 'fill-extrusion',
      source: VERSATILES_BUILDINGS_SOURCE_ID,
      'source-layer': 'buildings',
      minzoom: 14,
      filter: ['!=', ['get', 'hide_3d'], true],
      paint: {
        'fill-extrusion-color': [
          'case',
          ['>=', ['coalesce', ['get', 'height'], 5], 40],
          [
            'match',
            buildingShadeBucket(2),
            0,
            p.buildingTallShades[0],
            p.buildingTallShades[1],
          ],
          ['>=', ['coalesce', ['get', 'height'], 5], 18],
          [
            'match',
            buildingShadeBucket(3),
            0,
            p.buildingMidShades[0],
            1,
            p.buildingMidShades[1],
            p.buildingMidShades[2],
          ],
          [
            'match',
            buildingShadeBucket(5),
            0,
            p.buildingShades[0],
            1,
            p.buildingShades[1],
            2,
            p.buildingShades[2],
            3,
            p.buildingShades[3],
            p.buildingShades[4],
          ],
        ],
        'fill-extrusion-height': scaledBuildingHeight('height', 5),
        'fill-extrusion-base': ['coalesce', ['get', 'min_height'], 0],
        'fill-extrusion-vertical-gradient': true,
        'fill-extrusion-opacity': 1,
      },
    },
    {
      id: 'peg-building-tall-accent',
      type: 'fill-extrusion',
      source: VECTOR_TILE_SOURCE_ID,
      'source-layer': 'building',
      minzoom: 13.4,
      filter: ['>=', ['coalesce', ['get', 'render_height'], ['get', 'height'], 0], 30],
      paint: {
        'fill-extrusion-color': p.buildingTallAccent,
        'fill-extrusion-base': [
          'interpolate',
          ['linear'],
          ['zoom'],
          12.8,
          0,
          14.0,
          scaledBuildingHeight('render_height', 30),
        ],
        'fill-extrusion-height': [
          'interpolate',
          ['linear'],
          ['zoom'],
          12.8,
          0,
          14.0,
          ['+', scaledBuildingHeight('render_height', 30), 0.85],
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
      intensity: theme === 'dark' ? 0.72 : 0.56,
      position: [1.35, 222, 44],
    },
    glyphs: getMapGlyphsUrl(origin),
    sources: {
      [VECTOR_TILE_SOURCE_ID]: {
        type: 'vector',
        url: OPENFREEMAP_TILEJSON_URL,
        attribution: '© OpenStreetMap contributors · OpenFreeMap',
      },
      [VERSATILES_BUILDINGS_SOURCE_ID]: {
        type: 'vector',
        tiles: [VERSATILES_BUILDINGS_TILE_URL],
        minzoom: 14,
        maxzoom: 14,
        attribution: '© OpenStreetMap contributors · VersaTiles',
      },
    },
    layers,
  };
}

export const PEG_DARK_STYLE: StyleSpecification = createPegMapStyle('dark');
export const PEG_LIGHT_STYLE: StyleSpecification = createPegMapStyle('light');
