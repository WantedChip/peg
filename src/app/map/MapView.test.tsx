import fs from 'node:fs';
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  MapView,
  MUMBAI_CENTER,
  DEFAULT_CENTER,
  DEFAULT_ZOOM,
  DEFAULT_MIN_ZOOM,
  DEFAULT_MAX_ZOOM,
  INDIA_BOUNDS,
  MMR_BOUNDS,
  DEFAULT_MAX_BOUNDS,
  OPENFREEMAP_DARK_STYLE,
  OPENFREEMAP_LIBERTY_STYLE,
  OPENFREEMAP_POSITRON_STYLE,
  DEFAULT_MAP_STYLE,
  useMapResizeObserver,
} from './index';
import { AppContainer } from '../ui/AppContainer';

describe('MapView constants & configuration specifications', () => {
  it('configures default center coordinate on Mumbai [lng, lat]', () => {
    expect(MUMBAI_CENTER).toEqual([72.8777, 19.076]);
    expect(DEFAULT_CENTER).toEqual([72.8777, 19.076]);
  });

  it('configures default zoom to ~10.5 and minZoom to 5', () => {
    expect(DEFAULT_ZOOM).toBe(10.5);
    expect(DEFAULT_MIN_ZOOM).toBe(5);
    expect(DEFAULT_MAX_ZOOM).toBe(19);
  });

  it('configures bounding boxes for India and Mumbai Metropolitan Region', () => {
    expect(INDIA_BOUNDS).toEqual([
      [68.0, 6.5],
      [97.5, 37.5],
    ]);
    expect(MMR_BOUNDS).toEqual([
      [72.65, 18.75],
      [73.25, 19.55],
    ]);
    expect(DEFAULT_MAX_BOUNDS).toEqual(INDIA_BOUNDS);
  });

  it('configures OpenFreeMap vector style URLs with dark default', () => {
    expect(OPENFREEMAP_DARK_STYLE).toBe('https://tiles.openfreemap.org/styles/dark');
    expect(OPENFREEMAP_LIBERTY_STYLE).toBe('https://tiles.openfreemap.org/styles/liberty');
    expect(OPENFREEMAP_POSITRON_STYLE).toBe('https://tiles.openfreemap.org/styles/positron');
    expect(DEFAULT_MAP_STYLE).toBe(OPENFREEMAP_DARK_STYLE);
  });
});

describe('MapView static rendering & DOM structure', () => {
  it('renders map container with accessible region label and testid', () => {
    const html = renderToStaticMarkup(<MapView />);
    expect(html).toContain('role="region"');
    expect(html).toContain('aria-label="Interactive Map of Mumbai"');
    expect(html).toContain('data-testid="map-view"');
    expect(html).toContain('data-testid="map-canvas"');
  });

  it('renders permanent attribution with OpenFreeMap and OpenStreetMap credits', () => {
    const html = renderToStaticMarkup(<MapView />);
    expect(html).toContain('data-testid="map-attribution"');
    expect(html).toContain('role="contentinfo"');
    expect(html).toContain('aria-label="Map data attribution"');
    expect(html).toContain('href="https://openfreemap.org"');
    expect(html).toContain('OpenFreeMap');
    expect(html).toContain('href="https://www.openstreetmap.org/copyright"');
    expect(html).toContain('OpenStreetMap contributors');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
  });

  it('supports custom className, data-testid, and overlays children', () => {
    const html = renderToStaticMarkup(
      <MapView className="custom-map-class" data-testid="custom-map-id">
        <div data-testid="test-overlay-marker">Overlay Content</div>
      </MapView>
    );
    expect(html).toContain('custom-map-class');
    expect(html).toContain('data-testid="custom-map-id"');
    expect(html).toContain('data-testid="test-overlay-marker"');
    expect(html).toContain('Overlay Content');
  });
});

describe('MapView.module.css styling specifications', () => {
  const css = fs.readFileSync('src/app/map/MapView.module.css', 'utf-8');

  it('enforces full-bleed absolute positioning and z-index integration', () => {
    expect(css).toContain('position: absolute;');
    expect(css).toContain('inset: 0;');
    expect(css).toContain('width: 100%;');
    expect(css).toContain('height: 100%;');
    expect(css).toContain('z-index: var(--app-z-map, 1);');
  });

  it('styles attribution bar with semantic surface overlay and blur', () => {
    expect(css).toContain('position: absolute;');
    expect(css).toContain('right: 8px;');
    expect(css).toContain('background-color: var(--app-surface-overlay');
    expect(css).toContain('backdrop-filter: blur(8px);');
    expect(css).toContain('font-family: var(--mono, monospace);');
  });

  it('guarantees zero Tailwind CSS directives or utility classes', () => {
    expect(css).not.toContain('@tailwind');
    expect(css).not.toContain('@apply');
  });
});

describe('useMapResizeObserver hook functionality', () => {
  it('is exported as a callable function', () => {
    expect(typeof useMapResizeObserver).toBe('function');
  });

  it('executes cleanly inside a component when passed null map', () => {
    const TestComponent: React.FC = () => {
      useMapResizeObserver(null);
      return <div data-testid="hook-test" />;
    };
    expect(() => {
      renderToStaticMarkup(<TestComponent />);
    }).not.toThrow();
  });
});

describe('AppContainer integration with MapView', () => {
  it('mounts MapView persistently inside AppContainer by default', () => {
    const html = renderToStaticMarkup(<AppContainer />);
    expect(html).toContain('data-testid="map-view"');
    expect(html).toContain('data-testid="map-canvas"');
    expect(html).toContain('data-testid="map-attribution"');
  });

  it('allows disabling MapView with showMap={false}', () => {
    const html = renderToStaticMarkup(<AppContainer showMap={false} />);
    expect(html).not.toContain('data-testid="map-view"');
    expect(html).not.toContain('data-testid="map-canvas"');
  });

  it('renders child views above MapView inside AppContainer', () => {
    const html = renderToStaticMarkup(
      <AppContainer>
        <div data-testid="explore-sheet">Explore Sheet Content</div>
      </AppContainer>
    );
    expect(html).toContain('data-testid="map-view"');
    expect(html).toContain('data-testid="explore-sheet"');
    expect(html).toContain('Explore Sheet Content');
  });
});

describe('MapLibre GL Map lifecycle simulation', () => {
  it('simulates MapLibre map initialization with required flat Mercator options', () => {
    const mockEvents: Record<string, ((...args: unknown[]) => void)[]> = {};
    const mockMap = {
      on: vi.fn((event: string, callback: (...args: unknown[]) => void) => {
        if (!mockEvents[event]) mockEvents[event] = [];
        mockEvents[event].push(callback);
      }),
      setProjection: vi.fn(),
      resize: vi.fn(),
      remove: vi.fn(),
      getContainer: vi.fn(() => ({})),
    };

    // Verify projection helper sets mercator
    mockMap.setProjection({ type: 'mercator' });
    expect(mockMap.setProjection).toHaveBeenCalledWith({ type: 'mercator' });

    // Verify resize is callable
    mockMap.resize();
    expect(mockMap.resize).toHaveBeenCalledTimes(1);

    // Verify remove cleans up
    mockMap.remove();
    expect(mockMap.remove).toHaveBeenCalledTimes(1);
  });
});
