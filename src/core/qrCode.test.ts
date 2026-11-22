/**
 * src/core/qrCode.test.ts
 *
 * Unit tests for accessible SVG QR code generator.
 */

import { describe, it, expect } from 'vitest';
import { generateQrMatrix, generateQrSvg } from './qrCode';

describe('src/core/qrCode', () => {
  it('generates standard QR matrix with correct dimension for short text (Version 1 = 21x21)', () => {
    const text = 'HELLO';
    const matrix = generateQrMatrix(text);

    expect(matrix).toHaveLength(21);
    expect(matrix[0]).toHaveLength(21);
  });

  it('selects higher versions for longer URLs up to Version 10', () => {
    // 80 characters -> fits in V4 or V5 (33x33 or 37x37)
    const url = 'https://peg.mishrasoham.com/app/hop#plan=v1.eyJ0IjoiaG9wIiwidiI6MSwicyI6WyJ2MSIsInYyIl19';
    const matrix = generateQrMatrix(url);

    expect(matrix.length).toBeGreaterThanOrEqual(33);
    expect(matrix.length).toBeLessThanOrEqual(57);
    expect(matrix[0].length).toBe(matrix.length);
  });

  it('verifies that the three corner finder patterns are placed correctly', () => {
    const matrix = generateQrMatrix('TEST_FINDER');
    const size = matrix.length;

    // Helper to check 7x7 finder pattern
    const checkFinder = (startR: number, startC: number) => {
      // Corners must be black
      expect(matrix[startR][startC]).toBe(true);
      expect(matrix[startR][startC + 6]).toBe(true);
      expect(matrix[startR + 6][startC]).toBe(true);
      expect(matrix[startR + 6][startC + 6]).toBe(true);

      // Inner 1px ring must be white
      expect(matrix[startR + 1][startC + 1]).toBe(false);
      expect(matrix[startR + 1][startC + 5]).toBe(false);
      expect(matrix[startR + 5][startC + 1]).toBe(false);
      expect(matrix[startR + 5][startC + 5]).toBe(false);

      // Center 3x3 must be black
      for (let r = 2; r <= 4; r++) {
        for (let c = 2; c <= 4; c++) {
          expect(matrix[startR + r][startC + c]).toBe(true);
        }
      }
    };

    // Top-left
    checkFinder(0, 0);
    // Top-right
    checkFinder(0, size - 7);
    // Bottom-left
    checkFinder(size - 7, 0);
  });

  it('generates accessible SVG string with correct attributes', () => {
    const url = 'https://peg.mishrasoham.com/app/hop#plan=v1.ABC';
    const svg = generateQrSvg(url, {
      size: 240,
      ariaLabel: 'Scan to open pub crawl',
      title: 'Pub Crawl QR Code',
    });

    expect(svg).toContain('<svg');
    expect(svg).toContain('role="img"');
    expect(svg).toContain('aria-label="Scan to open pub crawl"');
    expect(svg).toContain('<title>Pub Crawl QR Code</title>');
    expect(svg).toContain('viewBox=');
    expect(svg).toContain('width="240"');
    expect(svg).toContain('height="240"');
    expect(svg).toContain('<path');
    expect(svg).toContain('shape-rendering="crispEdges"');
  });

  it('escapes XML special characters in title and ariaLabel', () => {
    const svg = generateQrSvg('https://example.com', {
      ariaLabel: 'Beer & Cocktails <Special> "Plan"',
      title: 'Title & More',
    });

    expect(svg).toContain('aria-label="Beer &amp; Cocktails &lt;Special&gt; &quot;Plan&quot;"');
    expect(svg).toContain('<title>Title &amp; More</title>');
  });

  it('throws for text that exceeds maximum capacity of versions 1-10', () => {
    const hugeText = 'A'.repeat(300);
    expect(() => generateQrMatrix(hugeText)).toThrow('Text payload is too long');
  });
});
