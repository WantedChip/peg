import fs from 'node:fs';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ThemeToggle } from './ThemeToggle';
import {
  THEME_STORAGE_KEY,
  getStoredTheme,
  getSystemTheme,
  resolveActiveTheme,
  applyThemeToDocument,
  applyThemeAtomically,
} from './themeUtils';

describe('themeUtils specifications', () => {
  const originalWindow = (globalThis as unknown as { window?: unknown }).window;
  const originalDocument = (globalThis as unknown as { document?: unknown }).document;

  let storageMap: Record<string, string> = {};
  let rootAttributes: Record<string, string> = {};
  let classListSet: Set<string> = new Set();

  beforeEach(() => {
    storageMap = {};
    rootAttributes = {};
    classListSet = new Set();

    (globalThis as unknown as { window: unknown }).window = {
      localStorage: {
        getItem: vi.fn((key: string) => storageMap[key] ?? null),
        setItem: vi.fn((key: string, val: string) => {
          storageMap[key] = val;
        }),
        removeItem: vi.fn((key: string) => {
          delete storageMap[key];
        }),
        clear: vi.fn(() => {
          storageMap = {};
        }),
      },
      matchMedia: vi.fn().mockImplementation((query: string) => ({
        matches: query.includes('light'),
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    };

    (globalThis as unknown as { document: unknown }).document = {
      documentElement: {
        setAttribute: vi.fn((name: string, val: string) => {
          rootAttributes[name] = val;
        }),
        getAttribute: vi.fn((name: string) => rootAttributes[name] ?? null),
        classList: {
          add: vi.fn((cls: string) => classListSet.add(cls)),
          remove: vi.fn((cls: string) => classListSet.delete(cls)),
          contains: vi.fn((cls: string) => classListSet.has(cls)),
        },
      },
    };
  });

  afterEach(() => {
    (globalThis as unknown as { window?: unknown }).window = originalWindow;
    (globalThis as unknown as { document?: unknown }).document = originalDocument;
  });

  it('reads stored theme from localStorage when valid ("light" | "dark")', () => {
    expect(getStoredTheme()).toBeNull();

    storageMap[THEME_STORAGE_KEY] = 'light';
    expect(getStoredTheme()).toBe('light');

    storageMap[THEME_STORAGE_KEY] = 'dark';
    expect(getStoredTheme()).toBe('dark');

    storageMap[THEME_STORAGE_KEY] = 'invalid_theme';
    expect(getStoredTheme()).toBeNull();
  });

  it('detects system theme using window.matchMedia', () => {
    // When prefers-color-scheme: light matches
    expect(getSystemTheme()).toBe('light');

    // When prefers-color-scheme: light does not match
    (
      (globalThis as unknown as { window: { matchMedia: unknown } }).window
        .matchMedia as ReturnType<typeof vi.fn>
    ).mockImplementation(() => ({
      matches: false,
    }));
    expect(getSystemTheme()).toBe('dark');
  });

  it('resolves active theme with priority: stored preference over system preference', () => {
    // 1. Explicit storage set to dark while system is light
    storageMap[THEME_STORAGE_KEY] = 'dark';
    expect(resolveActiveTheme()).toBe('dark');

    // 2. Explicit storage set to light
    storageMap[THEME_STORAGE_KEY] = 'light';
    expect(resolveActiveTheme()).toBe('light');

    // 3. No storage: falls back to system preference (light)
    delete storageMap[THEME_STORAGE_KEY];
    expect(resolveActiveTheme()).toBe('light');
  });

  it('applies theme to document root and persists preference to localStorage', () => {
    applyThemeToDocument('light');
    expect(rootAttributes['data-theme']).toBe('light');
    expect(classListSet.has('theme-light')).toBe(true);
    expect(classListSet.has('theme-dark')).toBe(false);
    expect(storageMap[THEME_STORAGE_KEY]).toBe('light');

    applyThemeToDocument('dark');
    expect(rootAttributes['data-theme']).toBe('dark');
    expect(classListSet.has('theme-dark')).toBe(true);
    expect(classListSet.has('theme-light')).toBe(false);
    expect(storageMap[THEME_STORAGE_KEY]).toBe('dark');
  });

  it('applies theme atomically with 1-frame .theme-switching transition suppression', () => {
    const rafCallbacks: Array<() => void> = [];
    (globalThis as unknown as { requestAnimationFrame?: unknown }).requestAnimationFrame = vi.fn(
      (cb: () => void) => {
        rafCallbacks.push(cb);
        return rafCallbacks.length;
      }
    );

    applyThemeAtomically('light');
    expect(rootAttributes['data-theme']).toBe('light');
    expect(classListSet.has('theme-switching')).toBe(true);
    expect(classListSet.has('theme-light')).toBe(true);

    // Flush nested requestAnimationFrame callbacks
    while (rafCallbacks.length > 0) {
      const cb = rafCallbacks.shift();
      cb?.();
    }
    expect(classListSet.has('theme-switching')).toBe(false);
  });
});

describe('ThemeToggle component specifications & rendering', () => {
  it('renders accessible switch button in dark mode with moon icon', () => {
    const html = renderToStaticMarkup(<ThemeToggle theme="dark" />);

    expect(html).toContain('data-testid="theme-toggle"');
    expect(html).toContain('role="switch"');
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('aria-label="Switch to light theme"');
    expect(html).toContain('title="Switch to light theme"');
    expect(html).toContain('data-theme-active="dark"');
    expect(html).toContain('data-testid="theme-icon-moon"');
    expect(html).not.toContain('data-testid="theme-icon-sun"');
  });

  it('renders accessible switch button in light mode with sun icon', () => {
    const html = renderToStaticMarkup(<ThemeToggle theme="light" />);

    expect(html).toContain('data-testid="theme-toggle"');
    expect(html).toContain('role="switch"');
    expect(html).toContain('aria-checked="false"');
    expect(html).toContain('aria-label="Switch to dark theme"');
    expect(html).toContain('title="Switch to dark theme"');
    expect(html).toContain('data-theme-active="light"');
    expect(html).toContain('data-testid="theme-icon-sun"');
    expect(html).not.toContain('data-testid="theme-icon-moon"');
  });

  it('renders human-readable text label when showLabel={true}', () => {
    const htmlDark = renderToStaticMarkup(<ThemeToggle theme="dark" showLabel />);
    expect(htmlDark).toContain('data-testid="theme-toggle-label"');
    expect(htmlDark).toContain('Dark Mode');

    const htmlLight = renderToStaticMarkup(<ThemeToggle theme="light" showLabel />);
    expect(htmlLight).toContain('data-testid="theme-toggle-label"');
    expect(htmlLight).toContain('Light Mode');
  });

  it('applies floatingControl class modifier when floating={true}', () => {
    const html = renderToStaticMarkup(<ThemeToggle floating data-testid="mobile-toggle" />);
    expect(html).toContain('data-testid="mobile-toggle"');
    expect(html).toMatch(/floatingControl/);
  });
});

describe('ThemeToggle CSS styling specifications', () => {
  const css = fs.readFileSync('src/app/ui/ThemeToggle.module.css', 'utf-8');

  it('enforces minimum 44px touch targets on the theme button', () => {
    expect(css).toContain('min-width: var(--touch-min, 44px);');
    expect(css).toContain('min-height: var(--touch-min, 44px);');
  });

  it('configures focus-visible ring using acid token', () => {
    expect(css).toContain('outline: 2px solid var(--acid, #d7ff58);');
  });

  it('contains strictly zero Tailwind utility classes or directives', () => {
    expect(css).not.toContain('@tailwind');
    expect(css).not.toContain('@apply');
  });
});
