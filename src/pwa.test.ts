/**
 * src/pwa.test.ts
 *
 * Automated verification suite for PWA configuration, web manifest,
 * application icons, service worker Workbox caching strategies,
 * and offline operation for sub-phase v0.9.0.
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fetchVenueIndex, fetchZoneDetail, fetchMeta } from './app/api/client';

describe('PWA Manifest & Web App Configuration', () => {
  const manifestPath = path.resolve('public/manifest.json');

  it('provides a valid public/manifest.json file', () => {
    expect(fs.existsSync(manifestPath)).toBe(true);
    const content = fs.readFileSync(manifestPath, 'utf8');
    const manifest = JSON.parse(content);
    expect(manifest).toBeDefined();
  });

  it('configures canonical app identity and standalone display mode', () => {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    expect(manifest.name).toBe('Peg');
    expect(manifest.short_name).toBe('Peg');
    expect(manifest.theme_color).toBe('#11140f');
    expect(manifest.background_color).toBe('#11140f');
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/');
    expect(manifest.scope).toBe('/');
  });

  it('defines responsive icons for 192px, 512px, and maskable targets', () => {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    const icons = manifest.icons as Array<{
      src: string;
      sizes: string;
      type: string;
      purpose?: string;
    }>;
    expect(Array.isArray(icons)).toBe(true);
    expect(icons.length).toBeGreaterThanOrEqual(3);

    const icon192 = icons.find((i) => i.sizes === '192x192' && i.purpose !== 'maskable');
    const icon512 = icons.find((i) => i.sizes === '512x512' && i.purpose !== 'maskable');
    const maskable512 = icons.find((i) => i.sizes === '512x512' && i.purpose === 'maskable');

    expect(icon192).toBeDefined();
    expect(icon192?.src).toBe('/icons/icon-192x192.png');
    expect(icon192?.type).toBe('image/png');

    expect(icon512).toBeDefined();
    expect(icon512?.src).toBe('/icons/icon-512x512.png');
    expect(icon512?.type).toBe('image/png');

    expect(maskable512).toBeDefined();
    expect(maskable512?.src).toBe('/icons/maskable-icon-512x512.png');
    expect(maskable512?.type).toBe('image/png');
  });
});

describe('PWA Application Icons', () => {
  const iconsDir = path.resolve('public/icons');

  function checkPngHeader(filePath: string, expectedWidth: number, expectedHeight: number) {
    expect(fs.existsSync(filePath)).toBe(true);
    const buf = fs.readFileSync(filePath);
    // PNG Magic signature: 137, 80, 78, 71, 13, 10, 26, 10
    const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    for (let i = 0; i < pngSignature.length; i++) {
      expect(buf[i]).toBe(pngSignature[i]);
    }
    // IHDR chunk: width at bytes 16-19, height at bytes 20-23
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    expect(width).toBe(expectedWidth);
    expect(height).toBe(expectedHeight);
  }

  it('generates a valid 192x192 PNG icon', () => {
    checkPngHeader(path.join(iconsDir, 'icon-192x192.png'), 192, 192);
  });

  it('generates a valid 512x512 PNG icon', () => {
    checkPngHeader(path.join(iconsDir, 'icon-512x512.png'), 512, 512);
  });

  it('generates a valid 512x512 maskable PNG icon', () => {
    checkPngHeader(path.join(iconsDir, 'maskable-icon-512x512.png'), 512, 512);
  });

  it('generates a valid 180x180 Apple Touch Icon', () => {
    checkPngHeader(path.join(iconsDir, 'apple-touch-icon.png'), 180, 180);
  });
});

describe('index.html PWA & iOS Safari Installability Tags', () => {
  const htmlPath = path.resolve('index.html');
  const html = fs.readFileSync(htmlPath, 'utf8');

  it('declares matching theme-color meta tag', () => {
    expect(html).toContain('<meta name="theme-color" content="#11140f" />');
  });

  it('declares iOS Safari standalone capability tags', () => {
    expect(html).toContain('<meta name="apple-mobile-web-app-capable" content="yes" />');
    expect(html).toContain('<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />');
    expect(html).toContain('<meta name="apple-mobile-web-app-title" content="Peg" />');
    expect(html).toContain('<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />');
  });
});

describe('Vite & Workbox Configuration in vite.config.ts', () => {
  const configPath = path.resolve('vite.config.ts');
  const config = fs.readFileSync(configPath, 'utf8');

  it('imports and registers VitePWA plugin', () => {
    expect(config).toContain("import { VitePWA } from 'vite-plugin-pwa';");
    expect(config).toContain('VitePWA({');
  });

  it('configures auto-updating service worker', () => {
    expect(config).toContain("registerType: 'autoUpdate'");
  });

  it('configures CacheFirst strategy for static assets and app shell', () => {
    expect(config).toContain("handler: 'CacheFirst'");
    expect(config).toContain("cacheName: 'peg-static-assets'");
  });

  it('configures StaleWhileRevalidate strategy with expiration for /api/index and /api/zones/*', () => {
    expect(config).toContain("handler: 'StaleWhileRevalidate'");
    expect(config).toContain("cacheName: 'peg-api-data'");
    expect(config).toContain('maxAgeSeconds: 60 * 60 * 24 * 7');
  });

  it('configures StaleWhileRevalidate caching for OpenFreeMap and VersaTiles vector tiles', () => {
    expect(config).toContain("cacheName: 'peg-vector-tiles'");
    expect(config).toContain('tiles\\.openfreemap\\.org');
    expect(config).toContain("cacheName: 'peg-building-tiles'");
    expect(config).toContain('tiles\\.versatiles\\.org');
    expect(config).toContain('maxAgeSeconds: 60 * 60 * 24 * 14');
  });

  it('configures navigation fallback to /index.html with API exclusion', () => {
    expect(config).toContain("navigateFallback: '/index.html'");
    expect(config).toMatch(/navigateFallbackDenylist:\s*\[\/[\\^]*\/api\/\]/);
  });
});

describe('Offline Operation & Seamless Data Browsing', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    // Simulate total network outage (offline mode)
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch (offline)'));
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('loads discovery venue index seamlessly while offline', async () => {
    const index = await fetchVenueIndex();
    expect(index).toBeDefined();
    expect(index.venues).toBeDefined();
    expect(index.venues.length).toBeGreaterThan(0);
    // Verifies pilot venues exist in offline index
    const bandraVenues = index.venues.filter((v) => v.z === 'bandra');
    expect(bandraVenues.length).toBeGreaterThan(0);
  });

  it('loads zone details and browses venue menus while offline', async () => {
    const zone = await fetchZoneDetail('bandra');
    expect(zone).toBeDefined();
    expect(zone.zoneId).toBe('bandra');
    expect(zone.venues.length).toBeGreaterThan(0);
    // Verifies menu items and pricing tables load offline
    const firstVenue = zone.venues[0];
    expect(firstVenue.menu.length).toBeGreaterThan(0);
    expect(firstVenue.menu[0].priceInr).toBeGreaterThan(0);
  });

  it('loads metadata and handles versioned cache queries seamlessly', async () => {
    const meta = await fetchMeta();
    expect(meta).toBeDefined();
    expect(meta.dataVersion).toBeGreaterThanOrEqual(1);

    // Requesting with dataVersion when offline still succeeds
    const indexVersioned = await fetchVenueIndex({ dataVersion: meta.dataVersion });
    expect(indexVersioned.venues.length).toBeGreaterThan(0);
  });
});
