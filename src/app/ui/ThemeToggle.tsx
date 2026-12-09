/**
 * src/app/ui/ThemeToggle.tsx
 *
 * Persistent dark/light theme switch component toggling `data-theme="light"` / `data-theme="dark"`
 * on document root (document.documentElement) and persisting preference to localStorage
 * with system prefers-color-scheme fallback.
 */

import React, { useEffect, useCallback } from 'react';
import {
  type ThemeMode,
  getStoredTheme,
  resolveActiveTheme,
  applyThemeToDocument,
  applyThemeAtomically,
} from './themeUtils';
import { useAppStore } from '../state/store';
import styles from './ThemeToggle.module.css';

export interface ThemeToggleProps {
  theme?: ThemeMode;
  onThemeChange?: (theme: ThemeMode) => void;
  showLabel?: boolean;
  floating?: boolean;
  className?: string;
  'data-testid'?: string;
}

/**
 * ThemeToggle button component with minimum 44px touch target.
 */
export const ThemeToggle: React.FC<ThemeToggleProps> = ({
  theme: controlledTheme,
  onThemeChange,
  showLabel = false,
  floating = false,
  className = '',
  'data-testid': testId = 'theme-toggle',
}) => {
  const storeTheme = useAppStore((state) => state.theme);
  const setStoreTheme = useAppStore((state) => state.setTheme);

  const activeTheme = controlledTheme ?? storeTheme;

  // Synchronize store and document root if controlledTheme changes
  useEffect(() => {
    if (controlledTheme !== undefined) {
      applyThemeToDocument(controlledTheme);
    }
  }, [controlledTheme]);

  // Ensure uncontrolled toggle picks up resolved browser theme on mount
  useEffect(() => {
    if (controlledTheme !== undefined) return;
    const resolved = resolveActiveTheme();
    if (resolved !== useAppStore.getState().theme) {
      setStoreTheme(resolved);
    }
    if (typeof document !== 'undefined') {
      document.documentElement.setAttribute('data-theme', resolved);
      document.documentElement.classList.toggle('theme-light', resolved === 'light');
      document.documentElement.classList.toggle('theme-dark', resolved === 'dark');
    }
  }, [controlledTheme, setStoreTheme]);

  // Listen to system color scheme changes if user hasn't explicitly set a preference
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;

    const mediaQuery = window.matchMedia('(prefers-color-scheme: light)');
    const handleChange = (e: MediaQueryListEvent) => {
      // Only auto-switch if no explicit user preference in localStorage
      if (!getStoredTheme() && controlledTheme === undefined) {
        const nextTheme = e.matches ? 'light' : 'dark';
        setStoreTheme(nextTheme);
        if (typeof document !== 'undefined') {
          document.documentElement.setAttribute('data-theme', nextTheme);
          document.documentElement.classList.toggle('theme-light', nextTheme === 'light');
          document.documentElement.classList.toggle('theme-dark', nextTheme === 'dark');
        }
        onThemeChange?.(nextTheme);
      }
    };

    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, [controlledTheme, onThemeChange, setStoreTheme]);

  const handleToggle = useCallback(() => {
    const nextTheme: ThemeMode = activeTheme === 'dark' ? 'light' : 'dark';

    if (controlledTheme === undefined) {
      setStoreTheme(nextTheme);
    }

    applyThemeAtomically(nextTheme);
    onThemeChange?.(nextTheme);
  }, [activeTheme, controlledTheme, onThemeChange, setStoreTheme]);

  const isDark = activeTheme === 'dark';

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      title={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      onClick={handleToggle}
      className={`${styles.themeToggle} ${floating ? styles.floatingControl : ''} ${className}`.trim()}
      data-testid={testId}
      data-theme-active={activeTheme}
    >
      <div className={`${styles.iconWrapper} ${isDark ? '' : styles.iconRotated}`} aria-hidden="true">
        {isDark ? (
          /* Moon icon for dark theme */
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            data-testid="theme-icon-moon"
          >
            <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
            <path d="M19 3v4" />
            <path d="M21 5h-4" />
          </svg>
        ) : (
          /* Sun icon for light theme */
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            data-testid="theme-icon-sun"
          >
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2" />
            <path d="M12 20v2" />
            <path d="m4.93 4.93 1.41 1.41" />
            <path d="m17.66 17.66 1.41 1.41" />
            <path d="M2 12h2" />
            <path d="M20 12h2" />
            <path d="m6.34 17.66-1.41 1.41" />
            <path d="m19.07 4.93-1.41 1.41" />
          </svg>
        )}
      </div>

      {showLabel && (
        <span className={styles.label} data-testid="theme-toggle-label">
          {isDark ? 'Dark Mode' : 'Light Mode'}
        </span>
      )}
    </button>
  );
};

export default ThemeToggle;
