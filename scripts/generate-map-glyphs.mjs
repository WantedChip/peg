#!/usr/bin/env node
/**
 * scripts/generate-map-glyphs.mjs
 *
 * Compiles self-hosted MapLibre GL JS SDF glyph .pbf ranges from installed
 * @fontsource WOFF font files into public/fonts/glyphs/{fontstack}/{range}.pbf.
 *
 * Pure JS implementation (opentype.js + pbf + 2D Euclidean Distance Transform)
 * with zero native C++ dependencies so it runs deterministically across Windows,
 * macOS, Linux, and CI.
 */

import fs from 'node:fs';
import path from 'node:path';
import opentype from 'opentype.js';
import { PbfWriter } from 'pbf';

const FONT_SIZE = 24;
const BUFFER = 3; // Must match MapLibre GLYPH_PBF_BORDER = 3
const RADIUS = 8;
const CUTOFF = 0.25;
const TOP_ADJUSTMENT = 27.5; // Matches MapLibre GlyphManager server-font baseline alignment
const INF = 1e20;

const OUTPUT_ROOT = path.resolve('public/fonts/glyphs');

const RANGES = [
  [0, 255],
  [256, 511],
  [8192, 8447],
  [9728, 9983],
];

const FONT_STACKS = [
  {
    name: 'JetBrains Mono Bold',
    baseWoff: 'node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff',
    extWoff: 'node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-ext-700-normal.woff',
  },
  {
    name: 'Anton Regular',
    baseWoff: 'node_modules/@fontsource/anton/files/anton-latin-400-normal.woff',
    extWoff: 'node_modules/@fontsource/anton/files/anton-latin-ext-400-normal.woff',
  },
];

// Gamma-corrected alpha-to-distance lookup table (matches @mapbox/tiny-sdf)
const ALPHA_TABLE = new Float64Array(256);
for (let i = 0; i < 256; i++) {
  const d = 0.5 - Math.pow(i / 255, 1 / 2.2);
  ALPHA_TABLE[i] = d * Math.abs(d);
}
ALPHA_TABLE[255] = -INF;

function loadFont(filePath) {
  const buf = fs.readFileSync(path.resolve(filePath));
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  return opentype.parse(arrayBuffer);
}

/**
 * Fallback vector contours (in 24px em-space, baseline y=0) for key PEG symbols
 * stripped from Fontsource Latin subsets (Indian Rupee ₹ U+20B9, Bolt ⚡ U+26A1).
 */
function getFallbackGlyphCommands(codePoint) {
  if (codePoint === 0x20b9) {
    // Crisp geometric Indian Rupee (₹)
    return {
      advance: 14,
      commands: [
        // Top bar
        { type: 'M', x: 2, y: -17 },
        { type: 'L', x: 12, y: -17 },
        { type: 'L', x: 12, y: -14.8 },
        { type: 'L', x: 2, y: -14.8 },
        { type: 'Z' },
        // Middle bar
        { type: 'M', x: 2, y: -12.2 },
        { type: 'L', x: 12, y: -12.2 },
        { type: 'L', x: 12, y: -10 },
        { type: 'L', x: 2, y: -10 },
        { type: 'Z' },
        // Curved shoulder & diagonal leg
        { type: 'M', x: 6.2, y: -15.5 },
        { type: 'L', x: 8.8, y: -15.5 },
        { type: 'Q', x1: 11.4, y1: -12.5, x: 9.8, y: -9.2 },
        { type: 'Q', x1: 8.4, y1: -6.8, x: 5.5, y: -6.5 },
        { type: 'L', x: 11.4, y: 0 },
        { type: 'L', x: 8.3, y: 0 },
        { type: 'L', x: 2.2, y: -6.8 },
        { type: 'L', x: 2.2, y: -8.6 },
        { type: 'L', x: 5.4, y: -8.6 },
        { type: 'Q', x1: 7.4, y1: -8.8, x: 7.6, y: -11.4 },
        { type: 'Q', x1: 7.7, y1: -13.6, x: 6.2, y: -15.5 },
        { type: 'Z' },
      ],
    };
  }

  if (codePoint === 0x26a1) {
    // Crisp Arcade Bolt (⚡)
    return {
      advance: 14,
      commands: [
        { type: 'M', x: 8.4, y: -17.5 },
        { type: 'L', x: 1.8, y: -7.8 },
        { type: 'L', x: 6.6, y: -7.8 },
        { type: 'L', x: 4.4, y: 0.4 },
        { type: 'L', x: 12.2, y: -9.8 },
        { type: 'L', x: 7.3, y: -9.8 },
        { type: 'Z' },
      ],
    };
  }

  return null;
}

function flattenPathCommands(commands) {
  const contours = [];
  let current = [];
  let cx = 0;
  let cy = 0;
  const CURVE_STEPS = 14;

  for (const cmd of commands) {
    if (cmd.type === 'M') {
      if (current.length >= 2) {
        contours.push(current);
      }
      current = [{ x: cmd.x, y: cmd.y }];
      cx = cmd.x;
      cy = cmd.y;
    } else if (cmd.type === 'L') {
      current.push({ x: cmd.x, y: cmd.y });
      cx = cmd.x;
      cy = cmd.y;
    } else if (cmd.type === 'Q') {
      for (let i = 1; i <= CURVE_STEPS; i++) {
        const t = i / CURVE_STEPS;
        const mt = 1 - t;
        current.push({
          x: mt * mt * cx + 2 * mt * t * cmd.x1 + t * t * cmd.x,
          y: mt * mt * cy + 2 * mt * t * cmd.y1 + t * t * cmd.y,
        });
      }
      cx = cmd.x;
      cy = cmd.y;
    } else if (cmd.type === 'C') {
      for (let i = 1; i <= CURVE_STEPS; i++) {
        const t = i / CURVE_STEPS;
        const mt = 1 - t;
        current.push({
          x:
            mt * mt * mt * cx +
            3 * mt * mt * t * cmd.x1 +
            3 * mt * t * t * cmd.x2 +
            t * t * t * cmd.x,
          y:
            mt * mt * mt * cy +
            3 * mt * mt * t * cmd.y1 +
            3 * mt * t * t * cmd.y2 +
            t * t * t * cmd.y,
        });
      }
      cx = cmd.x;
      cy = cmd.y;
    } else if (cmd.type === 'Z') {
      if (current.length >= 2) {
        const first = current[0];
        const last = current[current.length - 1];
        if (first.x !== last.x || first.y !== last.y) {
          current.push({ x: first.x, y: first.y });
        }
        contours.push(current);
      }
      current = [];
    }
  }

  if (current.length >= 2) {
    contours.push(current);
  }
  return contours;
}

function computeCommandsBbox(contours) {
  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;
  for (const contour of contours) {
    for (const pt of contour) {
      if (pt.x < x1) x1 = pt.x;
      if (pt.y < y1) y1 = pt.y;
      if (pt.x > x2) x2 = pt.x;
      if (pt.y > y2) y2 = pt.y;
    }
  }
  if (!Number.isFinite(x1)) {
    return { x1: 0, y1: 0, x2: 0, y2: 0 };
  }
  return { x1, y1, x2, y2 };
}

function rasterizeContours(contours, glyphLeft, glyphTopAboveBaseline, width, height) {
  const alpha = new Uint8Array(width * height);
  const SUPERSAMPLE = 4;
  const TOTAL_SAMPLES = SUPERSAMPLE * SUPERSAMPLE;

  // Pre-build flat segment list for fast winding evaluation
  const segments = [];
  for (const contour of contours) {
    for (let i = 0; i < contour.length - 1; i++) {
      const p0 = contour[i];
      const p1 = contour[i + 1];
      if (p0.y === p1.y) continue;
      segments.push({
        x0: p0.x,
        y0: p0.y,
        x1: p1.x,
        y1: p1.y,
        minY: Math.min(p0.y, p1.y),
        maxY: Math.max(p0.y, p1.y),
        dir: p1.y > p0.y ? 1 : -1,
      });
    }
  }

  for (let py = 0; py < height; py++) {
    const baseY = -glyphTopAboveBaseline + py;
    for (let px = 0; px < width; px++) {
      const baseX = glyphLeft + px;
      let hits = 0;

      for (let sy = 0; sy < SUPERSAMPLE; sy++) {
        const sampleY = baseY + (sy + 0.5) / SUPERSAMPLE;
        for (let sx = 0; sx < SUPERSAMPLE; sx++) {
          const sampleX = baseX + (sx + 0.5) / SUPERSAMPLE;
          let winding = 0;

          for (let s = 0; s < segments.length; s++) {
            const seg = segments[s];
            if (sampleY < seg.minY || sampleY >= seg.maxY) continue;
            const xInt = seg.x0 + ((sampleY - seg.y0) * (seg.x1 - seg.x0)) / (seg.y1 - seg.y0);
            if (sampleX < xInt) {
              winding += seg.dir;
            }
          }

          if (winding !== 0) {
            hits++;
          }
        }
      }

      alpha[py * width + px] = Math.round((hits / TOTAL_SAMPLES) * 255);
    }
  }

  return alpha;
}

// 1D squared distance transform (Felzenszwalb & Huttenlocher)
function edt1d(grid, offset, stride, length, f, v, z) {
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;
  f[0] = grid[offset];

  for (let q = 1, k = 0; q < length; q++) {
    const fq = (f[q] = grid[offset + q * stride]);
    const q2 = q * q;
    let s;
    do {
      const r = v[k];
      s = (fq - f[r] + q2 - r * r) / (q - r) / 2;
    } while (s <= z[k] && --k > -1);

    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }

  for (let q = 0, k = 0; q < length; q++) {
    while (z[k + 1] < q) k++;
    const r = v[k];
    const dx = q - r;
    grid[offset + q * stride] = f[r] + dx * dx;
  }
}

function edt(data, x0, y0, width, height, gridSize, f, v, z, skipCols = 0) {
  for (let x = x0 + skipCols; x < x0 + width - skipCols; x++) {
    edt1d(data, y0 * gridSize + x, gridSize, height, f, v, z);
  }
  for (let y = y0; y < y0 + height; y++) {
    edt1d(data, y * gridSize + x0, 1, width, f, v, z);
  }
}

function buildSdfBitmap(alpha, glyphWidth, glyphHeight) {
  const width = glyphWidth + 2 * BUFFER;
  const height = glyphHeight + 2 * BUFFER;
  const len = width * height;
  const data = new Uint8Array(len);

  const gridOuter = new Float64Array(len);
  const gridInner = new Float64Array(len);
  gridOuter.fill(INF);
  gridInner.fill(0);

  for (let y = 0; y < glyphHeight; y++) {
    let j = (y + BUFFER) * width + BUFFER;
    for (let x = 0; x < glyphWidth; x++, j++) {
      const a = alpha[y * glyphWidth + x];
      if (a === 0) continue;
      const t = ALPHA_TABLE[a];
      gridOuter[j] = Math.max(0, t);
      gridInner[j] = Math.max(0, -t);
    }
  }

  const maxDim = Math.max(width, height);
  const f = new Float64Array(maxDim);
  const z = new Float64Array(maxDim + 1);
  const v = new Uint16Array(maxDim);

  edt(gridOuter, 0, 0, width, height, width, f, v, z, BUFFER);
  const pad = Math.min(BUFFER, 1);
  edt(
    gridInner,
    BUFFER - pad,
    BUFFER - pad,
    glyphWidth + 2 * pad,
    glyphHeight + 2 * pad,
    width,
    f,
    v,
    z
  );

  const scale = 255 / RADIUS;
  const base = 255 * (1 - CUTOFF);
  for (let i = 0; i < len; i++) {
    const d = Math.sqrt(gridOuter[i]) - Math.sqrt(gridInner[i]);
    const val = Math.round(base - scale * d);
    data[i] = val < 0 ? 0 : val > 255 ? 255 : val;
  }

  return data;
}

function compileGlyph(codePoint, baseFont, extFont) {
  const ch = String.fromCodePoint(codePoint);

  let glyphCommands = null;
  let advanceUnits = null;
  let unitsPerEm = baseFont.unitsPerEm;

  const baseIdx = baseFont.charToGlyphIndex(ch);
  if (baseIdx > 0) {
    const g = baseFont.glyphs.get(baseIdx);
    advanceUnits = g.advanceWidth;
    glyphCommands = g.getPath(0, 0, FONT_SIZE).commands;
  } else if (extFont) {
    const extIdx = extFont.charToGlyphIndex(ch);
    if (extIdx > 0) {
      const g = extFont.glyphs.get(extIdx);
      advanceUnits = g.advanceWidth;
      unitsPerEm = extFont.unitsPerEm;
      glyphCommands = g.getPath(0, 0, FONT_SIZE).commands;
    }
  }

  if (!glyphCommands) {
    const fallback = getFallbackGlyphCommands(codePoint);
    if (fallback) {
      const contours = flattenPathCommands(fallback.commands);
      const bbox = computeCommandsBbox(contours);
      const glyphLeft = Math.floor(bbox.x1);
      const glyphRight = Math.ceil(bbox.x2);
      const glyphTopAboveBaseline = Math.ceil(-bbox.y1);
      const glyphBottomBelowBaseline = Math.ceil(bbox.y2);
      const glyphWidth = Math.max(0, glyphRight - glyphLeft);
      const glyphHeight = Math.max(0, glyphTopAboveBaseline + glyphBottomBelowBaseline);
      const alpha = rasterizeContours(
        contours,
        glyphLeft,
        glyphTopAboveBaseline,
        glyphWidth,
        glyphHeight
      );
      return {
        id: codePoint,
        bitmap: buildSdfBitmap(alpha, glyphWidth, glyphHeight),
        width: glyphWidth,
        height: glyphHeight,
        left: glyphLeft,
        top: Math.round(glyphTopAboveBaseline - TOP_ADJUSTMENT),
        advance: fallback.advance,
      };
    }

    // Space / whitespace fallback if font omits glyph index for 0x20 or 0xA0
    if (codePoint === 0x20 || codePoint === 0xa0) {
      return {
        id: codePoint,
        bitmap: new Uint8Array(0),
        width: 0,
        height: 0,
        left: 0,
        top: 0,
        advance: Math.round(FONT_SIZE * 0.5),
      };
    }

    return null;
  }

  const advance = Math.round(((advanceUnits ?? 0) / unitsPerEm) * FONT_SIZE);
  const contours = flattenPathCommands(glyphCommands);
  if (contours.length === 0) {
    return {
      id: codePoint,
      bitmap: new Uint8Array(0),
      width: 0,
      height: 0,
      left: 0,
      top: 0,
      advance,
    };
  }

  const bbox = computeCommandsBbox(contours);
  const glyphLeft = Math.floor(bbox.x1);
  const glyphRight = Math.ceil(bbox.x2);
  const glyphTopAboveBaseline = Math.ceil(-bbox.y1);
  const glyphBottomBelowBaseline = Math.ceil(bbox.y2);
  const glyphWidth = Math.max(0, glyphRight - glyphLeft);
  const glyphHeight = Math.max(0, glyphTopAboveBaseline + glyphBottomBelowBaseline);

  if (glyphWidth === 0 || glyphHeight === 0) {
    return {
      id: codePoint,
      bitmap: new Uint8Array(0),
      width: 0,
      height: 0,
      left: 0,
      top: 0,
      advance,
    };
  }

  const alpha = rasterizeContours(
    contours,
    glyphLeft,
    glyphTopAboveBaseline,
    glyphWidth,
    glyphHeight
  );
  const bitmap = buildSdfBitmap(alpha, glyphWidth, glyphHeight);

  return {
    id: codePoint,
    bitmap,
    width: glyphWidth,
    height: glyphHeight,
    left: glyphLeft,
    top: Math.round(glyphTopAboveBaseline - TOP_ADJUSTMENT),
    advance,
  };
}

function writeGlyph(glyph, pbf) {
  pbf.writeVarintField(1, glyph.id);
  if (glyph.bitmap && glyph.bitmap.length > 0) {
    pbf.writeBytesField(2, glyph.bitmap);
  }
  pbf.writeVarintField(3, glyph.width);
  pbf.writeVarintField(4, glyph.height);
  pbf.writeSVarintField(5, glyph.left);
  pbf.writeSVarintField(6, glyph.top);
  pbf.writeVarintField(7, glyph.advance);
}

function writeFontstack(stack, pbf) {
  pbf.writeStringField(1, stack.name);
  pbf.writeStringField(2, stack.range);
  for (const glyph of stack.glyphs) {
    pbf.writeMessage(3, writeGlyph, glyph);
  }
}

function encodeGlyphsPbf(stack) {
  const pbf = new PbfWriter();
  pbf.writeMessage(1, writeFontstack, stack);
  return pbf.finish();
}

function main() {
  for (const stackConfig of FONT_STACKS) {
    const baseFont = loadFont(stackConfig.baseWoff);
    const extFont = stackConfig.extWoff ? loadFont(stackConfig.extWoff) : null;
    const outDir = path.join(OUTPUT_ROOT, stackConfig.name);
    fs.mkdirSync(outDir, { recursive: true });

    for (const [begin, end] of RANGES) {
      const glyphs = [];
      for (let cp = begin; cp <= end; cp++) {
        const compiled = compileGlyph(cp, baseFont, extFont);
        if (compiled) {
          glyphs.push(compiled);
        }
      }

      const rangeLabel = `${begin}-${end}`;
      const pbfBytes = encodeGlyphsPbf({
        name: stackConfig.name,
        range: rangeLabel,
        glyphs,
      });

      const outFile = path.join(outDir, `${rangeLabel}.pbf`);
      fs.writeFileSync(outFile, pbfBytes);
      console.log(
        `Generated ${path.relative(process.cwd(), outFile)} (${glyphs.length} glyphs, ${(pbfBytes.byteLength / 1024).toFixed(1)} KB)`
      );
    }
  }
}

main();
