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

function setPixelBlended(
  data: Uint8Array,
  width: number,
  x: number,
  y: number,
  r: number,
  g: number,
  b: number,
  a: number
): void {
  if (a <= 0) return;
  const idx = (y * width + x) * 4;
  const srcA = a / 255;
  const dstA = data[idx + 3] / 255;
  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 0) return;

  data[idx] = Math.round((r * srcA + data[idx] * dstA * (1 - srcA)) / outA);
  data[idx + 1] = Math.round((g * srcA + data[idx + 1] * dstA * (1 - srcA)) / outA);
  data[idx + 2] = Math.round((b * srcA + data[idx + 2] * dstA * (1 - srcA)) / outA);
  data[idx + 3] = Math.round(outA * 255);
}

/**
 * 18x18px (@2x DPR = 9x9 CSS px) crisp staggered halftone dot matrix for ocean,
 * creeks, and rivers, using pixel-centered soft dots to prevent perspective Moiré.
 */
function buildWaterHalftone(dotR: number, dotG: number, dotB: number, maxAlpha: number): RgbaImageData {
  const size = 18;
  const data = new Uint8Array(size * size * 4);
  const centers: Array<[number, number]> = [
    [4.5, 4.5],
    [13.5, 13.5],
  ];
  const radius = 1.65;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let bestCoverage = 0;
      for (const [cx, cy] of centers) {
        let dx = Math.abs(x + 0.5 - cx);
        let dy = Math.abs(y + 0.5 - cy);
        if (dx > size / 2) dx = size - dx;
        if (dy > size / 2) dy = size - dy;
        const dist = Math.hypot(dx, dy);
        // Smooth radial falloff avoids high-frequency aliasing under camera tilt
        const t = Math.max(0, Math.min(1, (radius - dist) / 0.95));
        const coverage = t * t * (3 - 2 * t);
        if (coverage > bestCoverage) {
          bestCoverage = coverage;
        }
      }
      if (bestCoverage > 0) {
        setPixel(data, size, x, y, dotR, dotG, dotB, Math.round(maxAlpha * bestCoverage));
      }
    }
  }

  return { width: size, height: size, data };
}

/**
 * 120x120px (@2x DPR = 60x60 CSS px) seamless architectural park texture combining
 * a crisp 24px (12 CSS px) square grid with sparsely scattered, miniature outlined
 * tree canopies so parks read cleanly at both overview and zoomed 3D scales.
 */
function buildParkGridAndTrees(options: {
  gridR: number;
  gridG: number;
  gridB: number;
  gridAlpha: number;
  nodeAlpha: number;
  shadowR: number;
  shadowG: number;
  shadowB: number;
  shadowAlpha: number;
  rimR: number;
  rimG: number;
  rimB: number;
  midR: number;
  midG: number;
  midB: number;
  topR: number;
  topG: number;
  topB: number;
}): RgbaImageData {
  const size = 120;
  const gridStep = 24;
  const data = new Uint8Array(size * size * 4);

  // 1. Crisp fine architectural square grid
  for (let y = 0; y < size; y++) {
    const onHoriz = y % gridStep === 0;
    for (let x = 0; x < size; x++) {
      const onVert = x % gridStep === 0;
      if (onHoriz || onVert) {
        const isIntersection = onHoriz && onVert;
        setPixel(
          data,
          size,
          x,
          y,
          options.gridR,
          options.gridG,
          options.gridB,
          isIntersection ? options.nodeAlpha : options.gridAlpha
        );
      }
    }
  }

  // 2. Sparsely scattered miniature 3D-shaded tree canopies in natural clusters
  const trees: Array<{ cx: number; cy: number; r: number }> = [
    { cx: 14, cy: 18, r: 4.1 },
    { cx: 22, cy: 14, r: 3.1 },
    { cx: 66, cy: 28, r: 4.4 },
    { cx: 40, cy: 62, r: 3.6 },
    { cx: 47, cy: 68, r: 2.9 },
    { cx: 96, cy: 54, r: 4.2 },
    { cx: 20, cy: 96, r: 3.4 },
    { cx: 84, cy: 102, r: 4.0 },
    { cx: 92, cy: 97, r: 3.0 },
  ];

  // Soft cast ground shadows first
  for (const tree of trees) {
    const rMax = Math.ceil(tree.r + 3);
    for (let dy = -rMax; dy <= rMax; dy++) {
      for (let dx = -rMax; dx <= rMax; dx++) {
        const px = (tree.cx + dx + size) % size;
        const py = (tree.cy + dy + size) % size;
        const distShadow = Math.hypot(dx - 1.6, dy - 1.6);
        const cov = Math.max(0, Math.min(1, tree.r - distShadow + 0.4));
        if (cov > 0) {
          setPixelBlended(
            data,
            size,
            px,
            py,
            options.shadowR,
            options.shadowG,
            options.shadowB,
            Math.round(options.shadowAlpha * cov)
          );
        }
      }
    }
  }

  // Outlined canopies with subtle top-left directional highlight
  for (const tree of trees) {
    const rMax = Math.ceil(tree.r + 1);
    for (let dy = -rMax; dy <= rMax; dy++) {
      for (let dx = -rMax; dx <= rMax; dx++) {
        const px = (tree.cx + dx + size) % size;
        const py = (tree.cy + dy + size) % size;
        const distBody = Math.hypot(dx, dy);
        const edgeCov = Math.max(0, Math.min(1, tree.r - distBody + 0.45));
        if (edgeCov <= 0) continue;

        if (distBody >= tree.r - 1.05) {
          setPixelBlended(
            data,
            size,
            px,
            py,
            options.rimR,
            options.rimG,
            options.rimB,
            Math.round(220 * edgeCov)
          );
        } else {
          const lightFactor = Math.max(0, Math.min(1, (-dx - dy) / (tree.r * 1.55) + 0.48));
          const r = Math.round(options.midR + (options.topR - options.midR) * lightFactor);
          const g = Math.round(options.midG + (options.topG - options.midG) * lightFactor);
          const b = Math.round(options.midB + (options.topB - options.midB) * lightFactor);
          setPixelBlended(data, size, px, py, r, g, b, Math.round(238 * edgeCov));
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
      // Crisp staggered slate-teal halftone dot matrix over #162733 ocean
      return buildWaterHalftone(0x36, 0x58, 0x6d, 175);
    case WATER_HALFTONE_LIGHT_ID:
      // Crisp staggered seafoam-slate halftone dot matrix over #a4ccd0 water
      return buildWaterHalftone(0x64, 0x90, 0x96, 175);
    case PARK_GRID_DARK_ID:
      // Crisp dark-mode olive-lime architectural grid + subtle miniature canopies
      return buildParkGridAndTrees({
        gridR: 0x4b,
        gridG: 0x7a,
        gridB: 0x3e,
        gridAlpha: 135,
        nodeAlpha: 195,
        shadowR: 0x0b,
        shadowG: 0x12,
        shadowB: 0x0a,
        shadowAlpha: 145,
        rimR: 0x16,
        rimG: 0x26,
        rimB: 0x15,
        midR: 0x2c,
        midG: 0x4b,
        midB: 0x25,
        topR: 0x52,
        topG: 0x82,
        topB: 0x40,
      });
    case PARK_GRID_LIGHT_ID:
      // Crisp light-mode sage architectural grid + outlined miniature canopies
      return buildParkGridAndTrees({
        gridR: 0x82,
        gridG: 0xa4,
        gridB: 0x76,
        gridAlpha: 132,
        nodeAlpha: 192,
        shadowR: 0x52,
        shadowG: 0x6b,
        shadowB: 0x46,
        shadowAlpha: 115,
        rimR: 0x36,
        rimG: 0x4c,
        rimB: 0x31,
        midR: 0x88,
        midG: 0xb7,
        midB: 0x74,
        topR: 0xbe,
        topG: 0xe2,
        topB: 0xa3,
      });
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
