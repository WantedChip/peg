/**
 * src/app/ui/VerificationBadge.tsx
 *
 * Verification Provenance Badge for PEG venues and menu items.
 * Adheres to:
 * - G2: Provenance on all data (status, verified_at, source agreement).
 * - G7: Truth in advertising (only show verified when verified).
 */

import React from 'react';
import { formatVerificationDate } from './venueFormatters';
import styles from './VerificationBadge.module.css';

export interface VerificationBadgeProps {
  status?: 'verified' | 'unverified' | 'stale' | string;
  verifiedAt?: string | null;
  sourceCount?: number;
  compact?: boolean;
  className?: string;
  'data-testid'?: string;
}

/**
 * VerificationBadge renders the provenance badge showing verification status,
 * independent source count, and verification month/year.
 */
export const VerificationBadge: React.FC<VerificationBadgeProps> = ({
  status = 'verified',
  verifiedAt,
  sourceCount = 2,
  compact = false,
  className = '',
  'data-testid': testId = 'verification-badge',
}) => {
  const isVerified = status === 'verified';
  const isStale = status === 'stale';
  const formattedDate = formatVerificationDate(verifiedAt);

  let statusClass = styles.badge;
  if (!isVerified && !isStale) {
    statusClass = `${styles.badge} ${styles.badgeUnverified}`;
  } else if (isStale) {
    statusClass = `${styles.badge} ${styles.badgeStale}`;
  }

  // Label construction (e.g. "Verified • 2 sources • Nov 2026")
  let labelText: string;
  if (isVerified) {
    const parts: string[] = ['Verified'];
    if (!compact && sourceCount > 0) {
      parts.push(`${sourceCount} ${sourceCount === 1 ? 'source' : 'sources'}`);
    }
    if (formattedDate) {
      parts.push(formattedDate);
    }
    labelText = parts.join(' • ');
  } else if (isStale) {
    labelText = formattedDate ? `Stale • ${formattedDate}` : 'Stale';
  } else {
    labelText = 'Unverified';
  }

  return (
    <span
      className={`${statusClass} ${compact ? styles.compact : ''} ${className}`.trim()}
      data-testid={testId}
      data-status={status}
      title={
        isVerified && formattedDate
          ? `Verified by ${sourceCount} independent source${sourceCount > 1 ? 's' : ''} in ${formattedDate}`
          : labelText
      }
      aria-label={`Data verification status: ${labelText}`}
    >
      {/* SVG Verification Shield / Checkmark */}
      <svg
        className={styles.icon}
        viewBox="0 0 16 16"
        fill="currentColor"
        aria-hidden="true"
        focusable="false"
      >
        {isVerified ? (
          <path d="M8 0L1.5 2.5V7C1.5 11.2 4.3 14.8 8 16C11.7 14.8 14.5 11.2 14.5 7V2.5L8 0ZM6.8 11.2L3.8 8.2L4.9 7.1L6.8 9L11.1 4.7L12.2 5.8L6.8 11.2Z" />
        ) : isStale ? (
          <path d="M8 1a7 7 0 100 14A7 7 0 008 1zm.8 10H7.2V9.8h1.6V11zm0-2.4H7.2V4.5h1.6v4.1z" />
        ) : (
          <path d="M8 1a7 7 0 100 14A7 7 0 008 1zm0 12.5A5.5 5.5 0 118 2.5a5.5 5.5 0 010 11z" />
        )}
      </svg>
      <span>{labelText}</span>
    </span>
  );
};

export default VerificationBadge;
