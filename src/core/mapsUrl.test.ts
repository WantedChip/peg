/**
 * src/core/mapsUrl.test.ts
 *
 * Unit Tests for Google Maps Directory URL Generator & Ride-Home Handoff Engine.
 *
 * Verifies:
 * - Google Maps Universal URLs Specification compliance:
 *   - Base URL: https://www.google.com/maps/dir/?api=1
 *   - Single stop, 2 stops, multi-stop waypoints (3 to 5 stops).
 *   - Capping at 5 stops per Roadmap §10.3.
 *   - Strict URL-encoding of coordinates (lat,lng as lat%2Clng) and pipe-separated waypoints (| as %7C).
 *   - Travelmode parameter mapping ('walking', 'driving', 'transit', etc.).
 *   - Edge cases: empty stops, NaN/invalid coordinates, partial invalid stops, stop type flexibility.
 * - Ride-Home Handoff Engine:
 *   - Verified Uber Universal Link structure.
 *   - Ola web booking fallback (TODO(verify) marked per Rule G3).
 *   - Google Maps transit/cab fallback.
 *   - Missing/invalid coordinate handling.
 *   - Custom venue name, address, dropoff coordinates, and preferred app selection.
 *   - String coercion and buildRideHomeUrl helper.
 * - Venue search URL generation and URL round-trip parser.
 * - Integration with real hop crawl routes from solveHopRoute.
 */

import { describe, it, expect } from 'vitest';
import {
  buildGoogleMapsDirUrl,
  buildRideHomeHint,
  buildRideHomeUrl,
  buildGoogleMapsVenueUrl,
  mapTravelMode,
  isValidCoordinate,
  extractCoordinates,
  parseGoogleMapsDirUrl,
  GOOGLE_MAPS_DIR_BASE_URL,
  UBER_UNIVERSAL_BASE_URL,
  OLA_WEB_BASE_URL,
  MAX_MAPS_WAYPOINTS_CAP,
} from './mapsUrl';
import { solveHopRoute, type HopVenueInput } from './hop';
import type { Coordinates } from './filter';

// Sample coordinates across Bandra (West), Mumbai
const BANDRA_STOP_1: Coordinates = { lat: 19.0596, lng: 72.8295 }; // Doolally Taproom
const BANDRA_STOP_2: Coordinates = { lat: 19.0601, lng: 72.8312 }; // Toto's Garage
const BANDRA_STOP_3: Coordinates = { lat: 19.0615, lng: 72.833 }; // Effingut
const BANDRA_STOP_4: Coordinates = { lat: 19.0628, lng: 72.8345 }; // The Daily
const BANDRA_STOP_5: Coordinates = { lat: 19.064, lng: 72.836 }; // Bonobo
const BANDRA_STOP_6: Coordinates = { lat: 19.0655, lng: 72.8375 }; // Extra venue beyond cap

describe('Google Maps Directory URL Generator (buildGoogleMapsDirUrl)', () => {
  describe('1. Official Google Maps Specification Compliance & URL Structure', () => {
    it('generates accurate 2-stop route URL with origin, destination, and travelmode', () => {
      const url = buildGoogleMapsDirUrl([BANDRA_STOP_1, BANDRA_STOP_2], 'walk');

      expect(url.startsWith(`${GOOGLE_MAPS_DIR_BASE_URL}?`)).toBe(true);
      expect(url).toContain('api=1');
      expect(url).toContain('origin=19.0596%2C72.8295');
      expect(url).toContain('destination=19.0601%2C72.8312');
      expect(url).toContain('travelmode=walking');
      // When there are only 2 stops, waypoints parameter MUST be omitted
      expect(url).not.toContain('waypoints');
    });

    it('generates multi-stop route with pipe-separated URL-encoded waypoints (3 stops)', () => {
      const stops = [BANDRA_STOP_1, BANDRA_STOP_2, BANDRA_STOP_3];
      const url = buildGoogleMapsDirUrl(stops, 'walk');

      expect(url).toContain('api=1');
      expect(url).toContain('origin=19.0596%2C72.8295');
      expect(url).toContain('destination=19.0615%2C72.833');
      // Single intermediate waypoint
      expect(url).toContain('waypoints=19.0601%2C72.8312');
      expect(url).toContain('travelmode=walking');
    });

    it('generates 4-stop route with multiple waypoints separated by %7C (pipe)', () => {
      const stops = [BANDRA_STOP_1, BANDRA_STOP_2, BANDRA_STOP_3, BANDRA_STOP_4];
      const url = buildGoogleMapsDirUrl(stops, 'cab');

      expect(url).toContain('origin=19.0596%2C72.8295');
      expect(url).toContain('destination=19.0628%2C72.8345');
      // 2 intermediate waypoints pipe-separated: stop2|stop3 -> encoded as %7C
      expect(url).toContain('waypoints=19.0601%2C72.8312%7C19.0615%2C72.833');
      expect(url).toContain('travelmode=driving');
    });

    it('generates 5-stop route (maximum supported crawl stops in Peg)', () => {
      const stops = [
        BANDRA_STOP_1,
        BANDRA_STOP_2,
        BANDRA_STOP_3,
        BANDRA_STOP_4,
        BANDRA_STOP_5,
      ];
      const url = buildGoogleMapsDirUrl(stops, 'walking');

      const parsed = parseGoogleMapsDirUrl(url);
      expect(parsed.api).toBe('1');
      expect(parsed.origin).toEqual(BANDRA_STOP_1);
      expect(parsed.destination).toEqual(BANDRA_STOP_5);
      expect(parsed.waypoints).toHaveLength(3);
      expect(parsed.waypoints).toEqual([BANDRA_STOP_2, BANDRA_STOP_3, BANDRA_STOP_4]);
      expect(parsed.travelmode).toBe('walking');
    });

    it('enforces maximum 5-stop cap per Roadmap §10.3 when more stops are provided', () => {
      expect(MAX_MAPS_WAYPOINTS_CAP).toBe(5);

      const stops = [
        BANDRA_STOP_1,
        BANDRA_STOP_2,
        BANDRA_STOP_3,
        BANDRA_STOP_4,
        BANDRA_STOP_5,
        BANDRA_STOP_6,
      ];
      const url = buildGoogleMapsDirUrl(stops, 'walk');
      const parsed = parseGoogleMapsDirUrl(url);

      // Capped at 5 stops: origin + 3 waypoints + destination = 5 stops
      expect(parsed.origin).toEqual(BANDRA_STOP_1);
      expect(parsed.destination).toEqual(BANDRA_STOP_5);
      expect(parsed.waypoints).toHaveLength(3);
      expect(parsed.waypoints).toEqual([BANDRA_STOP_2, BANDRA_STOP_3, BANDRA_STOP_4]);
      // Stop 6 is excluded by the cap
      expect(url).not.toContain('19.0655');
    });
  });

  describe('2. Strict URL-Encoding Verification', () => {
    it('strictly encodes commas in coordinates as %2C', () => {
      const url = buildGoogleMapsDirUrl([BANDRA_STOP_1, BANDRA_STOP_2], 'walk');
      const search = new URL(url).search;

      // In query string, commas must be URL-encoded as %2C
      expect(search).toContain('origin=19.0596%2C72.8295');
      expect(search).toContain('destination=19.0601%2C72.8312');
      // No raw unencoded commas in query string
      expect(search).not.toContain('19.0596,72.8295');
    });

    it('strictly encodes pipes in multiple waypoints as %7C', () => {
      const stops = [BANDRA_STOP_1, BANDRA_STOP_2, BANDRA_STOP_3, BANDRA_STOP_4];
      const url = buildGoogleMapsDirUrl(stops, 'walk');
      const search = new URL(url).search;

      expect(search).toContain('%7C');
      expect(search).not.toContain('|');
      expect(search).toContain('waypoints=19.0601%2C72.8312%7C19.0615%2C72.833');
    });

    it('properly round-trips via standard URLSearchParams and decodeURIComponent', () => {
      const stops = [BANDRA_STOP_1, BANDRA_STOP_2, BANDRA_STOP_3];
      const url = buildGoogleMapsDirUrl(stops, 'cab');
      const parsed = new URL(url);

      expect(parsed.searchParams.get('api')).toBe('1');
      expect(parsed.searchParams.get('origin')).toBe('19.0596,72.8295');
      expect(parsed.searchParams.get('destination')).toBe('19.0615,72.833');
      expect(parsed.searchParams.get('waypoints')).toBe('19.0601,72.8312');
      expect(parsed.searchParams.get('travelmode')).toBe('driving');
    });
  });

  describe('3. Edge Cases: Single Stop & Empty Stops', () => {
    it('handles single stop by setting destination and omitting origin per Google Maps Universal URLs spec', () => {
      // Official Google Maps spec: omitting origin causes Google Maps to use device current GPS location
      const url = buildGoogleMapsDirUrl([BANDRA_STOP_1], 'walk');

      expect(url).toContain('api=1');
      expect(url).toContain('destination=19.0596%2C72.8295');
      expect(url).toContain('travelmode=walking');
      expect(url).not.toContain('origin=');
      expect(url).not.toContain('waypoints=');
    });

    it('supports single stop with explicit origin option provided', () => {
      const userGps: Coordinates = { lat: 19.055, lng: 72.825 };
      const url = buildGoogleMapsDirUrl([BANDRA_STOP_1], 'walk', { origin: userGps });

      expect(url).toContain('origin=19.055%2C72.825');
      expect(url).toContain('destination=19.0596%2C72.8295');
      expect(url).not.toContain('waypoints');
    });

    it('returns empty string when stops array is empty', () => {
      expect(buildGoogleMapsDirUrl([])).toBe('');
    });

    it('returns empty string when all stops have invalid or NaN coordinates', () => {
      const invalidStops = [
        { lat: NaN, lng: 72.8295 },
        { lat: 19.0596, lng: NaN },
        { lat: 999, lng: 72.8295 }, // out of bounds (> 90)
        { lat: 19.0596, lng: -999 }, // out of bounds (< -180)
      ];

      expect(buildGoogleMapsDirUrl(invalidStops)).toBe('');
    });

    it('filters out invalid stops and routes remaining valid stops correctly', () => {
      const mixedStops = [
        BANDRA_STOP_1,
        { lat: NaN, lng: 72.8312 }, // Invalid: should be skipped
        BANDRA_STOP_2,
        { lat: null, lng: null } as unknown as Coordinates, // Invalid: should be skipped
        BANDRA_STOP_3,
      ];

      const url = buildGoogleMapsDirUrl(mixedStops, 'walk');
      const parsed = parseGoogleMapsDirUrl(url);

      expect(parsed.origin).toEqual(BANDRA_STOP_1);
      expect(parsed.destination).toEqual(BANDRA_STOP_3);
      expect(parsed.waypoints).toEqual([BANDRA_STOP_2]);
    });
  });

  describe('4. Input Stop Format Flexibility', () => {
    it('accepts raw Coordinates objects', () => {
      const stops: Coordinates[] = [BANDRA_STOP_1, BANDRA_STOP_2];
      const url = buildGoogleMapsDirUrl(stops);
      expect(url).toContain('origin=19.0596%2C72.8295');
    });

    it('accepts HopStop objects with nested venue', () => {
      const hopStops = [
        { venue: { lat: 19.0596, lng: 72.8295, name: 'Doolally' }, order: 1 },
        { venue: { lat: 19.0601, lng: 72.8312, name: 'Toto' }, order: 2 },
      ];
      const url = buildGoogleMapsDirUrl(hopStops as unknown as Coordinates[], 'walk');
      expect(url).toContain('origin=19.0596%2C72.8295');
      expect(url).toContain('destination=19.0601%2C72.8312');
    });

    it('accepts [lat, lng] array tuples', () => {
      const tupleStops: [number, number][] = [
        [19.0596, 72.8295],
        [19.0601, 72.8312],
      ];
      const url = buildGoogleMapsDirUrl(tupleStops as unknown as Coordinates[]);
      expect(url).toContain('origin=19.0596%2C72.8295');
      expect(url).toContain('destination=19.0601%2C72.8312');
    });

    it('accepts string numbers and coerces safely', () => {
      const stringStops = [
        { lat: '19.0596', lng: '72.8295' },
        { lat: '19.0601', lng: '72.8312' },
      ];
      const url = buildGoogleMapsDirUrl(stringStops as unknown as Coordinates[]);
      expect(url).toContain('origin=19.0596%2C72.8295');
      expect(url).toContain('destination=19.0601%2C72.8312');
    });

    it('extractCoordinates extracts and validates coordinates from heterogeneous structures', () => {
      expect(extractCoordinates(BANDRA_STOP_1)).toEqual(BANDRA_STOP_1);
      expect(extractCoordinates({ venue: BANDRA_STOP_2 })).toEqual(BANDRA_STOP_2);
      expect(extractCoordinates({ coordinates: BANDRA_STOP_3 })).toEqual(BANDRA_STOP_3);
      expect(extractCoordinates([19.0628, 72.8345])).toEqual(BANDRA_STOP_4);
      expect(extractCoordinates(null)).toBeNull();
      expect(extractCoordinates(undefined)).toBeNull();
      expect(extractCoordinates({})).toBeNull();
      expect(extractCoordinates({ lat: NaN, lng: 72 })).toBeNull();
      expect(extractCoordinates([19])).toBeNull();
    });

    it('isValidCoordinate validates latitude and longitude boundary limits', () => {
      expect(isValidCoordinate(19.0596, 72.8295)).toBe(true);
      expect(isValidCoordinate(0, 0)).toBe(true);
      expect(isValidCoordinate(-90, -180)).toBe(true);
      expect(isValidCoordinate(90, 180)).toBe(true);
      expect(isValidCoordinate(90.1, 0)).toBe(false);
      expect(isValidCoordinate(-90.1, 0)).toBe(false);
      expect(isValidCoordinate(0, 180.1)).toBe(false);
      expect(isValidCoordinate(0, -180.1)).toBe(false);
      expect(isValidCoordinate(NaN, 72)).toBe(false);
      expect(isValidCoordinate(19, Infinity)).toBe(false);
      expect(isValidCoordinate('19' as unknown as number, 72)).toBe(false);
    });
  });

  describe('5. Travel Mode Normalization & Options', () => {
    it('maps Peg "walk" to Google Maps "walking"', () => {
      const url = buildGoogleMapsDirUrl([BANDRA_STOP_1, BANDRA_STOP_2], 'walk');
      expect(url).toContain('travelmode=walking');
    });

    it('maps Peg "cab" to Google Maps "driving"', () => {
      const url = buildGoogleMapsDirUrl([BANDRA_STOP_1, BANDRA_STOP_2], 'cab');
      expect(url).toContain('travelmode=driving');
    });

    it('supports pass-through of standard Google Maps modes (driving, walking, transit, bicycling, two-wheeler)', () => {
      expect(mapTravelMode('driving')).toBe('driving');
      expect(mapTravelMode('walking')).toBe('walking');
      expect(mapTravelMode('transit')).toBe('transit');
      expect(mapTravelMode('bicycling')).toBe('bicycling');
      expect(mapTravelMode('two-wheeler')).toBe('two-wheeler');
    });

    it('handles case-insensitivity and whitespace in travelmode', () => {
      expect(mapTravelMode('  WALK  ')).toBe('walking');
      expect(mapTravelMode('CaB')).toBe('driving');
      expect(mapTravelMode('DRIVING')).toBe('driving');
    });

    it('defaults to "walking" when travelmode is omitted', () => {
      const url = buildGoogleMapsDirUrl([BANDRA_STOP_1, BANDRA_STOP_2]);
      expect(url).toContain('travelmode=walking');
    });

    it('supports passing options as 2nd argument or 3rd argument', () => {
      const url = buildGoogleMapsDirUrl([BANDRA_STOP_1, BANDRA_STOP_2], {
        travelMode: 'cab',
        navigate: true,
      });

      expect(url).toContain('travelmode=driving');
      expect(url).toContain('dir_action=navigate');
    });
  });
});

describe('Ride-Home Handoff Engine (buildRideHomeHint & buildRideHomeUrl)', () => {
  describe('1. Valid Coordinates Behavior', () => {
    it('generates complete RideHomeHint with Uber universal link, Ola link, and Google Maps fallback', () => {
      const hint = buildRideHomeHint(19.0615, 72.8330);

      expect(hint.hasCoordinates).toBe(true);
      expect(hint.isFallback).toBe(false);
      expect(hint.pickupLat).toBe(19.0615);
      expect(hint.pickupLng).toBe(72.8330);

      // Action and guidance copy
      expect(hint.actionLabel).toBe('Get a ride home');
      expect(hint.label).toBe('Get a ride home');
      expect(hint.hintText).toContain('Uber or Ola');
      expect(hint.hint).toContain('get home safely');

      // Uber Universal Link format
      expect(hint.uberUrl.startsWith(`${UBER_UNIVERSAL_BASE_URL}?`)).toBe(true);
      expect(hint.uberUrl).toContain('action=setPickup');
      expect(hint.uberUrl).toContain('pickup%5Blatitude%5D=19.0615');
      expect(hint.uberUrl).toContain('pickup%5Blongitude%5D=72.833');

      // Ola web booking link format
      expect(hint.olaUrl.startsWith(`${OLA_WEB_BASE_URL}?`)).toBe(true);
      expect(hint.olaUrl).toContain('pickup_lat=19.0615');
      expect(hint.olaUrl).toContain('pickup_lng=72.833');

      // Google Maps directions fallback
      expect(hint.googleMapsUrl.startsWith(`${GOOGLE_MAPS_DIR_BASE_URL}?`)).toBe(true);
      expect(hint.googleMapsUrl).toContain('origin=19.0615%2C72.833');

      // Default primary URL is the verified Uber universal link
      expect(hint.url).toBe(hint.uberUrl);
    });

    it('accepts coordinates as a Coordinates object', () => {
      const hint = buildRideHomeHint(BANDRA_STOP_3);
      expect(hint.hasCoordinates).toBe(true);
      expect(hint.pickupLat).toBe(BANDRA_STOP_3.lat);
      expect(hint.pickupLng).toBe(BANDRA_STOP_3.lng);
    });

    it('incorporates venueName and address into Uber link and hint copy', () => {
      const hint = buildRideHomeHint(19.0615, 72.8330, {
        venueName: 'Effingut Bandra',
        address: 'Linking Road, Bandra West',
      });

      expect(hint.hintText).toContain('Effingut Bandra');
      expect(hint.uberUrl).toContain('pickup%5Bnickname%5D=Effingut+Bandra');
      expect(hint.uberUrl).toContain('pickup%5Bformatted_address%5D=Linking+Road%2C+Bandra+West');
    });

    it('incorporates optional dropoff destination into Uber, Ola, and Google Maps links', () => {
      const homeCoords: Coordinates = { lat: 19.080, lng: 72.850 };
      const hint = buildRideHomeHint(19.0615, 72.8330, {
        dropoff: homeCoords,
      });

      expect(hint.uberUrl).toContain('dropoff%5Blatitude%5D=19.08');
      expect(hint.uberUrl).toContain('dropoff%5Blongitude%5D=72.85');
      expect(hint.olaUrl).toContain('drop_lat=19.08');
      expect(hint.olaUrl).toContain('drop_lng=72.85');
      expect(hint.googleMapsUrl).toContain('destination=19.08%2C72.85');
    });

    it('supports preferredApp option to switch the primary URL', () => {
      const hintOla = buildRideHomeHint(19.0615, 72.8330, { preferredApp: 'ola' });
      expect(hintOla.url).toBe(hintOla.olaUrl);

      const hintMaps = buildRideHomeHint(19.0615, 72.8330, { preferredApp: 'google_maps' });
      expect(hintMaps.url).toBe(hintMaps.googleMapsUrl);

      const hintUber = buildRideHomeHint(19.0615, 72.8330, { preferredApp: 'uber' });
      expect(hintUber.url).toBe(hintUber.uberUrl);
    });
  });

  describe('2. Missing or Invalid Coordinates Fallback', () => {
    it('handles null coordinates gracefully with generic safe fallbacks', () => {
      const hint = buildRideHomeHint(null, null);

      expect(hint.hasCoordinates).toBe(false);
      expect(hint.isFallback).toBe(true);
      expect(hint.pickupLat).toBeNull();
      expect(hint.pickupLng).toBeNull();

      expect(hint.actionLabel).toBe('Get a ride home');
      expect(hint.hintText).toBe('Open your ride app (e.g. Uber or Ola) to get home safely.');

      expect(hint.uberUrl).toBe(`${UBER_UNIVERSAL_BASE_URL}?action=setPickup&pickup=my_location`);
      expect(hint.olaUrl).toBe(OLA_WEB_BASE_URL);
      expect(hint.googleMapsUrl).toBe(`${GOOGLE_MAPS_DIR_BASE_URL}?api=1`);
      expect(hint.url).toBe(hint.uberUrl);
    });

    it('handles undefined or NaN coordinates gracefully', () => {
      const hint1 = buildRideHomeHint(undefined, undefined);
      expect(hint1.hasCoordinates).toBe(false);
      expect(hint1.isFallback).toBe(true);

      const hint2 = buildRideHomeHint(NaN, 72.8330);
      expect(hint2.hasCoordinates).toBe(false);
      expect(hint2.isFallback).toBe(true);
    });

    it('handles out-of-range coordinates gracefully', () => {
      const hint = buildRideHomeHint(999, 72.8330);
      expect(hint.hasCoordinates).toBe(false);
      expect(hint.isFallback).toBe(true);
    });
  });

  describe('3. String Coercion & buildRideHomeUrl Helper', () => {
    it('implements toString returning the primary launch URL', () => {
      const hint = buildRideHomeHint(19.0615, 72.8330);
      expect(hint.toString()).toBe(hint.url);
      expect(`${hint}`).toBe(hint.url);
      expect(String(hint)).toBe(hint.url);
    });

    it('buildRideHomeUrl returns identical string as buildRideHomeHint.url', () => {
      const url = buildRideHomeUrl(19.0615, 72.8330, { venueName: 'Effingut' });
      const hint = buildRideHomeHint(19.0615, 72.8330, { venueName: 'Effingut' });
      expect(url).toBe(hint.url);
    });
  });
});

describe('Single Venue Google Maps URL (buildGoogleMapsVenueUrl)', () => {
  it('builds search query URL with venue name and coordinates', () => {
    const url = buildGoogleMapsVenueUrl(19.0596, 72.8295, 'Doolally Taproom');

    expect(url.startsWith('https://www.google.com/maps/search/?')).toBe(true);
    expect(url).toContain('api=1');
    expect(url).toContain('query=Doolally+Taproom%2C+19.0596%2C72.8295');
  });

  it('builds search query URL with coordinates only if name is omitted', () => {
    const url = buildGoogleMapsVenueUrl(19.0596, 72.8295);
    expect(url).toContain('query=19.0596%2C72.8295');
  });

  it('returns empty string if coordinates are invalid', () => {
    expect(buildGoogleMapsVenueUrl(NaN, 72.8295)).toBe('');
    expect(buildGoogleMapsVenueUrl(19.0596, 999)).toBe('');
  });
});

describe('Integration with Crawl Route Solver (solveHopRoute)', () => {
  const allWeekHours: [number, number][][] = Array(7).fill([[720, 1530]]); // 12:00 PM to 01:30 AM every day

  const mockVenues: HopVenueInput[] = [
    {
      id: 'v1',
      name: 'Doolally Taproom',
      lat: 19.0596,
      lng: 72.8295,
      h: allWeekHours,
    },
    {
      id: 'v2',
      name: "Toto's Garage",
      lat: 19.0601,
      lng: 72.8312,
      h: allWeekHours,
    },
    {
      id: 'v3',
      name: 'Effingut',
      lat: 19.0615,
      lng: 72.833,
      h: allWeekHours,
    },
  ];

  it('directly converts solved HopRouteResult stops into a valid Google Maps directory URL', () => {
    const route = solveHopRoute(mockVenues, {
      startTime: { dow: 0, minutes: 1140 }, // 19:00 (7 PM Monday)
      mode: 'walk',
    });

    expect(route.isValid).toBe(true);
    expect(route.stops).toHaveLength(3);

    // Pass route.stops directly into buildGoogleMapsDirUrl
    const mapsUrl = buildGoogleMapsDirUrl(route.stops, route.mode);
    expect(mapsUrl).toContain('api=1');
    expect(mapsUrl).toContain('travelmode=walking');

    const parsed = parseGoogleMapsDirUrl(mapsUrl);
    expect(parsed.origin).toEqual({ lat: route.stops[0].venue.lat, lng: route.stops[0].venue.lng });
    expect(parsed.destination).toEqual({
      lat: route.stops[2].venue.lat,
      lng: route.stops[2].venue.lng,
    });
    expect(parsed.waypoints).toHaveLength(1);
    expect(parsed.waypoints[0]).toEqual({
      lat: route.stops[1].venue.lat,
      lng: route.stops[1].venue.lng,
    });
  });

  it('generates a ride-home hint from the final stop of a solved hop crawl', () => {
    const route = solveHopRoute(mockVenues, {
      startTime: { dow: 0, minutes: 1140 },
      mode: 'walk',
    });

    const finalStop = route.stops[route.stops.length - 1];
    const rideHint = buildRideHomeHint(finalStop.venue.lat, finalStop.venue.lng, {
      venueName: finalStop.venue.name,
    });

    expect(rideHint.hasCoordinates).toBe(true);
    expect(rideHint.pickupLat).toBe(finalStop.venue.lat);
    expect(rideHint.pickupLng).toBe(finalStop.venue.lng);
    expect(rideHint.hintText).toContain(finalStop.venue.name!);
    expect(rideHint.uberUrl).toContain(`pickup%5Bnickname%5D=${encodeURIComponent(finalStop.venue.name!)}`);
    expect(rideHint.actionLabel).toBe('Get a ride home');
  });
});
