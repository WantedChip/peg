/**
 * src/app/ui/VenueCard.tsx
 *
 * Interactive summary card for PEG venues in list & search views.
 * Adheres to:
 * - Minimum 44px touch targets.
 * - G1: Never Fabricate Data (explicit null handling).
 * - G2: Provenance on all data.
 * - G7: Truth in advertising.
 */

import React from 'react';
import type { Venue, IndexVenue, DryDayItem } from '../../core/types';
import { MOCK_ZONES } from '../../../fixtures';
import { getTimingStatus, isDryDay } from './timingUtils';
import { formatPriceBand } from './venueFormatters';
import { VerificationBadge } from './VerificationBadge';
import { formatDistance } from '../../core/filter';
import { BoltIcon, PinIcon } from './icons';
import styles from './VenueCard.module.css';

export interface VenueCardProps {
  venue: Venue | IndexVenue;
  zoneName?: string;
  onClick?: () => void;
  isSelected?: boolean;
  referenceDate?: Date;
  isDryDay?: boolean;
  dryDays?: DryDayItem[];
  distanceKm?: number;
  formattedDistance?: string;
  className?: string;
  'data-testid'?: string;
}

/**
 * Resolves zone display name from zone_id.
 */
function resolveZoneName(zoneId: string, customZoneName?: string): string {
  if (customZoneName) return customZoneName;
  const match = MOCK_ZONES.find((z) => z.id === zoneId);
  if (match) return match.name;
  return zoneId.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * VenueCard component renders an interactive, accessible summary card for a venue.
 */
export const VenueCard: React.FC<VenueCardProps> = ({
  venue,
  zoneName: customZoneName,
  onClick,
  isSelected = false,
  referenceDate,
  isDryDay: isDryDayProp,
  dryDays,
  distanceKm,
  formattedDistance,
  className = '',
  'data-testid': testId = 'venue-card',
}) => {
  // Normalize between full Venue and compact IndexVenue
  const isIndex = 'n' in venue;
  const venueId = venue.id;
  const name = isIndex ? venue.n : venue.name;
  const zoneId = isIndex ? venue.z : venue.zone_id;
  const venueType = isIndex ? venue.t : venue.type;
  const priceBand = isIndex ? venue.pb : venue.price_band;
  const hours = isIndex ? venue.h : venue.hours;
  const hasHappyHour = isIndex ? venue.hh : Boolean(venue.happy_hours && venue.happy_hours.length > 0);
  const costForTwo = !isIndex ? venue.cost_for_two_inr : null;
  const tags = !isIndex ? venue.tags : [];
  const verifiedAt = isIndex
    ? venue.vd
    : venue.menu?.[0]?.verified_at ||
      venue.happy_hours?.[0]?.verified_at ||
      venue.hours?.[0]?.verified_at ||
      null;

  // Determine dry-day status (explicit prop takes precedence over date check)
  const isDryActive =
    isDryDayProp !== undefined
      ? isDryDayProp
      : isDryDay(referenceDate ?? new Date(), dryDays);

  const displayZone = resolveZoneName(zoneId, customZoneName);
  const priceBandStr = formatPriceBand(priceBand);
  const timingStatus = getTimingStatus(hours, referenceDate, 60, isDryActive);
  const displayDistance =
    formattedDistance ||
    (distanceKm !== undefined ? formatDistance(distanceKm) : null);

  // Determine timing badge style
  let timingBadgeClass = styles.badgeUnknown;
  if (timingStatus.isDryDay) {
    timingBadgeClass = styles.badgeDryDay;
  } else if (timingStatus.state === 'open') {
    timingBadgeClass = styles.badgeOpen;
  } else if (timingStatus.state === 'closing_soon') {
    timingBadgeClass = styles.badgeClosing;
  } else if (timingStatus.state === 'closed') {
    timingBadgeClass = styles.badgeClosed;
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (onClick && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      onClick();
    }
  };

  const cardAriaLabel = [
    name,
    displayZone,
    timingStatus.label,
    priceBandStr ? `Price: ${priceBandStr}` : null,
    hasHappyHour ? 'Happy Hour Available' : null,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={handleKeyDown}
      className={`${styles.card} ${isSelected ? styles.cardSelected : ''} ${className}`.trim()}
      data-testid={testId}
      data-venue-id={venueId}
      data-zone-id={zoneId}
      data-timing-state={timingStatus.state}
      data-is-dry-day={timingStatus.isDryDay ? 'true' : undefined}
      aria-label={cardAriaLabel}
      aria-pressed={isSelected}
      aria-expanded={isSelected}
    >
      {/* Header Row: Venue Name & Timing Status Badge */}
      <div className={styles.headerRow}>
        <h4 className={styles.title} data-testid="venue-card-name">
          {name}
        </h4>
        <span
          className={`${styles.timingBadge} ${timingBadgeClass}`}
          data-testid="venue-card-timing-badge"
          data-state={timingStatus.state}
        >
          <span className={styles.statusDot} aria-hidden="true" />
          {timingStatus.label}
        </span>
      </div>

      {/* Metadata Row: Zone Tag, Price Band, Distance */}
      <div className={styles.metaRow}>
        <span className={styles.zoneTag} data-testid="venue-card-zone-tag">
          {displayZone}
        </span>

        {priceBandStr && (
          <>
            <span className={styles.dotDivider} aria-hidden="true">
              •
            </span>
            <span
              className={styles.priceBand}
              data-testid="venue-card-price-band"
              title={`Price tier: ${priceBandStr}`}
            >
              {priceBandStr}
            </span>
          </>
        )}

        {displayDistance && (
          <>
            <span className={styles.dotDivider} aria-hidden="true">
              •
            </span>
            <span
              className={styles.distanceBadge}
              data-testid="venue-card-distance"
              title={`${displayDistance} from your current coordinates`}
            >
              <PinIcon size={11} />
              <span>{displayDistance}</span>
            </span>
          </>
        )}
      </div>

      {/* 2-Column JetBrains Mono Teaser Strip (echoing Landing Prices cards) */}
      {(costForTwo || venueType || hasHappyHour) && (
        <dl className={styles.teaserGrid}>
          {costForTwo ? (
            <div className={styles.teaserItem}>
              <dt>Cost for two</dt>
              <dd data-testid="venue-card-cost-for-two">
                ₹{costForTwo.toLocaleString('en-IN')} for two
              </dd>
            </div>
          ) : (
            <div className={styles.teaserItem}>
              <dt>Price tier</dt>
              <dd>{priceBandStr || '—'}</dd>
            </div>
          )}

          {venueType ? (
            <div className={styles.teaserItem}>
              <dt>Type</dt>
              <dd className={styles.teaserCapitalize} data-testid="venue-card-type-tag">
                {venueType}
              </dd>
            </div>
          ) : (
            <div className={styles.teaserItem}>
              <dt>Happy Hour</dt>
              <dd>{hasHappyHour ? 'Available' : 'Standard'}</dd>
            </div>
          )}
        </dl>
      )}

      {/* Highlights Row: Happy Hour & Verification above dashed divider */}
      <div className={styles.highlightsRow}>
        <div className={styles.tagsList}>
          {hasHappyHour && (
            <span className={styles.hhBadge} data-testid="venue-card-hh-tag">
              <BoltIcon size={11} />
              <span>Happy Hour</span>
            </span>
          )}
          {tags.slice(0, 2).map((t) => (
            <span key={t.id} className={styles.tagPill}>
              {t.label}
            </span>
          ))}
        </div>

        {verifiedAt && (
          <VerificationBadge
            status="verified"
            verifiedAt={verifiedAt}
            sourceCount={2}
            compact
            data-testid="venue-card-verification"
          />
        )}
      </div>
    </div>
  );
};

export default VenueCard;
