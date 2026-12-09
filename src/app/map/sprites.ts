import type { Map as MapLibreMap } from 'maplibre-gl';

export const WATER_HALFTONE_DARK_ID = 'pattern-water-halftone-dark';
export const WATER_HALFTONE_LIGHT_ID = 'pattern-water-halftone-light';
export const PARK_GRID_DARK_ID = 'pattern-park-grid-dark';
export const PARK_GRID_LIGHT_ID = 'pattern-park-grid-light';
export const FOG_HATCH_DARK_ID = 'pattern-fog-hatch-dark';
export const FOG_HATCH_LIGHT_ID = 'pattern-fog-hatch-light';

export const SPRITE_IDS = [
  WATER_HALFTONE_DARK_ID,
  WATER_HALFTONE_LIGHT_ID,
  PARK_GRID_DARK_ID,
  PARK_GRID_LIGHT_ID,
  FOG_HATCH_DARK_ID,
  FOG_HATCH_LIGHT_ID,
] as const;

export type SpritePatternId = (typeof SPRITE_IDS)[number];

export interface RgbaImageData {
  width: number;
  height: number;
  data: Uint8Array;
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

export function createSpriteImageData(id: string): RgbaImageData | null {
  switch (id) {
    case WATER_HALFTONE_DARK_ID:
      // #222a1f
      return buildWaterHalftone(0x22, 0x2a, 0x1f, 230);
    case WATER_HALFTONE_LIGHT_ID:
      // #9db3a8
      return buildWaterHalftone(0x9d, 0xb3, 0xa8, 220);
    case PARK_GRID_DARK_ID:
      // rgba(215, 255, 88, 0.18) (layer opacity 0.45 yields ~0.08 effective)
      return buildParkGrid(0xd7, 0xff, 0x58, 46);
    case PARK_GRID_LIGHT_ID:
      // rgba(17, 20, 15, 0.18) (layer opacity 0.45 yields ~0.08 effective)
      return buildParkGrid(0x11, 0x14, 0x0f, 46);
    case FOG_HATCH_DARK_ID:
      // Subtle muted olive-lime diagonal hatch on dark fog
      return buildFogHatch(0x9b, 0xa0, 0x92, 42);
    case FOG_HATCH_LIGHT_ID:
      // Subtle ink diagonal hatch on light fog
      return buildFogHatch(0x11, 0x14, 0x0f, 32);
    default:
      return null;
  }
}

export function registerSpriteById(map: MapLibreMap, id: string): boolean {
  if (typeof map.hasImage !== 'function' || typeof map.addImage !== 'function') {
    return false;
  }
  try {
    if (map.hasImage(id)) return true;
    const image = createSpriteImageData(id);
    if (!image) return false;
    map.addImage(id, image, { pixelRatio: 2 });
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
