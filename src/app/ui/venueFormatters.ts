/**
 * src/app/ui/venueFormatters.ts
 *
 * Pure formatting utilities for venue provenance, price bands, and labels.
 * Isolated from React component files to satisfy react-refresh/only-export-components.
 */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Formats an ISO 8601 UTC timestamp into a human-readable "Mon YYYY" string (e.g. "Nov 2026").
 */
export function formatVerificationDate(isoString: string | null | undefined): string | null {
  if (!isoString) return null;
  try {
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) return null;
    return `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  } catch {
    return null;
  }
}

/**
 * Formats numeric price band (1-4) into rupee glyphs (e.g. 2 -> '₹₹').
 */
export function formatPriceBand(priceBand: number | null | undefined): string | null {
  if (!priceBand || priceBand < 1) return null;
  return '₹'.repeat(Math.min(Math.round(priceBand), 4));
}
