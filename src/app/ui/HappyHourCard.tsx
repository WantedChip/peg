/**
 * src/app/ui/HappyHourCard.tsx
 *
 * Happy Hour Display & Active Window Alert Card Component.
 *
 * Adheres to:
 * - G1: Never Fabricate Data (shows exact schedule from verified records).
 * - G8: Timing in Asia/Kolkata (IST = UTC+05:30).
 * - v0.4.3 Step 3: Render active happy hour alert card if current time falls within happy hour window.
 */

import React from 'react';
import type { HappyHour, ZoneDetailHappyHour } from '../../core/types';
import {
  decodeDowMask,
  formatTimeMinutes,
  isHappyHourActive,
  getHappyHourRemainingMinutes,
  type TimeReference,
} from './timingUtils';
import { formatVerificationDate } from './venueFormatters';
import { normalizeHappyHourItem } from './happyHourFormatters';
import { BoltIcon } from './icons';
import styles from './HappyHourCard.module.css';

export interface NormalizedHappyHourItem {
  id: string;
  dowMask: number;
  startMin: number;
  endMin: number;
  summary: string;
  ruleType?: string;
  appliesCategory?: string | null;
  verifiedAt?: string | null;
}

export type HappyHourInput =
  | HappyHour
  | ZoneDetailHappyHour
  | NormalizedHappyHourItem;

export interface HappyHourCardProps {
  /** Single happy hour item */
  happyHour?: HappyHourInput | null;
  /** Or list of happy hour items for the venue */
  happyHours?: HappyHourInput[] | null;
  /** Optional evaluation time reference (defaults to new Date()) */
  referenceDate?: TimeReference;
  /** Whether today is a government-mandated dry day (disables active happy hours) */
  isDryDay?: boolean;
  className?: string;
  'data-testid'?: string;
}

export const HappyHourCard: React.FC<HappyHourCardProps> = ({
  happyHour,
  happyHours: happyHoursProp,
  referenceDate = new Date(),
  isDryDay = false,
  className = '',
  'data-testid': testId = 'venue-happy-hour-section-content',
}) => {
  // Aggregate input items
  const rawList: HappyHourInput[] = [];
  if (happyHoursProp && Array.isArray(happyHoursProp)) {
    rawList.push(...happyHoursProp);
  } else if (happyHour) {
    rawList.push(happyHour);
  }

  if (rawList.length === 0) {
    return null;
  }

  const normalizedItems = rawList.map((item, idx) => normalizeHappyHourItem(item, idx));

  // Find active items
  const activeItems = normalizedItems.filter((item) =>
    isHappyHourActive(item, referenceDate, isDryDay)
  );
  const hasActiveNow = activeItems.length > 0;
  const primaryActive = activeItems[0];

  const remainingMin = primaryActive
    ? getHappyHourRemainingMinutes(primaryActive, referenceDate, isDryDay)
    : null;

  return (
    <div className={`${styles.container} ${className}`.trim()} data-testid={testId}>
      {/* Active Happy Hour Alert Card (Step 3: Render active alert card if current time falls within happy hour window) */}
      {hasActiveNow && primaryActive && (
        <div
          className={styles.activeAlertCard}
          role="status"
          aria-live="polite"
          data-testid="happy-hour-active-alert"
        >
          <div className={styles.activeAlertHeader}>
            <span className={styles.activePill} data-testid="happy-hour-active-pill">
              <span className={styles.pulseDot} aria-hidden="true" />
              <BoltIcon size={12} />
              <span>Happy Hour Active</span>
            </span>
            {remainingMin !== null && (
              <span className={styles.remainingText} data-testid="happy-hour-remaining-time">
                Ends in {remainingMin}m ({formatTimeMinutes(primaryActive.endMin)})
              </span>
            )}
          </div>
          <div className={styles.activeAlertSummary} data-testid="happy-hour-active-summary">
            {primaryActive.summary}
          </div>
        </div>
      )}

      {/* Individual Happy Hour Details Cards */}
      {normalizedItems.map((hh) => {
        const isActive = isHappyHourActive(hh, referenceDate, isDryDay);
        const verifiedStr = formatVerificationDate(hh.verifiedAt);

        return (
          <div
            key={hh.id}
            className={`${styles.hhCard} ${isActive ? styles.hhCardActive : ''}`.trim()}
            data-testid="venue-happy-hour-card"
            data-active={isActive ? 'true' : 'false'}
          >
            <div className={styles.hhHeader}>
              <div className={styles.badgeRow}>
                <span className={styles.hhBadge}>Happy Hour Offer</span>
                {isActive && (
                  <span className={styles.activeNowBadge} data-testid="hh-active-now-badge">
                    Active Now
                  </span>
                )}
                {hh.ruleType && (
                  <span className={styles.ruleBadge}>{hh.ruleType.replace('_', ' ')}</span>
                )}
              </div>
              <span className={styles.hhSchedule} data-testid="hh-schedule">
                {decodeDowMask(hh.dowMask)} • {formatTimeMinutes(hh.startMin)} –{' '}
                {formatTimeMinutes(hh.endMin)}
              </span>
            </div>
            <div className={styles.hhSummary} data-testid="hh-summary">{hh.summary}</div>
            {verifiedStr && (
              <div className={styles.verifiedRow}>
                <span>Verified {verifiedStr}</span>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};

export default HappyHourCard;
