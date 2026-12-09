/**
 * src/app/ui/VenueList.tsx
 *
 * Scrollable list view of venue cards supporting multi-attribute filtering,
 * search, and on-device spatial sorting ("Near me") via Haversine distance calculations.
 *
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
import { isDryDay } from './timingUtils';
import {
  filterAndSortVenues,
  attachDistances,
  type Coordinates,
  type VenueFilterCriteria,
  DEFAULT_FILTER_CRITERIA,
} from '../../core/filter';
import { ExploreFilters } from './ExploreFilters';
import styles from './VenueList.module.css';

export type CategoryFilter = 'all' | 'brewery' | 'bar' | 'pub' | 'lounge' | 'happy_hour';
export type SortOption =
  | 'recommended'
  | 'near_me'
  | 'distance_asc'
  | 'price_asc'
  | 'price_desc'
  | 'name_asc'
  | 'open_first';

export interface VenueListProps {
  venues?: Venue[];
  allVenues?: Venue[];
  totalVenuesCount?: number;
  isLoading?: boolean;
  onSelectVenue?: (venue: Venue) => void;
  selectedVenueId?: string | null;
  initialCategory?: CategoryFilter;
  initialSort?: SortOption;
  initialCriteria?: Partial<VenueFilterCriteria>;
  userCoordinates?: Coordinates | null;
  onUserCoordinatesChange?: (coords: Coordinates | null) => void;
  referenceDate?: Date;
  isDryDay?: boolean;
  dryDays?: DryDayItem[];
  className?: string;
  'data-testid'?: string;
}

export const VenueList: React.FC<VenueListProps> = ({
  venues = MOCK_VENUES,
  allVenues,
  totalVenuesCount,
  isLoading = false,
  onSelectVenue,
  selectedVenueId: controlledSelectedVenueId,
  initialCategory = 'all',
  initialSort = 'recommended',
  initialCriteria,
  userCoordinates: userCoordinatesProp,
  onUserCoordinatesChange,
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

  // Connect to Zustand store for global filter & selection synchronization
  const storeVenueId = useAppStore((state) => state.selectedVenueId);
  const storeActiveZoneId = useAppStore((state) => state.activeZoneId);
  const storeCategory = useAppStore((state) => state.selectedCategory);
  const storeSearch = useAppStore((state) => state.searchQuery);
  const storeSort = useAppStore((state) => state.sortBy);
  const storeOpenNowOnly = useAppStore((state) => state.openNowOnly);
  const storeHappyHourOnly = useAppStore((state) => state.happyHourOnly);
  const storePriceBands = useAppStore((state) => state.priceBands);
  const storeSelectedTags = useAppStore((state) => state.selectedTags);
  const storeVenueTypes = useAppStore((state) => state.venueTypes);
  const storeTagMatchMode = useAppStore((state) => state.tagMatchMode);
  const setStoreVenueId = useAppStore((state) => state.setSelectedVenueId);
  const setStoreActiveZoneId = useAppStore((state) => state.setActiveZoneId);
  const setStoreCategory = useAppStore((state) => state.setSelectedCategory);
  const setStoreSearch = useAppStore((state) => state.setSearchQuery);
  const setStoreSort = useAppStore((state) => state.setSortBy);
  const setStoreExploreCriteria = useAppStore((state) => state.setExploreCriteria);

  const hasInitialFilterOverride =
    initialCategory !== 'all' || initialCriteria !== undefined;

  const [localSearchQuery, setLocalSearchQuery] = useState<string>(storeSearch || '');
  const [localActiveCategory, setLocalActiveCategory] = useState<CategoryFilter>(
    initialCategory !== 'all' ? initialCategory : ((storeCategory as CategoryFilter) ?? 'all')
  );
  const [localSortOption, setLocalSortOption] = useState<SortOption>(
    initialSort !== 'recommended' ? initialSort : ((storeSort as SortOption) ?? 'recommended')
  );
  const [userCoordinates, setUserCoordinates] = useState<Coordinates | null>(
    userCoordinatesProp ?? null
  );

  const [localFilterCriteria, setLocalFilterCriteria] = useState<VenueFilterCriteria>(() => ({
    ...DEFAULT_FILTER_CRITERIA,
    zoneId: storeActiveZoneId,
    types:
      initialCategory !== 'all' && initialCategory !== 'happy_hour'
        ? [initialCategory]
        : [],
    hasHappyHour: initialCategory === 'happy_hour',
    ...initialCriteria,
  }));

  const searchQuery = hasInitialFilterOverride ? localSearchQuery : storeSearch;
  const activeCategory: CategoryFilter = hasInitialFilterOverride
    ? localActiveCategory
    : storeHappyHourOnly
      ? 'happy_hour'
      : storeVenueTypes.length === 1 &&
          ['brewery', 'bar', 'pub', 'lounge'].includes(storeVenueTypes[0])
        ? (storeVenueTypes[0] as CategoryFilter)
        : ((storeCategory as CategoryFilter) ?? 'all');
  const sortOption: SortOption =
    initialSort !== 'recommended'
      ? localSortOption
      : ((storeSort as SortOption) ?? 'recommended');

  const filterCriteria: VenueFilterCriteria = useMemo(
    () =>
      hasInitialFilterOverride
        ? localFilterCriteria
        : {
            ...DEFAULT_FILTER_CRITERIA,
            zoneId: storeActiveZoneId,
            openNow: storeOpenNowOnly,
            hasHappyHour: storeHappyHourOnly,
            priceBands: storePriceBands,
            tags: storeSelectedTags,
            types: storeVenueTypes,
            tagMatchMode: storeTagMatchMode,
          },
    [
      hasInitialFilterOverride,
      localFilterCriteria,
      storeActiveZoneId,
      storeOpenNowOnly,
      storeHappyHourOnly,
      storePriceBands,
      storeSelectedTags,
      storeVenueTypes,
      storeTagMatchMode,
    ]
  );

  const [internalModalVenue, setInternalModalVenue] = useState<Venue | null>(null);

  const effectiveSelectedVenueId =
    controlledSelectedVenueId !== undefined ? controlledSelectedVenueId : storeVenueId;

  const activeModalVenue = useMemo(() => {
    if (internalModalVenue) return internalModalVenue;
    if (effectiveSelectedVenueId) {
      const lookupPool = allVenues ?? venues;
      return lookupPool.find((v) => v.id === effectiveSelectedVenueId) ?? null;
    }
    return null;
  }, [internalModalVenue, effectiveSelectedVenueId, allVenues, venues]);

  // Sync internal userCoordinates with prop changes if controlled
  React.useEffect(() => {
    if (userCoordinatesProp !== undefined) {
      setUserCoordinates(userCoordinatesProp);
    }
  }, [userCoordinatesProp]);

  // Keep zone filter synchronized when map selection updates store activeZoneId
  React.useEffect(() => {
    if (!hasInitialFilterOverride) return;
    setLocalFilterCriteria((prev) =>
      prev.zoneId === storeActiveZoneId ? prev : { ...prev, zoneId: storeActiveZoneId }
    );
  }, [storeActiveZoneId, hasInitialFilterOverride]);

  // Combined filter and sort execution over venue list
  const processedVenues = useMemo(() => {
    const combinedCriteria: VenueFilterCriteria = {
      ...filterCriteria,
      searchQuery,
      now: referenceDate,
      isDryDay: isDryActive,
      dryDays,
    };

    if (activeCategory === 'happy_hour') {
      combinedCriteria.hasHappyHour = true;
    } else if (activeCategory !== 'all') {
      combinedCriteria.types = [activeCategory];
    }

    const filteredAndSorted = filterAndSortVenues(
      venues,
      combinedCriteria,
      sortOption,
      {
        userCoordinates,
        now: referenceDate,
        isDryDay: isDryActive,
        dryDays,
      }
    );

    if (userCoordinates && (sortOption === 'near_me' || sortOption === 'distance_asc')) {
      return attachDistances(filteredAndSorted, userCoordinates);
    }

    return filteredAndSorted;
  }, [
    venues,
    filterCriteria,
    searchQuery,
    activeCategory,
    sortOption,
    userCoordinates,
    referenceDate,
    isDryActive,
    dryDays,
  ]);

  if (isLoading) {
    return <VenueListSkeleton className={className} data-testid={`${testId}-skeleton`} />;
  }

  const handleSearchChange = (value: string) => {
    setLocalSearchQuery(value);
    setStoreSearch(value);
  };

  const handleCriteriaChange = (newCriteria: VenueFilterCriteria) => {
    setLocalFilterCriteria(newCriteria);
    setStoreExploreCriteria(newCriteria);

    const nextZoneId = newCriteria.zoneId ?? null;
    if (nextZoneId !== storeActiveZoneId) {
      setStoreActiveZoneId(nextZoneId);
    }

    if (newCriteria.hasHappyHour) {
      setLocalActiveCategory('happy_hour');
      setStoreCategory('happy_hour');
    } else if (
      newCriteria.types &&
      newCriteria.types.length === 1 &&
      ['brewery', 'bar', 'pub', 'lounge'].includes(newCriteria.types[0])
    ) {
      const singleType = newCriteria.types[0] as CategoryFilter;
      setLocalActiveCategory(singleType);
      setStoreCategory(singleType);
    } else if (!newCriteria.types || newCriteria.types.length === 0) {
      setLocalActiveCategory('all');
      setStoreCategory(null);
    }
  };

  const handleLocationChange = (coords: Coordinates | null) => {
    setUserCoordinates(coords);
    onUserCoordinatesChange?.(coords);
  };

  const handleSortChange = (sort: SortOption) => {
    setLocalSortOption(sort);
    setStoreSort(sort);
  };

  const handleVenueClick = (venue: Venue) => {
    setInternalModalVenue(venue);
    setStoreVenueId(venue.id);
    onSelectVenue?.(venue);
  };

  const handleCloseModal = () => {
    setInternalModalVenue(null);
    setStoreVenueId(null);
    if (typeof window !== 'undefined' && window.location) {
      if (
        window.location.pathname.startsWith('/app/v/') ||
        window.location.pathname.startsWith('/app/venue/')
      ) {
        window.history.pushState(null, '', '/app');
      }
    }
  };

  return (
    <div className={`${styles.container} ${className}`.trim()} data-testid={testId}>
      {/* Controls: Search, Explore Filter Chips Bar & Sorting */}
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

        {/* Explore Filters: Horizontal Scrollable Chips and Multi-Filter Modal */}
        <ExploreFilters
          criteria={{
            ...filterCriteria,
            searchQuery,
            hasHappyHour: activeCategory === 'happy_hour' || filterCriteria.hasHappyHour,
            types:
              activeCategory !== 'all' && activeCategory !== 'happy_hour'
                ? [activeCategory]
                : filterCriteria.types,
          }}
          onCriteriaChange={handleCriteriaChange}
          sortBy={sortOption}
          onSortChange={(s) => handleSortChange(s as SortOption)}
          userCoordinates={userCoordinates}
          onLocationChange={handleLocationChange}
          totalVenuesCount={totalVenuesCount ?? venues.length}
          filteredVenuesCount={processedVenues.length}
          referenceDate={referenceDate}
          isDryDay={isDryActive}
          dryDays={dryDays}
          chipsTestId="venue-category-filters"
        />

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
              <option value="near_me">Near Me (Distance)</option>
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
              distanceKm={'distanceKm' in v ? (v.distanceKm as number) : undefined}
              formattedDistance={
                'formattedDistance' in v ? (v.formattedDistance as string) : undefined
              }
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
        venue={activeModalVenue}
        isOpen={Boolean(activeModalVenue)}
        onClose={handleCloseModal}
        referenceDate={referenceDate}
        isDryDay={isDryActive}
        dryDays={dryDays}
      />
    </div>
  );
};

export default VenueList;
