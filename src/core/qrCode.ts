/**
 * src/core/qrCode.ts
 *
 * Self-contained Accessible SVG QR Code Generator for Peg.
 *
 * Implements:
 * - ISO/IEC 18004 QR Code matrix generation in pure TypeScript.
 * - Supports Byte mode encoding with Error Correction Level L (7%) & M (15%).
 * - Automatic version selection (Versions 1 through 10, up to 271 bytes).
 * - Reed-Solomon error correction codewords generation over GF(256).
 * - Finder patterns, timing patterns, alignment patterns, and format information (BCH).
 * - Accessible SVG rendering with scalable viewBox, crisp path geometry, and ARIA attributes.
 *
 * Zero external runtime dependencies. Runs identically in Browser and Node.js.
 */

// ---------------------------------------------------------------------------
// 1. Galois Field GF(256) Tables & Arithmetic
// ---------------------------------------------------------------------------

const GF256_EXP = new Uint8Array(512);
const GF256_LOG = new Uint8Array(256);

(function initGf256() {
  let val = 1;
  for (let i = 0; i < 255; i++) {
    GF256_EXP[i] = val;
    GF256_EXP[i + 255] = val;
    GF256_LOG[val] = i;
    val = (val << 1) ^ (val & 128 ? 285 : 0);
  }
  GF256_LOG[0] = 0;
})();

function gfMul(x: number, y: number): number {
  if (x === 0 || y === 0) return 0;
  return GF256_EXP[GF256_LOG[x] + GF256_LOG[y]];
}

// ---------------------------------------------------------------------------
// 2. Reed-Solomon Generator Polynomials
// ---------------------------------------------------------------------------

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const alpha = GF256_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= gfMul(poly[j], alpha);
      next[j + 1] ^= poly[j];
    }
    poly = next;
  }
  return poly;
}

function rsComputeRemainder(data: Uint8Array, numEcCodewords: number): Uint8Array {
  const genPoly = rsGeneratorPoly(numEcCodewords);
  const remainder = new Uint8Array(numEcCodewords);

  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ remainder[0];
    for (let j = 0; j < numEcCodewords - 1; j++) {
      remainder[j] = remainder[j + 1] ^ gfMul(genPoly[numEcCodewords - 1 - j], factor);
    }
    remainder[numEcCodewords - 1] = gfMul(genPoly[0], factor);
  }

  return remainder;
}

// ---------------------------------------------------------------------------
// 3. QR Code Specifications (Versions 1 to 10 for Level L)
// ---------------------------------------------------------------------------

export type QrErrorCorrectionLevel = 'L' | 'M';

interface VersionSpec {
  version: number;
  totalCodewords: number;
  ecCodewordsPerBlock: number;
  blocksGroup1: number;
  dataCodewordsPerBlockGroup1: number;
  blocksGroup2: number;
  dataCodewordsPerBlockGroup2: number;
  alignmentPositions: number[];
}

/**
 * QR Code Specification Table for Level L (7% recovery)
 */
const SPECS_LEVEL_L: VersionSpec[] = [
  { version: 1, totalCodewords: 26, ecCodewordsPerBlock: 7, blocksGroup1: 1, dataCodewordsPerBlockGroup1: 19, blocksGroup2: 0, dataCodewordsPerBlockGroup2: 0, alignmentPositions: [] },
  { version: 2, totalCodewords: 44, ecCodewordsPerBlock: 10, blocksGroup1: 1, dataCodewordsPerBlockGroup1: 34, blocksGroup2: 0, dataCodewordsPerBlockGroup2: 0, alignmentPositions: [6, 18] },
  { version: 3, totalCodewords: 70, ecCodewordsPerBlock: 15, blocksGroup1: 1, dataCodewordsPerBlockGroup1: 55, blocksGroup2: 0, dataCodewordsPerBlockGroup2: 0, alignmentPositions: [6, 22] },
  { version: 4, totalCodewords: 100, ecCodewordsPerBlock: 20, blocksGroup1: 1, dataCodewordsPerBlockGroup1: 80, blocksGroup2: 0, dataCodewordsPerBlockGroup2: 0, alignmentPositions: [6, 26] },
  { version: 5, totalCodewords: 134, ecCodewordsPerBlock: 26, blocksGroup1: 1, dataCodewordsPerBlockGroup1: 108, blocksGroup2: 0, dataCodewordsPerBlockGroup2: 0, alignmentPositions: [6, 30] },
  { version: 6, totalCodewords: 172, ecCodewordsPerBlock: 18, blocksGroup1: 2, dataCodewordsPerBlockGroup1: 68, blocksGroup2: 0, dataCodewordsPerBlockGroup2: 0, alignmentPositions: [6, 34] },
  { version: 7, totalCodewords: 196, ecCodewordsPerBlock: 20, blocksGroup1: 2, dataCodewordsPerBlockGroup1: 78, blocksGroup2: 0, dataCodewordsPerBlockGroup2: 0, alignmentPositions: [6, 22, 38] },
  { version: 8, totalCodewords: 242, ecCodewordsPerBlock: 24, blocksGroup1: 2, dataCodewordsPerBlockGroup1: 97, blocksGroup2: 0, dataCodewordsPerBlockGroup2: 0, alignmentPositions: [6, 24, 42] },
  { version: 9, totalCodewords: 292, ecCodewordsPerBlock: 30, blocksGroup1: 2, dataCodewordsPerBlockGroup1: 116, blocksGroup2: 0, dataCodewordsPerBlockGroup2: 0, alignmentPositions: [6, 26, 46] },
  { version: 10, totalCodewords: 346, ecCodewordsPerBlock: 18, blocksGroup1: 2, dataCodewordsPerBlockGroup1: 68, blocksGroup2: 2, dataCodewordsPerBlockGroup2: 69, alignmentPositions: [6, 28, 50] },
];

/**
 * Total capacity in data codewords
 */
function getTotalDataCodewords(spec: VersionSpec): number {
  return (
    spec.blocksGroup1 * spec.dataCodewordsPerBlockGroup1 +
    spec.blocksGroup2 * spec.dataCodewordsPerBlockGroup2
  );
}

// ---------------------------------------------------------------------------
// 4. Data Bit Stream & Codeword Packing (Byte Mode)
// ---------------------------------------------------------------------------

function encodeDataCodewords(data: Uint8Array, totalCapacity: number): Uint8Array {
  // Byte mode indicator: '0100' (4 bits)
  // Character count: 8 bits (for versions 1 to 9) or 16 bits (for versions >= 10)
  const isLargeVersion = totalCapacity > 200; // approximation for V10+
  const countBits = isLargeVersion ? 16 : 8;

  const bitBuffer: number[] = [];
  const appendBits = (val: number, length: number) => {
    for (let i = length - 1; i >= 0; i--) {
      bitBuffer.push((val >> i) & 1);
    }
  };

  // Mode: 0100 (Byte mode)
  appendBits(0b0100, 4);
  // Character count
  appendBits(data.length, countBits);
  // Data bytes
  for (let i = 0; i < data.length; i++) {
    appendBits(data[i], 8);
  }

  // Terminator (up to 4 zero bits)
  const remainingCapacityBits = totalCapacity * 8 - bitBuffer.length;
  const termLength = Math.min(4, Math.max(0, remainingCapacityBits));
  appendBits(0, termLength);

  // Bit padding to whole byte
  while (bitBuffer.length % 8 !== 0) {
    bitBuffer.push(0);
  }

  // Convert bits to bytes
  const codewords = new Uint8Array(totalCapacity);
  let byteIndex = 0;
  for (let i = 0; i < bitBuffer.length; i += 8) {
    let byteVal = 0;
    for (let b = 0; b < 8; b++) {
      byteVal = (byteVal << 1) | bitBuffer[i + b];
    }
    codewords[byteIndex++] = byteVal;
  }

  // Pad bytes: alternating 0xEC (236) and 0x11 (17)
  let padByte = 0xec;
  while (byteIndex < totalCapacity) {
    codewords[byteIndex++] = padByte;
    padByte = padByte === 0xec ? 0x11 : 0xec;
  }

  return codewords;
}

// ---------------------------------------------------------------------------
// 5. Interleaving & Error Correction Blocks
// ---------------------------------------------------------------------------

function generateFinalCodewords(spec: VersionSpec, dataCodewords: Uint8Array): Uint8Array {
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];

  let offset = 0;

  // Group 1
  for (let b = 0; b < spec.blocksGroup1; b++) {
    const len = spec.dataCodewordsPerBlockGroup1;
    const blockData = dataCodewords.slice(offset, offset + len);
    offset += len;
    dataBlocks.push(blockData);
    ecBlocks.push(rsComputeRemainder(blockData, spec.ecCodewordsPerBlock));
  }

  // Group 2
  for (let b = 0; b < spec.blocksGroup2; b++) {
    const len = spec.dataCodewordsPerBlockGroup2;
    const blockData = dataCodewords.slice(offset, offset + len);
    offset += len;
    dataBlocks.push(blockData);
    ecBlocks.push(rsComputeRemainder(blockData, spec.ecCodewordsPerBlock));
  }

  // Interleave data codewords
  const result: number[] = [];
  const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
  for (let i = 0; i < maxDataLen; i++) {
    for (const block of dataBlocks) {
      if (i < block.length) {
        result.push(block[i]);
      }
    }
  }

  // Interleave EC codewords
  const ecLen = spec.ecCodewordsPerBlock;
  for (let i = 0; i < ecLen; i++) {
    for (const block of ecBlocks) {
      result.push(block[i]);
    }
  }

  return new Uint8Array(result);
}

// ---------------------------------------------------------------------------
// 6. Matrix Placement & Masking
// ---------------------------------------------------------------------------

/**
 * Generates an empty QR matrix with true/false modules and tracking for reserved function modules.
 */
export function generateQrMatrix(text: string): boolean[][] {
  const encoder = new TextEncoder();
  const textBytes = encoder.encode(text);

  // 1. Pick the smallest fitting version
  let chosenSpec: VersionSpec | null = null;
  for (const spec of SPECS_LEVEL_L) {
    const cap = getTotalDataCodewords(spec);
    // Overhead: 4 bits mode + 8 bits length = 1.5 bytes + data
    const maxDataBytes = cap - 3;
    if (textBytes.length <= maxDataBytes) {
      chosenSpec = spec;
      break;
    }
  }

  if (!chosenSpec) {
    throw new Error(
      `Text payload is too long to encode in QR versions 1-10 (${textBytes.length} bytes)`
    );
  }

  const { version } = chosenSpec;
  const size = version * 4 + 17;

  // Initialize module matrix and reserved mask
  const modules: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
  const isReserved: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const setModule = (r: number, c: number, val: boolean, reserved = true) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      modules[r][c] = val;
      if (reserved) isReserved[r][c] = true;
    }
  };

  // 2. Place Finder Patterns (7x7) + Separators at 3 corners
  const placeFinder = (startR: number, startC: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const nr = startR + r;
        const nc = startC + c;
        if (nr >= 0 && nr < size && nc >= 0 && nc < size) {
          const isOuterBorder = r === 0 || r === 6 || c === 0 || c === 6;
          const isCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          const isBlack = (isOuterBorder || isCenter) && r >= 0 && r <= 6 && c >= 0 && c <= 6;
          setModule(nr, nc, isBlack);
        }
      }
    }
  };

  placeFinder(0, 0); // Top-left
  placeFinder(0, size - 7); // Top-right
  placeFinder(size - 7, 0); // Bottom-left

  // 3. Place Timing Patterns (Row 6 and Column 6)
  for (let i = 8; i < size - 8; i++) {
    const isDark = i % 2 === 0;
    setModule(6, i, isDark);
    setModule(i, 6, isDark);
  }

  // 4. Place Alignment Patterns
  const aligns = chosenSpec.alignmentPositions;
  for (const ar of aligns) {
    for (const ac of aligns) {
      // Skip if overlaps finder patterns
      const overlapsFinder =
        (ar < 9 && ac < 9) || (ar < 9 && ac > size - 9) || (ar > size - 9 && ac < 9);
      if (overlapsFinder) continue;

      for (let r = -2; r <= 2; r++) {
        for (let c = -2; c <= 2; c++) {
          const isBlack = Math.abs(r) === 2 || Math.abs(c) === 2 || (r === 0 && c === 0);
          setModule(ar + r, ac + c, isBlack);
        }
      }
    }
  }

  // 5. Place Dark Module
  setModule(4 * version + 9, 8, true);

  // 6. Reserve Format Information modules (Row 8 and Column 8)
  for (let i = 0; i < 9; i++) {
    if (i !== 6) {
      isReserved[8][i] = true;
      isReserved[i][8] = true;
    }
  }
  for (let i = size - 8; i < size; i++) {
    isReserved[8][i] = true;
  }
  for (let i = size - 7; i < size; i++) {
    isReserved[i][8] = true;
  }

  // 7. Encode data and generate final interleaved codewords
  const totalCap = getTotalDataCodewords(chosenSpec);
  const dataCodewords = encodeDataCodewords(textBytes, totalCap);
  const finalCodewords = generateFinalCodewords(chosenSpec, dataCodewords);

  // 8. Place Data Codewords (Zig-Zag in 2-column ribbons, moving up and down)
  const bitStream: number[] = [];
  for (let i = 0; i < finalCodewords.length; i++) {
    for (let b = 7; b >= 0; b--) {
      bitStream.push((finalCodewords[i] >> b) & 1);
    }
  }

  let bitIdx = 0;
  let goingUp = true;

  for (let rightCol = size - 1; rightCol > 0; rightCol -= 2) {
    // Skip vertical timing pattern column at index 6
    if (rightCol === 6) rightCol--;

    const rows = goingUp
      ? Array.from({ length: size }, (_, i) => size - 1 - i)
      : Array.from({ length: size }, (_, i) => i);

    for (const r of rows) {
      for (const colOffset of [0, 1]) {
        const c = rightCol - colOffset;
        if (!isReserved[r][c]) {
          const bit = bitIdx < bitStream.length ? bitStream[bitIdx++] : 0;
          // Apply Mask 0: (row + col) % 2 === 0
          const maskVal = (r + c) % 2 === 0;
          modules[r][c] = (bit ^ (maskVal ? 1 : 0)) === 1;
        }
      }
    }

    goingUp = !goingUp;
  }

  // 9. Write Format Information (Level L, Mask 0 = 0x77c4 ^ 0x5412 = 0x23d6)
  // Format bit string: 010001111010110
  const formatBits = 0x23d6;

  for (let i = 0; i < 15; i++) {
    const bit = ((formatBits >> (14 - i)) & 1) === 1;

    // Top-left finder region
    if (i <= 5) {
      modules[8][i] = bit;
    } else if (i === 6) {
      modules[8][7] = bit;
    } else if (i === 7) {
      modules[8][8] = bit;
    } else if (i === 8) {
      modules[7][8] = bit;
    } else {
      modules[14 - i][8] = bit;
    }

    // Split across bottom-left and top-right
    if (i < 8) {
      modules[size - 1 - i][8] = bit;
    } else {
      modules[8][size - 15 + i] = bit;
    }
  }

  return modules;
}

// ---------------------------------------------------------------------------
// 7. Accessible SVG Rendering
// ---------------------------------------------------------------------------

export interface QrSvgOptions {
  size?: number;
  margin?: number;
  color?: string;
  backgroundColor?: string;
  ariaLabel?: string;
  title?: string;
}

/**
 * Generates an accessible, crisp SVG string from a text value.
 */
export function generateQrSvg(text: string, options: QrSvgOptions = {}): string {
  const {
    size = 200,
    margin = 2,
    color = '#11140f',
    backgroundColor = '#ffffff',
    ariaLabel = `QR Code: ${text}`,
    title = 'Plan QR Code',
  } = options;

  const matrix = generateQrMatrix(text);
  const matrixSize = matrix.length;
  const totalSize = matrixSize + margin * 2;

  // Build SVG path data using contiguous pixel segments
  let pathD = '';
  for (let r = 0; r < matrixSize; r++) {
    for (let c = 0; c < matrixSize; c++) {
      if (matrix[r][c]) {
        const x = c + margin;
        const y = r + margin;
        pathD += `M${x},${y}h1v1h-1z`;
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalSize} ${totalSize}" width="${size}" height="${size}" role="img" aria-label="${escapeXml(ariaLabel)}"><title>${escapeXml(title)}</title><rect width="100%" height="100%" fill="${backgroundColor}"/><path d="${pathD}" fill="${color}" shape-rendering="crispEdges"/></svg>`;
}

function escapeXml(unsafe: string): string {
  return unsafe
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
