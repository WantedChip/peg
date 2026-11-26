/**
 * src/app/ui/HopTimeline.tsx
 *
 * Itinerary timeline view for Peg's Hop Route Planner (v0.6.3).
 *
 * Coordinates:
 * - Step-by-step crawl timeline showing arrival time (ETA), dwell window, and departure.
 * - Reordering steppers (move up / move down) and stop removal actions.
 * - Stop dwell time adjusters (+/- 15 min steps).
 * - Real-time happy hour overlap indicators and operating hours violation warnings.
 * - Travel leg connectors between stops with distance and estimated travel duration.
 * - Travel mode toggle (walking / cab).
 *
 * Adheres to:
 * - G1: Never Fabricate Data.
 * - G8: Time is Asia/Kolkata (IST = UTC+05:30).
 * - G12: Replaceable UI presentation component.
 */

import React from 'react';
import type { HopStop, HopVenueInput, TravelMode } from '../../core/hop';
import { getVenueDisplayName } from '../../core/hop';
import {
  AlertIcon,
  BoltIcon,
  CarIcon,
  ClockIcon,
  CloseIcon,
  GlassIcon,
  MapIcon,
  PinIcon,
  RulerIcon,
  WalkIcon,
} from './icons';
import styles from './HopTimeline.module.css';

export interface HopTimelineProps {
  stops: HopStop[];
  travelMode?: TravelMode;
  onTravelModeChange?: (mode: TravelMode) => void;
  onMoveStopUp?: (index: number) => void;
  onMoveStopDown?: (index: number) => void;
  onRemoveStop?: (index: number) => void;
  onDwellChange?: (index: number, newDwellMinutes: number) => void;
  onSelectVenue?: (venue: HopVenueInput) => void;
  totalTravelMinutes?: number;
  totalDistanceKm?: number;
  happyHourStopCount?: number;
  isValid?: boolean;
  error?: string;
  className?: string;
  'data-testid'?: string;
}

/**
 * Formats distance in km or meters.
 */
function formatDistance(distanceKm: number): string {
  if (distanceKm < 1) {
    return `${Math.round(distanceKm * 1000)} m`;
  }
  return `${distanceKm.toFixed(1)} km`;
}

export const HopTimeline: React.FC<HopTimelineProps> = ({
  stops,
  travelMode = 'walk',
  onTravelModeChange,
  onMoveStopUp,
  onMoveStopDown,
  onRemoveStop,
  onDwellChange,
  onSelectVenue,
  totalTravelMinutes = 0,
  totalDistanceKm = 0,
  happyHourStopCount = 0,
  isValid = true,
  error,
  className = '',
  'data-testid': testId = 'hop-timeline',
}) => {
  if (stops.length === 0) {
    return (
      <div
        className={`${styles.container} ${className}`.trim()}
        data-testid={testId}
      >
        <div className={styles.emptyState} data-testid="timeline-empty">
          <span className={styles.emptyIcon} aria-hidden="true">
            <MapIcon size={28} />
          </span>
          <h4 className={styles.emptyTitle}>No stops in crawl</h4>
          <p className={styles.emptyText}>
            Select 2 to 5 stops, choose a curated neighbourhood preset, or roll
            a random crawl to view your optimized itinerary.
          </p>
        </div>
      </div>
    );
  }

  return (
    <section
      className={`${styles.container} ${className}`.trim()}
      data-testid={testId}
      aria-label="Crawl itinerary timeline"
    >
      {/* Timeline Header: Travel Mode Selector & Aggregate Stats */}
      <div className={styles.timelineHeader}>
        <div className={styles.modeToggleRow}>
          <span className={styles.modeLabel} id="travel-mode-label">
            Travel Mode:
          </span>
          <div
            className={styles.modeButtonGroup}
            role="radiogroup"
            aria-labelledby="travel-mode-label"
          >
            <button
              type="button"
              role="radio"
              aria-checked={travelMode === 'walk'}
              tabIndex={travelMode === 'walk' ? 0 : -1}
              className={`${styles.modeButton} ${
                travelMode === 'walk' ? styles.modeButtonActive : ''
              }`}
              onClick={() => onTravelModeChange?.('walk')}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  onTravelModeChange?.('cab');
                }
              }}
              data-testid="mode-walk-btn"
            >
              <WalkIcon size={14} />
              <span>Walk</span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={travelMode === 'cab'}
              tabIndex={travelMode === 'cab' ? 0 : -1}
              className={`${styles.modeButton} ${
                travelMode === 'cab' ? styles.modeButtonActive : ''
              }`}
              onClick={() => onTravelModeChange?.('cab')}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  onTravelModeChange?.('walk');
                }
              }}
              data-testid="mode-cab-btn"
            >
              <CarIcon size={14} />
              <span>Cab</span>
            </button>
          </div>
        </div>

        <div className={styles.statsBar} data-testid="timeline-stats-bar">
          <span className={styles.statItem}>
            <span className={styles.statIcon} aria-hidden="true">
              <PinIcon size={13} />
            </span>
            {stops.length} Stops
          </span>
          <span className={styles.statItem}>
            <span className={styles.statIcon} aria-hidden="true">
              <ClockIcon size={13} />
            </span>
            ~{totalTravelMinutes} min travel
          </span>
          <span className={styles.statItem}>
            <span className={styles.statIcon} aria-hidden="true">
              <RulerIcon size={13} />
            </span>
            {totalDistanceKm.toFixed(1)} km
          </span>
          {happyHourStopCount > 0 && (
            <span className={styles.statItem}>
              <span className={styles.statIcon} aria-hidden="true">
                <GlassIcon size={13} />
              </span>
              {happyHourStopCount} Happy Hour
              {happyHourStopCount > 1 ? 's' : ''}
            </span>
          )}
        </div>
      </div>

      {/* Diagnostic Warning Alert if constraints violated */}
      {!isValid && error && (
        <div
          className={styles.errorBanner}
          role="alert"
          data-testid="timeline-error-banner"
        >
          <AlertIcon size={15} />
          <span>{error}</span>
        </div>
      )}

      {/* Step-by-Step Stops & Travel Leg Connectors */}
      <ol className={styles.timelineList}>
        {stops.map((stop, index) => {
          const venueName = getVenueDisplayName(stop.venue);
          const isFirst = index === 0;
          const isLast = index === stops.length - 1;

          // Next leg travel details (from stop.travelFromPrevious on next stop)
          const nextStop = !isLast ? stops[index + 1] : null;
          const nextTravel = nextStop?.travelFromPrevious;

          return (
            <li
              key={`${stop.venue.id}-${index}`}
              className={styles.timelineItem}
              data-testid={`timeline-item-${index}`}
            >
              <article
                className={`${styles.stopCard} ${
                  stop.isViolatingHours ? styles.stopCardViolation : ''
                }`}
                data-testid={`stop-card-${index}`}
              >
                {/* Header: Number Badge, Venue Title & Controls */}
                <div className={styles.stopCardHeader}>
                  <div className={styles.stopTitleGroup}>
                    <span
                      className={styles.stopBadge}
                      aria-label={`Stop number ${index + 1}`}
                    >
                      {index + 1}
                    </span>
                    <button
                      type="button"
                      className={styles.venueButton}
                      onClick={() => onSelectVenue?.(stop.venue)}
                      aria-label={`View details for ${venueName}`}
                    >
                      {venueName}
                    </button>
                  </div>

                  <div
                    className={styles.stopControls}
                    aria-label={`Actions for ${venueName}`}
                  >
                    <button
                      type="button"
                      className={styles.controlButton}
                      onClick={() => onMoveStopUp?.(index)}
                      disabled={isFirst}
                      aria-label={`Move ${venueName} earlier in crawl`}
                      data-testid={`move-up-btn-${index}`}
                    >
                      ▲
                    </button>
                    <button
                      type="button"
                      className={styles.controlButton}
                      onClick={() => onMoveStopDown?.(index)}
                      disabled={isLast}
                      aria-label={`Move ${venueName} later in crawl`}
                      data-testid={`move-down-btn-${index}`}
                    >
                      ▼
                    </button>
                    <button
                      type="button"
                      className={`${styles.controlButton} ${styles.removeButton}`}
                      onClick={() => onRemoveStop?.(index)}
                      aria-label={`Remove ${venueName} from crawl`}
                      data-testid={`remove-stop-btn-${index}`}
                    >
                      <CloseIcon size={14} />
                    </button>
                  </div>
                </div>

                {/* Timing Row: Arrival, Dwell Adjuster, Departure */}
                <div className={styles.timingRow}>
                  <div className={styles.timingBlock}>
                    <span className={styles.timingLabel}>ETA</span>
                    <span className={styles.timingValue}>
                      {stop.arrivalFormatted}
                    </span>
                  </div>

                  <div className={styles.timingBlock}>
                    <span className={styles.timingLabel}>Dwell Window</span>
                    <div className={styles.dwellStepper}>
                      <button
                        type="button"
                        className={styles.dwellButton}
                        onClick={() =>
                          onDwellChange?.(
                            index,
                            Math.max(15, stop.dwellMinutes - 15)
                          )
                        }
                        disabled={stop.dwellMinutes <= 15}
                        aria-label={`Decrease dwell time at ${venueName}`}
                        data-testid={`dwell-decrease-${index}`}
                      >
                        -
                      </button>
                      <span className={styles.timingValue}>
                        {stop.dwellMinutes}m
                      </span>
                      <button
                        type="button"
                        className={styles.dwellButton}
                        onClick={() =>
                          onDwellChange?.(
                            index,
                            Math.min(180, stop.dwellMinutes + 15)
                          )
                        }
                        disabled={stop.dwellMinutes >= 180}
                        aria-label={`Increase dwell time at ${venueName}`}
                        data-testid={`dwell-increase-${index}`}
                      >
                        +
                      </button>
                    </div>
                  </div>

                  <div className={styles.timingBlock}>
                    <span className={styles.timingLabel}>Depart</span>
                    <span className={styles.timingValue}>
                      {stop.departureFormatted}
                    </span>
                  </div>
                </div>

                {/* Badges: Happy Hour overlap & Hours violations */}
                {(stop.happyHourActive || stop.isViolatingHours) && (
                  <div className={styles.badgeRow}>
                    {stop.happyHourActive && (
                      <span
                        className={styles.happyHourBadge}
                        data-testid={`happy-hour-badge-${index}`}
                      >
                        <BoltIcon size={12} />
                        <span>Happy Hour Active</span>
                      </span>
                    )}
                    {stop.happyHourSummary && (
                      <p className={styles.happyHourSummary}>
                        {stop.happyHourSummary}
                      </p>
                    )}
                    {stop.isViolatingHours && (
                      <div
                        className={styles.violationAlert}
                        role="alert"
                        data-testid={`hours-violation-${index}`}
                      >
                        <AlertIcon size={14} />
                        <span>
                          {stop.violationReason ||
                            'Closes before or during visit'}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </article>

              {/* Travel Leg Connector to next stop */}
              {!isLast && (
                <div
                  className={styles.travelLeg}
                  data-testid={`travel-leg-${index}`}
                  aria-label={`Travel to stop ${index + 2}`}
                >
                  <div
                    className={styles.travelConnectorLine}
                    aria-hidden="true"
                  />
                  <div className={styles.travelPill}>
                    <span className={styles.travelPillIcon} aria-hidden="true">
                      {travelMode === 'cab' ? <CarIcon size={13} /> : <WalkIcon size={13} />}
                    </span>
                    <span>
                      {nextTravel
                        ? `~${nextTravel.durationMinutes} min (${formatDistance(
                            nextTravel.distanceKm
                          )})`
                        : `${travelMode === 'cab' ? 'Cab' : 'Walk'} to stop ${
                            index + 2
                          }`}
                    </span>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
};

export default HopTimeline;
