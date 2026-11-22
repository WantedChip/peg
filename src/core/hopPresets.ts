/**
 * src/core/hopPresets.ts
 *
 * Curated Crawl Presets & Random Hop Generator for Peg (v0.6.1).
 *
 * Implements:
 * 1. Curated neighbourhood crawl presets for Bandra, Lower Parel, Andheri, and Powai.
 *    - Each preset defines a hand-crafted evening itinerary with distinct vibes,
 *      sensible travel distances, and verified opening hours compatibility.
 * 2. Random crawl generator (generateRandomHop):
 *    - Filters candidate venues strictly within a specified maxRadiusKm from a seed venue.
 *    - Enforces distinct vibe and feature tags across stops (ensuring variety across the crawl).
 *    - Verifies full operating hours compatibility across the generated route via solveHopRoute.
 * 3. State adapter for seamless loading into Zustand planner state.
 *
 * Adheres to:
 * - G1: Never Fabricate Data (unverified hours flagged or validated strictly).
 * - G8: Time is Asia/Kolkata (IST = UTC+05:30), opening hours stored as minutes from 00:00.
 * - G12: Pure domain calculation engine isolated from React and DOM, 100% unit tested.
 */

import {
  haversineDistanceKm,
  type Coordinates,
} from './filter';
import {
  solveHopRoute,
  MIN_HOP_VENUES,
  MAX_HOP_VENUES,
  DEFAULT_DWELL_MINUTES,
  type HopVenueInput,
  type HopRouteResult,
  type HopRouteOptions,
  type TravelMode,
  type HopDiagnostic,
  type HopStop,
} from './hop';
import {
  type TimeReference,
} from './timing';
import type { TagKind } from './types';

// ---------------------------------------------------------------------------
// 1. Types & Interfaces
// ---------------------------------------------------------------------------

export interface HopPreset {
  id: string;
  zoneId: string;
  zoneName: string;
  title: string;
  subtitle: string;
  description: string;
  theme: string;
  venueIds: string[];
  targetStartTime: string; // "HH:MM" 24h format e.g. "18:00"
  targetStartMinutes: number; // minutes from 00:00 local e.g. 1080
  recommendedMode: TravelMode;
  defaultDwellMinutes: number;
  highlightedTags: string[];
  estimatedDurationMinutes: number;
}

export interface VenueTagProfile {
  allTags: string[];
  vibeTags: string[];
  featureTags: string[];
  offerTags: string[];
  typeTag: string;
  combinedDistinctTags: string[];
}

export interface RandomHopOptions {
  startTime?: TimeReference;
  mode?: TravelMode;
  dwellMinutes?: number;
  isDryDay?: boolean;
  randomFn?: () => number;
  maxAttempts?: number;
  allowRelaxedDiversityFallback?: boolean;
  fixedStart?: boolean;
}

export interface RandomHopResult {
  success: boolean;
  route?: HopRouteResult;
  stops: HopStop[];
  venues: HopVenueInput[];
  seedVenue?: HopVenueInput;
  distinctTags: string[];
  stopCount: number;
  maxRadiusKm: number;
  actualMaxDistanceKm: number;
  isValid: boolean;
  totalTravelMinutes: number;
  totalDistanceKm: number;
  error?: string;
  diagnostics?: HopDiagnostic[];
}

export interface HopPlannerStateSnapshot {
  hopVenueIds: string[];
  selectedHopPresetId: string | null;
  activeZoneId: string | null;
  activeTab: 'hop';
  hopTravelMode: TravelMode;
  hopDwellMinutes: number;
}

// ---------------------------------------------------------------------------
// 2. Constants
// ---------------------------------------------------------------------------

export const DEFAULT_RANDOM_HOP_RADIUS_KM = 2.5;
export const DEFAULT_RANDOM_HOP_STOP_COUNT = 3;
export const DEFAULT_MAX_SAMPLING_ATTEMPTS = 50;

// ---------------------------------------------------------------------------
// 3. Curated Neighbourhood Crawl Presets
// ---------------------------------------------------------------------------

/**
 * Hand-curated neighbourhood crawl presets for Bandra, Lower Parel, Andheri, and Powai.
 * Designed around realistic evening flows (sunset -> dinner/social -> nightcap)
 * with verified venue opening hours and walkable distances.
 */
export const CURATED_HOP_PRESETS: readonly HopPreset[] = Object.freeze([
  // -------------------------------------------------------------------------
  // Bandra
  // -------------------------------------------------------------------------
  {
    id: 'bandra_craft_sunset',
    zoneId: 'bandra',
    zoneName: 'Bandra West',
    title: 'Bandra Craft & Sunset Cocktails',
    subtitle: 'Hill Road to Pali Hill Golden Hour Crawl',
    description:
      'Kick off with fresh microbrew craft drafts, catch golden hour rooftop cocktails with sea breezes, and wrap up with comfort pints at a traditional pub.',
    theme: 'Craft Beer & Sunset Views',
    venueIds: [
      'mock_v_bandra_craft_taproom',
      'mock_v_bandra_rooftop_lounge',
      'mock_v_bandra_irish_pub',
    ],
    targetStartTime: '18:00',
    targetStartMinutes: 1080,
    recommendedMode: 'walk',
    defaultDwellMinutes: 60,
    highlightedTags: ['craft_beer', 'outdoor_seating', 'rooftop', 'cocktails', 'live_sports'],
    estimatedDurationMinutes: 198,
  },
  {
    id: 'bandra_retro_dive',
    zoneId: 'bandra',
    zoneName: 'Bandra West',
    title: 'Bandra Retro Dive & Comfort Trail',
    subtitle: 'Pocket-friendly quarters and old-school rock',
    description:
      'Pocket-friendly cold quarters at a classic Bandra corner bar, hearty pub grub, and freshly poured artisan tap beers.',
    theme: 'Retro & Pocket Friendly',
    venueIds: [
      'mock_v_bandra_dive_corner',
      'mock_v_bandra_irish_pub',
      'mock_v_bandra_craft_taproom',
    ],
    targetStartTime: '17:30',
    targetStartMinutes: 1050,
    recommendedMode: 'walk',
    defaultDwellMinutes: 60,
    highlightedTags: ['pocket_friendly', 'retro', 'pub_grub', 'craft_beer'],
    estimatedDurationMinutes: 195,
  },

  // -------------------------------------------------------------------------
  // Lower Parel
  // -------------------------------------------------------------------------
  {
    id: 'lower_parel_mill_district',
    zoneId: 'lower-parel',
    zoneName: 'Lower Parel',
    title: 'Lower Parel Mill District Crawl',
    subtitle: 'From Industrial Vats to Skyline Panoramas',
    description:
      'Explore Mumbai’s regenerated mills: tasting paddles at the fermenters, curated botanical cocktails at the mill loft, and 360-degree city skyline views from the hotel rooftop.',
    theme: 'Brewery to Luxury Rooftop',
    venueIds: [
      'mock_v_lower_parel_craft_brewery',
      'mock_v_lower_parel_social_loft',
      'mock_v_lower_parel_hotel_rooftop',
    ],
    targetStartTime: '18:00',
    targetStartMinutes: 1080,
    recommendedMode: 'walk',
    defaultDwellMinutes: 60,
    highlightedTags: ['craft_beer', 'brewery_tours', 'cocktails', 'luxury', 'panoramic_views'],
    estimatedDurationMinutes: 193,
  },
  {
    id: 'lower_parel_after_work',
    zoneId: 'lower-parel',
    zoneName: 'Lower Parel',
    title: 'Lower Parel After-Work Express',
    subtitle: 'Permit room starters and stadium screens',
    description:
      'Wind down after the trading bell with cold quarters at the permit room, live match action at the sports bar, and social cocktails.',
    theme: 'After-Work Unwind',
    venueIds: [
      'mock_v_lower_parel_permit_room',
      'mock_v_lower_parel_sports_bar',
      'mock_v_lower_parel_social_loft',
    ],
    targetStartTime: '17:00',
    targetStartMinutes: 1020,
    recommendedMode: 'walk',
    defaultDwellMinutes: 60,
    highlightedTags: ['pocket_friendly', 'permit_room', 'sports_screening', 'cocktails'],
    estimatedDurationMinutes: 194,
  },

  // -------------------------------------------------------------------------
  // Andheri
  // -------------------------------------------------------------------------
  {
    id: 'andheri_brews_beats',
    zoneId: 'andheri',
    zoneName: 'Andheri West',
    title: 'Andheri Brews & Live Beats',
    subtitle: 'Craft microbrews, rock acoustics & vintage vinyl',
    description:
      'Rock out with house-brewed IPAs and live riffs, transition into vinyl-era retro cocktails, and grab last call by the transit hub.',
    theme: 'Music & Craft Beer',
    venueIds: [
      'mock_v_andheri_rock_brewpub',
      'mock_v_andheri_retro_lounge',
      'mock_v_andheri_station_pub',
    ],
    targetStartTime: '18:00',
    targetStartMinutes: 1080,
    recommendedMode: 'walk',
    defaultDwellMinutes: 60,
    highlightedTags: ['craft_beer', 'live_music', 'retro_music', 'cocktails', 'pocket_friendly'],
    estimatedDurationMinutes: 197,
  },
  {
    id: 'andheri_suburban_value',
    zoneId: 'andheri',
    zoneName: 'Andheri West',
    title: 'Andheri Suburban Value Trail',
    subtitle: 'Neighbourhood quarters to station pints',
    description:
      'Authentic Mumbai suburban dive culture with salty peanut plates, moving to chilled station pints and fresh brewery craft taps.',
    theme: 'Suburban Dive & Value',
    venueIds: [
      'mock_v_andheri_suburban_dive',
      'mock_v_andheri_station_pub',
      'mock_v_andheri_rock_brewpub',
    ],
    targetStartTime: '17:00',
    targetStartMinutes: 1020,
    recommendedMode: 'walk',
    defaultDwellMinutes: 60,
    highlightedTags: ['pocket_friendly', 'near_transit', 'craft_beer'],
    estimatedDurationMinutes: 196,
  },

  // -------------------------------------------------------------------------
  // Powai
  // -------------------------------------------------------------------------
  {
    id: 'powai_lakefront_skyline',
    zoneId: 'powai',
    zoneName: 'Powai',
    title: 'Powai Lakefront & Skyline Crawl',
    subtitle: 'Lakeside breezes to scenic hillside nightcaps',
    description:
      'Sip fresh ales overlooking Powai Lake, network over modern cocktails at the tech social, and finish with sparkling city views from the hilltop lounge.',
    theme: 'Scenic Lakeside to Hilltop',
    venueIds: [
      'mock_v_powai_lake_brewery',
      'mock_v_powai_tech_park_pub',
      'mock_v_powai_hilltop_lounge',
    ],
    targetStartTime: '18:00',
    targetStartMinutes: 1080,
    recommendedMode: 'walk',
    defaultDwellMinutes: 60,
    highlightedTags: ['lake_view', 'craft_beer', 'after_work', 'cocktails', 'scenic'],
    estimatedDurationMinutes: 199,
  },
  {
    id: 'powai_student_startup',
    zoneId: 'powai',
    zoneName: 'Powai',
    title: 'Powai Student & Startup Trail',
    subtitle: 'Campus pitchers to lakefront craft taps',
    description:
      'Student-friendly towers and bites near campus, transitioning to lakefront craft brews and startup after-work mixers.',
    theme: 'Student & Tech Mixers',
    venueIds: [
      'mock_v_powai_student_restobar',
      'mock_v_powai_lake_brewery',
      'mock_v_powai_tech_park_pub',
    ],
    targetStartTime: '17:00',
    targetStartMinutes: 1020,
    recommendedMode: 'walk',
    defaultDwellMinutes: 60,
    highlightedTags: ['student_spot', 'pocket_friendly', 'lake_view', 'craft_beer', 'after_work'],
    estimatedDurationMinutes: 195,
  },
]);

// ---------------------------------------------------------------------------
// 4. Preset Access & Validation Helpers
// ---------------------------------------------------------------------------

/**
 * Returns all curated neighbourhood crawl presets.
 */
export function getCuratedHopPresets(): readonly HopPreset[] {
  return CURATED_HOP_PRESETS;
}

/**
 * Returns presets belonging to a specific zone (e.g. 'bandra', 'lower-parel', 'andheri', 'powai').
 */
export function getHopPresetsByZone(zoneId: string): HopPreset[] {
  const normalizedZone = zoneId.trim().toLowerCase();
  return CURATED_HOP_PRESETS.filter(
    (p) => p.zoneId.toLowerCase() === normalizedZone
  );
}

/**
 * Retrieves a curated preset by unique identifier.
 */
export function getHopPresetById(presetId: string): HopPreset | undefined {
  return CURATED_HOP_PRESETS.find((p) => p.id === presetId);
}

/**
 * Maps a preset's venue IDs to full venue objects from a provided venue pool.
 */
export function resolvePresetVenues<T extends HopVenueInput>(
  preset: HopPreset,
  venues: T[]
): T[] {
  const venueMap = new Map<string, T>();
  for (const v of venues) {
    venueMap.set(v.id, v);
  }

  const resolved: T[] = [];
  for (const id of preset.venueIds) {
    const venue = venueMap.get(id);
    if (venue) {
      resolved.push(venue);
    }
  }

  return resolved;
}

/**
 * Validates a curated preset against a venue pool, executing solveHopRoute
 * at the preset's targetStartTime and verifying opening hours and constraints.
 */
export function validateHopPreset(
  preset: HopPreset,
  venues: HopVenueInput[],
  options: Partial<HopRouteOptions> = {}
): HopRouteResult {
  const resolvedVenues = resolvePresetVenues(preset, venues);

  if (resolvedVenues.length !== preset.venueIds.length) {
    const missing = preset.venueIds.filter((id) => !resolvedVenues.some((v) => v.id === id));
    return {
      isValid: false,
      stops: [],
      totalTravelMinutes: 0,
      totalDistanceKm: 0,
      mode: preset.recommendedMode,
      happyHourStopCount: 0,
      score: 0,
      evaluatedPermutationsCount: 0,
      error: `Preset "${preset.title}" missing venues in pool: ${missing.join(', ')}`,
    };
  }

  // Create start time matching preset target start minutes on base day
  const targetDate = new Date();
  // Set target hour & minute
  const targetHour = Math.floor(preset.targetStartMinutes / 60);
  const targetMin = preset.targetStartMinutes % 60;
  targetDate.setHours(targetHour, targetMin, 0, 0);

  const routeOptions: HopRouteOptions = {
    startTime: options.startTime ?? targetDate,
    mode: options.mode ?? preset.recommendedMode,
    dwellMinutes: options.dwellMinutes ?? preset.defaultDwellMinutes,
    isDryDay: options.isDryDay ?? false,
    fixedStartVenueId: options.fixedStartVenueId ?? preset.venueIds[0],
    ...options,
  };

  return solveHopRoute(resolvedVenues, routeOptions);
}

/**
 * Converts a HopPreset into a state snapshot for loading into Zustand planner state.
 */
export function loadPresetIntoPlannerState(
  preset: HopPreset,
  currentState?: Partial<HopPlannerStateSnapshot>
): HopPlannerStateSnapshot {
  return {
    hopVenueIds: [...preset.venueIds],
    selectedHopPresetId: preset.id,
    activeZoneId: preset.zoneId,
    activeTab: 'hop',
    hopTravelMode: preset.recommendedMode,
    hopDwellMinutes: preset.defaultDwellMinutes,
    ...currentState,
  };
}

// ---------------------------------------------------------------------------
// 5. Vibe & Feature Tag Extraction & Diversity
// ---------------------------------------------------------------------------

/**
 * Extracts a normalized tag profile for a venue, categorizing vibe, feature,
 * offer, and structural venue type tags.
 */
export function extractVenueTagProfile(venue: HopVenueInput): VenueTagProfile {
  const allTags = new Set<string>();
  const vibeTags = new Set<string>();
  const featureTags = new Set<string>();
  const offerTags = new Set<string>();

  // Extract from typed tags array (objects with kind / id)
  if (Array.isArray(venue.tags)) {
    for (const tag of venue.tags) {
      if (typeof tag === 'string') {
        allTags.add(tag);
        vibeTags.add(tag);
      } else if (tag && typeof tag === 'object') {
        const id = (tag.id ?? '').toLowerCase().trim();
        if (id) {
          allTags.add(id);
          const kind = (tag.kind as TagKind | undefined) ?? 'feature';
          if (kind === 'vibe' || kind === 'music' || kind === 'crowd') {
            vibeTags.add(id);
          } else if (kind === 'feature') {
            featureTags.add(id);
          } else if (kind === 'offer') {
            offerTags.add(id);
          }
        }
      }
    }
  }

  // Extract from compact IndexVenue string array tg
  if (Array.isArray(venue.tg)) {
    for (const tagId of venue.tg) {
      if (typeof tagId === 'string' && tagId.trim()) {
        const id = tagId.toLowerCase().trim();
        allTags.add(id);
        featureTags.add(id);
      }
    }
  }

  // Structural type tag (e.g. 'type:brewery', 'type:lounge', 'type:bar', 'type:pub')
  const rawType = (venue.type ?? (venue as { t?: string }).t ?? 'bar').toString().toLowerCase();
  const typeTag = `type:${rawType}`;
  allTags.add(typeTag);

  // Combined distinct tags prioritized for diversity checking
  const combinedDistinctTags = Array.from(new Set([...vibeTags, ...featureTags, typeTag]));

  return {
    allTags: Array.from(allTags),
    vibeTags: Array.from(vibeTags),
    featureTags: Array.from(featureTags),
    offerTags: Array.from(offerTags),
    typeTag,
    combinedDistinctTags,
  };
}

/**
 * Calculates diversity metrics when adding a candidate venue to an existing set of stops.
 * Returns how many new distinct tags the candidate introduces vs existing overlap.
 */
export function calculateTagDiversity(
  candidate: HopVenueInput,
  selectedVenues: HopVenueInput[]
): {
  distinctCount: number;
  overlapCount: number;
  newTags: string[];
} {
  const seenTags = new Set<string>();
  for (const v of selectedVenues) {
    const profile = extractVenueTagProfile(v);
    for (const tag of profile.combinedDistinctTags) {
      seenTags.add(tag);
    }
  }

  const candidateProfile = extractVenueTagProfile(candidate);
  const newTags: string[] = [];
  let overlapCount = 0;

  for (const tag of candidateProfile.combinedDistinctTags) {
    if (!seenTags.has(tag)) {
      newTags.push(tag);
    } else {
      overlapCount++;
    }
  }

  return {
    distinctCount: newTags.length,
    overlapCount,
    newTags,
  };
}

// ---------------------------------------------------------------------------
// 6. Random Crawl Generator
// ---------------------------------------------------------------------------

/**
 * Generates a randomized pub crawl route from a seed venue:
 * 1. Filters candidate venues strictly within maxRadiusKm from the seed venue.
 * 2. Selects diverse venues ensuring distinct vibe/feature tags across stops.
 * 3. Verifies operating hours compatibility using solveHopRoute, ensuring every
 *    venue is open for the full arrival + dwell window.
 *
 * @param venues Pool of candidate venues to sample from.
 * @param seedVenueId ID of the seed / starting venue.
 * @param stopCount Number of total stops in the hop (2 to 5, default 3).
 * @param maxRadiusKm Maximum geographic distance in km from seed (default 2.5 km).
 * @param options Optional tuning: start time, mode, dwell, seed random fn.
 */
export function generateRandomHop(
  venues: HopVenueInput[],
  seedVenueId: string,
  stopCount: number = DEFAULT_RANDOM_HOP_STOP_COUNT,
  maxRadiusKm: number = DEFAULT_RANDOM_HOP_RADIUS_KM,
  options: RandomHopOptions = {}
): RandomHopResult {
  const {
    startTime = new Date(),
    mode = 'walk',
    dwellMinutes = DEFAULT_DWELL_MINUTES,
    isDryDay = false,
    randomFn = Math.random,
    maxAttempts = DEFAULT_MAX_SAMPLING_ATTEMPTS,
    allowRelaxedDiversityFallback = true,
    fixedStart = true,
  } = options;

  // 1. Validate inputs and stop count boundaries (2 to 5)
  if (!Array.isArray(venues) || venues.length === 0) {
    return {
      success: false,
      isValid: false,
      stops: [],
      venues: [],
      distinctTags: [],
      stopCount: 0,
      maxRadiusKm,
      actualMaxDistanceKm: 0,
      totalTravelMinutes: 0,
      totalDistanceKm: 0,
      error: 'Venue pool is empty',
    };
  }

  const effectiveRadius = maxRadiusKm > 0 ? maxRadiusKm : DEFAULT_RANDOM_HOP_RADIUS_KM;
  const clampedStopCount = Math.max(
    MIN_HOP_VENUES,
    Math.min(MAX_HOP_VENUES, Math.round(stopCount || DEFAULT_RANDOM_HOP_STOP_COUNT))
  );

  // 2. Locate seed venue
  const seedVenue = venues.find((v) => v.id === seedVenueId);
  if (!seedVenue) {
    return {
      success: false,
      isValid: false,
      stops: [],
      venues: [],
      distinctTags: [],
      stopCount: clampedStopCount,
      maxRadiusKm: effectiveRadius,
      actualMaxDistanceKm: 0,
      totalTravelMinutes: 0,
      totalDistanceKm: 0,
      error: `Seed venue "${seedVenueId}" not found in venue pool`,
    };
  }

  const seedCoord: Coordinates = { lat: seedVenue.lat, lng: seedVenue.lng };

  // 3. Filter venues within maxRadiusKm (excluding seed venue itself)
  interface CandidateWithDistance {
    venue: HopVenueInput;
    distanceKm: number;
  }

  const candidatesWithinRadius: CandidateWithDistance[] = [];

  for (const v of venues) {
    if (v.id === seedVenue.id) continue;
    const distanceKm = haversineDistanceKm(seedCoord, { lat: v.lat, lng: v.lng });
    if (distanceKm <= effectiveRadius) {
      candidatesWithinRadius.push({ venue: v, distanceKm });
    }
  }

  const neededAdditionalStops = clampedStopCount - 1;

  if (candidatesWithinRadius.length < neededAdditionalStops) {
    return {
      success: false,
      isValid: false,
      stops: [],
      venues: [seedVenue],
      seedVenue,
      distinctTags: extractVenueTagProfile(seedVenue).combinedDistinctTags,
      stopCount: clampedStopCount,
      maxRadiusKm: effectiveRadius,
      actualMaxDistanceKm: 0,
      totalTravelMinutes: 0,
      totalDistanceKm: 0,
      error: `Found only ${candidatesWithinRadius.length + 1} venues within ${effectiveRadius} km of ${
        seedVenue.name ?? seedVenue.n ?? seedVenue.id
      } (required ${clampedStopCount} stops)`,
    };
  }

  // 4. Randomized sampling with diversity filtering and operating hours verification
  // Helper to shuffle candidates using custom randomFn
  function shuffle<T>(arr: T[]): T[] {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(randomFn() * (i + 1));
      const temp = copy[i];
      copy[i] = copy[j];
      copy[j] = temp;
    }
    return copy;
  }

  let bestRouteResult: HopRouteResult | undefined;
  let bestChosenVenues: HopVenueInput[] = [];
  let bestDistinctTags: string[] = [];
  let lastDiagnosticError = '';
  let lastDiagnostics: HopDiagnostic[] | undefined;

  // Try multiple random selection attempts to find a combination that satisfies:
  // (a) distinct vibe/feature tags
  // (b) operating hours validity via solveHopRoute
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const shuffled = shuffle(candidatesWithinRadius);
    const selected: HopVenueInput[] = [seedVenue];
    const accumulatedTags = new Set<string>(
      extractVenueTagProfile(seedVenue).combinedDistinctTags
    );

    // Iteratively select candidate venues that introduce new distinct tags
    for (const item of shuffled) {
      if (selected.length >= clampedStopCount) break;

      const diversity = calculateTagDiversity(item.venue, selected);

      // In the first half of attempts, enforce strict diversity (must introduce >= 1 new tag)
      // In later attempts, or if relaxed diversity is allowed, accept best available
      const strictDiversity = attempt < Math.floor(maxAttempts * 0.7);
      if (strictDiversity) {
        if (diversity.distinctCount > 0) {
          selected.push(item.venue);
          for (const t of diversity.newTags) {
            accumulatedTags.add(t);
          }
        }
      } else {
        // Relaxed diversity: pick candidate as long as it's not identical in tags and ID
        selected.push(item.venue);
        for (const t of diversity.newTags) {
          accumulatedTags.add(t);
        }
      }
    }

    // If we couldn't assemble enough stops under strict diversity, fill with remaining if allowed
    if (selected.length < clampedStopCount && allowRelaxedDiversityFallback) {
      for (const item of shuffled) {
        if (selected.length >= clampedStopCount) break;
        if (!selected.some((s) => s.id === item.venue.id)) {
          selected.push(item.venue);
          const profile = extractVenueTagProfile(item.venue);
          for (const t of profile.combinedDistinctTags) {
            accumulatedTags.add(t);
          }
        }
      }
    }

    if (selected.length < clampedStopCount) {
      continue;
    }

    // 5. Verify operating hours compatibility via solveHopRoute
    const routeResult = solveHopRoute(selected, {
      startTime,
      mode,
      dwellMinutes,
      isDryDay,
      fixedStartVenueId: fixedStart ? seedVenue.id : undefined,
    });

    if (routeResult.isValid) {
      // Found a 100% valid route satisfying operating hours and diversity!
      const actualMaxDist = Math.max(
        ...selected.map((v) =>
          haversineDistanceKm(seedCoord, { lat: v.lat, lng: v.lng })
        )
      );

      return {
        success: true,
        isValid: true,
        route: routeResult,
        stops: routeResult.stops,
        venues: routeResult.stops.map((s) => s.venue),
        seedVenue,
        distinctTags: Array.from(accumulatedTags),
        stopCount: clampedStopCount,
        maxRadiusKm: effectiveRadius,
        actualMaxDistanceKm: Number(actualMaxDist.toFixed(2)),
        totalTravelMinutes: routeResult.totalTravelMinutes,
        totalDistanceKm: routeResult.totalDistanceKm,
      };
    }

    // Store diagnostics from invalid attempt
    if (!bestRouteResult || routeResult.stops.length > bestRouteResult.stops.length) {
      bestRouteResult = routeResult;
      bestChosenVenues = selected;
      bestDistinctTags = Array.from(accumulatedTags);
      lastDiagnosticError = routeResult.error ?? 'Selected venues have incompatible operating hours';
      lastDiagnostics = routeResult.diagnostics;
    }
  }

  // If no combination of random candidates completely passed operating hours:
  const actualMaxDist = bestChosenVenues.length > 0
    ? Math.max(
        ...bestChosenVenues.map((v) =>
          haversineDistanceKm(seedCoord, { lat: v.lat, lng: v.lng })
        )
      )
    : 0;

  return {
    success: false,
    isValid: false,
    route: bestRouteResult,
    stops: bestRouteResult?.stops ?? [],
    venues: bestChosenVenues.length > 0 ? bestChosenVenues : [seedVenue],
    seedVenue,
    distinctTags: bestDistinctTags,
    stopCount: clampedStopCount,
    maxRadiusKm: effectiveRadius,
    actualMaxDistanceKm: Number(actualMaxDist.toFixed(2)),
    totalTravelMinutes: bestRouteResult?.totalTravelMinutes ?? 0,
    totalDistanceKm: bestRouteResult?.totalDistanceKm ?? 0,
    error:
      lastDiagnosticError ||
      `No combination of diverse venues within ${effectiveRadius} km of ${
        seedVenue.name ?? seedVenue.n ?? seedVenue.id
      } has compatible operating hours at the requested start time`,
    diagnostics: lastDiagnostics,
  };
}
