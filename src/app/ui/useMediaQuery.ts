import { useState, useEffect } from 'react';

/**
 * SSR-safe media query React hook.
 *
 * Safely interrogates window.matchMedia when available in the browser,
 * returns defaultValue during SSR or in test environments, and listens
 * for changes with automatic event listener cleanup.
 */
export function useMediaQuery(query: string, defaultValue: boolean = false): boolean {
  const [matches, setMatches] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return defaultValue;
    }
    try {
      return window.matchMedia(query).matches;
    } catch {
      return defaultValue;
    }
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }

    try {
      const mql = window.matchMedia(query);
      setMatches(mql.matches);

      const handler = (e: MediaQueryListEvent) => {
        setMatches(e.matches);
      };

      if (typeof mql.addEventListener === 'function') {
        mql.addEventListener('change', handler);
        return () => mql.removeEventListener('change', handler);
      } else if (
        typeof (mql as unknown as { addListener?: (cb: (e: MediaQueryListEvent) => void) => void })
          .addListener === 'function'
      ) {
        (
          mql as unknown as { addListener: (cb: (e: MediaQueryListEvent) => void) => void }
        ).addListener(handler);
        return () => {
          (
            mql as unknown as { removeListener: (cb: (e: MediaQueryListEvent) => void) => void }
          ).removeListener(handler);
        };
      }
      return undefined;
    } catch {
      return undefined;
    }
  }, [query]);

  return matches;
}
