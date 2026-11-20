/**
 * src/app/ui/Skeleton.tsx
 *
 * Progressive loading skeleton states for map and list views.
 * Adheres to:
 * - Zero layout shifts (CLS = 0) by strictly mirroring real component geometry.
 * - Smooth pulsing animation with prefers-reduced-motion fallback.
 * - Semantic theme colors via CSS variables.
 */

import React from 'react';
import styles from './Skeleton.module.css';

export type SkeletonVariant = 'text' | 'rect' | 'circle' | 'pill';

export interface SkeletonProps {
  variant?: SkeletonVariant;
  width?: string | number;
  height?: string | number;
  borderRadius?: string | number;
  animate?: boolean;
  className?: string;
  style?: React.CSSProperties;
  'data-testid'?: string;
  'aria-label'?: string;
}

/**
 * Base pulsing skeleton primitive.
 */
export const Skeleton: React.FC<SkeletonProps> = ({
  variant = 'rect',
  width,
  height,
  borderRadius,
  animate = true,
  className = '',
  style = {},
  'data-testid': testId = 'skeleton',
  'aria-label': ariaLabel,
}) => {
  const variantClass =
    variant === 'text'
      ? styles.variantText
      : variant === 'circle'
        ? styles.variantCircle
        : variant === 'pill'
          ? styles.variantPill
          : styles.variantRect;

  const combinedStyles: React.CSSProperties = {
    ...style,
    ...(width !== undefined ? { width: typeof width === 'number' ? `${width}px` : width } : {}),
    ...(height !== undefined ? { height: typeof height === 'number' ? `${height}px` : height } : {}),
    ...(borderRadius !== undefined ? { borderRadius } : {}),
  };

  return (
    <div
      className={`${styles.skeleton} ${variantClass} ${animate ? styles.pulse : ''} ${className}`.trim()}
      style={combinedStyles}
      data-testid={testId}
      data-variant={variant}
      role={ariaLabel ? 'status' : undefined}
      aria-label={ariaLabel}
      aria-hidden={ariaLabel ? undefined : true}
    />
  );
};

export interface VenueCardSkeletonProps {
  className?: string;
  'data-testid'?: string;
}

/**
 * VenueCardSkeleton mirrors VenueCard layout and padding to avoid CLS during load.
 */
export const VenueCardSkeleton: React.FC<VenueCardSkeletonProps> = ({
  className = '',
  'data-testid': testId = 'venue-card-skeleton',
}) => {
  return (
    <div
      className={`${styles.venueCardSkeleton} ${className}`.trim()}
      data-testid={testId}
      role="status"
      aria-label="Loading venue details"
    >
      <span className={styles.srOnly}>Loading venue details...</span>

      {/* Header Row: Venue Name & Timing Status Badge */}
      <div className={styles.cardHeaderRow}>
        <Skeleton variant="text" width="55%" height={18} data-testid="skeleton-title" />
        <Skeleton variant="pill" width={76} height={22} data-testid="skeleton-timing-badge" />
      </div>

      {/* Metadata Row: Zone Tag, Venue Type, Price Band */}
      <div className={styles.cardMetaRow}>
        <Skeleton
          variant="rect"
          width={64}
          height={18}
          borderRadius="var(--app-radius-sm, 6px)"
          data-testid="skeleton-zone-tag"
        />
        <Skeleton variant="text" width={48} height={14} data-testid="skeleton-type-tag" />
        <Skeleton variant="text" width={36} height={14} data-testid="skeleton-price-band" />
      </div>

      {/* Highlights Row: Happy Hour & Verification */}
      <div className={styles.cardHighlightsRow}>
        <div className={styles.cardTagsList}>
          <Skeleton variant="pill" width={94} height={20} data-testid="skeleton-hh-badge" />
        </div>
        <Skeleton variant="pill" width={82} height={18} data-testid="skeleton-verification" />
      </div>
    </div>
  );
};

export interface ChipSkeletonProps {
  width?: string | number;
  className?: string;
  'data-testid'?: string;
}

/**
 * ChipSkeleton renders a loading pill corresponding to category filter chips.
 */
export const ChipSkeleton: React.FC<ChipSkeletonProps> = ({
  width = 80,
  className = '',
  'data-testid': testId = 'chip-skeleton',
}) => {
  return (
    <div
      className={`${styles.chipSkeleton} ${styles.pulse} ${className}`.trim()}
      style={{ width: typeof width === 'number' ? `${width}px` : width }}
      data-testid={testId}
      role="status"
      aria-hidden="true"
    >
      <Skeleton variant="text" width="65%" height={12} animate={false} />
    </div>
  );
};

export interface VenueListSkeletonProps {
  cardCount?: number;
  className?: string;
  'data-testid'?: string;
}

const DEFAULT_CHIP_WIDTHS = [85, 110, 80, 68, 74, 78];

/**
 * VenueListSkeleton provides full progressive loading feed skeleton for VenueList.
 */
export const VenueListSkeleton: React.FC<VenueListSkeletonProps> = ({
  cardCount = 4,
  className = '',
  'data-testid': testId = 'venue-list-skeleton',
}) => {
  return (
    <div
      className={`${styles.venueListSkeleton} ${className}`.trim()}
      data-testid={testId}
      role="status"
      aria-label="Loading venue feed"
      aria-busy="true"
    >
      <span className={styles.srOnly}>Loading venues...</span>

      {/* Search Input Skeleton */}
      <div className={styles.searchSkeleton} data-testid="skeleton-search-bar">
        <Skeleton variant="circle" width={16} height={16} />
        <Skeleton variant="text" width="40%" height={14} />
      </div>

      {/* Category Chips Bar Skeleton */}
      <div className={styles.chipsRowSkeleton} data-testid="skeleton-chips-row">
        {DEFAULT_CHIP_WIDTHS.map((chipWidth, idx) => (
          <ChipSkeleton
            key={idx}
            width={chipWidth}
            data-testid={`skeleton-chip-${idx}`}
          />
        ))}
      </div>

      {/* Venue Cards List Skeleton */}
      <div className={styles.cardsListSkeleton} data-testid="skeleton-cards-list">
        {Array.from({ length: cardCount }).map((_, idx) => (
          <VenueCardSkeleton key={idx} data-testid={`venue-card-skeleton-${idx}`} />
        ))}
      </div>
    </div>
  );
};

export interface MapSkeletonOverlayProps {
  isLoading?: boolean;
  message?: string;
  className?: string;
  'data-testid'?: string;
}

/**
 * MapSkeletonOverlay displays a subtle placeholder over map area while vector tiles load.
 */
export const MapSkeletonOverlay: React.FC<MapSkeletonOverlayProps> = ({
  isLoading = true,
  message = 'Loading 16 MMR zones...',
  className = '',
  'data-testid': testId = 'map-skeleton-overlay',
}) => {
  if (!isLoading) return null;

  return (
    <div
      className={`${styles.mapOverlay} ${className}`.trim()}
      data-testid={testId}
      role="status"
      aria-label={message}
      aria-live="polite"
    >
      <div className={styles.mapGridLines} aria-hidden="true" />
      <div className={styles.mapStatusPill} data-testid="map-skeleton-pill">
        <span className={`${styles.mapStatusDot} ${styles.pulse}`} aria-hidden="true" />
        <span>{message}</span>
      </div>
    </div>
  );
};

export default Skeleton;
