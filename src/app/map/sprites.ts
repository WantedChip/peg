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
 * 96x96px (@2x DPR = 48x48 CSS px) silky stylized bathymetric water shimmer tile
 * inspired by clean GTA-style ocean rendering without jagged high-contrast noise.
 */
function buildWaterWaves(
  crestR: number,
  crestG: number,
  crestB: number,
  troughR: number,
  troughG: number,
  troughB: number
): RgbaImageData {
  const size = 96;
  const data = new Uint8Array(size * size * 4);

  const bands: Array<{ ox: number; oy: number; len: number }> = [
    { ox: 8, oy: 18, len: 30 },
    { ox: 54, oy: 36, len: 28 },
    { ox: 18, oy: 62, len: 32 },
    { ox: 62, oy: 82, len: 24 },
  ];

  for (const r of bands) {
    for (let dx = 0; dx < r.len; dx++) {
      const t = dx / Math.max(1, r.len - 1);
      const waveY = Math.sin(t * Math.PI * 2) * 1.4;
      const taper = Math.sin(t * Math.PI);
      const px = (r.ox + dx) % size;

      for (let dy = -1; dy <= 2; dy++) {
        const py = (Math.round(r.oy + waveY) + dy + size) % size;
        if (dy <= 0) {
          const alpha = Math.round(72 * taper * (dy === 0 ? 1 : 0.4));
          setPixel(data, size, px, py, crestR, crestG, crestB, alpha);
        } else {
          const alpha = Math.round(48 * taper);
          setPixel(data, size, px, py, troughR, troughG, troughB, alpha);
        }
      }
    }
  }

  return { width: size, height: size, data };
}

/**
 * 96x96px (@2x DPR = 48x48 CSS px) seamless organic cluster of miniature 3D tree
 * canopies in varied radii so parks, mangroves, and forests scatter naturally.
 */
function buildParkCanopies(
  shadowR: number,
  shadowG: number,
  shadowB: number,
  rimR: number,
  rimG: number,
  rimB: number,
  midR: number,
  midG: number,
  midB: number,
  topR: number,
  topG: number,
  topB: number
): RgbaImageData {
  const size = 96;
  const data = new Uint8Array(size * size * 4);

  const trees: Array<{ cx: number; cy: number; r: number }> = [
    { cx: 14, cy: 16, r: 7.4 },
    { cx: 41, cy: 11, r: 5.0 },
    { cx: 74, cy: 20, r: 6.6 },
    { cx: 29, cy: 38, r: 4.5 },
    { cx: 56, cy: 44, r: 7.8 },
    { cx: 86, cy: 52, r: 4.4 },
    { cx: 16, cy: 66, r: 6.0 },
    { cx: 43, cy: 76, r: 5.6 },
    { cx: 72, cy: 82, r: 6.8 },
  ];

  // Draw ground shadows first so overlapping tree canopies layer cleanly above shadows
  for (const tree of trees) {
    const rMax = Math.ceil(tree.r + 3);
    for (let dy = -rMax; dy <= rMax; dy++) {
      for (let dx = -rMax; dx <= rMax; dx++) {
        const px = (tree.cx + dx + size) % size;
        const py = (tree.cy + dy + size) % size;
        const distShadow = Math.hypot(dx - 2.2, dy - 2.2);
        if (distShadow <= tree.r) {
          const edgeAlpha = distShadow <= tree.r - 1 ? 140 : 70;
          setPixel(data, size, px, py, shadowR, shadowG, shadowB, edgeAlpha);
        }
      }
    }
  }

  for (const tree of trees) {
    const rMax = Math.ceil(tree.r + 1);
    for (let dy = -rMax; dy <= rMax; dy++) {
      for (let dx = -rMax; dx <= rMax; dx++) {
        const px = (tree.cx + dx + size) % size;
        const py = (tree.cy + dy + size) % size;
        const distBody = Math.hypot(dx, dy);

        if (distBody <= tree.r) {
          if (distBody >= tree.r - 1.2) {
            setPixel(data, size, px, py, rimR, rimG, rimB, 230);
          } else {
            const lightFactor = Math.max(0, Math.min(1, (-dx - dy) / (tree.r * 1.65) + 0.45));
            const r = Math.round(midR + (topR - midR) * lightFactor);
            const g = Math.round(midG + (topG - midG) * lightFactor);
            const b = Math.round(midB + (topB - midB) * lightFactor);
            setPixel(data, size, px, py, r, g, b, 240);
          }
        }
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
 * 68x40px (@2x DPR = 34x20 CSS px) neo-brutalist capsule pill badge with 2.5px #0d0f0c border,
 * hard +2px drop shadow, and downward pointer notch paired with 9-slice stretch zones.
 */
function buildVenuePill(
  fillR: number,
  fillG: number,
  fillB: number,
  borderR: number,
  borderG: number,
  borderB: number
): RgbaImageData {
  const width = 68;
  const height = 40;
  const data = new Uint8Array(width * height * 4);
  const borderWidth = 5; // 2.5 CSS px @ 2x DPR
  const shadowOffsetX = 4; // +2px CSS hard neo-brutalist offset shadow
  const shadowOffsetY = 4;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const px = x + 0.5;
      const py = y + 0.5;

      // Full stadium capsule body (hy = 13.5, r = 13.5) + downward pointer
      const dBox = sdRoundedBox(px, py, 32, 14.5, 31, 13.5, 13.5);
      const dTri = sdDownwardTriangle(px, py, 32, 26.5, 6.0, 35.5);
      const dist = Math.min(dBox, dTri);

      // Offset hard drop shadow behind the pill
      const sBox = sdRoundedBox(
        px - shadowOffsetX,
        py - shadowOffsetY,
        32,
        14.5,
        31,
        13.5,
        13.5
      );
      const sTri = sdDownwardTriangle(px - shadowOffsetX, py - shadowOffsetY, 32, 26.5, 6.0, 35.5);
      const shadowDist = Math.min(sBox, sTri);

      if (dist < 1) {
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
      } else if (shadowDist < 1) {
        const shadowAlpha = shadowDist <= 0 ? 0.92 : Math.max(0, (1 - shadowDist) * 0.92);
        setPixel(data, width, x, y, borderR, borderG, borderB, Math.round(shadowAlpha * 255));
      }
    }
  }

  return { width, height, data };
}

const PILL_STRETCH_METADATA: Partial<StyleImageMetadata> = {
  pixelRatio: 2,
  stretchX: [
    [15, 24],
    [40, 49],
  ],
  stretchY: [[10, 20]],
  content: [12, 6, 52, 23],
};

export function createSpriteImageData(id: string): RgbaImageData | null {
  switch (id) {
    case WATER_HALFTONE_DARK_ID:
      // Smooth GTA-style dark coastal bathymetry shimmer over #162733 ocean
      return buildWaterWaves(0x28, 0x48, 0x5c, 0x0f, 0x1c, 0x26);
    case WATER_HALFTONE_LIGHT_ID:
      // Crisp silky GTA Leonida turquoise coastal shimmer over #9ecad0 water
      return buildWaterWaves(0xc6, 0xe6, 0xe8, 0x72, 0xa5, 0xac);
    case PARK_GRID_DARK_ID:
      // Organic scattered dark-mode olive & emerald tree canopies
      return buildParkCanopies(
        0x11,
        0x1b,
        0x10,
        0x1c,
        0x2e,
        0x1a,
        0x34,
        0x54,
        0x2a,
        0x68,
        0x99,
        0x48
      );
    case PARK_GRID_LIGHT_ID:
      // Organic scattered lush sage-emerald tree canopies
      return buildParkCanopies(
        0x72,
        0x8d,
        0x61,
        0x48,
        0x63,
        0x3e,
        0x95,
        0xbd,
        0x7f,
        0xc2,
        0xe4,
        0xa6
      );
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
