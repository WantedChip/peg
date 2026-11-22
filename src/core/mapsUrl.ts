/**
 * src/core/mapsUrl.ts
 *
 * External Navigation Handoff Utilities & Ride-Home Engine for Peg.
 *
 * Implements:
 * - v0.6.2: Google Maps directory navigation URLs and safe ride-home handoff links.
 *   - Universal Cross-Platform Google Maps URLs adhering to official Google Maps URL API specs:
 *     https://www.google.com/maps/dir/?api=1&origin=...&destination=...&waypoints=...&travelmode=...
 *   - Proper URL-encoding for coordinates (lat,lng as lat%2Clng) and pipe-separated waypoints (| as %7C).
 *   - Travel mode mapping (Peg 'walk' -> 'walking', 'cab' -> 'driving').
 *   - Graceful handling of single stop, multi-stop crawls, waypoint capping (max 5 stops),
 *     and missing/invalid coordinates.
 *   - Safe ride-hailing handoff (Uber Universal Link, Ola web booking, Google Maps transit/cab fallback)
 *     with informative user hints and graceful missing-coordinate fallbacks.
 *
 * Adheres to:
 * - G1: Never Fabricate Data (unverified/missing coordinates rejected or explicitly flagged).
 * - G3: Verified Technical Specifics (Google Maps Universal URLs & Uber Universal Links per official docs).
 * - G8: Coordinate bounds [-90, 90] lat, [-180, 180] lng.
 * - G12: Pure domain algorithms isolated from React and DOM, 100% unit tested.
 */

import type { Coordinates } from './filter';
import type { TravelMode } from './hop';

// ---------------------------------------------------------------------------
// 1. Constants & Type Definitions
// ---------------------------------------------------------------------------

/** Base endpoint for Google Maps Universal Cross-Platform Directions URLs */
export const GOOGLE_MAPS_DIR_BASE_URL = 'https://www.google.com/maps/dir/';

/** Base endpoint for Google Maps Search URLs (single venue lookup) */
export const GOOGLE_MAPS_SEARCH_BASE_URL = 'https://www.google.com/maps/search/';

/** Base endpoint for Uber Universal App / Web Links */
export const UBER_UNIVERSAL_BASE_URL = 'https://m.uber.com/ul/';

/**
 * Base endpoint for Ola Cabs web booking.
 * // TODO(verify): Ola web booking link format against live partner API per Rule G3 / Roadmap §10.3.
 */
export const OLA_WEB_BASE_URL = 'https://book.olacabs.com/';

/** Maximum stops routed in a single Google Maps hop per Roadmap §10.3 */
export const MAX_MAPS_WAYPOINTS_CAP = 5;

/** Standard Google Maps travelmode parameter values */
export type GoogleMapsTravelMode =
  | 'driving'
  | 'walking'
  | 'bicycling'
  | 'transit'
  | 'two-wheeler';

/** Flexible travel mode input accepted by url generators */
export type TravelModeLike =
  | TravelMode
  | GoogleMapsTravelMode
  | 'car'
  | 'drive'
  | 'walk'
  | 'cab'
  | 'bus'
  | 'train'
  | 'bike'
  | 'bicycle'
  | 'motorcycle'
  | string;

/**
 * Supported stop representation types across Peg:
 * - Coordinates: { lat, lng }
 * - HopStop: { venue: { lat, lng } }
 * - Venue / IndexVenue / HopVenueInput: { lat, lng, ... }
 * - Tuple: [lat, lng]
 */
export type HopStopLike =
  | Coordinates
  | { venue: Coordinates | { lat: number; lng: number } }
  | { coordinates: Coordinates | { lat: number; lng: number } }
  | { lat: number | string; lng: number | string }
  | [number, number];

export interface GoogleMapsDirOptions {
  /** Optional travel mode override */
  travelMode?: TravelModeLike;
  /** Explicit origin override (e.g. user current GPS location) */
  origin?: HopStopLike;
  /** Explicit destination override */
  destination?: HopStopLike;
  /** Whether to trigger turn-by-turn navigation prompt on launch */
  navigate?: boolean;
}

export type RideHailingApp = 'uber' | 'ola' | 'google_maps' | 'auto';

export interface RideHomeOptions {
  /** Optional human-readable venue name at the last stop for pickup description */
  venueName?: string | null;
  /** Optional address string of the last stop */
  address?: string | null;
  /** Preferred ride-hailing service ('uber' | 'ola' | 'google_maps' | 'auto') */
  preferredApp?: RideHailingApp;
  /** Optional user home / dropoff coordinates */
  dropoff?: Coordinates | null;
}

export interface RideHomeHint {
  /** Short user-facing button label (e.g. "Get a ride home") */
  label: string;
  actionLabel: string;
  /** Helpful user-facing guidance text */
  hint: string;
  hintText: string;
  /** Recommended launch URL / deep link */
  url: string;
  /** Verified Uber universal deep link */
  uberUrl: string;
  /** Ola booking web link (TODO(verify) per Rule G3) */
  olaUrl: string;
  /** Google Maps directions link with origin set to last stop */
  googleMapsUrl: string;
  /** Safe fallback URL if specific app deep links fail */
  fallbackUrl: string;
  /** Valid pickup latitude, or null if missing/invalid */
  pickupLat: number | null;
  /** Valid pickup longitude, or null if missing/invalid */
  pickupLng: number | null;
  /** Whether valid pickup coordinates were available */
  hasCoordinates: boolean;
  /** Whether fallback values were used due to missing coordinates */
  isFallback: boolean;
  /** String coercion returns primary launch URL */
  toString(): string;
}

export interface ParsedGoogleMapsDirUrl {
  api: string | null;
  origin: Coordinates | null;
  destination: Coordinates | null;
  waypoints: Coordinates[];
  travelmode: GoogleMapsTravelMode | string | null;
  navigate: boolean;
}

// ---------------------------------------------------------------------------
// 2. Coordinate Extraction & Validation Helpers
// ---------------------------------------------------------------------------

/**
 * Validates whether latitude and longitude are finite numbers within geographic boundaries.
 * - Latitude: [-90, 90]
 * - Longitude: [-180, 180]
 */
export function isValidCoordinate(lat: unknown, lng: unknown): boolean {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (Number.isNaN(lat) || Number.isNaN(lng)) return false;
  return lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

/**
 * Safely extracts geographic coordinates from any stop-like object in Peg.
 * Returns null if the coordinates are missing or invalid.
 */
export function extractCoordinates(stop: unknown): Coordinates | null {
  if (!stop || typeof stop !== 'object') return null;

  // Case 1: [lat, lng] array tuple
  if (Array.isArray(stop)) {
    if (stop.length < 2) return null;
    const lat = typeof stop[0] === 'number' ? stop[0] : parseFloat(String(stop[0]));
    const lng = typeof stop[1] === 'number' ? stop[1] : parseFloat(String(stop[1]));
    return isValidCoordinate(lat, lng) ? { lat, lng } : null;
  }

  const record = stop as Record<string, unknown>;

  // Case 2: Object with direct lat & lng properties
  if ('lat' in record && 'lng' in record) {
    const lat = typeof record.lat === 'number' ? record.lat : parseFloat(String(record.lat));
    const lng = typeof record.lng === 'number' ? record.lng : parseFloat(String(record.lng));
    return isValidCoordinate(lat, lng) ? { lat, lng } : null;
  }

  // Case 3: HopStop with nested venue: { venue: { lat, lng } }
  if ('venue' in record && record.venue && typeof record.venue === 'object') {
    return extractCoordinates(record.venue);
  }

  // Case 4: Object with nested coordinates: { coordinates: { lat, lng } }
  if ('coordinates' in record && record.coordinates && typeof record.coordinates === 'object') {
    return extractCoordinates(record.coordinates);
  }

  return null;
}

/**
 * Formats a coordinate pair into Google Maps URL format `lat,lng`.
 */
export function formatCoordParam(coord: Coordinates): string {
  return `${coord.lat},${coord.lng}`;
}

/**
 * Parses a `lat,lng` string into a Coordinates object.
 */
export function parseCoordParam(param: string | null): Coordinates | null {
  if (!param) return null;
  const parts = param.split(',');
  if (parts.length !== 2) return null;
  const lat = parseFloat(parts[0].trim());
  const lng = parseFloat(parts[1].trim());
  return isValidCoordinate(lat, lng) ? { lat, lng } : null;
}

// ---------------------------------------------------------------------------
// 3. Travel Mode Mapping
// ---------------------------------------------------------------------------

/**
 * Maps Peg internal travel modes ('walk', 'cab') or aliases to valid Google Maps travelmode parameters.
 * Defaults to 'walking' for pub crawl navigation when not specified or mapped.
 */
export function mapTravelMode(
  mode?: TravelModeLike | null
): GoogleMapsTravelMode | undefined {
  if (!mode || typeof mode !== 'string') return undefined;

  const normalized = mode.trim().toLowerCase();
  switch (normalized) {
    case 'walk':
    case 'walking':
      return 'walking';
    case 'cab':
    case 'car':
    case 'drive':
    case 'driving':
      return 'driving';
    case 'transit':
    case 'bus':
    case 'train':
      return 'transit';
    case 'bicycling':
    case 'bicycle':
    case 'bike':
      return 'bicycling';
    case 'two-wheeler':
    case 'motorcycle':
      return 'two-wheeler';
    default:
      return undefined;
  }
}

// ---------------------------------------------------------------------------
// 4. Google Maps Directory URL Generator
// ---------------------------------------------------------------------------

/**
 * Builds a universal Google Maps directory navigation URL for a multi-stop crawl itinerary.
 *
 * Adheres to Google Maps Universal URLs Specification:
 * - Base: https://www.google.com/maps/dir/?api=1
 * - Origin: First stop coordinates (lat,lng), properly URL-encoded.
 * - Destination: Final stop coordinates (lat,lng), properly URL-encoded.
 * - Waypoints: Pipe-separated (|) list of intermediate stops, strictly URL-encoded as %7C.
 * - Travelmode: 'walking' or 'driving' matching Peg travel mode.
 *
 * Edge cases handled:
 * - Empty stops array: Returns empty string ('').
 * - 1 stop: Origin omitted (Google Maps uses device current GPS location), destination set to stop.
 * - 2 stops: Origin and destination set, waypoints parameter omitted.
 * - 3+ stops: Origin, pipe-separated waypoints, and destination set.
 * - Waypoints capped at MAX_MAPS_WAYPOINTS_CAP (5 stops total) per Roadmap §10.3.
 * - Missing or invalid coordinates automatically filtered out.
 *
 * @param stops Array of stops, venues, or coordinates.
 * @param travelModeOrOptions Travel mode ('walk' | 'cab') or GoogleMapsDirOptions.
 * @param options Optional directory options.
 * @returns Fully formatted and encoded Google Maps URL.
 */
export function buildGoogleMapsDirUrl(
  stops: HopStopLike[],
  travelModeOrOptions?: TravelModeLike | GoogleMapsDirOptions,
  options?: GoogleMapsDirOptions
): string {
  let resolvedTravelMode: TravelModeLike | undefined;
  let resolvedOptions: GoogleMapsDirOptions = {};

  if (typeof travelModeOrOptions === 'object' && travelModeOrOptions !== null) {
    resolvedOptions = travelModeOrOptions;
    resolvedTravelMode = resolvedOptions.travelMode;
  } else {
    resolvedTravelMode = travelModeOrOptions;
    if (options) {
      resolvedOptions = options;
      if (!resolvedTravelMode && resolvedOptions.travelMode) {
        resolvedTravelMode = resolvedOptions.travelMode;
      }
    }
  }

  // Extract valid coordinates from stops
  const validCoords: Coordinates[] = [];
  if (Array.isArray(stops)) {
    for (const stop of stops) {
      const coord = extractCoordinates(stop);
      if (coord) {
        validCoords.push(coord);
      }
    }
  }

  // Handle explicit origin or destination overrides in options
  if (resolvedOptions.origin) {
    const originCoord = extractCoordinates(resolvedOptions.origin);
    if (originCoord) {
      validCoords.unshift(originCoord);
    }
  }
  if (resolvedOptions.destination) {
    const destCoord = extractCoordinates(resolvedOptions.destination);
    if (destCoord) {
      validCoords.push(destCoord);
    }
  }

  // If no valid coordinates remain, return empty string
  if (validCoords.length === 0) {
    return '';
  }

  // Cap total stops at MAX_MAPS_WAYPOINTS_CAP (5 stops max per Roadmap §10.3)
  const cappedCoords = validCoords.slice(0, MAX_MAPS_WAYPOINTS_CAP);

  // Map travel mode (defaulting to 'walking' if mode is undefined or defaulted)
  const effectiveMode = resolvedTravelMode !== undefined
    ? mapTravelMode(resolvedTravelMode)
    : 'walking';

  const params = new URLSearchParams();
  params.set('api', '1');

  if (cappedCoords.length === 1) {
    // Single stop: destination set, origin omitted (Google Maps defaults to current location)
    params.set('destination', formatCoordParam(cappedCoords[0]));
  } else {
    // 2 or more stops
    const originCoord = cappedCoords[0];
    const destCoord = cappedCoords[cappedCoords.length - 1];

    params.set('origin', formatCoordParam(originCoord));
    params.set('destination', formatCoordParam(destCoord));

    // Intermediate waypoints (if 3 or more stops)
    if (cappedCoords.length > 2) {
      const waypoints = cappedCoords.slice(1, cappedCoords.length - 1);
      const waypointsStr = waypoints.map(formatCoordParam).join('|');
      params.set('waypoints', waypointsStr);
    }
  }

  if (effectiveMode) {
    params.set('travelmode', effectiveMode);
  }

  if (resolvedOptions.navigate) {
    params.set('dir_action', 'navigate');
  }

  return `${GOOGLE_MAPS_DIR_BASE_URL}?${params.toString()}`;
}

// ---------------------------------------------------------------------------
// 5. Ride-Home Handoff Engine
// ---------------------------------------------------------------------------

/**
 * Builds safe ride-home links and user-facing hints for the final stop of a pub crawl.
 *
 * Implements:
 * - Official Uber Universal Link (https://m.uber.com/ul/?action=setPickup...)
 * - Ola booking web fallback (https://book.olacabs.com/?pickup_lat=...)
 * - Google Maps directions fallback with origin set to last stop (https://www.google.com/maps/dir/?api=1&origin=...)
 * - Safe missing-coordinate fallbacks and informative UX copy.
 *
 * @param lastStopLat Latitude of the last stop venue, or Coordinates object / null.
 * @param lastStopLng Longitude of the last stop venue, or null.
 * @param options Optional ride configuration (venue name, address, dropoff, preferred app).
 * @returns Complete RideHomeHint object containing links, hints, and action labels.
 */
export function buildRideHomeHint(
  lastStopLat?: number | Coordinates | null,
  lastStopLng?: number | null,
  options?: RideHomeOptions
): RideHomeHint {
  let lat: number | null = null;
  let lng: number | null = null;

  if (typeof lastStopLat === 'object' && lastStopLat !== null) {
    lat = lastStopLat.lat;
    lng = lastStopLat.lng;
  } else if (typeof lastStopLat === 'number' && typeof lastStopLng === 'number') {
    lat = lastStopLat;
    lng = lastStopLng;
  }

  const hasCoords = isValidCoordinate(lat, lng);
  const venueName = options?.venueName?.trim() || null;
  const address = options?.address?.trim() || null;
  const dropoff = options?.dropoff && isValidCoordinate(options.dropoff.lat, options.dropoff.lng)
    ? options.dropoff
    : null;

  let uberUrl: string;
  let olaUrl: string;
  let googleMapsUrl: string;
  let fallbackUrl: string;
  let hintText: string;

  if (hasCoords && lat !== null && lng !== null) {
    // Uber Universal Link with pickup coordinates
    const uberParams = new URLSearchParams();
    uberParams.set('action', 'setPickup');
    uberParams.set('pickup[latitude]', lat.toString());
    uberParams.set('pickup[longitude]', lng.toString());

    if (venueName) {
      uberParams.set('pickup[nickname]', venueName);
    }
    if (address) {
      uberParams.set('pickup[formatted_address]', address);
    }
    if (dropoff) {
      uberParams.set('dropoff[latitude]', dropoff.lat.toString());
      uberParams.set('dropoff[longitude]', dropoff.lng.toString());
    }
    uberUrl = `${UBER_UNIVERSAL_BASE_URL}?${uberParams.toString()}`;

    // Ola Web booking link
    // TODO(verify): Ola URL schema against latest Ola booking web app
    const olaParams = new URLSearchParams();
    olaParams.set('pickup_lat', lat.toString());
    olaParams.set('pickup_lng', lng.toString());
    if (dropoff) {
      olaParams.set('drop_lat', dropoff.lat.toString());
      olaParams.set('drop_lng', dropoff.lng.toString());
    }
    olaUrl = `${OLA_WEB_BASE_URL}?${olaParams.toString()}`;

    // Google Maps transit/taxi directions from last stop
    const mapsParams = new URLSearchParams();
    mapsParams.set('api', '1');
    mapsParams.set('origin', `${lat},${lng}`);
    if (dropoff) {
      mapsParams.set('destination', `${dropoff.lat},${dropoff.lng}`);
    }
    googleMapsUrl = `${GOOGLE_MAPS_DIR_BASE_URL}?${mapsParams.toString()}`;

    fallbackUrl = UBER_UNIVERSAL_BASE_URL;

    hintText = venueName
      ? `Book a ride from ${venueName} using your ride app (e.g. Uber or Ola) to get home safely.`
      : 'Book a ride from your ride app (e.g. Uber or Ola) to get home safely.';
  } else {
    // Safe fallbacks when coordinates are not available
    const uberParams = new URLSearchParams();
    uberParams.set('action', 'setPickup');
    uberParams.set('pickup', 'my_location');
    uberUrl = `${UBER_UNIVERSAL_BASE_URL}?${uberParams.toString()}`;

    olaUrl = OLA_WEB_BASE_URL;
    googleMapsUrl = `${GOOGLE_MAPS_DIR_BASE_URL}?api=1`;
    fallbackUrl = UBER_UNIVERSAL_BASE_URL;

    hintText = 'Open your ride app (e.g. Uber or Ola) to get home safely.';
  }

  // Select primary url based on preferredApp option (defaults to verified Uber universal link)
  let primaryUrl = uberUrl;
  if (options?.preferredApp === 'ola') {
    primaryUrl = olaUrl;
  } else if (options?.preferredApp === 'google_maps') {
    primaryUrl = googleMapsUrl;
  }

  const actionLabel = 'Get a ride home';

  return {
    label: actionLabel,
    actionLabel,
    hint: hintText,
    hintText,
    url: primaryUrl,
    uberUrl,
    olaUrl,
    googleMapsUrl,
    fallbackUrl,
    pickupLat: hasCoords ? lat : null,
    pickupLng: hasCoords ? lng : null,
    hasCoordinates: hasCoords,
    isFallback: !hasCoords,
    toString() {
      return this.url;
    },
  };
}

/**
 * Shorthand helper to retrieve the primary ride-home URL string.
 */
export function buildRideHomeUrl(
  lastStopLat?: number | Coordinates | null,
  lastStopLng?: number | null,
  options?: RideHomeOptions
): string {
  return buildRideHomeHint(lastStopLat, lastStopLng, options).url;
}

// ---------------------------------------------------------------------------
// 6. Single Venue Search URL Generator
// ---------------------------------------------------------------------------

/**
 * Builds a Google Maps search URL for an individual venue.
 * Useful for "Open in Google Maps" links on venue cards and detail pages.
 *
 * @param lat Venue latitude.
 * @param lng Venue longitude.
 * @param name Optional venue name.
 * @returns Formatted Google Maps search URL, or empty string if coordinates invalid.
 */
export function buildGoogleMapsVenueUrl(
  lat: number,
  lng: number,
  name?: string | null
): string {
  if (!isValidCoordinate(lat, lng)) return '';

  const query = name && name.trim().length > 0
    ? `${name.trim()}, ${lat},${lng}`
    : `${lat},${lng}`;

  const params = new URLSearchParams();
  params.set('api', '1');
  params.set('query', query);

  return `${GOOGLE_MAPS_SEARCH_BASE_URL}?${params.toString()}`;
}

// ---------------------------------------------------------------------------
// 7. URL Round-Trip Parser (for validation and debugging)
// ---------------------------------------------------------------------------

/**
 * Parses a generated Google Maps directory URL back into its structural components.
 * Useful for verification testing and round-trip assertions.
 */
export function parseGoogleMapsDirUrl(urlStr: string): ParsedGoogleMapsDirUrl {
  try {
    const url = new URL(urlStr);
    const search = url.searchParams;

    const api = search.get('api');
    const origin = parseCoordParam(search.get('origin'));
    const destination = parseCoordParam(search.get('destination'));
    const waypointsRaw = search.get('waypoints');
    const travelmode = search.get('travelmode');
    const dirAction = search.get('dir_action');

    const waypoints: Coordinates[] = [];
    if (waypointsRaw) {
      const parts = waypointsRaw.split('|');
      for (const part of parts) {
        const coord = parseCoordParam(part);
        if (coord) waypoints.push(coord);
      }
    }

    return {
      api,
      origin,
      destination,
      waypoints,
      travelmode,
      navigate: dirAction === 'navigate',
    };
  } catch {
    return {
      api: null,
      origin: null,
      destination: null,
      waypoints: [],
      travelmode: null,
      navigate: false,
    };
  }
}
