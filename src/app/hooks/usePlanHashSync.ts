/**
 * src/app/hooks/usePlanHashSync.ts
 *
 * Synchronizes URL hash parameter '#plan=...' with the Zustand app store.
 *
 * Implements:
 * - Detection of '#plan=' on initial mount
 * - Dynamic synchronization on 'hashchange' window events
 * - Safe deserialization with src/core/shareLink.ts
 * - Graceful fallback and invalid hash clearing without application crashes
 */

import { useEffect, useRef } from 'react';
import { useAppStore } from '../state/store';
import { parsePlanHash, type SharedPlan } from '../../core/shareLink';

export interface UsePlanHashSyncOptions {
  clearHashOnInvalid?: boolean;
  onPlanLoaded?: (plan: SharedPlan) => void;
  onError?: (errorMessage: string) => void;
}

/**
 * Synchronizes the plan encoded in a hash string directly into the app state store.
 *
 * Returns true if a valid plan was found and hydrated into store, false otherwise.
 */
export function syncPlanFromHash(
  hashString?: string,
  options: UsePlanHashSyncOptions = {}
): boolean {
  let hash = hashString;
  if (hash === undefined) {
    if (typeof window !== 'undefined' && window.location) {
      hash = window.location.hash;
    }
  }

  if (!hash || !hash.includes('plan=')) return false;

  const parseResult = parsePlanHash(hash);
  if (parseResult.success && parseResult.plan) {
    useAppStore.getState().loadSharedPlan(parseResult.plan);
    options.onPlanLoaded?.(parseResult.plan);
    return true;
  }

  const errorMsg =
    parseResult.error ?? 'Shared plan could not be loaded; displaying default view';
  options.onError?.(errorMsg);

  if (options.clearHashOnInvalid) {
    try {
      if (typeof window !== 'undefined') {
        if (window.history && window.history.replaceState) {
          window.history.replaceState(
            null,
            '',
            window.location.pathname + window.location.search
          );
        } else {
          window.location.hash = '';
        }
      }
    } catch {
      // Safe fallback
    }
  }

  return false;
}

/**
 * React hook that monitors the window location hash on mount and on hashchange events.
 */
export function usePlanHashSync(options: UsePlanHashSyncOptions = {}): void {
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    if (typeof window === 'undefined') return;

    syncPlanFromHash(undefined, optionsRef.current);

    const handleHashChange = () => {
      syncPlanFromHash(undefined, optionsRef.current);
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => {
      window.removeEventListener('hashchange', handleHashChange);
    };
  }, []);
}

export default usePlanHashSync;
