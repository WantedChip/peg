import type { Map as MapLibreMap, StyleImageMetadata } from 'maplibre-gl';

export const WATER_HALFTONE_DARK_ID = 'pattern-water-halftone-dark';
export const WATER_HALFTONE_LIGHT_ID = 'pattern-water-halftone-light';
export const PARK_GRID_DARK_ID = 'pattern-park-grid-dark';
export const PARK_GRID_LIGHT_ID = 'pattern-park-grid-light';
export const FOG_HATCH_DARK_ID = 'pattern-fog-hatch-dark';
export const FOG_HATCH_LIGHT_ID = 'pattern-fog-hatch-light';
export const VENUE_PILL_OPEN_ID = 'venue-pill-open';
export const VENUE_PILL_SELECTED_ID = 'venue-pill-selected';
export const VENUE_PILL_CLOSED_ID = 'venue-pill-closed';

export const SPRITE_IDS = [
  WATER_HALFTONE_DARK_ID,
  WATER_HALFTONE_LIGHT_ID,
  PARK_GRID_DARK_ID,
  PARK_GRID_LIGHT_ID,
  FOG_HATCH_DARK_ID,
  FOG_HATCH_LIGHT_ID,
  VENUE_PILL_OPEN_ID,
  VENUE_PILL_SELECTED_ID,
  VENUE_PILL_CLOSED_ID,
] as const;

export type SpritePatternId = (typeof SPRITE_IDS)[number];

export interface RgbaImageData {
  width: number;
  height: number;
  data: Uint8Array;
}

export interface SpriteAssetDefinition {
  image: RgbaImageData;
  options: Partial<StyleImageMetadata>;
}

function setPixel(
  data: Uint8Array,
  width: number,
  x: number,
  y: number,
  r: number,
  g: number,
  b: number,
  a: number
): void {
  const idx = (y * width + x) * 4;
  data[idx] = r;
  data[idx + 1] = g;
  data[idx + 2] = b;
  data[idx + 3] = a;
}

/**
 * 16x16px halftone dot tile (radial dot at tile center) for water overlays.
 */
function buildWaterHalftone(r: number, g: number, b: number, maxAlpha: number): RgbaImageData {
  const size = 16;
  const data = new Uint8Array(size * size * 4);
  const cx = size / 2 - 0.5;
  const cy = size / 2 - 0.5;
  const radius = 2.6;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dist = Math.hypot(x - cx, y - cy);
      if (dist <= radius) {
        const falloff = Math.max(0, 1 - dist / radius);
        const alpha = Math.round(maxAlpha * Math.pow(falloff, 0.55));
        setPixel(data, size, x, y, r, g, b, alpha);
      }
    }
  }
  return { width: size, height: size, data };
}

/**
 * 20x20px architectural graph-paper grid matching PEG's sidebar texture.
 */
function buildParkGrid(r: number, g: number, b: number, alpha: number): RgbaImageData {
  const size = 20;
  const data = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (x === 0 || y === 0) {
        setPixel(data, size, x, y, r, g, b, alpha);
      }
    }
  }
  return { width: size, height: size, data };
}

/**
 * 24x24px diagonal hatch + micro-dot texture for Tier-1 Fog-of-War.
 */
function buildFogHatch(r: number, g: number, b: number, alpha: number): RgbaImageData {
  const size = 24;
  const data = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const diag = (x + y) % 12;
      const isLine = diag === 0;
      const isDot = x % 12 === 6 && y % 12 === 6;
      if (isLine || isDot) {
        setPixel(data, size, x, y, r, g, b, isDot ? Math.min(255, Math.round(alpha * 1.4)) : alpha);
      }
    }
  }
  return { width: size, height: size, data };
}

function sdRoundedBox(
  px: number,
  py: number,
  cx: number,
  cy: number,
  hx: number,
  hy: number,
  r: number
): number {
  const dx = Math.abs(px - cx) - (hx - r);
  const dy = Math.abs(py - cy) - (hy - r);
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}

function sdDownwardTriangle(
  px: number,
  py: number,
  cx: number,
  topY: number,
  halfBase: number,
  tipY: number
): number {
  const h = tipY - topY;
  const x = Math.abs(px - cx);
  const y = py - topY;
  if (y < 0) {
    return Math.hypot(Math.max(x - halfBase, 0), -y);
  }
  if (y > h) {
    return Math.hypot(x, y - h);
  }
  const edgeX = halfBase * (1 - y / h);
  // Signed horizontal distance to angled side normal + top cap
  const nx = h;
  const ny = halfBase;
  const nLen = Math.hypot(nx, ny);
  const sideDist = ((x - halfBase) * nx + y * ny) / nLen;
  if (x <= edgeX) {
    return Math.max(-y, sideDist);
  }
  return sideDist;
}

/**
 * 64x36px (@2x DPR = 32x18 CSS px) neo-brutalist pill badge with 2.5px dark border
 * and downward pointer notch, paired with 9-slice MapLibre stretch zones.
 */
function buildVenuePill(
  fillR: number,
  fillG: number,
  fillB: number,
  borderR: number,
  borderG: number,
  borderB: number
): RgbaImageData {
  const width = 64;
  const height = 36;
  const data = new Uint8Array(width * height * 4);
  const borderWidth = 5; // 2.5 CSS px @ 2x DPR

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const dBox = sdRoundedBox(px, py, 32, 15, 31, 14, 8);
      const dTri = sdDownwardTriangle(px, py, 32, 27, 6.5, 35);
      const dist = Math.min(dBox, dTri);

      if (dist >= 1) continue;

      const edgeAlpha = dist <= 0 ? 1 : Math.max(0, 1 - dist);
      const isBorder = dist > -borderWidth;

      setPixel(
        data,
        width,
        x,
        y,
        isBorder ? borderR : fillR,
        isBorder ? borderG : fillG,
        isBorder ? borderB : fillB,
        Math.round(edgeAlpha * 255)
      );
    }
  }

  return { width, height, data };
}

const PILL_STRETCH_METADATA: Partial<StyleImageMetadata> = {
  pixelRatio: 2,
  stretchX: [
    [10, 23],
    [41, 54],
  ],
  stretchY: [[8, 22]],
  content: [8, 6, 56, 24],
};

export function createSpriteImageData(id: string): RgbaImageData | null {
  switch (id) {
    case WATER_HALFTONE_DARK_ID:
      // #273844 slate dots over #131d24 Arabian Sea dark water
      return buildWaterHalftone(0x27, 0x38, 0x44, 245);
    case WATER_HALFTONE_LIGHT_ID:
      // #7a998e visible dots over #c9dbd5 light mode water
      return buildWaterHalftone(0x7a, 0x99, 0x8e, 235);
    case PARK_GRID_DARK_ID:
      // Crisp acid-lime architectural park grid at ~0.20 bitmap alpha (0.55 layer opacity)
      return buildParkGrid(0xd7, 0xff, 0x58, 52);
    case PARK_GRID_LIGHT_ID:
      // rgba(17, 20, 15, 0.18)
      return buildParkGrid(0x11, 0x14, 0x0f, 46);
    case FOG_HATCH_DARK_ID:
      // Subtle muted olive-lime diagonal hatch on dark fog
      return buildFogHatch(0x9b, 0xa0, 0x92, 42);
    case FOG_HATCH_LIGHT_ID:
      // Subtle ink diagonal hatch on light fog
      return buildFogHatch(0x11, 0x14, 0x0f, 32);
    case VENUE_PILL_OPEN_ID:
      // Acid-lime #d7ff58 fill with 2.5px #0d0f0c border
      return buildVenuePill(0xd7, 0xff, 0x58, 0x0d, 0x0f, 0x0c);
    case VENUE_PILL_SELECTED_ID:
      // Coral #ff7659 fill with 2.5px #0d0f0c border
      return buildVenuePill(0xff, 0x76, 0x59, 0x0d, 0x0f, 0x0c);
    case VENUE_PILL_CLOSED_ID:
      // Charcoal #2a2f27 fill with 2.5px #0d0f0c border
      return buildVenuePill(0x2a, 0x2f, 0x27, 0x0d, 0x0f, 0x0c);
    default:
      return null;
  }
}

export function createSpriteAsset(id: string): SpriteAssetDefinition | null {
  const image = createSpriteImageData(id);
  if (!image) return null;

  if (
    id === VENUE_PILL_OPEN_ID ||
    id === VENUE_PILL_SELECTED_ID ||
    id === VENUE_PILL_CLOSED_ID
  ) {
    return { image, options: PILL_STRETCH_METADATA };
  }
  return { image, options: { pixelRatio: 2 } };
}

export function registerSpriteById(map: MapLibreMap, id: string): boolean {
  if (typeof map.hasImage !== 'function' || typeof map.addImage !== 'function') {
    return false;
  }
  try {
    if (map.hasImage(id)) return true;
    const asset = createSpriteAsset(id);
    if (!asset) return false;
    map.addImage(id, asset.image, asset.options);
    return true;
  } catch {
    return false;
  }
}

/**
 * Registers all procedural 2x DPR canvas/pixel patterns used by pegStyle and fog layers.
 */
export function registerSprites(map: MapLibreMap): void {
  for (const id of SPRITE_IDS) {
    registerSpriteById(map, id);
  }
}
