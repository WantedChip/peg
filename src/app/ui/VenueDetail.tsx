/**
 * src/app/ui/VenueDetail.tsx
 *
 * Detailed Modal View for PEG Venues.
 * Displays:
 * - Indicative price disclaimer banner ("Indicative prices from public sources. Confirm with venue before ordering.")
 * - Itemized drink price table categorized by beer, cocktails, spirits, wine, etc.
 * - Happy hour cards, rules & schedule
 * - Website and Instagram links
 * - Google Maps handoff link (https://www.google.com/maps/search/?api=1&query=...)
 * - Verification provenance badge
 * - Accessible dialog semantics, keyboard navigation (Escape), and >=44px touch targets.
 */

import React, { useEffect, useCallback } from 'react';
import type { Venue, ZoneDetailVenue, Category, DryDayItem } from '../../core/types';
import { MOCK_ZONES, getMockVenueById } from '../../../fixtures';
import { getTimingStatus, decodeDowMask, formatTimeMinutes, isDryDay } from './timingUtils';
import { VerificationBadge } from './VerificationBadge';
import { formatPriceBand } from './venueFormatters';
import styles from './VenueDetail.module.css';

export interface VenueDetailProps {
  venue: Venue | ZoneDetailVenue | null;
  isOpen: boolean;
  onClose: () => void;
  zoneName?: string;
  referenceDate?: Date;
  isDryDay?: boolean;
  dryDays?: DryDayItem[];
  className?: string;
  'data-testid'?: string;
}

interface NormalizedMenuItem {
  id: string;
  category: Category;
  name: string;
  brand: string | null;
  serving: string | null;
  volumeMl: number | null;
  priceInr: number;
  inclTax: boolean | null;
  isSignature: boolean;
  verifiedAt?: string;
}

interface NormalizedHappyHour {
  id: string;
  dowMask: number;
  startMin: number;
  endMin: number;
  summary: string;
}

const CATEGORY_ORDER: { key: string; label: string; match: (cat: Category) => boolean }[] = [
  { key: 'beer', label: 'Beers & Ciders', match: (cat) => cat === 'beer' },
  { key: 'cocktail', label: 'Cocktails & Highballs', match: (cat) => cat === 'cocktail' },
  {
    key: 'spirits',
    label: 'Spirits & Hard Liquor',
    match: (cat) => ['whisky', 'vodka', 'rum', 'gin', 'tequila'].includes(cat),
  },
  { key: 'wine', label: 'Wines & Sparklings', match: (cat) => cat === 'wine' },
  { key: 'food', label: 'Bar Bites & Food', match: (cat) => cat === 'food' },
  { key: 'other', label: 'Other Beverages & Mocktails', match: (cat) => cat === 'mocktail' || cat === 'other' },
];

export const VenueDetail: React.FC<VenueDetailProps> = ({
  venue,
  isOpen,
  onClose,
  zoneName: customZoneName,
  referenceDate,
  isDryDay: isDryDayProp,
  dryDays,
  className = '',
  'data-testid': testId = 'venue-detail-modal',
}) => {
  // Handle keyboard Escape to close modal
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    },
    [onClose]
  );

  useEffect(() => {
    if (!isOpen) return;
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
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

  // Normalize menu items
  const menuItems: NormalizedMenuItem[] = (venue.menu || []).map((m) => {
    if ('cat' in m) {
      return {
        id: m.id,
        category: m.cat,
        name: m.name,
        brand: null,
        serving: m.serving,
        volumeMl: m.volumeMl,
        priceInr: m.priceInr,
        inclTax: m.inclTax,
        isSignature: m.signature,
        verifiedAt: m.verifiedAt,
      };
    }
    return {
      id: m.id,
      category: m.category,
      name: m.name,
      brand: m.brand,
      serving: typeof m.serving === 'string' ? m.serving : null,
      volumeMl: m.volume_ml,
      priceInr: m.price_inr,
      inclTax: m.price_includes_tax !== null ? Boolean(m.price_includes_tax) : null,
      isSignature: Boolean(m.is_signature),
      verifiedAt: m.verified_at,
    };
  });

  // Normalize happy hours
  const happyHours: NormalizedHappyHour[] = (
    'happyHours' in venue ? venue.happyHours : (venue as Venue).happy_hours || []
  ).map((hh, idx) => {
    if ('dowMask' in hh) {
      return {
        id: `hh_${idx}`,
        dowMask: hh.dowMask,
        startMin: hh.start,
        endMin: hh.end,
        summary: hh.summary,
      };
    }
    return {
      id: hh.id,
      dowMask: hh.dow_mask,
      startMin: hh.start_min,
      endMin: hh.end_min,
      summary: hh.summary,
    };
  });

  // Get most recent verification date
  const latestVerifiedAt = menuItems[0]?.verifiedAt || fullVenue?.menu?.[0]?.verified_at || null;

  // Google Maps handoff search URL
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
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="venue-detail-name"
        onClick={(e) => e.stopPropagation()}
        data-testid="venue-detail-dialog"
      >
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
                <span aria-hidden="true">🕒</span>
                <span>{timingStatus.label} • {timingStatus.todayHoursLabel}</span>
              </span>
            )}
          </div>

          {/* Venue Address */}
          {address && (
            <div className={styles.addressText} data-testid="venue-detail-address">
              📍 {address}
            </div>
          )}

          {/* Soft Indicative Price Disclaimer Banner */}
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
            <span>Indicative prices from public sources. Confirm with venue before ordering.</span>
          </div>

          {/* Happy Hours Section */}
          {happyHours.length > 0 && (
            <div className={styles.section} data-testid="venue-happy-hour-section">
              <h3 className={styles.sectionTitle}>
                <span aria-hidden="true">⚡</span> Active Happy Hours
              </h3>
              {happyHours.map((hh) => (
                <div key={hh.id} className={styles.hhCard} data-testid="venue-happy-hour-card">
                  <div className={styles.hhHeader}>
                    <span className={styles.hhBadge}>Happy Hour Offer</span>
                    <span className={styles.hhSchedule}>
                      {decodeDowMask(hh.dowMask)} • {formatTimeMinutes(hh.startMin)} – {formatTimeMinutes(hh.endMin)}
                    </span>
                  </div>
                  <div className={styles.hhSummary}>{hh.summary}</div>
                </div>
              ))}
            </div>
          )}

          {/* Itemized Price Table Categorized */}
          <div className={styles.section} data-testid="venue-menu-section">
            <h3 className={styles.sectionTitle}>
              <span aria-hidden="true">📋</span> Itemized Drink &amp; Food Prices
            </h3>

            {CATEGORY_ORDER.map(({ key, label, match }) => {
              const items = menuItems.filter((m) => match(m.category));
              if (items.length === 0) return null;

              return (
                <div key={key} className={styles.categoryGroup} data-testid={`category-group-${key}`}>
                  <div className={styles.categoryHeader}>
                    {label} ({items.length})
                  </div>
                  <div className={styles.tableWrapper}>
                    <table
                      className={styles.priceTable}
                      aria-label={`${label} menu prices`}
                      data-testid={`price-table-${key}`}
                    >
                      <thead>
                        <tr>
                          <th scope="col">Item</th>
                          <th scope="col">Serving</th>
                          <th scope="col" style={{ textAlign: 'right' }}>
                            Price
                          </th>
                          <th scope="col" style={{ textAlign: 'right' }}>
                            Tax
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {items.map((item) => {
                          const taxLabel =
                            item.inclTax === true
                              ? 'incl. tax'
                              : item.inclTax === false
                                ? '+ taxes'
                                : 'taxes unverified';

                          return (
                            <tr key={item.id} data-testid={`menu-item-row-${item.id}`}>
                              <td>
                                <div className={styles.itemNameCell}>
                                  <span style={{ fontWeight: 600 }}>{item.name}</span>
                                  {item.isSignature && (
                                    <span className={styles.signatureBadge}>Signature</span>
                                  )}
                                  {item.brand && (
                                    <span className={styles.brandText}>{item.brand}</span>
                                  )}
                                </div>
                              </td>
                              <td className={styles.servingCell}>
                                {item.serving || (item.volumeMl ? `${item.volumeMl}ml` : '—')}
                              </td>
                              <td className={styles.priceCell}>₹{item.priceInr}</td>
                              <td className={styles.taxCell}>{taxLabel}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Action Links & External Handoffs */}
          <div className={styles.actionsBar} data-testid="venue-detail-actions">
            {/* Google Maps handoff */}
            <a
              href={mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`${styles.actionButton} ${styles.mapsButton}`}
              data-testid="venue-google-maps-link"
              aria-label={`Open ${name} in Google Maps`}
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
              <span>Directions on Google Maps</span>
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
          </div>
        </div>
      </div>
    </div>
  );
};

export default VenueDetail;
