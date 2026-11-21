/**
 * src/app/ui/DryDayBanner.tsx
 *
 * Attention-Grabbing Amber Warning Banner for Active or Imminent Maharashtra Dry Days.
 * Displays at the top of the exploration view when:
 * - Today is a dry day (Active: licensed venues closed).
 * - Tomorrow is a dry day (Imminent: upcoming advance warning).
 *
 * Adheres to:
 * - G1: Explicit provenance & data truth.
 * - G12: Visual components live in src/app/ui/, pure domain logic in src/core/dryDays.ts.
 * - Minimum 44px touch targets on dismiss action and external link.
 * - Accessible alert semantics (role="alert", aria-live="polite").
 */

import React, { useState } from 'react';
import type { DryDayItem, DryDayScope } from '../../core/types';
import type { TimeReference } from '../../core/timing';
import {
  evaluateDryDay,
  DEFAULT_MAHARASHTRA_DRY_DAYS,
} from '../../core/dryDays';
import { useDryDays } from '../api/queries';
import styles from './DryDayBanner.module.css';

export interface DryDayBannerProps {
  dryDays?: DryDayItem[];
  now?: TimeReference;
  scope?: DryDayScope;
  imminentDaysAhead?: number;
  dismissible?: boolean;
  onDismiss?: () => void;
  className?: string;
  'data-testid'?: string;
}

export const DryDayBanner: React.FC<DryDayBannerProps> = ({
  dryDays,
  now,
  scope = 'mumbai',
  imminentDaysAhead = 1,
  dismissible = true,
  onDismiss,
  className = '',
  'data-testid': testId = 'dry-day-banner',
}) => {
  const [isDismissed, setIsDismissed] = useState<boolean>(false);

  // Safely retrieve dry days from TanStack Query cache if available
  const dryDaysQuery = useDryDays();
  const effectiveDryDays = dryDays ?? dryDaysQuery?.data?.dryDays ?? DEFAULT_MAHARASHTRA_DRY_DAYS;

  const evaluation = evaluateDryDay(
    now ?? new Date(),
    effectiveDryDays,
    scope,
    imminentDaysAhead
  );

  if (isDismissed || evaluation.bannerType === 'none') {
    return null;
  }

  const handleDismiss = () => {
    setIsDismissed(true);
    onDismiss?.();
  };

  return (
    <aside
      role="alert"
      aria-live="polite"
      className={`${styles.banner} ${evaluation.isActive ? styles.bannerActive : styles.bannerImminent} ${className}`.trim()}
      data-testid={testId}
      data-banner-type={evaluation.bannerType}
      data-dry-day-date={evaluation.activeDryDay?.date ?? evaluation.imminentDryDay?.date}
    >
      {/* Header Row: Warning Icon, Badge, Headline, and Dismiss Action */}
      <div className={styles.headerRow}>
        <div className={styles.headerLeft}>
          <span className={styles.warningIcon} aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              width="18"
              height="18"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
              <line x1="12" y1="9" x2="12" y2="13" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
          </span>

          <span
            className={`${styles.badge} ${evaluation.isActive ? styles.badgeActive : ''}`}
            data-testid="dry-day-badge"
          >
            {evaluation.isActive ? 'Dry Day in Effect' : 'Upcoming Dry Day'}
          </span>

          <h4 className={styles.headline} data-testid="dry-day-headline">
            {evaluation.headline}
          </h4>
        </div>

        {dismissible && (
          <button
            type="button"
            className={styles.dismissButton}
            onClick={handleDismiss}
            aria-label="Dismiss dry day alert"
            data-testid="dry-day-dismiss-btn"
          >
            <svg
              className={styles.dismissIcon}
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
        )}
      </div>

      {/* Description Message */}
      <p className={styles.message} data-testid="dry-day-message">
        {evaluation.message}
      </p>

      {/* Regulatory Note & Source URL */}
      {(evaluation.note || evaluation.sourceUrl) && (
        <div className={styles.noteRow} data-testid="dry-day-meta-row">
          {evaluation.note && (
            <span className={styles.noteBadge} data-testid="dry-day-note">
              Notice: {evaluation.note}
            </span>
          )}

          {evaluation.sourceUrl && (
            <a
              href={evaluation.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.sourceLink}
              data-testid="dry-day-source-link"
            >
              <span>Official Notification</span>
              <svg
                className={styles.externalIcon}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                <polyline points="15 3 21 3 21 9" />
                <line x1="10" y1="14" x2="21" y2="3" />
              </svg>
            </a>
          )}
        </div>
      )}
    </aside>
  );
};

export default DryDayBanner;
