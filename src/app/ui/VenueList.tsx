/**
 * src/app/ui/VenueList.tsx
 *
 * Scrollable list view of venue cards supporting category filtering and sorting.
 * Renders from typed mock fixtures (fixtures/index.ts).
 * Tapping a venue card opens the detailed modal view (VenueDetail.tsx).
 */

import React, { useState, useMemo } from 'react';
import type { Venue, DryDayItem } from '../../core/types';
import { MOCK_VENUES } from '../../../fixtures';
import { useAppStore } from '../state/store';
import { VenueCard } from './VenueCard';
import { VenueDetail } from './VenueDetail';
import { VenueListSkeleton } from './Skeleton';
import { getTimingStatus, isDryDay } from './timingUtils';
import styles from './VenueList.module.css';

export type CategoryFilter = 'all' | 'brewery' | 'bar' | 'pub' | 'lounge' | 'happy_hour';
export type SortOption = 'recommended' | 'price_asc' | 'price_desc' | 'name_asc' | 'open_first';

export interface VenueListProps {
  venues?: Venue[];
  isLoading?: boolean;
  onSelectVenue?: (venue: Venue) => void;
  selectedVenueId?: string | null;
  initialCategory?: CategoryFilter;
  initialSort?: SortOption;
  referenceDate?: Date;
  isDryDay?: boolean;
  dryDays?: DryDayItem[];
  className?: string;
  'data-testid'?: string;
}

const CATEGORY_CHIPS: { id: CategoryFilter; label: string }[] = [
  { id: 'all', label: 'All Venues' },
  { id: 'happy_hour', label: '⚡ Happy Hour' },
  { id: 'brewery', label: 'Breweries' },
  { id: 'bar', label: 'Bars' },
  { id: 'pub', label: 'Pubs' },
  { id: 'lounge', label: 'Lounges' },
];

export const VenueList: React.FC<VenueListProps> = ({
  venues = MOCK_VENUES,
  isLoading = false,
  onSelectVenue,
  selectedVenueId: controlledSelectedVenueId,
  initialCategory = 'all',
  initialSort = 'recommended',
  referenceDate,
  isDryDay: isDryDayProp,
  dryDays,
  className = '',
  'data-testid': testId = 'venue-list',
}) => {
  // Determine active dry-day state
  const isDryActive =
    isDryDayProp !== undefined
      ? isDryDayProp
      : isDryDay(referenceDate ?? new Date(), dryDays);

  // Connect to Zustand store for selection and search synchronization
  const storeVenueId = useAppStore((state) => state.selectedVenueId);
  const storeCategory = useAppStore((state) => state.selectedCategory);
  const storeSearch = useAppStore((state) => state.searchQuery);
  const storeSort = useAppStore((state) => state.sortBy);
  const setStoreVenueId = useAppStore((state) => state.setSelectedVenueId);
  const setStoreCategory = useAppStore((state) => state.setSelectedCategory);
  const setStoreSearch = useAppStore((state) => state.setSearchQuery);
  const setStoreSort = useAppStore((state) => state.setSortBy);

  const [searchQuery, setSearchQuery] = useState<string>(
    storeSearch || ''
  );
  const [activeCategory, setActiveCategory] = useState<CategoryFilter>(
    initialCategory !== 'all' ? initialCategory : ((storeCategory as CategoryFilter) ?? 'all')
  );
  const [sortOption, setSortOption] = useState<SortOption>(
    initialSort !== 'recommended' ? initialSort : ((storeSort as SortOption) ?? 'recommended')
  );
  const [internalModalVenue, setInternalModalVenue] = useState<Venue | null>(null);

  const effectiveSelectedVenueId =
    controlledSelectedVenueId !== undefined ? controlledSelectedVenueId : storeVenueId;

  // Filter and sort venues
  const processedVenues = useMemo(() => {
    return venues
      .filter((v) => {
        // 1. Category filter
        if (activeCategory === 'happy_hour') {
          if (!v.happy_hours || v.happy_hours.length === 0) return false;
        } else if (activeCategory !== 'all') {
          if (v.type !== activeCategory) return false;
        }

        // 2. Search query filter
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase().trim();
          const matchName = v.name.toLowerCase().includes(q);
          const matchZone = v.zone_id.toLowerCase().includes(q);
          const matchTag = v.tags?.some((t) => t.label.toLowerCase().includes(q));
          if (!matchName && !matchZone && !matchTag) return false;
        }

        return true;
      })
      .sort((a, b) => {
        switch (sortOption) {
          case 'price_asc': {
            const pbA = a.price_band ?? (a.cost_for_two_inr ? a.cost_for_two_inr / 1000 : 999);
            const pbB = b.price_band ?? (b.cost_for_two_inr ? b.cost_for_two_inr / 1000 : 999);
            return pbA - pbB;
          }
          case 'price_desc': {
            const pbA = a.price_band ?? (a.cost_for_two_inr ? a.cost_for_two_inr / 1000 : -1);
            const pbB = b.price_band ?? (b.cost_for_two_inr ? b.cost_for_two_inr / 1000 : -1);
            return pbB - pbA;
          }
          case 'name_asc':
            return a.name.localeCompare(b.name);
          case 'open_first': {
            const statusA = getTimingStatus(a.hours, referenceDate, 60, isDryActive);
            const statusB = getTimingStatus(b.hours, referenceDate, 60, isDryActive);
            const score = (st: string) => (st === 'open' ? 2 : st === 'closing_soon' ? 1 : 0);
            return score(statusB.state) - score(statusA.state);
          }
          case 'recommended':
          default:
            return 0;
        }
      });
  }, [venues, activeCategory, searchQuery, sortOption, referenceDate, isDryActive]);

  if (isLoading) {
    return <VenueListSkeleton className={className} data-testid={`${testId}-skeleton`} />;
  }

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    setStoreSearch(value);
  };

  const handleCategoryChange = (category: CategoryFilter) => {
    setActiveCategory(category);
    setStoreCategory(category === 'all' ? null : category);
  };

  const handleSortChange = (sort: SortOption) => {
    setSortOption(sort);
    setStoreSort(sort);
  };

  const handleVenueClick = (venue: Venue) => {
    setInternalModalVenue(venue);
    setStoreVenueId(venue.id);
    onSelectVenue?.(venue);
  };

  const handleCloseModal = () => {
    setInternalModalVenue(null);
  };

  return (
    <div className={`${styles.container} ${className}`.trim()} data-testid={testId}>
      {/* Controls: Search, Filter Chips & Sorting */}
      <div className={styles.controlsHeader}>
        {/* Search Input */}
        <div className={styles.searchRow}>
          <svg
            className={styles.searchIcon}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => handleSearchChange(e.target.value)}
            placeholder="Search venues, zones, beers..."
            className={styles.searchInput}
            aria-label="Search venues"
            data-testid="venue-search-input"
          />
        </div>

        {/* Category Filter Chips */}
        <div
          className={styles.filterRow}
          role="group"
          aria-label="Category filters"
          data-testid="venue-category-filters"
        >
          {CATEGORY_CHIPS.map((chip) => {
            const isActive = activeCategory === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                className={`${styles.chip} ${isActive ? styles.chipActive : ''}`}
                onClick={() => handleCategoryChange(chip.id)}
                aria-pressed={isActive}
                data-testid={`filter-chip-${chip.id}`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>

        {/* Secondary Info: Count & Sort Select */}
        <div className={styles.sortRow}>
          <span className={styles.venueCount} data-testid="venue-count">
            {processedVenues.length} {processedVenues.length === 1 ? 'VENUE' : 'VENUES'}
          </span>

          <div className={styles.sortSelectWrapper}>
            <label htmlFor="venue-sort-select" className={styles.sortLabel}>
              Sort:
            </label>
            <select
              id="venue-sort-select"
              value={sortOption}
              onChange={(e) => handleSortChange(e.target.value as SortOption)}
              className={styles.sortSelect}
              aria-label="Sort venues by"
              data-testid="venue-sort-select"
            >
              <option value="recommended">Recommended</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
              <option value="name_asc">Name (A–Z)</option>
              <option value="open_first">Open First</option>
            </select>
          </div>
        </div>
      </div>

      {/* Scrollable Venue Cards List */}
      <div
        className={styles.cardsList}
        role="feed"
        aria-label="Available venues"
        data-testid="venue-cards-list"
      >
        {processedVenues.length > 0 ? (
          processedVenues.map((v) => (
            <VenueCard
              key={v.id}
              venue={v}
              isSelected={effectiveSelectedVenueId === v.id || internalModalVenue?.id === v.id}
              onClick={() => handleVenueClick(v)}
              referenceDate={referenceDate}
              isDryDay={isDryActive}
              dryDays={dryDays}
              data-testid={`venue-card-${v.id}`}
            />
          ))
        ) : (
          <div className={styles.emptyState} data-testid="venue-empty-state">
            <span className={styles.emptyTitle}>No venues match your criteria</span>
            <span className={styles.emptySubtitle}>
              Try clearing your search query or selecting &quot;All Venues&quot;.
            </span>
          </div>
        )}
      </div>

      {/* Detailed Modal View */}
      <VenueDetail
        venue={internalModalVenue}
        isOpen={Boolean(internalModalVenue)}
        onClose={handleCloseModal}
        referenceDate={referenceDate}
        isDryDay={isDryActive}
        dryDays={dryDays}
      />
    </div>
  );
};

export default VenueList;
