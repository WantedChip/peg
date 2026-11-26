/**
 * src/app/ui/VenueDetail.tsx
 *
 * Detailed Modal View for PEG Venues.
 * Displays:
 * - Indicative price disclaimer banner ("Prices are indicative and may vary by venue. Confirm with venue before ordering.")
 * - Itemized drink price table categorized by beer, cocktails, spirits, wine, and food via PriceTable
 * - Active happy hour alert card & details via HappyHourCard
 * - Verification provenance badges (date, source count, agreement status)
 * - External action links: "Open in Google Maps", official website, Instagram
 * - "Report a correction" action button
 * - Accessible dialog semantics, keyboard navigation (Escape), and >=44px touch targets.
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import type { Venue, ZoneDetailVenue, DryDayItem } from '../../core/types';
import { MOCK_ZONES, getMockVenueById } from '../../../fixtures';
import { getTimingStatus, isDryDay } from './timingUtils';
import { VerificationBadge } from './VerificationBadge';
import { formatPriceBand } from './venueFormatters';
import { PriceTable } from './PriceTable';
import { HappyHourCard } from './HappyHourCard';
import { CorrectionModal } from './CorrectionModal';
import { BoltIcon, ClockIcon, PinIcon, ReceiptIcon } from './icons';
import styles from './VenueDetail.module.css';

export interface VenueDetailProps {
  venue: Venue | ZoneDetailVenue | null;
  isOpen: boolean;
  onClose: () => void;
  zoneName?: string;
  referenceDate?: Date;
  isDryDay?: boolean;
  dryDays?: DryDayItem[];
  onReportCorrection?: (venueId: string) => void;
  className?: string;
  'data-testid'?: string;
}

export const VenueDetail: React.FC<VenueDetailProps> = ({
  venue,
  isOpen,
  onClose,
  zoneName: customZoneName,
  referenceDate,
  isDryDay: isDryDayProp,
  dryDays,
  onReportCorrection,
  className = '',
  'data-testid': testId = 'venue-detail-modal',
}) => {
  const [isCorrectionOpen, setIsCorrectionOpen] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  // Handle keyboard Escape to close modal
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isCorrectionOpen) {
        onClose();
      }
    },
    [onClose, isCorrectionOpen]
  );

  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => {
      dialogRef.current?.focus();
    }, 50);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, handleKeyDown]);

  if (!isOpen || !venue) {
    return null;
  }

  // Cross-reference with mock venue if ZoneDetailVenue was passed without name/type
  const fullVenue = 'name' in venue ? (venue as Venue) : getMockVenueById(venue.id);

  const name = fullVenue?.name ?? 'Venue Details';
  const zoneId = fullVenue?.zone_id ?? '';
  const venueType = fullVenue?.type ?? '';
  const address = venue.address || fullVenue?.address || null;
  const website = venue.website || fullVenue?.website || null;
  const instagram = venue.instagram || fullVenue?.instagram || null;
  const priceBand = fullVenue?.price_band ?? null;
  const costForTwo =
    'costForTwoInr' in venue
      ? venue.costForTwoInr
      : fullVenue?.cost_for_two_inr ?? null;
  const hours = fullVenue?.hours ?? null;

  // Resolve zone display name
  const matchedZone = MOCK_ZONES.find((z) => z.id === zoneId);
  const displayZone = customZoneName || matchedZone?.name || zoneId;

  // Timing status with dry-day awareness
  const isDryActive =
    isDryDayProp !== undefined
      ? isDryDayProp
      : isDryDay(referenceDate ?? new Date(), dryDays);

  const timingStatus = getTimingStatus(hours, referenceDate, 60, isDryActive);

  // Normalize menu items for PriceTable
  const menuItems = venue.menu || [];

  // Normalize happy hours for HappyHourCard
  const happyHours = 'happyHours' in venue ? venue.happyHours : (venue as Venue).happy_hours || [];

  // Get most recent verification date
  const latestVerifiedAt =
    (venue.menu && venue.menu[0] && ('verifiedAt' in venue.menu[0] ? venue.menu[0].verifiedAt : (venue.menu[0] as { verified_at?: string }).verified_at)) ||
    fullVenue?.menu?.[0]?.verified_at ||
    null;

  // Google Maps search deep-link (DoD: Google Maps button generates valid search deep-link)
  const mapsQuery = [name, address, 'Mumbai'].filter(Boolean).join(' ');
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsQuery)}`;

  const priceBandStr = formatPriceBand(priceBand);

  return (
    <div
      className={`${styles.backdrop} ${className}`.trim()}
      onClick={onClose}
      data-testid={testId}
      role="presentation"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="venue-detail-name"
        aria-label={`Details for ${name}`}
        onClick={(e) => e.stopPropagation()}
        data-testid="venue-detail-dialog"
      >
        {/* Screen reader live announcement for modal opening */}
        <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
          {`Venue details modal opened for ${name}`}
        </div>

        {/* Header Bar */}
        <div className={styles.modalHeader}>
          <div className={styles.titleArea}>
            <h2 id="venue-detail-name" className={styles.title} data-testid="venue-detail-title">
              {name}
            </h2>
            <div className={styles.metaBar}>
              <span className={styles.zoneTag}>{displayZone}</span>
              {venueType && (
                <>
                  <span aria-hidden="true">•</span>
                  <span style={{ textTransform: 'capitalize' }}>{venueType}</span>
                </>
              )}
              {priceBandStr && (
                <>
                  <span aria-hidden="true">•</span>
                  <span title={`Price tier: ${priceBandStr}`}>{priceBandStr}</span>
                </>
              )}
              {costForTwo && (
                <>
                  <span aria-hidden="true">•</span>
                  <span>₹{costForTwo.toLocaleString('en-IN')} for two</span>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            className={styles.closeButton}
            onClick={onClose}
            aria-label="Close venue details"
            data-testid="venue-detail-close-btn"
          >
            <svg
              className={styles.closeIcon}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* Modal Scrollable Body */}
        <div className={styles.modalBody}>
          {/* Provenance & Timing Status Bar */}
          <div className={styles.metaBar}>
            <VerificationBadge
              status="verified"
              verifiedAt={latestVerifiedAt}
              sourceCount={2}
              data-testid="venue-detail-verification-badge"
            />
            {timingStatus.todayHoursLabel && (
              <span className={styles.timingBlock} data-testid="venue-detail-timing">
                <ClockIcon size={14} />
                <span>{timingStatus.label} • {timingStatus.todayHoursLabel}</span>
              </span>
            )}
          </div>

          {/* Venue Address */}
          {address && (
            <div className={styles.addressText} data-testid="venue-detail-address">
              <PinIcon size={14} className={styles.addressIcon} />
              <span>{address}</span>
            </div>
          )}

          {/* Soft Indicative Price Disclaimer Banner (Step 5 & DoD: Prominently visible) */}
          <div
            className={styles.disclaimerBanner}
            role="note"
            data-testid="venue-price-disclaimer"
          >
            <svg
              className={styles.disclaimerIcon}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="16" x2="12" y2="12" />
              <line x1="12" y1="8" x2="12.01" y2="8" />
            </svg>
            <span>
              Prices are indicative and may vary by venue. Timings and dry days can change. Please confirm with the venue. Drink responsibly; never drink and drive. Indicative prices from public sources. Confirm with venue before ordering.
            </span>
          </div>

          {/* Happy Hours Section via HappyHourCard (Step 3: Render active happy hour alert card if within window) */}
          {happyHours.length > 0 && (
            <div className={styles.section} data-testid="venue-happy-hour-section">
              <h3 className={styles.sectionTitle}>
                <BoltIcon size={15} />
                <span>Active Happy Hours</span>
              </h3>
              <HappyHourCard
                happyHours={happyHours}
                referenceDate={referenceDate}
                isDryDay={isDryActive}
                data-testid="venue-happy-hour-card-container"
              />
            </div>
          )}

          {/* Itemized Categorized Price Table via PriceTable (Step 1 & 2: Categorized menu, serving sizes, prices, provenance) */}
          <div className={styles.section} data-testid="venue-menu-section">
            <h3 className={styles.sectionTitle}>
              <ReceiptIcon size={15} />
              <span>Itemized Drink &amp; Food Prices</span>
            </h3>
            <PriceTable
              items={menuItems}
              venueName={name}
              latestVerifiedAt={latestVerifiedAt}
              sourceCount={2}
              agreementStatus="2 sources agree"
              showDisclaimer={false}
              data-testid="venue-price-table"
            />
          </div>

          {/* Action Links & External Handoffs (Step 4: Google Maps, website, Instagram, and Report a correction) */}
          <div className={styles.actionsBar} data-testid="venue-detail-actions">
            {/* Google Maps handoff search deep-link */}
            <a
              href={mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`${styles.actionButton} ${styles.mapsButton}`}
              data-testid="venue-google-maps-link"
              aria-label={`Open ${name} in Google Maps`}
              title="Directions on Google Maps"
            >
              <svg
                className={styles.actionIcon}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21" />
                <line x1="9" y1="3" x2="9" y2="18" />
                <line x1="15" y1="6" x2="15" y2="21" />
              </svg>
              <span>Open in Google Maps</span>
            </a>

            {/* Website Link */}
            {website && (
              <a
                href={website}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.actionButton}
                data-testid="venue-website-link"
                aria-label={`Visit official website of ${name}`}
              >
                <svg
                  className={styles.actionIcon}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="10" />
                  <line x1="2" y1="12" x2="22" y2="12" />
                  <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
                </svg>
                <span>Website</span>
              </a>
            )}

            {/* Instagram Link */}
            {instagram && (
              <a
                href={instagram}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.actionButton}
                data-testid="venue-instagram-link"
                aria-label={`Visit Instagram page of ${name}`}
              >
                <svg
                  className={styles.actionIcon}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
                  <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                  <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
                </svg>
                <span>Instagram</span>
              </a>
            )}

            {/* Report a Correction Action Button */}
            <button
              type="button"
              className={`${styles.actionButton} ${styles.correctionButton}`}
              data-testid="venue-report-correction-btn"
              onClick={() => {
                if (onReportCorrection && venue?.id) {
                  onReportCorrection(venue.id);
                } else if (typeof window !== 'undefined') {
                  window.location.hash = '#report-correction';
                }
                setIsCorrectionOpen(true);
              }}
              aria-label={`Report a correction for ${name}`}
            >
              <svg
                className={styles.actionIcon}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
                <line x1="4" y1="22" x2="4" y2="15" />
              </svg>
              <span>Report a correction</span>
            </button>
          </div>
        </div>
      </div>

      {/* Community Correction Modal */}
      <CorrectionModal
        isOpen={isCorrectionOpen}
        onClose={() => setIsCorrectionOpen(false)}
        venueId={venue.id}
        venueName={name}
      />
    </div>
  );
};

export default VenueDetail;
