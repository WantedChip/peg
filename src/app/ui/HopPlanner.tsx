/**
 * src/app/ui/HopPlanner.tsx
 *
 * Interactive Hop Route Planner Screen for PEG (v0.6.3).
 *
 * Coordinates:
 * - Crawl setup: pick 2 to 5 stops, choose from 8 curated neighbourhood presets, or roll a random crawl.
 * - Stop management: add stops, reorder (up/down steppers), optimize sequence order, and adjust dwell time.
 * - Timeline View: renders HopTimeline with ETAs, dwell windows, happy hour overlaps, and travel estimates.
 * - External Navigation: "Open in Google Maps" action button using buildGoogleMapsDirUrl.
 * - Ride-Home Handoff: end-of-night Uber, Ola, and transit links from the crawl's final stop.
 * - Zustand Store Integration: syncs hopVenueIds, selectedHopPresetId, hopTravelMode, and hopDwellMinutes.
 *
 * Adheres to:
 * - G1: Never Fabricate Data.
 * - G8: Time is Asia/Kolkata (IST = UTC+05:30).
 * - G12: Replaceable UI presentation architecture.
 */

import React, { useState, useMemo, useCallback } from 'react';
import type { Venue, DryDayItem } from '../../core/types';
import { MOCK_VENUES } from '../../../fixtures';
import { useAppStore } from '../state/store';
import {
  solveHopRoute,
  optimizeHopOrder,
  computeTotalRouteDistanceKm,
  MAX_HOP_VENUES,
  MIN_HOP_VENUES,
  DEFAULT_DWELL_MINUTES,
  getVenueDisplayName,
  type TravelMode,
  type HopVenueInput,
  type HopRouteResult,
  type HopStop,
} from '../../core/hop';
import {
  getCuratedHopPresets,
  getHopPresetById,
  generateRandomHop,
} from '../../core/hopPresets';
import {
  buildGoogleMapsDirUrl,
  buildRideHomeHint,
} from '../../core/mapsUrl';
import { type SharedHopPlan } from '../../core/shareLink';
import { HopTimeline } from './HopTimeline';
import { ShareModal } from './ShareModal';
import { BoltIcon, CarIcon, DiceIcon, LinkIcon, MapIcon } from './icons';
import styles from './HopPlanner.module.css';

export interface HopPlannerProps {
  venues?: Venue[];
  dryDays?: DryDayItem[];
  referenceDate?: Date;
  initialVenueIds?: string[];
  initialPresetId?: string | null;
  initialTravelMode?: TravelMode;
  initialDwellMinutes?: number;
  onSelectVenue?: (venue: Venue) => void;
  className?: string;
  'data-testid'?: string;
}

export const HopPlanner: React.FC<HopPlannerProps> = ({
  venues = MOCK_VENUES,
  dryDays,
  referenceDate,
  initialVenueIds,
  initialPresetId,
  initialTravelMode,
  initialDwellMinutes,
  onSelectVenue,
  className = '',
  'data-testid': testId = 'hop-planner',
}) => {
  // 1. Zustand Store State & Actions
  const storeVenueIds = useAppStore((state) => state.hopVenueIds);
  const setStoreVenueIds = useAppStore((state) => state.setHopVenueIds);
  const clearStoreVenues = useAppStore((state) => state.clearHopVenues);
  const storePresetId = useAppStore((state) => state.selectedHopPresetId);
  const setStorePresetId = useAppStore((state) => state.setSelectedHopPresetId);
  const storeTravelMode = useAppStore((state) => state.hopTravelMode);
  const setStoreTravelMode = useAppStore((state) => state.setHopTravelMode);
  const storeDwellMinutes = useAppStore((state) => state.hopDwellMinutes);
  const setStoreDwellMinutes = useAppStore((state) => state.setHopDwellMinutes);
  const loadStorePreset = useAppStore((state) => state.loadHopPreset);
  const activeZoneId = useAppStore((state) => state.activeZoneId);

  // 2. Active Planner State (Store with optional initial overrides)
  const [localVenueIds, setLocalVenueIds] = useState<string[] | null>(
    initialVenueIds ?? null
  );
  const [localPresetId, setLocalPresetId] = useState<string | null>(
    initialPresetId ?? null
  );
  const [localTravelMode, setLocalTravelMode] = useState<TravelMode | null>(
    initialTravelMode ?? null
  );
  const [localDwellMinutes, setLocalDwellMinutes] = useState<number | null>(
    initialDwellMinutes ?? null
  );
  const [isShareModalOpen, setIsShareModalOpen] = useState<boolean>(false);

  const hopVenueIds = localVenueIds ?? storeVenueIds;
  const selectedPresetId = localPresetId ?? storePresetId;
  const travelMode = localTravelMode ?? storeTravelMode;
  const dwellMinutes = localDwellMinutes ?? storeDwellMinutes;

  const currentHopPlan: SharedHopPlan = useMemo(
    () => ({
      type: 'hop',
      venueIds: [...hopVenueIds],
      zoneId: activeZoneId ?? undefined,
      travelMode,
      dwellMinutes,
      presetId: selectedPresetId ?? undefined,
    }),
    [hopVenueIds, activeZoneId, travelMode, dwellMinutes, selectedPresetId]
  );

  const setHopVenueIds = useCallback(
    (ids: string[]) => {
      setLocalVenueIds(ids);
      setStoreVenueIds(ids);
    },
    [setStoreVenueIds]
  );

  const setSelectedPresetId = useCallback(
    (presetId: string | null) => {
      setLocalPresetId(presetId);
      setStorePresetId(presetId);
    },
    [setStorePresetId]
  );

  const setTravelMode = useCallback(
    (mode: TravelMode) => {
      setLocalTravelMode(mode);
      setStoreTravelMode(mode);
    },
    [setStoreTravelMode]
  );

  const setDwellMinutes = useCallback(
    (minutes: number) => {
      setLocalDwellMinutes(minutes);
      setStoreDwellMinutes(minutes);
    },
    [setStoreDwellMinutes]
  );

  // 3. Candidate Venue Dropdown selection
  const [selectedCandidateId, setSelectedCandidateId] = useState<string>('');

  // 4. Resolve Curated Presets
  const curatedPresets = useMemo(() => getCuratedHopPresets(), []);
  const activePreset = useMemo(
    () => (selectedPresetId ? getHopPresetById(selectedPresetId) : null),
    [selectedPresetId]
  );

  // 5. Filter available candidates for the Add Stop picker
  const candidateVenues = useMemo(() => {
    return venues.filter((v) => !hopVenueIds.includes(v.id));
  }, [venues, hopVenueIds]);

  // 6. Map hopVenueIds to HopVenueInput objects
  const venuesMap = useMemo(() => {
    const map = new Map<string, Venue>();
    for (const v of venues) {
      map.set(v.id, v);
    }
    return map;
  }, [venues]);

  const orderedVenues: HopVenueInput[] = useMemo(() => {
    return hopVenueIds
      .map((id) => venuesMap.get(id))
      .filter((v): v is Venue => Boolean(v))
      .map((v) => ({
        id: v.id,
        name: v.name,
        lat: v.lat,
        lng: v.lng,
        hours: v.hours,
        happy_hours: v.happy_hours,
        type: v.type,
        address: v.address,
        zone_id: v.zone_id,
      }));
  }, [hopVenueIds, venuesMap]);

  // Check if today is a dry day
  const isDryDay = useMemo(() => {
    if (!dryDays || dryDays.length === 0) return false;
    const now = referenceDate ?? new Date();
    const dateStr = now.toISOString().slice(0, 10);
    return dryDays.some((dd) => dd.date === dateStr);
  }, [dryDays, referenceDate]);

  // 7. Solve route preserving current user sequence
  const routeResult: HopRouteResult = useMemo(() => {
    if (orderedVenues.length < MIN_HOP_VENUES) {
      // 1 stop case: construct single stop timeline preview
      if (orderedVenues.length === 1) {
        const single = orderedVenues[0];
        const dummyStop: HopStop = {
          venue: single,
          order: 0,
          arrivalTime: { dow: 5, minutes: 1080 },
          arrivalFormatted: '06:00 PM',
          departureTime: {
            dow: 5,
            minutes: 1080 + (dwellMinutes || DEFAULT_DWELL_MINUTES),
          },
          departureFormatted: '07:00 PM',
          dwellMinutes: dwellMinutes || DEFAULT_DWELL_MINUTES,
          happyHourActive: false,
          isViolatingHours: false,
        };
        return {
          isValid: true,
          stops: [dummyStop],
          totalTravelMinutes: 0,
          totalDistanceKm: 0,
          mode: travelMode,
          happyHourStopCount: 0,
          score: 0,
          evaluatedPermutationsCount: 1,
        };
      }
      return {
        isValid: false,
        stops: [],
        totalTravelMinutes: 0,
        totalDistanceKm: 0,
        mode: travelMode,
        happyHourStopCount: 0,
        score: 0,
        evaluatedPermutationsCount: 0,
        error: 'Pick at least 2 stops to calculate crawl itinerary.',
      };
    }

    return solveHopRoute(orderedVenues, {
      startTime: referenceDate,
      mode: travelMode,
      dwellMinutes,
      isDryDay,
      preserveOrder: true,
    });
  }, [orderedVenues, travelMode, dwellMinutes, isDryDay, referenceDate]);

  // 8. Stop Manipulation Handlers
  const handleMoveStopUp = useCallback(
    (index: number) => {
      if (index <= 0) return;
      const next = [...hopVenueIds];
      const temp = next[index - 1];
      next[index - 1] = next[index];
      next[index] = temp;
      setHopVenueIds(next);
      setSelectedPresetId(null); // Custom sequence
    },
    [hopVenueIds, setHopVenueIds, setSelectedPresetId]
  );

  const handleMoveStopDown = useCallback(
    (index: number) => {
      if (index >= hopVenueIds.length - 1) return;
      const next = [...hopVenueIds];
      const temp = next[index + 1];
      next[index + 1] = next[index];
      next[index] = temp;
      setHopVenueIds(next);
      setSelectedPresetId(null);
    },
    [hopVenueIds, setHopVenueIds, setSelectedPresetId]
  );

  const handleRemoveStop = useCallback(
    (index: number) => {
      const next = hopVenueIds.filter((_, i) => i !== index);
      setHopVenueIds(next);
      setSelectedPresetId(null);
    },
    [hopVenueIds, setHopVenueIds, setSelectedPresetId]
  );

  const handleAddStop = useCallback(() => {
    if (!selectedCandidateId) return;
    if (hopVenueIds.length >= MAX_HOP_VENUES) return;
    if (hopVenueIds.includes(selectedCandidateId)) return;

    const next = [...hopVenueIds, selectedCandidateId];
    setHopVenueIds(next);
    setSelectedCandidateId('');
    setSelectedPresetId(null);
  }, [
    selectedCandidateId,
    hopVenueIds,
    setHopVenueIds,
    setSelectedPresetId,
  ]);

  const optimizationAnalysis = useMemo(() => {
    if (orderedVenues.length < 3) {
      return { shouldSuggest: false, savingsPct: 0, optimalIds: [] as string[] };
    }
    const currentDist = computeTotalRouteDistanceKm(orderedVenues);
    const optimalStops = optimizeHopOrder(orderedVenues, { lockFirst: true });
    const optimalDist = computeTotalRouteDistanceKm(optimalStops);
    const optimalIds = optimalStops.map((s) => s.id);
    const changed = optimalIds.some((id, idx) => id !== orderedVenues[idx]?.id);
    const savingsRatio = currentDist > 0 ? (currentDist - optimalDist) / currentDist : 0;
    return {
      shouldSuggest: changed && savingsRatio > 0.15,
      savingsPct: Math.round(savingsRatio * 100),
      optimalIds,
    };
  }, [orderedVenues]);

  const handleOptimizeOrder = useCallback(() => {
    if (orderedVenues.length < MIN_HOP_VENUES) return;
    if (optimizationAnalysis.shouldSuggest && optimizationAnalysis.optimalIds.length > 0) {
      setHopVenueIds(optimizationAnalysis.optimalIds);
      setSelectedPresetId(null);
      return;
    }

    const optimal = solveHopRoute(orderedVenues, {
      startTime: referenceDate,
      mode: travelMode,
      dwellMinutes,
      isDryDay,
      preserveOrder: false,
    });

    if (optimal.stops.length > 0) {
      const optimizedIds = optimal.stops.map((s) => s.venue.id);
      setHopVenueIds(optimizedIds);
      setSelectedPresetId(null);
    }
  }, [
    orderedVenues,
    optimizationAnalysis,
    referenceDate,
    travelMode,
    dwellMinutes,
    isDryDay,
    setHopVenueIds,
    setSelectedPresetId,
  ]);

  const handleClearCrawl = useCallback(() => {
    setLocalVenueIds([]);
    setLocalPresetId(null);
    clearStoreVenues();
  }, [clearStoreVenues]);

  // Preset Selection Handler
  const handlePresetSelect = useCallback(
    (presetId: string) => {
      if (!presetId) {
        setSelectedPresetId(null);
        return;
      }
      const preset = getHopPresetById(presetId);
      if (!preset) return;

      loadStorePreset(preset);
      setLocalVenueIds([...preset.venueIds]);
      setLocalPresetId(preset.id);
      setLocalTravelMode(preset.recommendedMode);
      setLocalDwellMinutes(preset.defaultDwellMinutes);
    },
    [loadStorePreset, setSelectedPresetId]
  );

  // Random Crawl Generator Handler
  const handleRollRandomCrawl = useCallback(() => {
    // Determine seed venue: venue from active zone, or first available venue
    let seedVenue: Venue | undefined;
    if (activeZoneId) {
      seedVenue = venues.find((v) => v.zone_id === activeZoneId);
    }
    if (!seedVenue && venues.length > 0) {
      // Pick random venue
      const randIdx = Math.floor(Math.random() * venues.length);
      seedVenue = venues[randIdx];
    }
    if (!seedVenue) return;

    const result = generateRandomHop(venues, seedVenue.id, 3, 3.5, {
      mode: travelMode,
      dwellMinutes,
      isDryDay,
      startTime: referenceDate,
    });

    if (result.success && result.route && result.route.stops.length >= MIN_HOP_VENUES) {
      const randomVenueIds = result.route.stops.map((s) => s.venue.id);
      setHopVenueIds(randomVenueIds);
      setSelectedPresetId(null);
    }
  }, [
    activeZoneId,
    venues,
    travelMode,
    dwellMinutes,
    isDryDay,
    referenceDate,
    setHopVenueIds,
    setSelectedPresetId,
  ]);

  // Dwell Time Handler
  const handleDwellChange = useCallback(
    (_stopIndex: number, newDwellMinutes: number) => {
      setDwellMinutes(newDwellMinutes);
    },
    [setDwellMinutes]
  );

  // 9. External Navigation URLs (v0.6.2 & DoD 3)
  const googleMapsUrl = useMemo(() => {
    if (orderedVenues.length < MIN_HOP_VENUES) return '';
    return buildGoogleMapsDirUrl(orderedVenues, travelMode);
  }, [orderedVenues, travelMode]);

  // 10. Ride-Home Handoff for final stop
  const finalStop = useMemo(() => {
    if (orderedVenues.length === 0) return null;
    return orderedVenues[orderedVenues.length - 1];
  }, [orderedVenues]);

  const rideHomeHint = useMemo(() => {
    if (!finalStop) return null;
    return buildRideHomeHint(finalStop.lat, finalStop.lng, {
      venueName: getVenueDisplayName(finalStop),
      address: finalStop.address ?? undefined,
    });
  }, [finalStop]);

  return (
    <div
      className={`${styles.container} ${className}`.trim()}
      data-testid={testId}
    >
      {/* Header */}
      <div className={styles.header}>
        <span className={styles.eyebrow}>03 · CRAWL SOLVER · TRAVEL MATRIX</span>
        <h3 className={styles.title}>
          PLAN <em className={styles.titleAccent}>The Route.</em>
        </h3>
        <p className={styles.description}>
          Plan a seamless multi-stop pub crawl with live travel estimates,
          happy hour overlap detection, and verified operating hours.
        </p>
      </div>

      {/* Curated Presets & Random Roll Section */}
      <div className={styles.presetsSection} data-testid="presets-section">
        <div className={styles.sectionTitleRow}>
          <span className={styles.sectionTitle}>Curated Crawls &amp; Roll</span>
          <button
            type="button"
            className={styles.rollRandomButton}
            onClick={handleRollRandomCrawl}
            data-testid="roll-random-btn"
          >
            <DiceIcon size={14} />
            <span>Roll Random Crawl</span>
          </button>
        </div>

        <select
          className={styles.presetSelect}
          value={selectedPresetId || ''}
          onChange={(e) => handlePresetSelect(e.target.value)}
          aria-label="Select curated hop crawl preset"
          data-testid="preset-select"
        >
          <option value="">Custom Crawl ({hopVenueIds.length} stops)</option>
          {curatedPresets.map((preset) => (
            <option key={preset.id} value={preset.id}>
              {preset.title} ({preset.zoneName})
            </option>
          ))}
        </select>

        {activePreset && (
          <p
            className={styles.presetDescription}
            data-testid="active-preset-desc"
          >
            {activePreset.description}
          </p>
        )}
      </div>

      {/* Stops Manager & Controls Toolbar */}
      <div className={styles.toolbar} data-testid="stops-toolbar">
        <div className={styles.venuePickerRow}>
          <select
            className={styles.venueSelect}
            value={selectedCandidateId}
            onChange={(e) => setSelectedCandidateId(e.target.value)}
            disabled={hopVenueIds.length >= MAX_HOP_VENUES}
            aria-label="Select venue to add to crawl"
            data-testid="venue-candidate-select"
          >
            <option value="">
              {hopVenueIds.length >= MAX_HOP_VENUES
                ? `Max ${MAX_HOP_VENUES} stops reached`
                : 'Select venue to add...'}
            </option>
            {candidateVenues.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name} ({v.zone_id ? v.zone_id.toUpperCase() : 'MMR'})
              </option>
            ))}
          </select>

          <button
            type="button"
            className={styles.addButton}
            onClick={handleAddStop}
            disabled={
              !selectedCandidateId || hopVenueIds.length >= MAX_HOP_VENUES
            }
            aria-label="Add stop to crawl"
            data-testid="add-stop-btn"
          >
            + Add Stop
          </button>
        </div>

        <div className={styles.toolbarActions}>
          <button
            type="button"
            className={styles.actionButton}
            onClick={handleOptimizeOrder}
            disabled={orderedVenues.length < MIN_HOP_VENUES}
            aria-label="Optimize route stop order"
            data-testid="optimize-order-btn"
          >
            <BoltIcon size={13} />
            <span>Optimize Route</span>
          </button>

          <button
            type="button"
            className={styles.actionButton}
            onClick={() => setIsShareModalOpen(true)}
            disabled={hopVenueIds.length === 0}
            aria-label="Share crawl itinerary link"
            data-testid="share-crawl-btn"
          >
            <LinkIcon size={13} />
            <span>Share Crawl</span>
          </button>

          <button
            type="button"
            className={`${styles.actionButton} ${styles.clearButton}`}
            onClick={handleClearCrawl}
            disabled={hopVenueIds.length === 0}
            aria-label="Clear all stops from crawl"
            data-testid="clear-crawl-btn"
          >
            Clear All
          </button>
        </div>
      </div>

      {optimizationAnalysis.shouldSuggest && (
        <div
          className={styles.optimizeSuggestion}
          role="status"
          data-testid="optimize-route-suggestion"
        >
          <span className={styles.optimizeSuggestionText}>
            Reordering stops saves ~{optimizationAnalysis.savingsPct}% travel distance
          </span>
          <button
            type="button"
            className={styles.optimizeSuggestionBtn}
            onClick={() => {
              setHopVenueIds(optimizationAnalysis.optimalIds);
              setSelectedPresetId(null);
            }}
            data-testid="optimize-route-suggestion-btn"
          >
            Optimize Route
          </button>
        </div>
      )}

      {/* Itinerary Timeline */}
      <HopTimeline
        stops={routeResult.stops}
        travelMode={travelMode}
        onTravelModeChange={setTravelMode}
        onMoveStopUp={handleMoveStopUp}
        onMoveStopDown={handleMoveStopDown}
        onRemoveStop={handleRemoveStop}
        onDwellChange={handleDwellChange}
        onSelectVenue={(v) => {
          const matched = venues.find((venue) => venue.id === v.id);
          if (matched) onSelectVenue?.(matched);
        }}
        totalTravelMinutes={routeResult.totalTravelMinutes}
        totalDistanceKm={routeResult.totalDistanceKm}
        happyHourStopCount={routeResult.happyHourStopCount}
        isValid={routeResult.isValid}
        error={routeResult.error}
        data-testid="planner-timeline"
      />

      {/* Google Maps External Navigation Action Card */}
      <div className={styles.mapsActionCard} data-testid="maps-action-card">
        <div className={styles.mapsCardHeader}>
          <h4 className={styles.mapsCardTitle}>External Navigation</h4>
          <span className={styles.pillBadge}>GOOGLE MAPS</span>
        </div>

        {orderedVenues.length >= MIN_HOP_VENUES && googleMapsUrl ? (
          <a
            href={googleMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.openMapsButton}
            data-testid="open-google-maps-btn"
          >
            <MapIcon size={16} />
            <span>Open in Google Maps</span>
          </a>
        ) : (
          <button
            type="button"
            disabled
            className={`${styles.openMapsButton} ${styles.openMapsButtonDisabled}`}
            data-testid="open-google-maps-btn-disabled"
          >
            Pick at least 2 stops to navigate
          </button>
        )}

        <p className={styles.mapsHint}>
          Preserves all stops and travel mode in official Google Maps Universal
          URLs.
        </p>
      </div>

      {/* Ride-Home Handoff Card for the Final Stop */}
      {finalStop && rideHomeHint && (
        <div className={styles.rideHomeCard} data-testid="ride-home-card">
          <div className={styles.rideHomeHeader}>
            <h4 className={styles.rideHomeTitle}>
              <CarIcon size={15} />
              <span>Ride Home from {getVenueDisplayName(finalStop)}</span>
            </h4>
            <p className={styles.rideHomeSubtitle}>
              Pre-configured pickup coordinates for your final stop.
            </p>
          </div>

          <div className={styles.rideHomeButtonGroup}>
            <a
              href={rideHomeHint.uberUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.rideHomeButton}
              data-testid="ride-home-uber-btn"
            >
              Uber Ride
            </a>
            <a
              href={rideHomeHint.olaUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.rideHomeButton}
              data-testid="ride-home-ola-btn"
            >
              Ola Cabs
            </a>
            <a
              href={rideHomeHint.googleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.rideHomeButton}
              data-testid="ride-home-maps-btn"
            >
              Transit / Taxi
            </a>
          </div>
        </div>
      )}

      {/* Share Crawl Modal */}
      <ShareModal
        isOpen={isShareModalOpen}
        onClose={() => setIsShareModalOpen(false)}
        plan={currentHopPlan}
        title="Share Pub Crawl"
        data-testid="hop-share-modal"
      />
    </div>
  );
};

export default HopPlanner;
