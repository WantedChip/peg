/**
 * src/app/ui/ExploreFilters.tsx
 *
 * Horizontal scrollable filter chips bar and comprehensive multi-filter modal for PEG explore view.
 *
 * Supports:
 * - Immediate filtering by open-now, price bands (1-4), happy hour, venue types, and vibe tags.
 * - On-demand client-side spatial sorting ("Near me") via Haversine distance calculations.
 * - Strict G3 Privacy Compliance: Geolocation is NEVER requested automatically;
 *   navigator.geolocation is ONLY called upon explicit user click on the "Near me" chip.
 */

import React, { useState, useEffect, useCallback } from 'react';
import type { PriceBand, DryDayItem } from '../../core/types';
import {
  type Coordinates,
  type VenueFilterCriteria,
  type VenueSortOption,
  countActiveFilters,
  DEFAULT_FILTER_CRITERIA,
  POPULAR_VIBE_TAGS,
  VENUE_TYPE_OPTIONS,
  PRICE_BAND_OPTIONS,
} from '../../core/filter';
import { MOCK_ZONES } from '../../../fixtures';
import { BoltIcon, CloseIcon, PinIcon } from './icons';
import styles from './ExploreFilters.module.css';

export interface ExploreFiltersProps {
  criteria: VenueFilterCriteria;
  onCriteriaChange: (criteria: VenueFilterCriteria) => void;
  sortBy?: VenueSortOption | string;
  onSortChange?: (sort: VenueSortOption) => void;
  userCoordinates?: Coordinates | null;
  onLocationChange?: (coords: Coordinates | null) => void;
  onLocationError?: (error: GeolocationPositionError | Error) => void;
  zones?: { id: string; name: string }[];
  availableTags?: { id: string; label: string }[];
  totalVenuesCount?: number;
  filteredVenuesCount?: number;
  initialModalOpen?: boolean;
  referenceDate?: Date;
  isDryDay?: boolean;
  dryDays?: DryDayItem[];
  chipsTestId?: string;
  className?: string;
  'data-testid'?: string;
}

export const ExploreFilters: React.FC<ExploreFiltersProps> = ({
  criteria,
  onCriteriaChange,
  sortBy = 'recommended',
  onSortChange,
  userCoordinates,
  onLocationChange,
  onLocationError,
  zones = MOCK_ZONES,
  availableTags = POPULAR_VIBE_TAGS,
  totalVenuesCount,
  filteredVenuesCount,
  initialModalOpen = false,
  chipsTestId = 'venue-category-filters',
  className = '',
  'data-testid': testId = 'explore-filters',
}) => {
  const [isLocating, setIsLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(initialModalOpen);

  const activeFilterCount = countActiveFilters(criteria);

  // Close modal on Escape key press
  useEffect(() => {
    if (!isFilterModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsFilterModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFilterModalOpen]);

  // Handle "Near me" tap (Requests browser geolocation ONLY on explicit click)
  const handleNearMeClick = useCallback(() => {
    if (userCoordinates) {
      if (sortBy === 'near_me') {
        onSortChange?.('recommended');
      } else {
        onSortChange?.('near_me');
      }
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      const err = new Error('Geolocation is not supported by your browser');
      setLocationError('Geolocation not supported on this device');
      onLocationError?.(err);
      return;
    }

    setIsLocating(true);
    setLocationError(null);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setIsLocating(false);
        const coords: Coordinates = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        };
        onLocationChange?.(coords);
        onSortChange?.('near_me');
      },
      (err) => {
        setIsLocating(false);
        let message = 'Unable to determine location';
        if (err.code === 1) {
          message = 'Location permission denied';
        } else if (err.code === 2) {
          message = 'Location signal unavailable';
        } else if (err.code === 3) {
          message = 'Location request timed out';
        }
        setLocationError(message);
        onLocationError?.(err);
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 60000,
      }
    );
  }, [userCoordinates, sortBy, onLocationChange, onSortChange, onLocationError]);

  // Chip click handlers that update criteria immediately
  const toggleOpenNow = () => {
    onCriteriaChange({
      ...criteria,
      openNow: !criteria.openNow,
    });
  };

  const toggleHappyHour = () => {
    onCriteriaChange({
      ...criteria,
      hasHappyHour: !criteria.hasHappyHour,
    });
  };

  const toggleType = (typeId: string) => {
    const currentTypes = criteria.types ? [...criteria.types] : [];
    const index = currentTypes.indexOf(typeId);
    if (index >= 0) {
      currentTypes.splice(index, 1);
    } else {
      currentTypes.push(typeId);
    }
    onCriteriaChange({
      ...criteria,
      types: currentTypes,
    });
  };

  const togglePriceBand = (pb: PriceBand) => {
    const currentBands = criteria.priceBands ? [...criteria.priceBands] : [];
    const index = currentBands.indexOf(pb);
    if (index >= 0) {
      currentBands.splice(index, 1);
    } else {
      currentBands.push(pb);
    }
    onCriteriaChange({
      ...criteria,
      priceBands: currentBands,
    });
  };

  const toggleTag = (tagId: string) => {
    const currentTags = criteria.tags ? [...criteria.tags] : [];
    const index = currentTags.indexOf(tagId);
    if (index >= 0) {
      currentTags.splice(index, 1);
    } else {
      currentTags.push(tagId);
    }
    onCriteriaChange({
      ...criteria,
      tags: currentTags,
    });
  };

  const handleSelectZone = (zoneId: string | null) => {
    onCriteriaChange({
      ...criteria,
      zoneId: zoneId === 'all' ? null : zoneId,
    });
  };

  const handleClearAll = () => {
    onCriteriaChange(DEFAULT_FILTER_CRITERIA);
    if (sortBy === 'near_me' && !userCoordinates) {
      onSortChange?.('recommended');
    }
  };

  const isAllVenuesActive =
    !criteria.types?.length &&
    !criteria.hasHappyHour &&
    !criteria.openNow &&
    !criteria.zoneId &&
    (!criteria.priceBands || criteria.priceBands.length === 0) &&
    (!criteria.tags || criteria.tags.length === 0);

  const isNearMeActive = sortBy === 'near_me';

  return (
    <div className={`${styles.container} ${className}`.trim()} data-testid={testId}>
      {/* Location error notification banner */}
      {locationError && (
        <div
          className={styles.locationErrorBar}
          role="status"
          aria-live="polite"
          data-testid="filter-location-error"
        >
          <span>{locationError}</span>
          <button
            type="button"
            className={styles.errorDismissBtn}
            onClick={() => setLocationError(null)}
            aria-label="Dismiss location error"
          >
            ×
          </button>
        </div>
      )}

      {/* Horizontal Scrollable Chips Bar */}
      <div
        className={styles.chipsScrollContainer}
        role="group"
        aria-label="Explore filter chips"
        data-testid={chipsTestId}
      >
        {/* All Venues Reset Chip */}
        <button
          type="button"
          className={`${styles.chip} ${isAllVenuesActive ? styles.chipActive : ''}`}
          onClick={handleClearAll}
          aria-pressed={isAllVenuesActive}
          data-testid="filter-chip-all"
        >
          All Venues
        </button>

        {/* Near Me Spatial Sort Chip */}
        <button
          type="button"
          className={`${styles.chip} ${isNearMeActive ? styles.chipNearMeActive : ''} ${
            isLocating ? styles.chipLocating : ''
          }`}
          onClick={handleNearMeClick}
          aria-pressed={isNearMeActive}
          data-testid="filter-chip-near-me"
          title="Sort venues by distance from device coordinates"
        >
          {isLocating ? (
            <>
              <span className={styles.locatingSpinner} aria-hidden="true" />
              <span>Locating...</span>
            </>
          ) : (
            <>
              <span className={styles.chipIcon} aria-hidden="true">
                <PinIcon size={13} />
              </span>
              <span>{isNearMeActive ? 'Near me (Active)' : 'Near me'}</span>
            </>
          )}
        </button>

        {/* Open Now Toggle Chip */}
        <button
          type="button"
          className={`${styles.chip} ${criteria.openNow ? styles.chipActive : ''}`}
          onClick={toggleOpenNow}
          aria-pressed={Boolean(criteria.openNow)}
          data-testid="filter-chip-open-now"
        >
          <span className={styles.liveDot} aria-hidden="true" />
          <span>Open Now</span>
        </button>

        {/* Happy Hour Toggle Chip */}
        <button
          type="button"
          className={`${styles.chip} ${criteria.hasHappyHour ? styles.chipActive : ''}`}
          onClick={toggleHappyHour}
          aria-pressed={Boolean(criteria.hasHappyHour)}
          data-testid="filter-chip-happy_hour"
        >
          <span className={styles.chipIcon} aria-hidden="true">
            <BoltIcon size={13} />
          </span>
          <span>Happy Hour</span>
        </button>

        {/* Quick Venue Type Chips */}
        {VENUE_TYPE_OPTIONS.map((opt) => {
          const isActive = criteria.types?.includes(opt.id);
          return (
            <button
              key={opt.id}
              type="button"
              className={`${styles.chip} ${isActive ? styles.chipActive : ''}`}
              onClick={() => toggleType(opt.id)}
              aria-pressed={Boolean(isActive)}
              data-testid={`filter-chip-${opt.id}`}
            >
              {opt.label}
            </button>
          );
        })}

        {/* Price Band Modal Trigger Chip */}
        <button
          type="button"
          className={`${styles.chip} ${
            criteria.priceBands && criteria.priceBands.length > 0 ? styles.chipActive : ''
          }`}
          onClick={() => setIsFilterModalOpen(true)}
          aria-haspopup="dialog"
          aria-expanded={isFilterModalOpen}
          aria-pressed={Boolean(criteria.priceBands && criteria.priceBands.length > 0)}
          data-testid="filter-chip-price"
        >
          <span>
            {criteria.priceBands && criteria.priceBands.length > 0
              ? `Price (${criteria.priceBands.length})`
              : 'Price'}
          </span>
        </button>

        {/* Vibe Tags Modal Trigger Chip */}
        <button
          type="button"
          className={`${styles.chip} ${
            criteria.tags && criteria.tags.length > 0 ? styles.chipActive : ''
          }`}
          onClick={() => setIsFilterModalOpen(true)}
          aria-haspopup="dialog"
          aria-expanded={isFilterModalOpen}
          aria-pressed={Boolean(criteria.tags && criteria.tags.length > 0)}
          data-testid="filter-chip-vibe"
        >
          <span>
            {criteria.tags && criteria.tags.length > 0
              ? `Vibe (${criteria.tags.length})`
              : 'Vibe'}
          </span>
        </button>

        {/* All Filters Button Triggering Comprehensive Modal */}
        <button
          type="button"
          className={`${styles.chip} ${styles.modalTriggerChip}`}
          onClick={() => setIsFilterModalOpen(true)}
          aria-haspopup="dialog"
          aria-expanded={isFilterModalOpen}
          data-testid="filter-button-modal"
        >
          <svg
            className={styles.chipIcon}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <line x1="4" y1="21" x2="4" y2="14" />
            <line x1="4" y1="10" x2="4" y2="3" />
            <line x1="12" y1="21" x2="12" y2="12" />
            <line x1="12" y1="8" x2="12" y2="3" />
            <line x1="20" y1="21" x2="20" y2="16" />
            <line x1="20" y1="12" x2="20" y2="3" />
            <line x1="1" y1="14" x2="7" y2="14" />
            <line x1="9" y1="8" x2="15" y2="8" />
            <line x1="17" y1="16" x2="23" y2="16" />
          </svg>
          <span>Filters</span>
          {activeFilterCount > 0 && (
            <span className={styles.chipBadge} data-testid="active-filters-count">
              {activeFilterCount}
            </span>
          )}
        </button>

        {/* Clear All Filters Button (visible when filters are active) */}
        {activeFilterCount > 0 && (
          <button
            type="button"
            className={`${styles.chip} ${styles.clearChip}`}
            onClick={handleClearAll}
            data-testid="filter-clear-all"
            aria-label="Clear all active filters"
          >
            Clear all
          </button>
        )}
      </div>

      {/* Comprehensive Filter Modal Dialog */}
      {isFilterModalOpen && (
        <div
          className={styles.modalBackdrop}
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsFilterModalOpen(false);
          }}
          data-testid="filter-modal-backdrop"
        >
          <div
            className={styles.modalDialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby="filter-modal-title"
            aria-label="Filter venues"
            data-testid="filter-modal"
          >
            {/* Screen reader live announcement for filter modal opening */}
            <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
              Filter venues modal opened
            </div>

            {/* Modal Header */}
            <div className={styles.modalHeader}>
              <div className={styles.modalTitleWrapper}>
                <h3 id="filter-modal-title" className={styles.modalTitle} data-testid="filter-modal-title">
                  Filter Venues
                </h3>
                {activeFilterCount > 0 && (
                  <span className={styles.modalActiveBadge}>
                    {activeFilterCount} {activeFilterCount === 1 ? 'active' : 'active'}
                  </span>
                )}
              </div>
              <button
                type="button"
                className={styles.modalCloseBtn}
                onClick={() => setIsFilterModalOpen(false)}
                aria-label="Close filters"
                data-testid="filter-modal-close"
              >
                <CloseIcon size={16} />
              </button>
            </div>

            {/* Modal Body */}
            <div className={styles.modalBody}>
              {/* 1. Zone Selection */}
              <div className={styles.modalSection} data-testid="filter-modal-zone-section">
                <div className={styles.sectionHeader}>
                  <h4 className={styles.sectionTitle}>Zone</h4>
                </div>
                <div className={styles.buttonGrid}>
                  <button
                    type="button"
                    className={`${styles.togglePill} ${
                      !criteria.zoneId ? styles.togglePillActive : ''
                    }`}
                    onClick={() => handleSelectZone(null)}
                    aria-pressed={!criteria.zoneId}
                    data-testid="filter-zone-all"
                  >
                    All Zones
                  </button>
                  {zones.map((z) => {
                    const isSelected = criteria.zoneId === z.id;
                    return (
                      <button
                        key={z.id}
                        type="button"
                        className={`${styles.togglePill} ${
                          isSelected ? styles.togglePillActive : ''
                        }`}
                        onClick={() => handleSelectZone(z.id)}
                        aria-pressed={isSelected}
                        data-testid={`filter-zone-${z.id}`}
                      >
                        {z.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. Price Bands */}
              <div className={styles.modalSection} data-testid="filter-modal-price-section">
                <div className={styles.sectionHeader}>
                  <h4 className={styles.sectionTitle}>Price Tier</h4>
                </div>
                <div className={styles.buttonGrid} data-testid="filter-modal-price-bands">
                  {PRICE_BAND_OPTIONS.map((opt) => {
                    const isSelected = criteria.priceBands?.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        className={`${styles.togglePill} ${
                          isSelected ? styles.togglePillActive : ''
                        }`}
                        onClick={() => togglePriceBand(opt.id)}
                        aria-pressed={Boolean(isSelected)}
                        data-testid={`price-band-${opt.id}`}
                      >
                        <strong>{opt.label}</strong> {opt.range}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 3. Timing & Specials */}
              <div className={styles.modalSection} data-testid="filter-modal-timing-section">
                <div className={styles.sectionHeader}>
                  <h4 className={styles.sectionTitle}>Operating Status &amp; Specials</h4>
                </div>
                <div className={styles.buttonGrid}>
                  <button
                    type="button"
                    className={`${styles.togglePill} ${
                      criteria.openNow ? styles.togglePillActive : ''
                    }`}
                    onClick={toggleOpenNow}
                    aria-pressed={Boolean(criteria.openNow)}
                    data-testid="modal-toggle-open-now"
                  >
                    <span className={styles.liveDot} aria-hidden="true" />
                    <span>Open Now (IST)</span>
                  </button>
                  <button
                    type="button"
                    className={`${styles.togglePill} ${
                      criteria.hasHappyHour ? styles.togglePillActive : ''
                    }`}
                    onClick={toggleHappyHour}
                    aria-pressed={Boolean(criteria.hasHappyHour)}
                    data-testid="modal-toggle-happy-hour"
                  >
                    <BoltIcon size={13} />
                    <span>Active Happy Hour</span>
                  </button>
                </div>
              </div>

              {/* 4. Venue Types */}
              <div className={styles.modalSection} data-testid="filter-modal-types-section">
                <div className={styles.sectionHeader}>
                  <h4 className={styles.sectionTitle}>Venue Category</h4>
                </div>
                <div className={styles.buttonGrid}>
                  {VENUE_TYPE_OPTIONS.map((opt) => {
                    const isSelected = criteria.types?.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        className={`${styles.togglePill} ${
                          isSelected ? styles.togglePillActive : ''
                        }`}
                        onClick={() => toggleType(opt.id)}
                        aria-pressed={Boolean(isSelected)}
                        data-testid={`modal-type-${opt.id}`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 5. Vibe & Atmosphere Tags */}
              <div className={styles.modalSection} data-testid="filter-modal-tags-section">
                <div className={styles.sectionHeader}>
                  <h4 className={styles.sectionTitle}>Vibe &amp; Atmosphere</h4>
                </div>
                <div className={styles.buttonGrid}>
                  {availableTags.map((tag) => {
                    const isSelected = criteria.tags?.includes(tag.id);
                    return (
                      <button
                        key={tag.id}
                        type="button"
                        className={`${styles.togglePill} ${
                          isSelected ? styles.togglePillActive : ''
                        }`}
                        onClick={() => toggleTag(tag.id)}
                        aria-pressed={Boolean(isSelected)}
                        data-testid={`modal-tag-${tag.id}`}
                      >
                        {tag.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className={styles.modalFooter} data-testid="filter-modal-footer">
              <button
                type="button"
                className={styles.resetBtn}
                onClick={handleClearAll}
                data-testid="filter-modal-reset"
              >
                Reset All
              </button>
              <button
                type="button"
                className={styles.applyBtn}
                onClick={() => setIsFilterModalOpen(false)}
                data-testid="filter-modal-apply"
              >
                {filteredVenuesCount !== undefined && totalVenuesCount !== undefined
                  ? `Show ${filteredVenuesCount} of ${totalVenuesCount} venues`
                  : 'Apply Filters'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ExploreFilters;
