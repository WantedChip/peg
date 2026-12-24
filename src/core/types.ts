/**
 * Canonical Domain Types & API Contracts for Peg
 *
 * Adheres to:
 * - G1: Never Fabricate Data (unknown/missing data is explicitly null).
 * - G8: Currency is integer INR (whole rupees), time is Asia/Kolkata minutes from 00:00,
 *       timestamps are ISO 8601 UTC strings.
 */

// ---------------------------------------------------------------------------
// 1. Core Enumerations & Primitives
// ---------------------------------------------------------------------------

export type ZoneStatus = 'live' | 'planned';

import type { LineString } from 'geojson';

export type VenueType = 'bar' | 'pub' | 'brewery' | 'lounge' | 'club' | 'shop';

export type TaxProfile = 'standalone' | 'star_hotel' | 'unknown';

export type PriceBand = 1 | 2 | 3 | 4;

export type Category =
  | 'beer'
  | 'whisky'
  | 'vodka'
  | 'rum'
  | 'gin'
  | 'tequila'
  | 'wine'
  | 'cocktail'
  | 'mocktail'
  | 'food'
  | 'other';

export type Serving =
  | 'pint'
  | 'bottle'
  | 'peg30'
  | 'peg60'
  | 'glass'
  | 'jug'
  | 'tower'
  | 'item';

export type ServingType = Serving;

export type PublicationStatus = 'published' | 'draft' | 'hidden' | 'closed';

export type RecordStatus = 'draft' | 'verified' | 'stale' | 'rejected';

export type DryDayScope = 'mumbai' | 'maharashtra';

export type CorrectionStatus = 'pending' | 'accepted' | 'rejected' | 'spam';

export type HappyRuleType = 'flat_price' | 'percent_off' | 'bogo' | 'info_only';

export type HappyRule =
  | { type: 'flat_price'; price_inr: number }
  | { type: 'percent_off'; percent: number }
  | { type: 'bogo' }
  | { type: 'info_only'; description?: string };

export type TagKind = 'vibe' | 'feature' | 'music' | 'crowd' | 'offer';

export interface Tag {
  id: string;
  label: string;
  kind?: TagKind;
}

// ---------------------------------------------------------------------------
// 2. Zone Metadata
// ---------------------------------------------------------------------------

export interface Zone {
  id: string;
  name: string;
  grp: string;
  center_lat: number;
  center_lng: number;
  status: ZoneStatus;
  polygon_geojson?: string | null;
}

// ---------------------------------------------------------------------------
// 3. Operating Hours & Timing
// ---------------------------------------------------------------------------

export interface VenueHoursBlock {
  dow: number; // 0=Monday ... 6=Sunday
  open_min: number; // minutes from 00:00 local Asia/Kolkata (0 <= open_min < 1440)
  close_min: number; // minutes from 00:00 local (may exceed 1440 e.g. 1530 for 01:30 AM)
  source_type?: string;
  source_ref?: string | null;
  status?: string;
  verified_at?: string; // ISO 8601 UTC
}

// ---------------------------------------------------------------------------
// 4. Menu & Happy Hour Domain Entities
// ---------------------------------------------------------------------------

export interface MenuItem {
  id: string;
  venue_id?: string;
  category: Category;
  name: string;
  brand: string | null;
  serving: Serving | string | null;
  volume_ml: number | null;
  price_inr: number;
  price_includes_tax: boolean | null;
  is_signature: boolean;
  source_type?: string;
  source_ref?: string | null;
  status?: string;
  confidence?: number;
  verified_at: string; // ISO 8601 UTC
  verified_by?: string | null;
}

export interface HappyHour {
  id: string;
  venue_id?: string;
  dow_mask: number; // bitmask: bit0=Mon (1) ... bit6=Sun (64) => 127 = every day
  start_min: number; // minutes from 00:00 local Asia/Kolkata
  end_min: number; // minutes from 00:00 local Asia/Kolkata
  rule_type: HappyRuleType;
  applies_category?: Category | string | null;
  rule_json: string; // Serialized JSON matching HappyRule
  summary: string;
  source_type?: string;
  source_ref?: string | null;
  status?: string;
  verified_at: string; // ISO 8601 UTC
}

// ---------------------------------------------------------------------------
// 5. Raw Venue Entity (Full Model)
// ---------------------------------------------------------------------------

export interface Venue {
  id: string;
  zone_id: string;
  type: VenueType;
  name: string;
  lat: number;
  lng: number;
  address: string | null;
  osm_type: string | null;
  osm_id: number | null;
  website: string | null;
  instagram: string | null;
  price_band: PriceBand | null;
  cost_for_two_inr: number | null;
  tax_profile: TaxProfile;
  status: PublicationStatus;
  tags: Tag[];
  hours: VenueHoursBlock[];
  happy_hours: HappyHour[];
  menu: MenuItem[];
  created_at?: string;
  updated_at?: string;
}

// ---------------------------------------------------------------------------
// 6. Public API Response Contracts (Roadmap §6.1)
// ---------------------------------------------------------------------------

/**
 * Compact venue representation for fast initial payload (~100-200 bytes per venue).
 * Used in GET /api/index
 */
export interface IndexVenue {
  id: string;
  z: string; // zone_id
  n: string; // venue name
  t: VenueType; // venue type
  lat: number;
  lng: number;
  pb: number | null; // price band (1-4)
  h: [number, number][][] | null; // hours[dow] = [[open, close], ...] for dow 0..6
  hh: boolean; // has active happy hour
  tg: string[]; // tag IDs
  vd: string | null; // most recent verified_at ISO 8601 UTC timestamp
}

export interface IndexResponse {
  dataVersion: number;
  builtAt: string;
  zones: { id: string; name: string; status: ZoneStatus }[];
  venues: IndexVenue[];
}

/**
 * Detailed menu item representation for on-demand zone loads.
 * Used in GET /api/zones/:id
 */
export interface ZoneDetailMenu {
  id: string;
  cat: Category;
  name: string;
  serving: string | null;
  volumeMl: number | null;
  priceInr: number;
  inclTax: boolean | null;
  signature: boolean;
  verifiedAt: string; // ISO 8601 UTC
}

/**
 * Detailed happy hour rule representation for on-demand zone loads.
 * Used in GET /api/zones/:id
 */
export interface ZoneDetailHappyHour {
  dowMask: number;
  start: number;
  end: number;
  rule: HappyRule;
  summary: string;
}

/**
 * Detailed venue representation for on-demand zone loads.
 * Used in GET /api/zones/:id
 */
export interface ZoneDetailVenue {
  id: string;
  address: string | null;
  website: string | null;
  instagram: string | null;
  costForTwoInr: number | null;
  menu: ZoneDetailMenu[];
  happyHours: ZoneDetailHappyHour[];
  tags: { id: string; label: string }[];
}

export interface ZoneResponse {
  dataVersion: number;
  zoneId: string;
  venues: ZoneDetailVenue[];
}

export interface DryDayItem {
  date: string; // YYYY-MM-DD
  scope: DryDayScope;
  note: string | null;
  sourceUrl: string | null;
}

/**
 * Upcoming dry days response contract.
 * Used in GET /api/dry-days
 */
export interface DryDaysResponse {
  dataVersion: number;
  dryDays: DryDayItem[];
}

/**
 * Worker metadata response contract.
 * Used in GET /api/meta
 */
export interface MetaResponse {
  dataVersion: number;
  builtAt: string; // ISO 8601 UTC
  zonesCount?: number;
  venuesCount?: number;
  sha?: string | null;
}

// ---------------------------------------------------------------------------
// 7. Community Corrections Contract
// ---------------------------------------------------------------------------

export type CorrectionField =
  | 'price'
  | 'hours'
  | 'closed'
  | 'happy_hour'
  | 'other';

export interface Correction {
  id?: string;
  venue_id: string;
  field: string;
  proposed_json: string;
  note?: string | null;
  contact?: string | null;
  status?: CorrectionStatus;
  created_at?: string;
  ip_hash?: string | null;
}

export interface CorrectionSubmission {
  venueId?: string;
  venue_id?: string;
  field: CorrectionField | string;
  proposedValue?: string | Record<string, unknown> | unknown[];
  proposed_json?: string;
  note?: string | null;
  contact?: string | null;
  turnstileToken?: string;
  'cf-turnstile-response'?: string;
}

export interface CorrectionResponse {
  success: boolean;
  id: string;
  status: 'pending';
  message?: string;
  error?: string;
  details?: unknown;
}

// ---------------------------------------------------------------------------
// 8. Hop Road-Following Routing Contract
// ---------------------------------------------------------------------------

export type RouteProfile = 'driving' | 'foot';

export interface RouteLeg {
  distanceMeters: number;
  durationSeconds: number;
}

export interface RouteResponse {
  geometry: LineString;
  distanceMeters: number;
  durationSeconds: number;
  legs: RouteLeg[];
  fallback: boolean;
}

// ---------------------------------------------------------------------------
// 9. Mumbai Liquor MRP Catalog Contract
// ---------------------------------------------------------------------------

export type LiquorSortOption = 'name-asc' | 'price-asc' | 'price-desc' | 'brand-asc';

export interface LiquorItem {
  slug: string;
  name: string;
  brand_name: string;
  brand_slug: string;
  category_name: string;
  category_slug: string;
  type_label: string | null;
  price_inr: number;
  volume_ml: number;
  tasting_notes: string | null;
  base_product_slug: string;
}

export interface LiquorCategorySummary {
  slug: string;
  name: string;
  count: number;
  min_price_inr: number;
  max_price_inr: number;
}

export interface LiquorBrandSummary {
  slug: string;
  name: string;
  count: number;
}

export interface LiquorsResponse {
  dataVersion: number;
  total: number;
  offset: number;
  limit: number;
  items: LiquorItem[];
  categories: LiquorCategorySummary[];
  brands: LiquorBrandSummary[];
}
