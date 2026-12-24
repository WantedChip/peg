import React, { useState, useEffect, useMemo, useCallback } from 'react';
import type {
  LiquorItem,
  LiquorCategorySummary,
  LiquorBrandSummary,
  LiquorSortOption,
} from '../../core/types';
import { fetchLiquors } from '../api/client';
import { getLiquorCategorySvg } from '../../assets/liquor-categories';
import styles from './MrpCatalog.module.css';

export interface MrpCatalogProps {
  className?: string;
  'data-testid'?: string;
}

const PAGE_SIZE = 60;

function formatInr(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

function formatVolume(ml: number): string {
  if (ml >= 1000 && ml % 1000 === 0) {
    return `${ml / 1000}L`;
  }
  return `${Math.round(ml)} ML`;
}

export const MrpCatalog: React.FC<MrpCatalogProps> = ({
  className = '',
  'data-testid': testId = 'mrp-catalog',
}) => {
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedBrand, setSelectedBrand] = useState('');
  const [sortBy, setSortBy] = useState<LiquorSortOption>('name-asc');

  const [items, setItems] = useState<LiquorItem[]>([]);
  const [categories, setCategories] = useState<LiquorCategorySummary[]>([]);
  const [brands, setBrands] = useState<LiquorBrandSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedSlug, setExpandedSlug] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  // Debounce search input so typing feels instant without spamming /api/liquors
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, 220);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Fetch initial page whenever filters or sort change
  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    const load = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const res = await fetchLiquors(
          {
            q: debouncedQuery || undefined,
            category: selectedCategory || undefined,
            brand: selectedBrand || undefined,
            sort: sortBy,
            offset: 0,
            limit: PAGE_SIZE,
            includeFacets: categories.length === 0 || brands.length === 0,
          },
          { signal: controller.signal }
        );
        if (cancelled) return;
        setItems(res.items);
        setTotal(res.total);
        if (res.categories.length > 0) {
          setCategories(res.categories);
        }
        if (res.brands.length > 0) {
          setBrands(res.brands);
        }
      } catch (err) {
        if (cancelled || controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Unable to load Mumbai liquor MRP catalog');
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedQuery, selectedCategory, selectedBrand, sortBy, reloadTick]);

  const handleLoadMore = useCallback(async () => {
    if (isLoadingMore || items.length >= total) return;
    setIsLoadingMore(true);
    setError(null);
    try {
      const res = await fetchLiquors({
        q: debouncedQuery || undefined,
        category: selectedCategory || undefined,
        brand: selectedBrand || undefined,
        sort: sortBy,
        offset: items.length,
        limit: PAGE_SIZE,
        includeFacets: false,
      });
      setItems((prev) => {
        const seen = new Set(prev.map((p) => p.slug));
        const next = res.items.filter((i) => !seen.has(i.slug));
        return [...prev, ...next];
      });
      setTotal(res.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load more liquors');
    } finally {
      setIsLoadingMore(false);
    }
  }, [isLoadingMore, items.length, total, debouncedQuery, selectedCategory, selectedBrand, sortBy]);

  const totalCatalogCount = useMemo(
    () => categories.reduce((sum, c) => sum + c.count, 0),
    [categories]
  );

  const hasActiveFilters = Boolean(debouncedQuery || selectedCategory || selectedBrand);

  const handleClearFilters = () => {
    setSearchInput('');
    setDebouncedQuery('');
    setSelectedCategory('');
    setSelectedBrand('');
    setSortBy('name-asc');
  };

  return (
    <div className={`${styles.catalog} ${className}`.trim()} data-testid={testId}>
      {/* Search bar */}
      <div className={styles.searchRow}>
        <div className={styles.searchInputWrap}>
          <svg
            className={styles.searchIcon}
            width="16"
            height="16"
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
            className={styles.searchInput}
            placeholder="Search liquor, brand, type, or tasting notes..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            aria-label="Search Mumbai liquors"
            data-testid="mrp-search-input"
          />
          {searchInput && (
            <button
              type="button"
              className={styles.searchClear}
              onClick={() => setSearchInput('')}
              aria-label="Clear search"
              data-testid="mrp-search-clear"
            >
              &times;
            </button>
          )}
        </div>
      </div>

      {/* Category filter pills */}
      {categories.length > 0 && (
        <div
          className={styles.categoryScroller}
          role="group"
          aria-label="Filter by liquor category"
          data-testid="mrp-category-filters"
        >
          <button
            type="button"
            className={`${styles.categoryPill} ${selectedCategory === '' ? styles.categoryPillActive : ''}`}
            onClick={() => setSelectedCategory('')}
            data-testid="mrp-cat-all"
          >
            <span>All</span>
            <span className={styles.pillCount}>{totalCatalogCount.toLocaleString('en-IN')}</span>
          </button>
          {categories.map((cat) => {
            const active = selectedCategory === cat.slug;
            return (
              <button
                key={cat.slug}
                type="button"
                className={`${styles.categoryPill} ${active ? styles.categoryPillActive : ''}`}
                onClick={() => setSelectedCategory(active ? '' : cat.slug)}
                data-testid={`mrp-cat-${cat.slug}`}
              >
                <img
                  src={getLiquorCategorySvg(cat.slug)}
                  alt=""
                  className={styles.pillThumb}
                  loading="lazy"
                  aria-hidden="true"
                />
                <span>{cat.name}</span>
                <span className={styles.pillCount}>{cat.count}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Brand + Sort dropdowns */}
      <div className={styles.controlsRow}>
        <label className={styles.selectLabel}>
          <span className={styles.selectCaption}>Brand</span>
          <select
            className={styles.select}
            value={selectedBrand}
            onChange={(e) => setSelectedBrand(e.target.value)}
            aria-label="Filter by brand"
            data-testid="mrp-brand-select"
          >
            <option value="">All Brands ({brands.length})</option>
            {brands.map((b) => (
              <option key={b.slug} value={b.slug}>
                {b.name} ({b.count})
              </option>
            ))}
          </select>
        </label>

        <label className={styles.selectLabel}>
          <span className={styles.selectCaption}>Sort</span>
          <select
            className={styles.select}
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as LiquorSortOption)}
            aria-label="Sort liquors"
            data-testid="mrp-sort-select"
          >
            <option value="name-asc">Name A–Z</option>
            <option value="price-asc">MRP: Low → High</option>
            <option value="price-desc">MRP: High → Low</option>
            <option value="brand-asc">Brand A–Z</option>
          </select>
        </label>
      </div>

      {/* Results count & reset */}
      <div className={styles.summaryBar} data-testid="mrp-summary">
        <span className={styles.summaryText}>
          {isLoading
            ? 'Loading catalog…'
            : `Showing ${items.length.toLocaleString('en-IN')} of ${total.toLocaleString('en-IN')} pours`}
        </span>
        {hasActiveFilters && (
          <button
            type="button"
            className={styles.clearFiltersBtn}
            onClick={handleClearFilters}
            data-testid="mrp-clear-filters"
          >
            Clear filters
          </button>
        )}
      </div>

      {/* Error state */}
      {error && (
        <div className={styles.statusCard} role="alert" data-testid="mrp-error">
          <p className={styles.statusTitle}>Could not load MRP catalog</p>
          <p className={styles.statusMessage}>{error}</p>
          <button
            type="button"
            className={styles.retryBtn}
            onClick={() => setReloadTick((t) => t + 1)}
          >
            Retry
          </button>
        </div>
      )}

      {/* Loading skeleton */}
      {isLoading && !error && (
        <div className={styles.list} data-testid="mrp-loading">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className={styles.skeletonCard} aria-hidden="true" />
          ))}
        </div>
      )}

      {/* Empty state */}
      {!isLoading && !error && items.length === 0 && (
        <div className={styles.statusCard} data-testid="mrp-empty">
          <p className={styles.statusTitle}>No matching liquors</p>
          <p className={styles.statusMessage}>
            Try clearing your search or choosing a different category or brand.
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              className={styles.retryBtn}
              onClick={handleClearFilters}
            >
              Reset filters
            </button>
          )}
        </div>
      )}

      {/* Liquor cards list */}
      {!isLoading && items.length > 0 && (
        <div className={styles.list} data-testid="mrp-list">
          {items.map((item) => {
            const isExpanded = expandedSlug === item.slug;
            const svgUrl = getLiquorCategorySvg(
              item.category_slug,
              item.name,
              item.type_label ?? undefined
            );

            return (
              <article
                key={item.slug}
                className={`${styles.card} ${isExpanded ? styles.cardExpanded : ''}`}
                data-testid="mrp-card"
              >
                <button
                  type="button"
                  className={styles.cardButton}
                  onClick={() => setExpandedSlug(isExpanded ? null : item.slug)}
                  aria-expanded={item.tasting_notes ? isExpanded : undefined}
                >
                  <div className={styles.bottleStage}>
                    <img
                      src={svgUrl}
                      alt={`${item.category_name} bottle`}
                      className={styles.bottleImg}
                      loading="lazy"
                    />
                  </div>

                  <div className={styles.cardBody}>
                    <div className={styles.cardMetaTop}>
                      <span className={styles.brand}>{item.brand_name}</span>
                      <span className={styles.categoryChip}>{item.category_name}</span>
                    </div>
                    <h4 className={styles.productName}>{item.name}</h4>
                    <div className={styles.cardMetaBottom}>
                      <span className={styles.priceBadge}>{formatInr(item.price_inr)}</span>
                      <span className={styles.volumeBadge}>{formatVolume(item.volume_ml)}</span>
                      {item.type_label && item.type_label !== item.category_name && (
                        <span className={styles.typeLabel}>{item.type_label}</span>
                      )}
                    </div>
                  </div>
                </button>

                {isExpanded && item.tasting_notes && (
                  <div className={styles.tastingNotes}>
                    <span className={styles.notesLabel}>Tasting notes</span>
                    <p className={styles.notesText}>{item.tasting_notes}</p>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Load more */}
      {!isLoading && items.length < total && (
        <div className={styles.loadMoreWrap}>
          <button
            type="button"
            className={styles.loadMoreBtn}
            onClick={handleLoadMore}
            disabled={isLoadingMore}
            data-testid="mrp-load-more"
          >
            {isLoadingMore
              ? 'Loading…'
              : `Load more (${(total - items.length).toLocaleString('en-IN')} remaining)`}
          </button>
        </div>
      )}
    </div>
  );
};

export default MrpCatalog;
