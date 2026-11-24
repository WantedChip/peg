/**
 * src/app/ui/ageGateUtils.ts
 *
 * Utility helpers and storage keys for legal drinking age verification.
 */

export const DEFAULT_AGE_GATE_STORAGE_KEY = 'peg_age_gate_accepted';

/**
 * Checks whether the user has previously accepted the age verification in localStorage.
 */
export function isAgeGateAccepted(storageKey: string = DEFAULT_AGE_GATE_STORAGE_KEY): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(storageKey) === 'true';
  } catch {
    return false;
  }
}

/**
 * Persists age gate acceptance into localStorage.
 */
export function setAgeGateAccepted(storageKey: string = DEFAULT_AGE_GATE_STORAGE_KEY): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(storageKey, 'true');
  } catch {
    // Ignore storage errors (e.g. quota or security errors)
  }
}
