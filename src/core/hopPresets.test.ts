/**
 * src/core/hopPresets.test.ts
 *
 * Comprehensive Unit Tests for Curated Crawl Presets & Random Hop Generator (v0.6.1).
 *
 * Validates:
 * - DoD 1: Curated presets pass opening hours validation across Bandra, Lower Parel, Andheri, and Powai.
 * - DoD 2: Random crawl generator selects diverse, geographically close venues within radius.
 * - DoD 3: Presets load cleanly into planner state (both pure snapshot and Zustand store).
 */

import { describe, it, expect, beforeEach } from 'vitest';
import {
  CURATED_HOP_PRESETS,
  DEFAULT_RANDOM_HOP_RADIUS_KM,
  DEFAULT_RANDOM_HOP_STOP_COUNT,
  getCuratedHopPresets,
  getHopPresetsByZone,
  getHopPresetById,
  resolvePresetVenues,
  validateHopPreset,
  loadPresetIntoPlannerState,
  extractVenueTagProfile,
  calculateTagDiversity,
  generateRandomHop,
  type HopPreset,
} from './hopPresets';
import { MOCK_VENUES } from '../../fixtures';
import { useAppStore } from '../app/state/store';
import { haversineDistanceKm } from './filter';
import type { HopVenueInput } from './hop';

describe('Curated Crawl Presets (v0.6.1)', () => {
  it('defines curated crawl presets covering Bandra, Lower Parel, Andheri, and Powai', () => {
    expect(DEFAULT_RANDOM_HOP_RADIUS_KM).toBe(2.5);
    expect(DEFAULT_RANDOM_HOP_STOP_COUNT).toBe(3);

    const presets = getCuratedHopPresets();
    expect(presets.length).toBeGreaterThanOrEqual(8);

    const zones = new Set(presets.map((p) => p.zoneId));
    expect(zones.has('bandra')).toBe(true);
    expect(zones.has('lower-parel')).toBe(true);
    expect(zones.has('andheri')).toBe(true);
    expect(zones.has('powai')).toBe(true);
  });

  it('guarantees each preset has valid metadata, readable descriptions, and 3 stops', () => {
    for (const preset of CURATED_HOP_PRESETS) {
      expect(preset.id).toBeTruthy();
      expect(preset.title).toBeTruthy();
      expect(preset.subtitle).toBeTruthy();
      expect(preset.description.length).toBeGreaterThan(20);
      expect(preset.theme).toBeTruthy();
      expect(preset.venueIds.length).toBe(3);
      expect(preset.targetStartTime).toMatch(/^\d{2}:\d{2}$/);
      expect(preset.targetStartMinutes).toBeGreaterThanOrEqual(0);
      expect(preset.targetStartMinutes).toBeLessThan(1440);
      expect(['walk', 'cab']).toContain(preset.recommendedMode);
      expect(preset.defaultDwellMinutes).toBe(60);
      expect(preset.highlightedTags.length).toBeGreaterThan(0);
      expect(preset.estimatedDurationMinutes).toBeGreaterThan(120);
    }
  });

  it('filters presets by zone ID using getHopPresetsByZone', () => {
    const bandraPresets = getHopPresetsByZone('bandra');
    expect(bandraPresets.length).toBe(2);
    expect(bandraPresets.every((p) => p.zoneId === 'bandra')).toBe(true);

    const lowerParelPresets = getHopPresetsByZone('lower-parel');
    expect(lowerParelPresets.length).toBe(2);
    expect(lowerParelPresets.every((p) => p.zoneId === 'lower-parel')).toBe(true);

    const andheriPresets = getHopPresetsByZone('andheri');
    expect(andheriPresets.length).toBe(2);
    expect(andheriPresets.every((p) => p.zoneId === 'andheri')).toBe(true);

    const powaiPresets = getHopPresetsByZone('powai');
    expect(powaiPresets.length).toBe(2);
    expect(powaiPresets.every((p) => p.zoneId === 'powai')).toBe(true);

    // Case insensitivity & trimming
    expect(getHopPresetsByZone('  BANDRA  ').length).toBe(2);
    expect(getHopPresetsByZone('unknown-zone')).toEqual([]);
  });

  it('retrieves a preset by ID via getHopPresetById', () => {
    const preset = getHopPresetById('bandra_craft_sunset');
    expect(preset).toBeDefined();
    expect(preset?.title).toBe('Bandra Craft & Sunset Cocktails');

    const notFound = getHopPresetById('non_existent_preset');
    expect(notFound).toBeUndefined();
  });

  it('resolves preset venue IDs to actual venue objects from a venue pool', () => {
    const preset = getHopPresetById('bandra_craft_sunset')!;
    const resolved = resolvePresetVenues(preset, MOCK_VENUES);

    expect(resolved.length).toBe(3);
    expect(resolved[0].id).toBe('mock_v_bandra_craft_taproom');
    expect(resolved[1].id).toBe('mock_v_bandra_rooftop_lounge');
    expect(resolved[2].id).toBe('mock_v_bandra_irish_pub');
  });

  it('handles missing venues gracefully in resolvePresetVenues and validateHopPreset', () => {
    const dummyPreset: HopPreset = {
      id: 'dummy',
      zoneId: 'bandra',
      zoneName: 'Bandra',
      title: 'Dummy',
      subtitle: 'Dummy Sub',
      description: 'Dummy description that is long enough',
      theme: 'Theme',
      venueIds: ['non_existent_1', 'non_existent_2'],
      targetStartTime: '18:00',
      targetStartMinutes: 1080,
      recommendedMode: 'walk',
      defaultDwellMinutes: 60,
      highlightedTags: ['beer'],
      estimatedDurationMinutes: 180,
    };

    const resolved = resolvePresetVenues(dummyPreset, MOCK_VENUES);
    expect(resolved).toEqual([]);

    const validation = validateHopPreset(dummyPreset, MOCK_VENUES);
    expect(validation.isValid).toBe(false);
    expect(validation.error).toContain('missing venues in pool');
  });

  // -------------------------------------------------------------------------
  // DoD 1: Curated presets pass opening hours validation
  // -------------------------------------------------------------------------
  describe('DoD 1: Curated presets pass opening hours validation', () => {
    for (const preset of CURATED_HOP_PRESETS) {
      it(`validates preset "${preset.title}" (${preset.id}) passes all operating hours`, () => {
        const result = validateHopPreset(preset, MOCK_VENUES);

        expect(result.isValid).toBe(true);
        expect(result.error).toBeUndefined();
        expect(result.stops.length).toBe(preset.venueIds.length);
        expect(result.totalTravelMinutes).toBeGreaterThan(0);
        expect(result.totalDistanceKm).toBeGreaterThan(0);
        expect(result.diagnostics).toBeUndefined();

        // Check that every stop has no violations and proper arrival/departure times
        for (let i = 0; i < result.stops.length; i++) {
          const stop = result.stops[i];
          expect(stop.isViolatingHours).toBe(false);
          expect(stop.violationReason).toBeUndefined();
          expect(stop.arrivalFormatted).toMatch(/^\d{2}:\d{2} [AP]M$/);
          expect(stop.departureFormatted).toMatch(/^\d{2}:\d{2} [AP]M$/);
          expect(stop.dwellMinutes).toBe(60);

          if (i > 0) {
            expect(stop.travelFromPrevious).toBeDefined();
            expect(stop.travelFromPrevious?.durationMinutes).toBeGreaterThan(0);
            expect(stop.travelFromPrevious?.distanceKm).toBeGreaterThan(0);
          }
        }
      });
    }

    it('validates Bandra Craft & Sunset preset preserves fixed start at craft taproom', () => {
      const preset = getHopPresetById('bandra_craft_sunset')!;
      const result = validateHopPreset(preset, MOCK_VENUES);

      expect(result.isValid).toBe(true);
      expect(result.stops[0].venue.id).toBe('mock_v_bandra_craft_taproom');
      expect(result.stops[0].arrivalFormatted).toBe('06:00 PM');
      expect(result.stops[0].departureFormatted).toBe('07:00 PM');
    });

    it('validates Lower Parel Mill District preset preserves fixed start at craft brewery', () => {
      const preset = getHopPresetById('lower_parel_mill_district')!;
      const result = validateHopPreset(preset, MOCK_VENUES);

      expect(result.isValid).toBe(true);
      expect(result.stops[0].venue.id).toBe('mock_v_lower_parel_craft_brewery');
      expect(result.stops[0].arrivalFormatted).toBe('06:00 PM');
      expect(result.stops[0].departureFormatted).toBe('07:00 PM');
    });
  });
});

describe('Venue Tag Profile & Diversity Calculations', () => {
  it('extracts vibe, feature, and type tags from venue objects with typed tags', () => {
    const venue = MOCK_VENUES.find((v) => v.id === 'mock_v_bandra_craft_taproom')!;
    const profile = extractVenueTagProfile(venue);

    expect(profile.typeTag).toBe('type:brewery');
    expect(profile.allTags).toContain('craft_beer');
    expect(profile.allTags).toContain('outdoor_seating');
    expect(profile.allTags).toContain('type:brewery');
    expect(profile.combinedDistinctTags).toContain('type:brewery');
    expect(profile.combinedDistinctTags).toContain('outdoor_seating');
  });

  it('extracts tags from compact IndexVenue string array tg', () => {
    const compactVenue: HopVenueInput = {
      id: 'compact_v1',
      n: 'Compact Venue',
      lat: 19.05,
      lng: 72.83,
      type: 'lounge',
      tg: ['rooftop', 'cocktails'],
    };

    const profile = extractVenueTagProfile(compactVenue);
    expect(profile.typeTag).toBe('type:lounge');
    expect(profile.allTags).toContain('rooftop');
    expect(profile.allTags).toContain('cocktails');
    expect(profile.allTags).toContain('type:lounge');
  });

  it('computes distinct tag counts and overlaps between candidate and existing stops', () => {
    const venue1 = MOCK_VENUES.find((v) => v.id === 'mock_v_bandra_craft_taproom')!;
    const candidateDiverse = MOCK_VENUES.find((v) => v.id === 'mock_v_bandra_rooftop_lounge')!;
    const candidateSimilar = MOCK_VENUES.find((v) => v.id === 'mock_v_lower_parel_craft_brewery')!;

    const diversityDiverse = calculateTagDiversity(candidateDiverse, [venue1]);
    expect(diversityDiverse.distinctCount).toBeGreaterThan(0);
    expect(diversityDiverse.newTags).toContain('type:lounge');

    const diversitySimilar = calculateTagDiversity(candidateSimilar, [venue1]);
    // Both share craft_beer and type:brewery
    expect(diversitySimilar.overlapCount).toBeGreaterThan(0);
  });
});

describe('Random Crawl Generator (generateRandomHop)', () => {
  const bandraSeed = 'mock_v_bandra_craft_taproom';

  it('validates edge cases for empty venues, missing seed, and boundary stop counts', () => {
    // Empty venue array
    const emptyRes = generateRandomHop([], bandraSeed);
    expect(emptyRes.success).toBe(false);
    expect(emptyRes.error).toBe('Venue pool is empty');

    // Missing seed venue ID
    const missingSeedRes = generateRandomHop(MOCK_VENUES, 'unknown_venue_id');
    expect(missingSeedRes.success).toBe(false);
    expect(missingSeedRes.error).toContain('not found in venue pool');

    // Clamps stop count between 2 and 5
    const clampedMinRes = generateRandomHop(MOCK_VENUES, bandraSeed, 1);
    expect(clampedMinRes.stopCount).toBe(2);

    const clampedMaxRes = generateRandomHop(MOCK_VENUES, bandraSeed, 10);
    expect(clampedMaxRes.stopCount).toBe(5);
  });

  it('fails gracefully when too few venues exist within maxRadiusKm', () => {
    // A tiny radius of 0.001 km (1 meter) around Bandra seed
    const tinyRadiusRes = generateRandomHop(MOCK_VENUES, bandraSeed, 3, 0.001);
    expect(tinyRadiusRes.success).toBe(false);
    expect(tinyRadiusRes.error).toContain('Found only 1 venues within 0.001 km');
  });

  // -------------------------------------------------------------------------
  // DoD 2: Random crawl generator selects diverse, geographically close venues
  // -------------------------------------------------------------------------
  describe('DoD 2: Random crawl generator selects diverse, geographically close venues', () => {
    it('generates a 3-stop crawl strictly within radius from Bandra seed', () => {
      const radiusKm = 2.0;
      const result = generateRandomHop(MOCK_VENUES, bandraSeed, 3, radiusKm, {
        startTime: new Date('2026-11-20T18:00:00+05:30'),
      });

      expect(result.success).toBe(true);
      expect(result.isValid).toBe(true);
      expect(result.stops.length).toBe(3);
      expect(result.seedVenue?.id).toBe(bandraSeed);
      expect(result.stops[0].venue.id).toBe(bandraSeed);

      // Verify geographic proximity: all stops must be <= radiusKm from seed
      const seed = MOCK_VENUES.find((v) => v.id === bandraSeed)!;
      for (const stop of result.stops) {
        const dist = haversineDistanceKm(
          { lat: seed.lat, lng: seed.lng },
          { lat: stop.venue.lat, lng: stop.venue.lng }
        );
        expect(dist).toBeLessThanOrEqual(radiusKm);
      }
      expect(result.actualMaxDistanceKm).toBeLessThanOrEqual(radiusKm);

      // Verify distinct vibe/feature tags diversity
      expect(result.distinctTags.length).toBeGreaterThanOrEqual(3);

      // Verify operating hours validity: each stop is valid with 0 violations
      for (const stop of result.stops) {
        expect(stop.isViolatingHours).toBe(false);
      }
      expect(result.totalTravelMinutes).toBeGreaterThan(0);
      expect(result.totalDistanceKm).toBeGreaterThan(0);
    });

    it('generates a 3-stop crawl in Lower Parel strictly within 1.5 km', () => {
      const lowerParelSeed = 'mock_v_lower_parel_craft_brewery';
      const radiusKm = 1.5;
      const result = generateRandomHop(MOCK_VENUES, lowerParelSeed, 3, radiusKm, {
        startTime: new Date('2026-11-20T18:00:00+05:30'),
      });

      expect(result.success).toBe(true);
      expect(result.isValid).toBe(true);
      expect(result.stops.length).toBe(3);

      const seed = MOCK_VENUES.find((v) => v.id === lowerParelSeed)!;
      for (const stop of result.stops) {
        const dist = haversineDistanceKm(
          { lat: seed.lat, lng: seed.lng },
          { lat: stop.venue.lat, lng: stop.venue.lng }
        );
        expect(dist).toBeLessThanOrEqual(radiusKm);
      }

      // Verify diverse tag profile
      expect(result.distinctTags.length).toBeGreaterThanOrEqual(3);
    });

    it('generates a 4-stop crawl in Andheri strictly within 2.5 km', () => {
      const andheriSeed = 'mock_v_andheri_rock_brewpub';
      const radiusKm = 2.5;
      const result = generateRandomHop(MOCK_VENUES, andheriSeed, 4, radiusKm, {
        startTime: new Date('2026-11-20T18:00:00+05:30'),
      });

      expect(result.success).toBe(true);
      expect(result.isValid).toBe(true);
      expect(result.stops.length).toBe(4);
      expect(result.actualMaxDistanceKm).toBeLessThanOrEqual(radiusKm);
    });

    it('generates a 3-stop crawl in Powai strictly within 2.0 km', () => {
      const powaiSeed = 'mock_v_powai_lake_brewery';
      const radiusKm = 2.0;
      const result = generateRandomHop(MOCK_VENUES, powaiSeed, 3, radiusKm, {
        startTime: new Date('2026-11-20T18:00:00+05:30'),
      });

      expect(result.success).toBe(true);
      expect(result.isValid).toBe(true);
      expect(result.stops.length).toBe(3);
      expect(result.actualMaxDistanceKm).toBeLessThanOrEqual(radiusKm);
    });

    it('supports deterministic testing with a custom randomFn', () => {
      let counter = 0;
      // Deterministic sequence: 0.1, 0.5, 0.9, ...
      const deterministicRandom = () => {
        counter = (counter + 0.37) % 1;
        return counter;
      };

      const res1 = generateRandomHop(MOCK_VENUES, bandraSeed, 3, 2.0, {
        startTime: new Date('2026-11-20T18:00:00+05:30'),
        randomFn: deterministicRandom,
      });

      counter = 0;
      const res2 = generateRandomHop(MOCK_VENUES, bandraSeed, 3, 2.0, {
        startTime: new Date('2026-11-20T18:00:00+05:30'),
        randomFn: deterministicRandom,
      });

      expect(res1.success).toBe(true);
      expect(res2.success).toBe(true);
      expect(res1.stops.map((s) => s.venue.id)).toEqual(res2.stops.map((s) => s.venue.id));
    });

    it('handles dry day constraint gracefully by reporting closure', () => {
      const result = generateRandomHop(MOCK_VENUES, bandraSeed, 3, 2.0, {
        startTime: new Date('2026-11-20T18:00:00+05:30'),
        isDryDay: true,
      });

      expect(result.success).toBe(false);
      expect(result.isValid).toBe(false);
      expect(result.error?.toLowerCase()).toContain('dry day');
    });

    it('handles late-night arrival where venues close before dwell completion', () => {
      // 04:30 AM when venues in Bandra are closed
      const result = generateRandomHop(MOCK_VENUES, bandraSeed, 3, 2.0, {
        startTime: new Date('2026-11-20T04:30:00+05:30'),
      });

      expect(result.success).toBe(false);
      expect(result.isValid).toBe(false);
      expect(result.error).toMatch(/closes too early|closed/i);
    });
  });
});

// ---------------------------------------------------------------------------
// DoD 3: Presets load cleanly into planner state
// ---------------------------------------------------------------------------
describe('DoD 3: Presets load cleanly into planner state', () => {
  beforeEach(() => {
    useAppStore.getState().resetAll();
  });

  it('generates a pure state snapshot using loadPresetIntoPlannerState', () => {
    const preset = getHopPresetById('powai_lakefront_skyline')!;
    const snapshot = loadPresetIntoPlannerState(preset);

    expect(snapshot.hopVenueIds).toEqual([
      'mock_v_powai_lake_brewery',
      'mock_v_powai_tech_park_pub',
      'mock_v_powai_hilltop_lounge',
    ]);
    expect(snapshot.selectedHopPresetId).toBe('powai_lakefront_skyline');
    expect(snapshot.activeZoneId).toBe('powai');
    expect(snapshot.activeTab).toBe('hop');
    expect(snapshot.hopTravelMode).toBe('walk');
    expect(snapshot.hopDwellMinutes).toBe(60);
  });

  it('loads a HopPreset object cleanly into Zustand planner store', () => {
    const preset = getHopPresetById('bandra_craft_sunset')!;
    useAppStore.getState().loadHopPreset(preset);

    const state = useAppStore.getState();
    expect(state.selectedHopPresetId).toBe('bandra_craft_sunset');
    expect(state.activeZoneId).toBe('bandra');
    expect(state.activeTab).toBe('hop');
    expect(state.hopVenueIds).toEqual([
      'mock_v_bandra_craft_taproom',
      'mock_v_bandra_rooftop_lounge',
      'mock_v_bandra_irish_pub',
    ]);
    expect(state.hopTravelMode).toBe('walk');
    expect(state.hopDwellMinutes).toBe(60);
  });

  it('loads a preset cleanly by preset ID string into Zustand planner store', () => {
    useAppStore.getState().loadHopPreset('lower_parel_mill_district');

    const state = useAppStore.getState();
    expect(state.selectedHopPresetId).toBe('lower_parel_mill_district');
    expect(state.activeZoneId).toBe('lower-parel');
    expect(state.activeTab).toBe('hop');
    expect(state.hopVenueIds).toEqual([
      'mock_v_lower_parel_craft_brewery',
      'mock_v_lower_parel_social_loft',
      'mock_v_lower_parel_hotel_rooftop',
    ]);
  });

  it('cleans up planner state when resetAll is triggered', () => {
    useAppStore.getState().loadHopPreset('andheri_brews_beats');
    expect(useAppStore.getState().hopVenueIds.length).toBe(3);

    useAppStore.getState().resetAll();

    const state = useAppStore.getState();
    expect(state.hopVenueIds).toEqual([]);
    expect(state.selectedHopPresetId).toBeNull();
    expect(state.activeTab).toBe('explore');
    expect(state.activeZoneId).toBeNull();
  });
});
