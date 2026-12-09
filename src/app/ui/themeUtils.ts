/**
 * src/app/ui/themeUtils.ts
 *
 * Theme detection, document root class / data-attribute application,
 * and localStorage persistence utilities.
 * Isolated from React components to support React Fast Refresh.
 */

export type ThemeMode = 'dark' | 'light';

export const THEME_STORAGE_KEY = 'peg_theme';

/**
 * Returns stored theme preference from localStorage if valid.
 */
export function getStoredTheme(): ThemeMode | null {
  if (typeof window === 'undefined') return null;
  try {
    const val = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (val === 'dark' || val === 'light') {
      return val;
    }
  } catch {
    // LocalStorage may be blocked or restricted
  }
  return null;
}

/**
 * Detects system color scheme preference via window.matchMedia.
 */
export function getSystemTheme(): ThemeMode {
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  return 'dark';
}

/**
 * Resolves active theme using priority: localStorage > system preference > default ('dark').
 */
export function resolveActiveTheme(): ThemeMode {
  return getStoredTheme() ?? getSystemTheme();
}

/**
 * Applies the given theme to document.documentElement and persists to localStorage.
 */
export function applyThemeToDocument(theme: ThemeMode): void {
  if (typeof document === 'undefined') return;

  const root = document.documentElement;
  root.setAttribute('data-theme', theme);

  if (theme === 'light') {
    root.classList.remove('theme-dark');
    root.classList.add('theme-light');
  } else {
    root.classList.remove('theme-light');
    root.classList.add('theme-dark');
  }

  try {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    }
  } catch {
    // Ignore storage quota or security errors
  }
}

/**
 * Applies a theme change atomically across the document root and app container
 * while suppressing CSS transitions for a single paint frame so cards, sheets,
 * borders, and map overlays snap in unison without staggered animation lag.
 */
export function applyThemeAtomically(nextTheme: ThemeMode): void {
  if (typeof document === 'undefined') return;

  const root = document.documentElement;
  root.classList.add('theme-switching');

  applyThemeToDocument(nextTheme);

  const containerRoot =
    typeof document.querySelector === 'function'
      ? document.querySelector<HTMLElement>('.app-container-root')
      : null;
  if (containerRoot) {
    containerRoot.setAttribute('data-theme', nextTheme);
    containerRoot.classList.toggle('theme-light', nextTheme === 'light');
    containerRoot.classList.toggle('theme-dark', nextTheme === 'dark');
  }

  // Force synchronous style/layout flush while .theme-switching is active
  void root.offsetHeight;

  const clearSwitching = () => {
    root.classList.remove('theme-switching');
  };

  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => {
      requestAnimationFrame(clearSwitching);
    });
  } else {
    clearSwitching();
  }
}
