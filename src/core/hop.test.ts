/**
 * src/core/hop.test.ts
 *
 * Unit tests for Route Permutation Solver & Travel Time Estimator (v0.6.0).
 *
 * Adheres to:
 * - G1: Never Fabricate Data (unverified hours flagged explicitly).
 * - G8: Time is Asia/Kolkata (IST), opening hours stored as minutes from 00:00.
 * - G12: 100% test coverage over travel estimation, permutations, constraint validation,
 *   happy hour soft scoring, and diagnostics.
 */

import { describe, it, expect } from 'vitest';
import {
  CIRCUITY_FACTOR,
  SPEED_KMH,
  DEFAULT_DWELL_MINUTES,
  DEFAULT_HAPPY_HOUR_BONUS_MINUTES,
  MAX_HOP_VENUES,
  MIN_HOP_VENUES,
  estimateTravelTime,
  estimateTravel,
  generatePermutations,
  getVenueDisplayName,
  optimizeHopOrder,
  computeTotalRouteDistanceKm,
  validateStopOperatingHours,
  isStopInHappyHour,
  solveHopRoute,
  formatHopRouteSummary,
  type HopVenueInput,
} from './hop';
import type { Coordinates } from './filter';

// ---------------------------------------------------------------------------
// Mock Fixtures
// ---------------------------------------------------------------------------

// Normal daily hours: 18:00 (1080) to 01:30 next day (1530)
const LATE_NIGHT_HOURS: [number, number][][] = [
  [[1080, 1530]], // Mon
  [[1080, 1530]], // Tue
  [[1080, 1530]], // Wed
  [[1080, 1530]], // Thu
  [[1080, 1530]], // Fri
  [[1080, 1530]], // Sat
  [[1080, 1530]], // Sun
];

// Early closing hours: 17:00 (1020) to 20:00 (1200)
const EARLY_CLOSING_HOURS: [number, number][][] = [
  [[1020, 1200]],
  [[1020, 1200]],
  [[1020, 1200]],
  [[1020, 1200]],
  [[1020, 1200]],
  [[1020, 1200]],
  [[1020, 1200]],
];

// Closed on Monday (dow 0), open Tue-Sun
const CLOSED_ON_MONDAY_HOURS: [number, number][][] = [
  [], // Mon: closed
  [[1080, 1440]], // Tue
  [[1080, 1440]], // Wed
  [[1080, 1440]], // Thu
  [[1080, 1440]], // Fri
  [[1080, 1440]], // Sat
  [[1080, 1440]], // Sun
];

// Bandra mock coordinates
const BANDRA_TAPROOM: HopVenueInput = {
  id: 'doolally-bandra',
  name: 'Doolally Taproom',
  lat: 19.055,
  lng: 72.83,
  hours: LATE_NIGHT_HOURS,
  happy_hours: [
    {
      id: 'hh-1',
      dow_mask: 127, // Everyday
      start_min: 1080, // 18:00
      end_min: 1260, // 21:00
      rule_type: 'percent_off',
      summary: '20% off craft brews',
      verified_at: '2026-11-20T10:00:00Z',
      rule_json: '{"percent":20}',
    },
  ],
};

const BANDRA_DAILY: HopVenueInput = {
  id: 'the-daily-bandra',
  name: 'The Daily All Day',
  lat: 19.06,
  lng: 72.835,
  hours: LATE_NIGHT_HOURS,
};

const BANDRA_WOODSIDE: HopVenueInput = {
  id: 'woodside-bandra',
  name: 'Woodside Inn',
  lat: 19.068,
  lng: 72.838,
  hours: LATE_NIGHT_HOURS,
};

const BANDRA_EARLY: HopVenueInput = {
  id: 'early-bird-bandra',
  name: 'Early Bird Cafe & Bar',
  lat: 19.057,
  lng: 72.832,
  hours: EARLY_CLOSING_HOURS,
};

describe('src/core/hop.ts', () => {
  // -------------------------------------------------------------------------
  // 1. Constants
  // -------------------------------------------------------------------------
  describe('Constants', () => {
    it('defines expected circuity factor and speed constants', () => {
      expect(CIRCUITY_FACTOR).toBe(1.35);
      expect(SPEED_KMH.cab).toBe(18);
      expect(SPEED_KMH.walk).toBe(4.5);
      expect(DEFAULT_DWELL_MINUTES).toBe(60);
      expect(DEFAULT_HAPPY_HOUR_BONUS_MINUTES).toBe(5);
      expect(MIN_HOP_VENUES).toBe(2);
      expect(MAX_HOP_VENUES).toBe(5);
    });
  });

  // -------------------------------------------------------------------------
  // 2. Travel Time & Distance Estimators
  // -------------------------------------------------------------------------
  describe('estimateTravel and estimateTravelTime', () => {
    it('returns 0 for identical coordinates', () => {
      const estimate = estimateTravel(19.05, 72.83, 19.05, 72.83, 'walk');
      expect(estimate.distanceKm).toBe(0);
      expect(estimate.effectiveDistanceKm).toBe(0);
      expect(estimate.durationMinutes).toBe(0);
      expect(estimate.durationMinutesExact).toBe(0);

      const time = estimateTravelTime(19.05, 72.83, 19.05, 72.83, 'cab');
      expect(time).toBe(0);
    });

    it('calculates walking travel time using 4.5 km/h and 1.35 circuity factor', () => {
      // Coordinates approx 1.0 km apart
      // Haversine: ~1.0 km
      // Effective: 1.0 * 1.35 = 1.35 km
      // Walk time: 1.35 / 4.5 * 60 = 18 minutes exactly per km
      const p1 = { lat: 19.05, lng: 72.83 };
      const p2 = { lat: 19.05899, lng: 72.83 }; // ~1.0 km North

      const est = estimateTravel(p1, p2, 'walk');
      expect(est.distanceKm).toBeGreaterThan(0.99);
      expect(est.distanceKm).toBeLessThan(1.01);
      expect(est.effectiveDistanceKm).toBeCloseTo(est.distanceKm * 1.35, 2);
      expect(est.mode).toBe('walk');
      expect(est.durationMinutes).toBe(18);
    });

    it('calculates cab travel time using 18 km/h and 1.35 circuity factor', () => {
      // 1.0 km distance:
      // Effective: 1.35 km
      // Cab time: 1.35 / 18 * 60 = 4.5 minutes
      const p1 = { lat: 19.05, lng: 72.83 };
      const p2 = { lat: 19.059, lng: 72.83 };

      const est = estimateTravel(p1, p2, 'cab');
      expect(est.durationMinutesExact).toBeCloseTo(4.5, 1);
      expect(est.durationMinutes).toBe(5); // Math.round(4.5) => 5

      const exactTime = estimateTravelTime(p1, p2, 'cab', { round: false });
      expect(exactTime).toBeCloseTo(4.5, 1);

      const roundedTime = estimateTravelTime(p1, p2, 'cab');
      expect(roundedTime).toBe(5);
    });

    it('supports both primitive coordinates and Coordinates object overloads', () => {
      const c1: Coordinates = { lat: 19.05, lng: 72.83 };
      const c2: Coordinates = { lat: 19.06, lng: 72.84 };

      const t1 = estimateTravelTime(c1, c2, 'walk');
      const t2 = estimateTravelTime(c1.lat, c1.lng, c2.lat, c2.lng, 'walk');
      expect(t1).toBe(t2);

      const est1 = estimateTravel(c1, c2, 'cab');
      const est2 = estimateTravel(c1.lat, c1.lng, c2.lat, c2.lng, 'cab');
      expect(est1.durationMinutes).toBe(est2.durationMinutes);
      expect(est1.distanceKm).toBe(est2.distanceKm);
    });

    it('defaults travel mode to walk when omitted', () => {
      const c1 = { lat: 19.05, lng: 72.83 };
      const c2 = { lat: 19.06, lng: 72.84 };

      const tDefault = estimateTravelTime(c1, c2);
      const tWalk = estimateTravelTime(c1, c2, 'walk');
      expect(tDefault).toBe(tWalk);

      const estDefault = estimateTravel(c1, c2);
      expect(estDefault.mode).toBe('walk');

      const exactWithObj = estimateTravelTime(c1, c2, { round: false });
      expect(exactWithObj).toBe(estDefault.durationMinutesExact);

      const exactWithModeAndObj = estimateTravelTime(c1, c2, 'cab', { round: false });
      const cabEst = estimateTravel(c1, c2, 'cab');
      expect(exactWithModeAndObj).toBe(cabEst.durationMinutesExact);
    });
  });

  // -------------------------------------------------------------------------
  // 3. Permutation Generator
  // -------------------------------------------------------------------------
  describe('generatePermutations', () => {
    it('returns empty array or single-element array as-is', () => {
      expect(generatePermutations([])).toEqual([[]]);
      expect(generatePermutations(['A'])).toEqual([['A']]);
    });

    it('generates 2 permutations for 2 items', () => {
      const perms = generatePermutations(['A', 'B']);
      expect(perms).toHaveLength(2);
      expect(perms).toEqual([
        ['A', 'B'],
        ['B', 'A'],
      ]);
    });

    it('generates 6 permutations for 3 items', () => {
      const perms = generatePermutations(['A', 'B', 'C']);
      expect(perms).toHaveLength(6);
      expect(perms).toContainEqual(['A', 'B', 'C']);
      expect(perms).toContainEqual(['A', 'C', 'B']);
      expect(perms).toContainEqual(['B', 'A', 'C']);
      expect(perms).toContainEqual(['B', 'C', 'A']);
      expect(perms).toContainEqual(['C', 'A', 'B']);
      expect(perms).toContainEqual(['C', 'B', 'A']);
    });

    it('generates 24 permutations for 4 items', () => {
      const perms = generatePermutations(['A', 'B', 'C', 'D']);
      expect(perms).toHaveLength(24);
    });

    it('generates 120 permutations for 5 items', () => {
      const perms = generatePermutations([1, 2, 3, 4, 5]);
      expect(perms).toHaveLength(120);
    });

    it('throws RangeError if more than 5 items are supplied', () => {
      expect(() => generatePermutations([1, 2, 3, 4, 5, 6])).toThrowError(
        /Permutation solver caps at 5 venues/
      );
    });
  });

  // -------------------------------------------------------------------------
  // 4. Operating Hours & Constraint Validation
  // -------------------------------------------------------------------------
  describe('validateStopOperatingHours', () => {
    it('validates a stop within normal operating hours', () => {
      // Saturday (dow 5), arrival at 19:00 (1140), dwell 60 min (departure 1200)
      // Open 18:00 (1080) to 01:30 (1530)
      const res = validateStopOperatingHours(BANDRA_TAPROOM, 1140, 60, 5, false);
      expect(res.isValid).toBe(true);
      expect(res.closingTimeFormatted).toBe('01:30 AM');
    });

    it('validates a stop extending past midnight within late night shift', () => {
      // Saturday (dow 5), arrival at 23:30 (1410), dwell 60 min (departure 1470 = 00:30 Sun)
      // Open 18:00 (1080) to 01:30 (1530)
      const res = validateStopOperatingHours(BANDRA_TAPROOM, 1410, 60, 5, false);
      expect(res.isValid).toBe(true);
    });

    it('flags a venue closing too early for dwell period', () => {
      // Arrival at 19:30 (1170), dwell 60 min (departure 1230 = 20:30)
      // Venue closes at 20:00 (1200)
      const res = validateStopOperatingHours(BANDRA_EARLY, 1170, 60, 5, false);
      expect(res.isValid).toBe(false);
      expect(res.reason).toBe('closes_too_early');
      expect(res.message).toMatch(/closes at 08:00 PM, before departure at 08:30 PM/);
      expect(res.message).toMatch(/30 min after closing/);
    });

    it('flags a venue when arrival is after it has already closed', () => {
      // Arrival at 21:00 (1260), venue closed at 20:00 (1200)
      const res = validateStopOperatingHours(BANDRA_EARLY, 1260, 60, 5, false);
      expect(res.isValid).toBe(false);
      expect(res.reason).toBe('closes_too_early');
      expect(res.message).toMatch(/closes at 08:00 PM, before you'd arrive at 09:00 PM/);
    });

    it('flags a venue when arrival is before it opens', () => {
      // Arrival at 17:00 (1020), venue opens at 18:00 (1080), dwell 60 min (departure 1080)
      const res = validateStopOperatingHours(BANDRA_TAPROOM, 1020, 60, 5, false);
      expect(res.isValid).toBe(false);
      expect(res.reason).toBe('opens_too_late');
      expect(res.message).toMatch(/opens at 06:00 PM, but arrival is at 05:00 PM/);
    });

    it('flags when venue is closed all day', () => {
      const closedVenue: HopVenueInput = {
        id: 'closed-mon',
        name: 'Monday Closed Bar',
        lat: 19.05,
        lng: 72.83,
        hours: CLOSED_ON_MONDAY_HOURS,
      };
      // Monday is dow 0
      const res = validateStopOperatingHours(closedVenue, 1140, 60, 0, false);
      expect(res.isValid).toBe(false);
      expect(res.reason).toBe('closed_all_day');
      expect(res.message).toMatch(/is closed on Mon/);
    });

    it('flags unverified operating hours per Rule G1', () => {
      const unverifiedVenue: HopVenueInput = {
        id: 'unverified-hours',
        name: 'Mystery Speakeasy',
        lat: 19.05,
        lng: 72.83,
        hours: null,
      };
      const res = validateStopOperatingHours(unverifiedVenue, 1140, 60, 5, false);
      expect(res.isValid).toBe(false);
      expect(res.reason).toBe('unverified_hours');
      expect(res.message).toMatch(/Timings unverified for Mystery Speakeasy/);
    });

    it('flags closed status when government dry day is active', () => {
      const res = validateStopOperatingHours(BANDRA_TAPROOM, 1140, 60, 5, true);
      expect(res.isValid).toBe(false);
      expect(res.reason).toBe('dry_day');
      expect(res.message).toMatch(/Dry day: licensed venues closed/);
    });
  });

  // -------------------------------------------------------------------------
  // 5. Happy Hour Window Overlap Evaluation
  // -------------------------------------------------------------------------
  describe('isStopInHappyHour', () => {
    it('detects active happy hour when stop window overlaps', () => {
      // Arrival at 19:00 (1140), departure 20:00 (1200)
      // Happy hour: 18:00 (1080) to 21:00 (1260)
      const res = isStopInHappyHour(BANDRA_TAPROOM, 1140, 1200, 5, false);
      expect(res.active).toBe(true);
      expect(res.summary).toBe('20% off craft brews');
      expect(res.overlapMinutes).toBe(60);
    });

    it('detects partial overlap with happy hour window', () => {
      // Arrival at 20:30 (1230), departure 21:30 (1290)
      // Happy hour ends at 21:00 (1260) -> 30 min overlap
      const res = isStopInHappyHour(BANDRA_TAPROOM, 1230, 1290, 5, false);
      expect(res.active).toBe(true);
      expect(res.overlapMinutes).toBe(30);
    });

    it('returns inactive when stop window occurs after happy hour ended', () => {
      // Arrival at 22:00 (1320), departure 23:00 (1380)
      const res = isStopInHappyHour(BANDRA_TAPROOM, 1320, 1380, 5, false);
      expect(res.active).toBe(false);
      expect(res.overlapMinutes).toBe(0);
    });

    it('returns inactive during dry days', () => {
      const res = isStopInHappyHour(BANDRA_TAPROOM, 1140, 1200, 5, true);
      expect(res.active).toBe(false);
    });

    it('recognizes boolean hh flag from IndexVenue', () => {
      const indexVenue: HopVenueInput = {
        id: 'index-bar',
        name: 'Quick Bar',
        lat: 19.05,
        lng: 72.83,
        hh: true,
      };
      const res = isStopInHappyHour(indexVenue, 1140, 1200, 5, false);
      expect(res.active).toBe(true);
      expect(res.summary).toBe('Happy hour active');
    });
  });

  // -------------------------------------------------------------------------
  // 6. Route Permutation Solver & Optimizer
  // -------------------------------------------------------------------------
  describe('solveHopRoute', () => {
    it('rejects venue counts under 2 or over 5', () => {
      const zeroRes = solveHopRoute([]);
      expect(zeroRes.isValid).toBe(false);
      expect(zeroRes.error).toMatch(/requires at least 2 venues/);

      const oneRes = solveHopRoute([BANDRA_TAPROOM]);
      expect(oneRes.isValid).toBe(false);
      expect(oneRes.error).toMatch(/requires at least 2 venues/);

      const sixRes = solveHopRoute([
        BANDRA_TAPROOM,
        BANDRA_DAILY,
        BANDRA_WOODSIDE,
        BANDRA_EARLY,
        { ...BANDRA_TAPROOM, id: 'v5' },
        { ...BANDRA_TAPROOM, id: 'v6' },
      ]);
      expect(sixRes.isValid).toBe(false);
      expect(sixRes.error).toMatch(/maximum of 5 venues/);
    });

    it('evaluates all permutations for 3 venues and selects minimum travel time', () => {
      // Venues arranged roughly in a line:
      // Taproom (South) -> Daily (Middle) -> Woodside (North)
      // Visiting Taproom -> Daily -> Woodside should have significantly less travel time
      // than Taproom -> Woodside -> Daily (which zig-zags back)
      const venues = [BANDRA_WOODSIDE, BANDRA_TAPROOM, BANDRA_DAILY];

      const result = solveHopRoute(venues, {
        startTime: { dow: 5, minutes: 1140 }, // Saturday 19:00
        mode: 'walk',
        dwellMinutes: 60,
      });

      expect(result.isValid).toBe(true);
      expect(result.stops).toHaveLength(3);
      expect(result.evaluatedPermutationsCount).toBe(6);

      // Either Taproom -> Daily -> Woodside OR Woodside -> Daily -> Taproom
      const stopNames = result.stops.map((s) => s.venue.name);
      const isSouthToNorth =
        stopNames[0] === 'Doolally Taproom' &&
        stopNames[1] === 'The Daily All Day' &&
        stopNames[2] === 'Woodside Inn';
      const isNorthToSouth =
        stopNames[0] === 'Woodside Inn' &&
        stopNames[1] === 'The Daily All Day' &&
        stopNames[2] === 'Doolally Taproom';

      expect(isSouthToNorth || isNorthToSouth).toBe(true);
      expect(result.totalTravelMinutes).toBeLessThan(45);
    });

    it('incorporates optional startPoint into initial travel leg', () => {
      const startPoint: Coordinates = { lat: 19.054, lng: 72.829 }; // Next to Taproom
      const venues = [BANDRA_WOODSIDE, BANDRA_DAILY, BANDRA_TAPROOM];

      const result = solveHopRoute(venues, {
        startPoint,
        startTime: { dow: 5, minutes: 1140 }, // 19:00
        mode: 'walk',
      });

      expect(result.isValid).toBe(true);
      expect(result.stops[0].travelFromPrevious).toBeDefined();
      expect(result.stops[0].travelFromPrevious?.fromName).toBe('Start Point');
      // Starts at Taproom first because it's closest to startPoint
      expect(result.stops[0].venue.name).toBe('Doolally Taproom');
    });

    it('enforces fixedStartVenueId constraint', () => {
      const venues = [BANDRA_TAPROOM, BANDRA_DAILY, BANDRA_WOODSIDE];
      const result = solveHopRoute(venues, {
        fixedStartVenueId: 'woodside-bandra',
        startTime: { dow: 5, minutes: 1140 },
      });

      expect(result.isValid).toBe(true);
      expect(result.stops[0].venue.id).toBe('woodside-bandra');
    });

    it('enforces fixedEndVenueId constraint', () => {
      const venues = [BANDRA_TAPROOM, BANDRA_DAILY, BANDRA_WOODSIDE];
      const result = solveHopRoute(venues, {
        fixedEndVenueId: 'doolally-bandra',
        startTime: { dow: 5, minutes: 1140 },
      });

      expect(result.isValid).toBe(true);
      expect(result.stops[result.stops.length - 1].venue.id).toBe('doolally-bandra');
    });

    it('returns error if fixedStartVenueId does not match any venue', () => {
      const venues = [BANDRA_TAPROOM, BANDRA_DAILY];
      const result = solveHopRoute(venues, {
        fixedStartVenueId: 'non-existent-id',
      });

      expect(result.isValid).toBe(false);
      expect(result.error).toMatch(/No permutations match/);
    });

    it('enforces operating hours constraint: selects permutation that visits early-closing venue first', () => {
      // Early bird bar closes at 20:00 (1200)
      // Doolally Taproom open until 01:30 (1530)
      // Start time: 18:30 (1110)
      // If Early bird is visited first: Arrive 18:30, depart 19:30. Then travel to Doolally -> VALID!
      // If Doolally is visited first: Arrive 18:30, depart 19:30. Arrive at Early bird ~19:40 -> Early bird closes at 20:00 (dwell requires until 20:40) -> INVALID!
      const venues = [BANDRA_TAPROOM, BANDRA_EARLY];

      const result = solveHopRoute(venues, {
        startTime: { dow: 5, minutes: 1110 }, // 18:30
        mode: 'walk',
        dwellMinutes: 60,
      });

      expect(result.isValid).toBe(true);
      expect(result.stops[0].venue.id).toBe('early-bird-bandra');
      expect(result.stops[1].venue.id).toBe('doolally-bandra');
    });

    it('evaluates exact user sequence when preserveOrder option is enabled', () => {
      const venues = [BANDRA_DAILY, BANDRA_TAPROOM, BANDRA_WOODSIDE];

      const result = solveHopRoute(venues, {
        startTime: { dow: 5, minutes: 1080 }, // 18:00
        mode: 'walk',
        dwellMinutes: 60,
        preserveOrder: true,
      });

      expect(result.isValid).toBe(true);
      expect(result.evaluatedPermutationsCount).toBe(1);
      expect(result.stops[0].venue.id).toBe('the-daily-bandra');
      expect(result.stops[1].venue.id).toBe('doolally-bandra');
      expect(result.stops[2].venue.id).toBe('woodside-bandra');
    });

    it('returns diagnostic explaining which venue closes too early when no permutation fits', () => {
      // Start time 19:30 (1170)
      // Early bird closes at 20:00 (1200)
      // Even if visited first: 19:30 + 60 min dwell = 20:30 departure, which is 30 min after 20:00 closing!
      // Thus NO permutation can accommodate Early bird!
      const venues = [BANDRA_TAPROOM, BANDRA_EARLY];

      const result = solveHopRoute(venues, {
        startTime: { dow: 5, minutes: 1170 }, // 19:30
        mode: 'walk',
        dwellMinutes: 60,
      });

      expect(result.isValid).toBe(false);
      expect(result.error).toMatch(/Early Bird Cafe & Bar closes too early/);
      expect(result.error).toMatch(/08:00 PM/);
      expect(result.diagnostics).toBeDefined();
      expect(result.diagnostics?.length).toBeGreaterThan(0);
      expect(result.diagnostics?.[0].venueId).toBe('early-bird-bandra');
      expect(result.diagnostics?.[0].reason).toBe('closes_too_early');

      // Best effort stops are returned with violation flag set
      expect(result.stops).toHaveLength(2);
      const earlyStop = result.stops.find((s) => s.venue.id === 'early-bird-bandra');
      expect(earlyStop?.isViolatingHours).toBe(true);
      expect(earlyStop?.violationReason).toMatch(/closes at 08:00 PM/);
    });

    it('awards soft bonus when a stop coincides with its happy hour window', () => {
      // Taproom has happy hour between 18:00 and 21:00
      // Daily does not have happy hour details
      // Crawl starts at 18:00
      // Visiting Taproom first hits the happy hour (18:00 - 19:00).
      const venues = [BANDRA_DAILY, BANDRA_TAPROOM];

      const resultWithBonus = solveHopRoute(venues, {
        startTime: { dow: 5, minutes: 1080 }, // 18:00
        mode: 'walk',
        happyHourBonusMinutes: 10,
      });

      expect(resultWithBonus.isValid).toBe(true);
      expect(resultWithBonus.happyHourStopCount).toBeGreaterThanOrEqual(1);
      // Effective score is travel time minus happy hour bonus
      expect(resultWithBonus.score).toBe(
        resultWithBonus.totalTravelMinutes - resultWithBonus.happyHourStopCount * 10
      );
    });

    it('handles 4-stop and 5-stop crawls efficiently', () => {
      const v4 = [BANDRA_TAPROOM, BANDRA_DAILY, BANDRA_WOODSIDE, { ...BANDRA_DAILY, id: 'v4', lat: 19.062, lng: 72.836 }];
      const r4 = solveHopRoute(v4, { startTime: { dow: 5, minutes: 1080 } });
      expect(r4.isValid).toBe(true);
      expect(r4.stops).toHaveLength(4);
      expect(r4.evaluatedPermutationsCount).toBe(24);

      const v5 = [...v4, { ...BANDRA_WOODSIDE, id: 'v5', lat: 19.065, lng: 72.837 }];
      const r5 = solveHopRoute(v5, { startTime: { dow: 5, minutes: 1080 } });
      expect(r5.isValid).toBe(true);
      expect(r5.stops).toHaveLength(5);
      expect(r5.evaluatedPermutationsCount).toBe(120);
    });

    it('flags dry day with diagnostic across all venues', () => {
      const venues = [BANDRA_TAPROOM, BANDRA_DAILY];
      const result = solveHopRoute(venues, {
        startTime: { dow: 5, minutes: 1080 },
        isDryDay: true,
      });

      expect(result.isValid).toBe(false);
      expect(result.error).toMatch(/closed due to a government dry day/);
      expect(result.diagnostics?.[0].reason).toBe('dry_day');
    });

    it('flags unverified venue hours with diagnostic', () => {
      const venues = [
        BANDRA_TAPROOM,
        { id: 'mystery-bar', name: 'Secret Bar', lat: 19.05, lng: 72.83, hours: null },
      ];
      const result = solveHopRoute(venues, {
        startTime: { dow: 5, minutes: 1080 },
      });

      expect(result.isValid).toBe(false);
      expect(result.error).toMatch(/operating hours for Secret Bar are unverified/);
      expect(result.diagnostics?.[0].reason).toBe('unverified_hours');
    });

    it('works with completely default options', () => {
      const venues = [BANDRA_TAPROOM, BANDRA_DAILY];
      const result = solveHopRoute(venues);
      expect(result.evaluatedPermutationsCount).toBe(2);
      expect(result.stops).toHaveLength(2);
    });

    it('supports compact h property and camelCase happyHours property', () => {
      const venueWithCompact: HopVenueInput = {
        id: 'compact-bar',
        name: 'Compact Bar',
        lat: 19.052,
        lng: 72.831,
        h: LATE_NIGHT_HOURS,
        happyHours: [
          {
            dowMask: 127,
            start: 1080,
            end: 1260,
            summary: '2-for-1 beers',
            rule: { type: 'bogo' },
          },
        ],
      };
      const result = solveHopRoute([BANDRA_TAPROOM, venueWithCompact], {
        startTime: { dow: 5, minutes: 1140 },
      });
      expect(result.isValid).toBe(true);
      expect(result.stops).toHaveLength(2);
    });

    it('produces closed_all_day diagnostic when all routes fail due to a venue being closed', () => {
      const closedVenue: HopVenueInput = {
        id: 'closed-bar',
        name: 'Monday Closed Spot',
        lat: 19.05,
        lng: 72.83,
        hours: CLOSED_ON_MONDAY_HOURS,
      };
      const result = solveHopRoute([BANDRA_TAPROOM, closedVenue], {
        startTime: { dow: 0, minutes: 1140 }, // Monday
      });
      expect(result.isValid).toBe(false);
      expect(result.error).toMatch(/No valid route found: Monday Closed Spot is closed on Mon/);
    });
  });

  // -------------------------------------------------------------------------
  // 7. formatHopRouteSummary
  // -------------------------------------------------------------------------
  describe('formatHopRouteSummary', () => {
    it('formats a successful route itinerary into readable text', () => {
      const venues = [BANDRA_TAPROOM, BANDRA_DAILY];
      const route = solveHopRoute(venues, {
        startTime: { dow: 5, minutes: 1140 }, // 19:00
        mode: 'walk',
      });

      const summary = formatHopRouteSummary(route);
      expect(summary).toMatch(/Hop Route \(2 stops · ~\d+ min travel · Walk\):/);
      expect(summary).toMatch(/Doolally Taproom — Arrive/);
      expect(summary).toMatch(/The Daily All Day — Arrive/);
      expect(summary).toMatch(/↓ Walk ~\d+ min/);
    });

    it('formats an invalid route with warning indicator', () => {
      const venues = [BANDRA_TAPROOM, BANDRA_EARLY];
      const route = solveHopRoute(venues, {
        startTime: { dow: 5, minutes: 1170 }, // 19:30 (too late for Early bird)
      });

      const summary = formatHopRouteSummary(route);
      expect(summary).toMatch(/⚠️ WARNING: No valid route found/);
      expect(summary).toMatch(/❌ \[Hours issue:/);
    });

    it('formats a route with cab mode and distances >= 1 km', () => {
      const farVenue: HopVenueInput = {
        id: 'far-bar',
        name: 'Far Bar',
        lat: 19.10, // ~5 km away
        lng: 72.85,
        hours: LATE_NIGHT_HOURS,
      };
      const route = solveHopRoute([BANDRA_TAPROOM, farVenue], {
        startTime: { dow: 5, minutes: 1140 },
        mode: 'cab',
      });
      const summary = formatHopRouteSummary(route);
      expect(summary).toMatch(/Cab\):/);
      expect(summary).toMatch(/↓ Cab ~\d+ min \(\d+\.\d+ km\)/);
    });

    it('formats an empty route gracefully', () => {
      const emptyRoute = solveHopRoute([]);
      const summary = formatHopRouteSummary(emptyRoute);
      expect(summary).toMatch(/Hop route requires at least 2 venues/);
    });
  });

  // -------------------------------------------------------------------------
  // 8. Helper: getVenueDisplayName
  // -------------------------------------------------------------------------
  describe('getVenueDisplayName', () => {
    it('returns name, n, or id', () => {
      expect(getVenueDisplayName({ id: 'v1', name: 'Named Venue', lat: 0, lng: 0 })).toBe(
        'Named Venue'
      );
      expect(getVenueDisplayName({ id: 'v2', n: 'Short Name', lat: 0, lng: 0 })).toBe(
        'Short Name'
      );
      expect(getVenueDisplayName({ id: 'v3', lat: 0, lng: 0 })).toBe('v3');
    });
  });

  // -------------------------------------------------------------------------
  // 9. Exact TSP Optimal Stop Ordering (optimizeHopOrder)
  // -------------------------------------------------------------------------
  describe('optimizeHopOrder', () => {
    const colaba = { id: 'colaba', name: 'Colaba', lat: 18.918, lng: 72.828 };
    const lowerParel = { id: 'lower-parel', name: 'Lower Parel', lat: 18.995, lng: 72.83 };
    const bandra = { id: 'bandra', name: 'Bandra', lat: 19.055, lng: 72.836 };
    const andheri = { id: 'andheri', name: 'Andheri', lat: 19.121, lng: 72.846 };

    it('returns unchanged order when 0, 1, or 2 stops are provided', () => {
      expect(optimizeHopOrder([])).toEqual([]);
      expect(optimizeHopOrder([colaba])).toEqual([colaba]);
      expect(optimizeHopOrder([bandra, colaba])).toEqual([bandra, colaba]);
    });

    it('reorders zig-zagging Mumbai stops (Colaba -> Bandra -> Lower Parel) to (Colaba -> Lower Parel -> Bandra)', () => {
      const zigZag = [colaba, bandra, lowerParel];
      const optimized = optimizeHopOrder(zigZag, { lockFirst: true });

      expect(optimized.map((s) => s.id)).toEqual(['colaba', 'lower-parel', 'bandra']);
      expect(computeTotalRouteDistanceKm(optimized)).toBeLessThan(
        computeTotalRouteDistanceKm(zigZag)
      );
    });

    it('solves 4-stop optimal path fixing start when lockFirst is true', () => {
      const zigZag = [colaba, andheri, lowerParel, bandra];
      const optimized = optimizeHopOrder(zigZag, { lockFirst: true });
      expect(optimized.map((s) => s.id)).toEqual(['colaba', 'lower-parel', 'bandra', 'andheri']);
    });
  });
});
