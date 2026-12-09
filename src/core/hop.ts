/**
 * src/core/hop.ts
 *
 * Route Permutation Solver & Travel Time Estimator for Peg.
 *
 * Implements:
 * - v0.6.0: Travel time estimation between venue coordinates via Haversine distance,
 *   circuity factor (1.35), and mode-specific speed constants (cab = 18 km/h, walk = 4.5 km/h).
 * - Brute-force permutation solver testing all N! ordering combinations (capped at 2 to 5 venues).
 * - Hard constraint validation: verifies arrival time + dwell time (default 60 min)
 *   fits within each venue's operating hours schedule, handling post-midnight closures and rollovers.
 * - Soft scoring: awards bonuses when a stop coincides with its happy hour window.
 * - Clear diagnostic reporting when no valid permutation fits (explaining which venue closes too early).
 *
 * Adheres to:
 * - G1: Never Fabricate Data (unverified hours flagged explicitly).
 * - G8: Time is Asia/Kolkata (IST = UTC+05:30). Opening hours stored as minutes from 00:00.
 * - G12: Pure domain algorithms isolated from React and DOM, 100% unit tested.
 */

import {
  haversineDistanceKm,
  type Coordinates,
} from './filter';
import {
  getIstNow,
  formatTimeMinutes,
  normalizeHours,
  DOW_NAMES,
  type IstTime,
  type TimeReference,
  type VenueHoursInput,
  type HappyHourTimingLike,
} from './timing';

// ---------------------------------------------------------------------------
// 1. Constants & Types
// ---------------------------------------------------------------------------

export type TravelMode = 'cab' | 'walk';

/** Road circuity multiplier applied to Haversine great-circle distance */
export const CIRCUITY_FACTOR = 1.35;

/** Speed constants in km/h */
export const SPEED_KMH: Record<TravelMode, number> = {
  cab: 18,
  walk: 4.5,
};

/** Default dwell time spent at each hop stop (minutes) */
export const DEFAULT_DWELL_MINUTES = 60;

/** Default soft score bonus deducted from travel cost per happy hour stop match */
export const DEFAULT_HAPPY_HOUR_BONUS_MINUTES = 5;

/** Maximum supported stops in a single hop crawl */
export const MAX_HOP_VENUES = 5;

/** Minimum supported stops in a single hop crawl */
export const MIN_HOP_VENUES = 2;

export interface TravelTimeOptions {
  round?: boolean;
}

export interface TravelEstimate {
  distanceKm: number;
  effectiveDistanceKm: number;
  durationMinutes: number;
  durationMinutesExact: number;
  mode: TravelMode;
}

export type HopHappyHourInput = HappyHourTimingLike & {
  rule?: unknown;
  rule_json?: string;
};

export interface HopVenueInput {
  id: string;
  name?: string;
  n?: string;
  lat: number;
  lng: number;
  hours?: VenueHoursInput;
  h?: [number, number][][] | null;
  happy_hours?: HopHappyHourInput[];
  happyHours?: HopHappyHourInput[];
  hh?: boolean;
  type?: string;
  t?: string;
  tags?: unknown;
  tg?: string[];
  address?: string | null;
  website?: string | null;
  instagram?: string | null;
  price_band?: number | null;
  cost_for_two_inr?: number | null;
  tax_profile?: string;
  status?: string;
  menu?: unknown;
  created_at?: string;
  updated_at?: string;
  osm_type?: string | null;
  osm_id?: number | null;
  zone_id?: string;
  z?: string;
}

export interface HopStopTravel {
  distanceKm: number;
  effectiveDistanceKm: number;
  durationMinutes: number;
  mode: TravelMode;
  fromName: string;
}

export interface StopValidationResult {
  isValid: boolean;
  reason?:
    | 'closes_too_early'
    | 'opens_too_late'
    | 'closed_all_day'
    | 'unverified_hours'
    | 'dry_day';
  message?: string;
  closingTimeFormatted?: string | null;
  openingTimeFormatted?: string | null;
  earliestAllowedArrivalFormatted?: string | null;
  latestAllowedDepartureFormatted?: string | null;
}

export interface HopStop {
  venue: HopVenueInput;
  order: number;
  arrivalTime: IstTime;
  arrivalFormatted: string;
  departureTime: IstTime;
  departureFormatted: string;
  dwellMinutes: number;
  travelFromPrevious?: HopStopTravel;
  happyHourActive: boolean;
  happyHourSummary?: string | null;
  isViolatingHours: boolean;
  violationReason?: string;
}

export interface HopDiagnostic {
  venueId: string;
  venueName: string;
  reason: 'closes_too_early' | 'opens_too_late' | 'closed_all_day' | 'unverified_hours' | 'dry_day';
  message: string;
  closingTimeFormatted?: string | null;
  openingTimeFormatted?: string | null;
  arrivalTimeFormatted?: string | null;
  departureTimeFormatted?: string | null;
}

export interface HopRouteResult {
  isValid: boolean;
  stops: HopStop[];
  totalTravelMinutes: number;
  totalDistanceKm: number;
  mode: TravelMode;
  happyHourStopCount: number;
  score: number;
  evaluatedPermutationsCount: number;
  error?: string;
  diagnostics?: HopDiagnostic[];
}

export interface HopRouteOptions {
  startTime?: TimeReference;
  startPoint?: Coordinates;
  mode?: TravelMode;
  dwellMinutes?: number;
  happyHourBonusMinutes?: number;
  isDryDay?: boolean;
  fixedStartVenueId?: string;
  fixedEndVenueId?: string;
  preserveOrder?: boolean;
}

// ---------------------------------------------------------------------------
// 2. Travel Time & Distance Estimators
// ---------------------------------------------------------------------------

/**
 * Calculates estimated travel details between two points given latitude, longitude, and travel mode.
 * Applies Haversine distance and circuity factor (1.35).
 */
export function estimateTravel(
  lat1OrCoord: number | Coordinates,
  lng1OrCoord: number | Coordinates,
  lat2OrMode?: number | TravelMode,
  lng2?: number,
  modeParam?: TravelMode
): TravelEstimate {
  let c1: Coordinates;
  let c2: Coordinates;
  let mode: TravelMode = 'walk';

  if (typeof lat1OrCoord === 'number') {
    c1 = { lat: lat1OrCoord, lng: lng1OrCoord as number };
    c2 = { lat: lat2OrMode as number, lng: lng2 as number };
    if (modeParam) mode = modeParam;
  } else {
    c1 = lat1OrCoord;
    c2 = lng1OrCoord as Coordinates;
    if (typeof lat2OrMode === 'string') mode = lat2OrMode;
  }

  const distanceKm = haversineDistanceKm(c1, c2);
  const effectiveDistanceKm = distanceKm * CIRCUITY_FACTOR;
  const speed = SPEED_KMH[mode] ?? SPEED_KMH.walk;
  const durationMinutesExact = (effectiveDistanceKm / speed) * 60;
  const durationMinutes = Math.round(durationMinutesExact);

  return {
    distanceKm,
    effectiveDistanceKm,
    durationMinutes,
    durationMinutesExact,
    mode,
  };
}

/**
 * Estimates travel time in minutes between two geographic coordinates.
 *
 * Distance: Haversine distance in km.
 * Circuity factor: 1.35.
 * Speed constants: cab = 18 km/h, walk = 4.5 km/h.
 *
 * Accepts either:
 * - Four coordinate numbers: estimateTravelTime(lat1, lng1, lat2, lng2, mode, options)
 * - Two Coordinate objects: estimateTravelTime(c1, c2, mode, options)
 */
export function estimateTravelTime(
  arg1: number | Coordinates,
  arg2: number | Coordinates,
  arg3?: number | TravelMode | TravelTimeOptions,
  arg4?: number | TravelTimeOptions,
  arg5?: TravelMode | TravelTimeOptions,
  arg6?: TravelTimeOptions
): number {
  let c1: Coordinates;
  let c2: Coordinates;
  let mode: TravelMode = 'walk';
  let opts: TravelTimeOptions = {};

  if (typeof arg1 === 'number') {
    c1 = { lat: arg1, lng: arg2 as number };
    c2 = { lat: arg3 as number, lng: arg4 as number };
    if (typeof arg5 === 'string') mode = arg5;
    else if (typeof arg5 === 'object' && arg5 !== null) opts = arg5;
    if (arg6) opts = arg6;
  } else {
    c1 = arg1;
    c2 = arg2 as Coordinates;
    if (typeof arg3 === 'string') mode = arg3;
    else if (typeof arg3 === 'object' && arg3 !== null) opts = arg3;
    if (typeof arg4 === 'object' && arg4 !== null) opts = arg4;
  }

  const estimate = estimateTravel(c1, c2, mode);
  return opts.round === false ? estimate.durationMinutesExact : estimate.durationMinutes;
}

// ---------------------------------------------------------------------------
// 3. Permutation Generator
// ---------------------------------------------------------------------------

/**
 * Generates all N! permutations of an array.
 * Capped at 5 items to guarantee sub-millisecond execution (5! = 120).
 */
export function generatePermutations<T>(items: T[]): T[][] {
  if (items.length <= 1) return [items.slice()];
  if (items.length > MAX_HOP_VENUES) {
    throw new RangeError(
      `Permutation solver caps at ${MAX_HOP_VENUES} venues (received ${items.length})`
    );
  }

  const result: T[][] = [];
  const used = new Array(items.length).fill(false);
  const current: T[] = [];

  function backtrack() {
    if (current.length === items.length) {
      result.push(current.slice());
      return;
    }
    for (let i = 0; i < items.length; i++) {
      if (!used[i]) {
        used[i] = true;
        current.push(items[i]);
        backtrack();
        current.pop();
        used[i] = false;
      }
    }
  }

  backtrack();
  return result;
}

// ---------------------------------------------------------------------------
// 4. Operating Hours & Constraint Validation
// ---------------------------------------------------------------------------

/**
 * Extracts a normalized display name from a venue input.
 */
export function getVenueDisplayName(venue: HopVenueInput): string {
  return venue.name ?? venue.n ?? venue.id ?? 'Unknown Venue';
}

/**
 * Validates whether a scheduled stop window [arrivalContMin, departureContMin]
 * fits completely within a venue's opening hours schedule.
 *
 * Evaluates continuous timeline minutes from base day (00:00 = 0), accounting for:
 * - Multi-shift operating days
 * - Post-midnight closing times (close_min > 1440)
 * - Weekend / multi-day rollover
 * - Dry day mandates
 * - Unverified hours
 */
export function validateStopOperatingHours(
  venue: HopVenueInput,
  arrivalContMin: number,
  dwellMinutes: number,
  baseDow: number,
  isDryDay: boolean = false
): StopValidationResult {
  const venueName = getVenueDisplayName(venue);

  if (isDryDay) {
    return {
      isValid: false,
      reason: 'dry_day',
      message: `${venueName} is closed (Dry day: licensed venues closed)`,
    };
  }

  const rawHours = venue.hours ?? venue.h;
  const schedule = normalizeHours(rawHours);
  if (!schedule) {
    return {
      isValid: false,
      reason: 'unverified_hours',
      message: `Timings unverified for ${venueName}`,
    };
  }

  const departureContMin = arrivalContMin + dwellMinutes;
  const dayOffset = Math.floor(arrivalContMin / 1440);

  // Collect candidate operating shifts spanning dayOffset - 1 and dayOffset
  interface ShiftWindow {
    shiftStart: number;
    shiftEnd: number;
    openMin: number;
    closeMin: number;
    dow: number;
  }

  const shifts: ShiftWindow[] = [];

  for (let d = dayOffset - 1; d <= dayOffset + 1; d++) {
    const targetDow = ((baseDow + d) % 7 + 7) % 7;
    const intervals = schedule[targetDow] || [];
    for (const [openMin, closeMin] of intervals) {
      shifts.push({
        shiftStart: d * 1440 + openMin,
        shiftEnd: d * 1440 + closeMin,
        openMin,
        closeMin,
        dow: targetDow,
      });
    }
  }

  // 1. Check if any shift completely covers the visit window [arrivalContMin, departureContMin]
  for (const shift of shifts) {
    if (shift.shiftStart <= arrivalContMin && departureContMin <= shift.shiftEnd) {
      return {
        isValid: true,
        closingTimeFormatted: formatTimeMinutes(shift.closeMin),
        openingTimeFormatted: formatTimeMinutes(shift.openMin),
      };
    }
  }

  // 2. Visit does not fit inside any shift. Formulate clear diagnostic reason.
  // Case A: Venue has no shifts on the arrival day (and no yesterday spillover reaching arrival)
  const arrivalDow = ((baseDow + dayOffset) % 7 + 7) % 7;
  const todayIntervals = schedule[arrivalDow] || [];
  const yesterdayShiftReachingArrival = shifts.find(
    (s) => s.dow === ((arrivalDow + 6) % 7) && s.shiftEnd > arrivalContMin
  );

  if (todayIntervals.length === 0 && !yesterdayShiftReachingArrival) {
    return {
      isValid: false,
      reason: 'closed_all_day',
      message: `${venueName} is closed on ${DOW_NAMES[arrivalDow]}`,
    };
  }

  // Case B: Venue was open at arrival or just opened, but closes before departure
  const coveringOrNearbyShift = shifts.find(
    (s) => arrivalContMin >= s.shiftStart && arrivalContMin < s.shiftEnd
  );

  if (coveringOrNearbyShift) {
    const closingFmt = formatTimeMinutes(coveringOrNearbyShift.closeMin);
    const departureFmt = formatTimeMinutes(departureContMin % 1440);
    const deficitMin = departureContMin - coveringOrNearbyShift.shiftEnd;

    return {
      isValid: false,
      reason: 'closes_too_early',
      closingTimeFormatted: closingFmt,
      latestAllowedDepartureFormatted: closingFmt,
      message: `${venueName} closes at ${closingFmt}, before departure at ${departureFmt} (${deficitMin} min after closing)`,
    };
  }

  // Case C: Venue shift opens later than scheduled arrival
  const upcomingShift = shifts.find((s) => s.shiftStart > arrivalContMin);
  if (upcomingShift && upcomingShift.shiftStart <= departureContMin) {
    const openingFmt = formatTimeMinutes(upcomingShift.openMin);
    const arrivalFmt = formatTimeMinutes(arrivalContMin % 1440);
    return {
      isValid: false,
      reason: 'opens_too_late',
      openingTimeFormatted: openingFmt,
      earliestAllowedArrivalFormatted: openingFmt,
      message: `${venueName} opens at ${openingFmt}, but arrival is at ${arrivalFmt}`,
    };
  }

  // Case D: Arrival is after the last shift of the day closed
  const pastShift = shifts
    .filter((s) => s.shiftEnd <= arrivalContMin)
    .sort((a, b) => b.shiftEnd - a.shiftEnd)[0];

  if (pastShift) {
    const closingFmt = formatTimeMinutes(pastShift.closeMin);
    const arrivalFmt = formatTimeMinutes(arrivalContMin % 1440);
    return {
      isValid: false,
      reason: 'closes_too_early',
      closingTimeFormatted: closingFmt,
      message: `${venueName} closes at ${closingFmt}, before you'd arrive at ${arrivalFmt}`,
    };
  }

  // Default fallback diagnostic
  return {
    isValid: false,
    reason: 'closed_all_day',
    message: `${venueName} is not open during scheduled visit window`,
  };
}

// ---------------------------------------------------------------------------
// 5. Happy Hour Window Overlap Evaluation
// ---------------------------------------------------------------------------

export interface HappyHourCheckResult {
  active: boolean;
  summary?: string | null;
  overlapMinutes: number;
}

/**
 * Checks whether a stop visit window [arrivalContMin, departureContMin] overlaps
 * with any active happy hour window for the venue.
 */
export function isStopInHappyHour(
  venue: HopVenueInput,
  arrivalContMin: number,
  departureContMin: number,
  baseDow: number,
  isDryDay: boolean = false
): HappyHourCheckResult {
  if (isDryDay) {
    return { active: false, overlapMinutes: 0 };
  }

  const happyHours = venue.happy_hours ?? venue.happyHours;
  if (!happyHours || !Array.isArray(happyHours) || happyHours.length === 0) {
    // If index venue has boolean hh true and no explicit rule details, award match if open
    if (venue.hh === true) {
      return { active: true, summary: 'Happy hour active', overlapMinutes: departureContMin - arrivalContMin };
    }
    return { active: false, overlapMinutes: 0 };
  }

  const dayOffset = Math.floor(arrivalContMin / 1440);
  let bestOverlap = 0;
  let bestSummary: string | null = null;

  for (const hh of happyHours) {
    const mask = hh.dowMask ?? hh.dow_mask ?? 0;
    if (mask === 0) continue;

    const startMin = hh.startMin ?? hh.start_min ?? hh.start ?? 0;
    let endMin = hh.endMin ?? hh.end_min ?? hh.end ?? 0;
    if (endMin < startMin) endMin += 1440;

    for (let d = dayOffset - 1; d <= dayOffset + 1; d++) {
      const targetDow = ((baseDow + d) % 7 + 7) % 7;
      if ((mask & (1 << targetDow)) !== 0) {
        const hhStartCont = d * 1440 + startMin;
        const hhEndCont = d * 1440 + endMin;

        const overlap = Math.max(
          0,
          Math.min(departureContMin, hhEndCont) - Math.max(arrivalContMin, hhStartCont)
        );

        if (overlap > bestOverlap) {
          bestOverlap = overlap;
          bestSummary = hh.summary ?? 'Happy hour active';
        }
      }
    }
  }

  return {
    active: bestOverlap > 0,
    summary: bestSummary,
    overlapMinutes: bestOverlap,
  };
}

// ---------------------------------------------------------------------------
// 6. Route Permutation Solver & Optimizer
// ---------------------------------------------------------------------------

interface EvaluatedPermutation {
  order: HopVenueInput[];
  stops: HopStop[];
  totalTravelMinutes: number;
  totalDistanceKm: number;
  happyHourStopCount: number;
  score: number;
  isValid: boolean;
  violations: HopDiagnostic[];
}

/**
 * Solves the Travelling Salesperson Problem for 2 to 5 crawl venues using exhaustive
 * permutation evaluation, minimum travel time optimization, operating hours constraint
 * checking, and soft happy hour scoring.
 */
export function solveHopRoute(
  venues: HopVenueInput[],
  options: HopRouteOptions = {}
): HopRouteResult {
  const {
    startTime = new Date(),
    startPoint,
    mode = 'walk',
    dwellMinutes = DEFAULT_DWELL_MINUTES,
    happyHourBonusMinutes = DEFAULT_HAPPY_HOUR_BONUS_MINUTES,
    isDryDay = false,
    fixedStartVenueId,
    fixedEndVenueId,
  } = options;

  // 1. Boundary & count validation (cap 2 to 5)
  if (!Array.isArray(venues) || venues.length < MIN_HOP_VENUES) {
    return {
      isValid: false,
      stops: [],
      totalTravelMinutes: 0,
      totalDistanceKm: 0,
      mode,
      happyHourStopCount: 0,
      score: 0,
      evaluatedPermutationsCount: 0,
      error: `Hop route requires at least ${MIN_HOP_VENUES} venues (received ${venues?.length ?? 0})`,
    };
  }

  if (venues.length > MAX_HOP_VENUES) {
    return {
      isValid: false,
      stops: [],
      totalTravelMinutes: 0,
      totalDistanceKm: 0,
      mode,
      happyHourStopCount: 0,
      score: 0,
      evaluatedPermutationsCount: 0,
      error: `Hop route supports a maximum of ${MAX_HOP_VENUES} venues (received ${venues.length})`,
    };
  }

  // 2. Generate all N! permutations (or preserve fixed user order)
  let permutations = options.preserveOrder ? [venues] : generatePermutations(venues);

  // Filter pinned starts/ends if requested
  if (fixedStartVenueId) {
    permutations = permutations.filter((p) => p[0].id === fixedStartVenueId);
  }
  if (fixedEndVenueId) {
    permutations = permutations.filter((p) => p[p.length - 1].id === fixedEndVenueId);
  }

  if (permutations.length === 0) {
    return {
      isValid: false,
      stops: [],
      totalTravelMinutes: 0,
      totalDistanceKm: 0,
      mode,
      happyHourStopCount: 0,
      score: 0,
      evaluatedPermutationsCount: 0,
      error: 'No permutations match the requested fixed start/end venue constraints',
    };
  }

  // 3. Resolve starting time in IST
  const istNow = getIstNow(startTime);
  const baseDow = istNow.dow;
  const startMinutes = istNow.minutes;

  // 4. Evaluate each permutation
  const evaluated: EvaluatedPermutation[] = [];

  for (const perm of permutations) {
    let currentContMin = startMinutes;
    let totalTravelMin = 0;
    let totalDistKm = 0;
    let hhCount = 0;
    const stops: HopStop[] = [];
    const violations: HopDiagnostic[] = [];

    for (let i = 0; i < perm.length; i++) {
      const venue = perm[i];
      let travelFromPrev: HopStopTravel | undefined;

      if (i === 0) {
        if (startPoint) {
          const travel = estimateTravel(startPoint, { lat: venue.lat, lng: venue.lng }, mode);
          currentContMin += travel.durationMinutes;
          totalTravelMin += travel.durationMinutes;
          totalDistKm += travel.distanceKm;
          travelFromPrev = {
            distanceKm: travel.distanceKm,
            effectiveDistanceKm: travel.effectiveDistanceKm,
            durationMinutes: travel.durationMinutes,
            mode,
            fromName: 'Start Point',
          };
        }
      } else {
        const prevVenue = perm[i - 1];
        const travel = estimateTravel(
          { lat: prevVenue.lat, lng: prevVenue.lng },
          { lat: venue.lat, lng: venue.lng },
          mode
        );
        currentContMin += travel.durationMinutes;
        totalTravelMin += travel.durationMinutes;
        totalDistKm += travel.distanceKm;
        travelFromPrev = {
          distanceKm: travel.distanceKm,
          effectiveDistanceKm: travel.effectiveDistanceKm,
          durationMinutes: travel.durationMinutes,
          mode,
          fromName: getVenueDisplayName(prevVenue),
        };
      }

      const arrivalContMin = currentContMin;
      const departureContMin = arrivalContMin + dwellMinutes;

      // Validate operating hours
      const validation = validateStopOperatingHours(
        venue,
        arrivalContMin,
        dwellMinutes,
        baseDow,
        isDryDay
      );

      const arrivalDow = ((baseDow + Math.floor(arrivalContMin / 1440)) % 7 + 7) % 7;
      const arrivalMinOfDay = ((arrivalContMin % 1440) + 1440) % 1440;
      const departureDow = ((baseDow + Math.floor(departureContMin / 1440)) % 7 + 7) % 7;
      const departureMinOfDay = ((departureContMin % 1440) + 1440) % 1440;

      const arrivalFormatted = formatTimeMinutes(arrivalMinOfDay);
      const departureFormatted = formatTimeMinutes(departureMinOfDay);

      if (!validation.isValid) {
        violations.push({
          venueId: venue.id,
          venueName: getVenueDisplayName(venue),
          reason: validation.reason ?? 'closes_too_early',
          message: validation.message ?? `${getVenueDisplayName(venue)} operating hours violated`,
          closingTimeFormatted: validation.closingTimeFormatted,
          openingTimeFormatted: validation.openingTimeFormatted,
          arrivalTimeFormatted: arrivalFormatted,
          departureTimeFormatted: departureFormatted,
        });
      }

      // Check happy hour overlap
      const hhCheck = isStopInHappyHour(
        venue,
        arrivalContMin,
        departureContMin,
        baseDow,
        isDryDay
      );
      if (hhCheck.active) {
        hhCount++;
      }

      stops.push({
        venue,
        order: i,
        arrivalTime: { dow: arrivalDow, minutes: arrivalMinOfDay },
        arrivalFormatted,
        departureTime: { dow: departureDow, minutes: departureMinOfDay },
        departureFormatted,
        dwellMinutes,
        travelFromPrevious: travelFromPrev,
        happyHourActive: hhCheck.active,
        happyHourSummary: hhCheck.summary,
        isViolatingHours: !validation.isValid,
        violationReason: validation.message,
      });

      // Next leg departs after dwell
      currentContMin = departureContMin;
    }

    const score = totalTravelMin - hhCount * happyHourBonusMinutes;

    evaluated.push({
      order: perm,
      stops,
      totalTravelMinutes: totalTravelMin,
      totalDistanceKm: Number(totalDistKm.toFixed(3)),
      happyHourStopCount: hhCount,
      score,
      isValid: violations.length === 0,
      violations,
    });
  }

  // 5. Select optimal route
  const validCandidates = evaluated.filter((e) => e.isValid);

  if (validCandidates.length > 0) {
    // Sort primarily by minimum effective score, secondarily by pure travel time,
    // tertiarily by happy hour matches, then total distance
    validCandidates.sort((a, b) => {
      if (a.score !== b.score) return a.score - b.score;
      if (a.totalTravelMinutes !== b.totalTravelMinutes) {
        return a.totalTravelMinutes - b.totalTravelMinutes;
      }
      if (b.happyHourStopCount !== a.happyHourStopCount) {
        return b.happyHourStopCount - a.happyHourStopCount;
      }
      return a.totalDistanceKm - b.totalDistanceKm;
    });

    const best = validCandidates[0];
    return {
      isValid: true,
      stops: best.stops,
      totalTravelMinutes: best.totalTravelMinutes,
      totalDistanceKm: best.totalDistanceKm,
      mode,
      happyHourStopCount: best.happyHourStopCount,
      score: best.score,
      evaluatedPermutationsCount: permutations.length,
    };
  }

  // 6. When NO permutation fits, pick best-effort order and formulate diagnostic
  // Sort invalid routes by fewest violations, then minimum travel time
  evaluated.sort((a, b) => {
    if (a.violations.length !== b.violations.length) {
      return a.violations.length - b.violations.length;
    }
    return a.totalTravelMinutes - b.totalTravelMinutes;
  });

  const bestInvalid = evaluated[0];

  // Group violations across all permutations to pinpoint the universal blocker(s)
  const violationCounts = new Map<string, { count: number; diag: HopDiagnostic }>();
  for (const perm of evaluated) {
    for (const v of perm.violations) {
      const existing = violationCounts.get(v.venueId);
      if (existing) {
        existing.count++;
      } else {
        violationCounts.set(v.venueId, { count: 1, diag: v });
      }
    }
  }

  // Find the venue that failed in the highest number of permutations
  const primaryCulprit = Array.from(violationCounts.values()).sort(
    (a, b) => b.count - a.count
  )[0]?.diag;

  let diagnosticSummary: string;
  if (primaryCulprit) {
    if (primaryCulprit.reason === 'closes_too_early') {
      diagnosticSummary = `No valid route found: ${primaryCulprit.venueName} closes too early (${primaryCulprit.closingTimeFormatted ?? 'before scheduled visit'}). Try starting earlier or visiting it first.`;
    } else if (primaryCulprit.reason === 'dry_day') {
      diagnosticSummary = `No valid route found: ${primaryCulprit.venueName} is closed due to a government dry day.`;
    } else if (primaryCulprit.reason === 'unverified_hours') {
      diagnosticSummary = `No valid route found: operating hours for ${primaryCulprit.venueName} are unverified.`;
    } else {
      diagnosticSummary = `No valid route found: ${primaryCulprit.message}`;
    }
  } else {
    diagnosticSummary = 'No valid route order fits within all venue operating hours.';
  }

  return {
    isValid: false,
    stops: bestInvalid.stops,
    totalTravelMinutes: bestInvalid.totalTravelMinutes,
    totalDistanceKm: bestInvalid.totalDistanceKm,
    mode,
    happyHourStopCount: bestInvalid.happyHourStopCount,
    score: bestInvalid.score,
    evaluatedPermutationsCount: permutations.length,
    error: diagnosticSummary,
    diagnostics: bestInvalid.violations,
  };
}

/**
 * Computes total straight-line Haversine distance across an ordered sequence of stops in km.
 */
export function computeTotalRouteDistanceKm(
  stops: ReadonlyArray<{ lat: number; lng: number }>
): number {
  let total = 0;
  for (let i = 1; i < stops.length; i++) {
    total += haversineDistanceKm(stops[i - 1].lat, stops[i - 1].lng, stops[i].lat, stops[i].lng);
  }
  return total;
}

/**
 * Computes an exact optimal stop order minimizing total travel distance via
 * Held-Karp dynamic programming (exact TSP for 3..8 stops; unchanged for N <= 2).
 *
 * When `lockFirst` is true, Stop 1 remains fixed at index 0.
 */
export function optimizeHopOrder<T extends { lat: number; lng: number }>(
  stops: readonly T[],
  options: { lockFirst?: boolean } = {}
): T[] {
  const n = stops.length;
  if (n <= 2) return [...stops];
  if (n > 10) {
    // Safety fallback for >10 stops: greedy nearest neighbor
    const remaining = new Set<number>(Array.from({ length: n }, (_, i) => i));
    const ordered: T[] = [stops[0]];
    remaining.delete(0);
    let currentIdx = 0;
    while (remaining.size > 0) {
      let bestNext = -1;
      let bestDist = Infinity;
      for (const candidate of remaining) {
        const d = haversineDistanceKm(
          stops[currentIdx].lat,
          stops[currentIdx].lng,
          stops[candidate].lat,
          stops[candidate].lng
        );
        if (d < bestDist) {
          bestDist = d;
          bestNext = candidate;
        }
      }
      ordered.push(stops[bestNext]);
      remaining.delete(bestNext);
      currentIdx = bestNext;
    }
    return ordered;
  }

  const dist: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const d = haversineDistanceKm(stops[i].lat, stops[i].lng, stops[j].lat, stops[j].lng);
      dist[i][j] = d;
      dist[j][i] = d;
    }
  }

  const numMasks = 1 << n;
  const dp = new Float64Array(numMasks * n).fill(Infinity);
  const parent = new Int16Array(numMasks * n).fill(-1);

  if (options.lockFirst) {
    dp[(1 << 0) * n + 0] = 0;
  } else {
    for (let i = 0; i < n; i++) {
      dp[(1 << i) * n + i] = 0;
    }
  }

  for (let mask = 1; mask < numMasks; mask++) {
    for (let last = 0; last < n; last++) {
      if ((mask & (1 << last)) === 0) continue;
      const curCost = dp[mask * n + last];
      if (!Number.isFinite(curCost)) continue;

      for (let next = 0; next < n; next++) {
        if ((mask & (1 << next)) !== 0) continue;
        const nextMask = mask | (1 << next);
        const nextCost = curCost + dist[last][next];
        const idx = nextMask * n + next;
        if (nextCost < dp[idx]) {
          dp[idx] = nextCost;
          parent[idx] = last;
        }
      }
    }
  }

  const fullMask = numMasks - 1;
  let bestLast = 0;
  let bestTotal = Infinity;
  for (let last = 0; last < n; last++) {
    const cost = dp[fullMask * n + last];
    if (cost < bestTotal) {
      bestTotal = cost;
      bestLast = last;
    }
  }

  const pathIndices: number[] = [];
  let curMask = fullMask;
  let curNode = bestLast;
  while (curNode !== -1) {
    pathIndices.push(curNode);
    const prev = parent[curMask * n + curNode];
    curMask ^= 1 << curNode;
    curNode = prev;
  }
  pathIndices.reverse();

  return pathIndices.map((idx) => stops[idx]);
}

/**
 * Formats a HopRouteResult into a structured, human-readable itinerary string.
 */
export function formatHopRouteSummary(route: HopRouteResult): string {
  if (route.stops.length === 0) {
    return route.error ?? 'Empty hop route';
  }

  const modeLabel = route.mode === 'cab' ? 'Cab' : 'Walk';
  const lines: string[] = [
    `Hop Route (${route.stops.length} stops · ~${route.totalTravelMinutes} min travel · ${modeLabel}):`,
  ];

  if (!route.isValid && route.error) {
    lines.push(`⚠️ WARNING: ${route.error}`);
  }

  route.stops.forEach((stop, idx) => {
    const venueName = getVenueDisplayName(stop.venue);
    const hhTag = stop.happyHourActive ? ' 🍸 [Happy Hour]' : '';
    const violationTag = stop.isViolatingHours ? ` ❌ [Hours issue: ${stop.violationReason}]` : '';

    if (stop.travelFromPrevious) {
      const distFmt =
        stop.travelFromPrevious.distanceKm < 1
          ? `${Math.round(stop.travelFromPrevious.distanceKm * 1000)} m`
          : `${stop.travelFromPrevious.distanceKm.toFixed(1)} km`;
      lines.push(
        `   ↓ ${modeLabel} ~${stop.travelFromPrevious.durationMinutes} min (${distFmt})`
      );
    }

    lines.push(
      `${idx + 1}. ${venueName} — Arrive ${stop.arrivalFormatted} · Depart ${stop.departureFormatted}${hhTag}${violationTag}`
    );
  });

  return lines.join('\n');
}
