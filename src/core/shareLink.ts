/**
 * src/core/shareLink.ts
 *
 * Compact URL Hash State Serialization & Share Links Engine for Peg.
 *
 * Implements:
 * - v0.7.3: Schema-versioned URL hash serialization and deserialization enabling
 *   instant sharing of hop crawl itineraries, knapsack budget baskets, and fair-share
 *   bill splits without backend storage.
 * - Schema version header ('v1').
 * - Compact payload representation with single-key mappings (stops, budget, people, categories).
 * - URL-safe base64 / base64url encoding.
 * - Zero server exposure (hash fragments '#plan=...' remain 100% on-device).
 * - Robust validation and error handling (corrupted or unrecognized hashes return null with clear diagnostics).
 *
 * Adheres to:
 * - G1: Never Fabricate Data.
 * - G8: Integer INR currency and standard Asia/Kolkata timing.
 * - G12: Pure domain algorithms isolated from React and DOM, 100% unit tested.
 */

import type { TaxProfile } from './types';
import type { TravelMode } from './hop';

// ---------------------------------------------------------------------------
// 1. Types & Schema Contracts
// ---------------------------------------------------------------------------

export type PlanType = 'hop' | 'budget' | 'split';

export const CURRENT_SCHEMA_VERSION = 1;
export const SCHEMA_VERSION_PREFIX = 'v1';

/**
 * Hop Crawl Itinerary Plan
 */
export interface SharedHopPlan {
  type: 'hop';
  version?: number;
  zoneId?: string | null;
  venueIds: string[];
  travelMode?: TravelMode;
  dwellMinutes?: number;
  presetId?: string | null;
}

/**
 * Knapsack Budget Basket Plan
 */
export interface SharedBudgetPlan {
  type: 'budget';
  version?: number;
  venueId?: string | null;
  zoneId?: string | null;
  totalBudgetInr: number;
  people?: number;
  foodReservePct?: number;
  serviceChargePercent?: number;
  selectedCategories?: string[];
}

/**
 * Bill Item within Itemized Split
 */
export interface SharedSplitItem {
  name: string;
  priceInr: number;
  quantity: number;
  category?: string;
  assignedTo?: string[];
  isShared?: boolean;
}

/**
 * Fair-Share Bill Split Plan
 */
export interface SharedSplitPlan {
  type: 'split';
  version?: number;
  splitMode: 'equal' | 'itemized' | 'stop';
  totalBillInr?: number;
  peopleCount?: number;
  participantNames?: string[];
  taxProfile?: TaxProfile;
  serviceChargePercent?: number;
  payeeUpiId?: string | null;
  items?: SharedSplitItem[];
  stopVenueIds?: string[];
  crawlBudgetInr?: number;
}

/**
 * Unified Shared Plan Type
 */
export type SharedPlan = SharedHopPlan | SharedBudgetPlan | SharedSplitPlan;

/**
 * Compact wire representation for minimal URL hash footprint
 */
export interface CompactPlanPayload {
  t: PlanType;
  v: number;
  z?: string;
  s?: string[];
  b?: number;
  p?: number;
  m?: string;
  d?: number;
  pr?: string;
  vid?: string;
  fr?: number;
  sc?: number;
  c?: string[];
  names?: string[];
  upi?: string;
  tp?: TaxProfile;
  i?: Array<{
    n: string;
    pr: number;
    q: number;
    c?: string;
    a?: string[];
    sh?: boolean;
  }>;
}

export interface PlanParseResult {
  success: boolean;
  plan: SharedPlan | null;
  error?: string;
  version?: number;
}

// ---------------------------------------------------------------------------
// 2. Base64URL Encoding & Decoding Helpers
// ---------------------------------------------------------------------------

/**
 * Converts a Uint8Array into a URL-safe base64 string (base64url)
 * Replaces '+' with '-', '/' with '_', and strips trailing '=' padding.
 */
export function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }

  const base64 = btoa(binary);
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Converts a base64url string back into a Uint8Array.
 * Restores '+' and '/' and pads '=' to multiples of 4.
 */
export function base64UrlToBytes(base64url: string): Uint8Array {
  if (!base64url || typeof base64url !== 'string') {
    throw new Error('Invalid base64url string: input must be a non-empty string');
  }

  // Restore base64 standard characters
  let base64 = base64url.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4 !== 0) {
    base64 += '=';
  }

  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Encodes a UTF-8 string to base64url.
 */
export function encodeStringToBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  return bytesToBase64Url(bytes);
}

/**
 * Decodes a base64url string to UTF-8 text.
 */
export function decodeBase64UrlToString(base64url: string): string {
  const bytes = base64UrlToBytes(base64url);
  return new TextDecoder().decode(bytes);
}

// ---------------------------------------------------------------------------
// 3. Serialization
// ---------------------------------------------------------------------------

/**
 * Packs a SharedPlan into a compact wire payload.
 */
export function packPlanToCompact(plan: SharedPlan): CompactPlanPayload {
  const version = plan.version ?? CURRENT_SCHEMA_VERSION;

  if (plan.type === 'hop') {
    const compact: CompactPlanPayload = {
      t: 'hop',
      v: version,
      s: [...plan.venueIds],
    };
    if (plan.zoneId) compact.z = plan.zoneId;
    if (plan.travelMode && plan.travelMode !== 'walk') compact.m = plan.travelMode;
    if (plan.dwellMinutes !== undefined && plan.dwellMinutes !== 60) compact.d = plan.dwellMinutes;
    if (plan.presetId) compact.pr = plan.presetId;
    return compact;
  }

  if (plan.type === 'budget') {
    const compact: CompactPlanPayload = {
      t: 'budget',
      v: version,
      b: Math.round(plan.totalBudgetInr),
    };
    if (plan.venueId) compact.vid = plan.venueId;
    if (plan.zoneId) compact.z = plan.zoneId;
    if (plan.people !== undefined && plan.people !== 2) compact.p = plan.people;
    if (plan.foodReservePct !== undefined && plan.foodReservePct > 0) {
      compact.fr = Math.round(plan.foodReservePct * 100) / 100;
    }
    if (plan.serviceChargePercent !== undefined && plan.serviceChargePercent > 0) {
      compact.sc = plan.serviceChargePercent;
    }
    if (plan.selectedCategories && plan.selectedCategories.length > 0) {
      compact.c = [...plan.selectedCategories];
    }
    return compact;
  }

  if (plan.type === 'split') {
    const compact: CompactPlanPayload = {
      t: 'split',
      v: version,
      m: plan.splitMode,
    };
    const total = plan.totalBillInr ?? plan.crawlBudgetInr;
    if (total !== undefined && total > 0) compact.b = Math.round(total);
    if (plan.peopleCount !== undefined && plan.peopleCount > 1) compact.p = plan.peopleCount;
    if (plan.participantNames && plan.participantNames.length > 0) {
      compact.names = [...plan.participantNames];
    }
    if (plan.taxProfile && plan.taxProfile !== 'standalone') compact.tp = plan.taxProfile;
    if (plan.serviceChargePercent !== undefined && plan.serviceChargePercent > 0) {
      compact.sc = plan.serviceChargePercent;
    }
    if (plan.payeeUpiId) compact.upi = plan.payeeUpiId;
    if (plan.stopVenueIds && plan.stopVenueIds.length > 0) compact.s = [...plan.stopVenueIds];
    if (plan.items && plan.items.length > 0) {
      compact.i = plan.items.map((item) => {
        const itemObj: {
          n: string;
          pr: number;
          q: number;
          c?: string;
          a?: string[];
          sh?: boolean;
        } = {
          n: item.name,
          pr: item.priceInr,
          q: item.quantity,
        };
        if (item.category) itemObj.c = item.category;
        if (item.assignedTo && item.assignedTo.length > 0) itemObj.a = item.assignedTo;
        if (item.isShared !== undefined) itemObj.sh = item.isShared;
        return itemObj;
      });
    }
    return compact;
  }

  throw new Error(`Unsupported plan type: ${(plan as { type: string }).type}`);
}

/**
 * Serializes a domain SharedPlan into a compact, schema-versioned base64url hash string.
 *
 * Example output:
 * "v1.eyJ0IjoiaG9wIiwidiI6MSwicyI6WyJ2X3N1YmtvIiwidl9lZmZpbmd1dCJdfQ"
 */
export function serializePlan(plan: SharedPlan): string {
  if (!plan || typeof plan !== 'object') {
    throw new Error('Cannot serialize invalid plan: input must be an object');
  }

  const compact = packPlanToCompact(plan);
  const jsonStr = JSON.stringify(compact);
  const encoded = encodeStringToBase64Url(jsonStr);

  return `${SCHEMA_VERSION_PREFIX}.${encoded}`;
}

// ---------------------------------------------------------------------------
// 4. Deserialization & Diagnostics
// ---------------------------------------------------------------------------

/**
 * Extracts and cleans the raw serialized string from a URL, hash, or param string.
 */
export function extractRawHashPayload(hashOrUrl: string): {
  versionPrefix: string | null;
  base64Payload: string;
} | null {
  if (!hashOrUrl || typeof hashOrUrl !== 'string') return null;

  let raw = hashOrUrl.trim();

  // Strip full URL or path if passed
  if (raw.includes('#')) {
    raw = raw.substring(raw.indexOf('#') + 1);
  }

  // Strip plan= prefix if present
  if (raw.startsWith('plan=')) {
    raw = raw.substring('plan='.length);
  } else if (raw.includes('plan=')) {
    const match = raw.match(/[?&#]plan=([^&#]+)/);
    if (match && match[1]) {
      raw = match[1];
    }
  }

  // Strip query/hash tails if any remain
  raw = raw.split('&')[0]?.split('#')[0] ?? '';

  if (!raw) return null;

  // Check for schema version prefix (e.g. "v1.ABC...")
  const dotIndex = raw.indexOf('.');
  if (dotIndex > 0 && dotIndex < 10) {
    const prefix = raw.substring(0, dotIndex);
    const payload = raw.substring(dotIndex + 1);
    return { versionPrefix: prefix, base64Payload: payload };
  }

  // Legacy or unadorned base64url payload
  return { versionPrefix: null, base64Payload: raw };
}

/**
 * Unpacks a validated CompactPlanPayload into the canonical SharedPlan domain structure.
 */
export function unpackCompactToPlan(compact: CompactPlanPayload): SharedPlan | null {
  if (!compact || typeof compact !== 'object') return null;

  const version = typeof compact.v === 'number' ? compact.v : CURRENT_SCHEMA_VERSION;

  if (compact.t === 'hop') {
    if (!Array.isArray(compact.s) || compact.s.length === 0) return null;
    const venueIds = compact.s.filter((id) => typeof id === 'string' && id.trim().length > 0);
    if (venueIds.length === 0) return null;

    const hopPlan: SharedHopPlan = {
      type: 'hop',
      version,
      venueIds,
      zoneId: compact.z ?? null,
      travelMode: compact.m === 'cab' ? 'cab' : 'walk',
      dwellMinutes: typeof compact.d === 'number' && compact.d > 0 ? compact.d : 60,
      presetId: compact.pr ?? null,
    };
    return hopPlan;
  }

  if (compact.t === 'budget') {
    const budget = typeof compact.b === 'number' ? compact.b : 0;
    if (budget <= 0) return null;

    const budgetPlan: SharedBudgetPlan = {
      type: 'budget',
      version,
      totalBudgetInr: budget,
      venueId: compact.vid ?? null,
      zoneId: compact.z ?? null,
      people: typeof compact.p === 'number' && compact.p > 0 ? compact.p : 2,
      foodReservePct: typeof compact.fr === 'number' ? compact.fr : 0,
      serviceChargePercent: typeof compact.sc === 'number' ? compact.sc : 0,
      selectedCategories: Array.isArray(compact.c) ? compact.c : undefined,
    };
    return budgetPlan;
  }

  if (compact.t === 'split') {
    const splitMode =
      compact.m === 'itemized' ? 'itemized' : compact.m === 'stop' ? 'stop' : 'equal';

    const items: SharedSplitItem[] | undefined = Array.isArray(compact.i)
      ? compact.i.map((item) => ({
          name: item.n,
          priceInr: item.pr,
          quantity: item.q,
          category: item.c,
          assignedTo: item.a,
          isShared: item.sh,
        }))
      : undefined;

    const splitPlan: SharedSplitPlan = {
      type: 'split',
      version,
      splitMode,
      totalBillInr: compact.b,
      crawlBudgetInr: compact.b,
      peopleCount: typeof compact.p === 'number' && compact.p > 0 ? compact.p : 1,
      participantNames: Array.isArray(compact.names) ? compact.names : undefined,
      taxProfile: compact.tp ?? 'standalone',
      serviceChargePercent: typeof compact.sc === 'number' ? compact.sc : 0,
      payeeUpiId: compact.upi ?? null,
      stopVenueIds: Array.isArray(compact.s) ? compact.s : undefined,
      items,
    };
    return splitPlan;
  }

  return null;
}

/**
 * Parses a serialized URL hash fragment or full URL with comprehensive diagnostics.
 */
export function parsePlanHash(hashOrUrl: string): PlanParseResult {
  const extracted = extractRawHashPayload(hashOrUrl);
  if (!extracted || !extracted.base64Payload) {
    return {
      success: false,
      plan: null,
      error: 'Empty or missing plan hash parameter',
    };
  }

  const { versionPrefix, base64Payload } = extracted;

  // Version header verification
  if (versionPrefix) {
    if (versionPrefix !== SCHEMA_VERSION_PREFIX) {
      return {
        success: false,
        plan: null,
        error: `Unsupported schema version '${versionPrefix}'. Current supported version is '${SCHEMA_VERSION_PREFIX}'.`,
      };
    }
  }

  // Base64URL Decoding
  let jsonString = '';
  try {
    jsonString = decodeBase64UrlToString(base64Payload);
  } catch (err) {
    return {
      success: false,
      plan: null,
      error: `Failed to decode base64url payload: ${(err as Error).message}`,
    };
  }

  // JSON Deserialization
  let compactPayload: CompactPlanPayload;
  try {
    compactPayload = JSON.parse(jsonString) as CompactPlanPayload;
  } catch (err) {
    return {
      success: false,
      plan: null,
      error: `Malformed JSON in plan payload: ${(err as Error).message}`,
    };
  }

  // Schema Version Check on decoded object
  if (compactPayload.v && compactPayload.v > CURRENT_SCHEMA_VERSION) {
    return {
      success: false,
      plan: null,
      version: compactPayload.v,
      error: `Plan schema version v${compactPayload.v} is newer than supported version v${CURRENT_SCHEMA_VERSION}`,
    };
  }

  // Domain Unpacking
  const plan = unpackCompactToPlan(compactPayload);
  if (!plan) {
    return {
      success: false,
      plan: null,
      error: `Invalid or incomplete plan structure for type '${compactPayload.t}'`,
    };
  }

  return {
    success: true,
    plan,
    version: plan.version ?? CURRENT_SCHEMA_VERSION,
  };
}

/**
 * Deserializes a URL hash fragment or full URL string into a SharedPlan domain object.
 * Returns null if the hash is corrupted, missing, or unrecognized.
 */
export function deserializePlan(hashOrUrl: string): SharedPlan | null {
  const result = parsePlanHash(hashOrUrl);
  return result.plan;
}

// ---------------------------------------------------------------------------
// 5. Utility & Presentation Helpers
// ---------------------------------------------------------------------------

/**
 * Builds the canonical shareable URL for a plan.
 */
export function buildShareUrl(plan: SharedPlan, baseUrl?: string): string {
  const serialized = serializePlan(plan);
  const route =
    plan.type === 'hop'
      ? '/app/hop'
      : plan.type === 'budget'
        ? '/app/budget'
        : '/app/split';

  const origin =
    baseUrl ??
    (typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://peg.mishrasoham.com');

  return `${origin}${route}#plan=${serialized}`;
}

/**
 * Generates a clean human-readable summary description of a plan.
 */
export function getPlanSummary(plan: SharedPlan): string {
  if (plan.type === 'hop') {
    const stopsCount = plan.venueIds.length;
    const mode = plan.travelMode === 'cab' ? 'Cab' : 'Walking';
    return `${stopsCount}-Stop ${mode} Pub Crawl`;
  }

  if (plan.type === 'budget') {
    const formattedBudget = new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(plan.totalBudgetInr);
    const people = plan.people ?? 2;
    return `${formattedBudget} Knapsack Plan (${people} ${people === 1 ? 'person' : 'people'})`;
  }

  if (plan.type === 'split') {
    const modeName =
      plan.splitMode === 'itemized'
        ? 'Fair-Share Itemized'
        : plan.splitMode === 'stop'
          ? 'Pub Crawl Stops'
          : 'Equal Split';
    const total = plan.totalBillInr ?? plan.crawlBudgetInr;
    if (total) {
      const formattedTotal = new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        maximumFractionDigits: 0,
      }).format(total);
      return `${modeName} (${formattedTotal})`;
    }
    return modeName;
  }

  return 'Shared Plan';
}
