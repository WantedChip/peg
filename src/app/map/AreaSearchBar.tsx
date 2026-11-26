import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  searchAreaBoundaries,
  searchLocalLiveZones,
  type AreaSearchResult,
} from '../api/geocoder';
import styles from './AreaSearchBar.module.css';

export interface AreaSearchBarProps {
  selectedArea: AreaSearchResult | null;
  onSelectArea: (area: AreaSearchResult) => void;
  onClearArea: () => void;
  className?: string;
  'data-testid'?: string;
}

const DEBOUNCE_MS = 350;

export const AreaSearchBar: React.FC<AreaSearchBarProps> = ({
  selectedArea,
  onSelectArea,
  onClearArea,
  className = '',
  'data-testid': testId = 'area-search-bar',
}) => {
  const [query, setQuery] = useState<string>(selectedArea ? selectedArea.name : '');
  const [results, setResults] = useState<AreaSearchResult[]>([]);
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const skipNextSearchRef = useRef<boolean>(false);

  // Sync input text when selectedArea changes externally (e.g., cleared)
  useEffect(() => {
    if (!selectedArea) {
      // Only clear if user didn't just clear via typing
      return;
    }
    skipNextSearchRef.current = true;
    setQuery(selectedArea.name);
    setIsOpen(false);
  }, [selectedArea]);

  // Close dropdown on outside pointer down
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  // Debounced Nominatim + instant local live zone search
  useEffect(() => {
    if (skipNextSearchRef.current) {
      skipNextSearchRef.current = false;
      return;
    }

    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setIsLoading(false);
      setHighlightedIndex(-1);
      return;
    }

    // Immediate local live MMR zone matches
    const instantLocal = searchLocalLiveZones(trimmed);
    setResults(instantLocal);
    setHighlightedIndex(instantLocal.length > 0 ? 0 : -1);

    if (trimmed.length < 2) {
      setIsLoading(false);
      return;
    }

    const controller = new AbortController();
    setIsLoading(true);

    const timer = setTimeout(async () => {
      try {
        const combined = await searchAreaBoundaries(trimmed, controller.signal);
        if (!controller.signal.aborted) {
          setResults(combined);
          setHighlightedIndex(combined.length > 0 ? 0 : -1);
          setIsLoading(false);
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    }, DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const handleSelect = useCallback(
    (area: AreaSearchResult) => {
      skipNextSearchRef.current = true;
      setQuery(area.name);
      setIsOpen(false);
      setHighlightedIndex(-1);
      onSelectArea(area);
    },
    [onSelectArea]
  );

  const handleClear = useCallback(() => {
    skipNextSearchRef.current = false;
    setQuery('');
    setResults([]);
    setIsOpen(false);
    setHighlightedIndex(-1);
    onClearArea();
    inputRef.current?.focus();
  }, [onClearArea]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setQuery(val);
    setIsOpen(val.trim().length > 0);
    if (!val.trim() && selectedArea) {
      onClearArea();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!isOpen && results.length > 0) {
        setIsOpen(true);
        setHighlightedIndex(0);
      } else if (results.length > 0) {
        setHighlightedIndex((prev) => (prev + 1) % results.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (results.length > 0) {
        setIsOpen(true);
        setHighlightedIndex((prev) => (prev - 1 + results.length) % results.length);
      }
    } else if (e.key === 'Enter') {
      if (isOpen && results.length > 0) {
        e.preventDefault();
        const target =
          highlightedIndex >= 0 && highlightedIndex < results.length
            ? results[highlightedIndex]
            : results[0];
        handleSelect(target);
      }
    } else if (e.key === 'Escape') {
      if (isOpen) {
        e.preventDefault();
        setIsOpen(false);
      } else if (query) {
        e.preventDefault();
        handleClear();
      }
    }
  };

  const listboxId = 'area-search-listbox';
  const activeOptionId =
    isOpen && highlightedIndex >= 0 && results[highlightedIndex]
      ? `area-option-${results[highlightedIndex].id}`
      : undefined;

  return (
    <div
      ref={containerRef}
      className={`${styles.wrapper} ${className}`.trim()}
      data-testid={testId}
    >
      <div className={styles.searchBar}>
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
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={isOpen && results.length > 0}
          aria-controls={listboxId}
          aria-activedescendant={activeOptionId}
          aria-autocomplete="list"
          aria-label="Search area, town, or city"
          placeholder="Search area, town, or city (e.g. Bandra, Pune)..."
          value={query}
          onChange={handleInputChange}
          onFocus={() => {
            if (query.trim().length > 0 && results.length > 0) {
              setIsOpen(true);
            }
          }}
          onKeyDown={handleKeyDown}
          className={styles.input}
          data-testid="area-search-input"
        />

        {isLoading && (
          <span
            className={styles.spinner}
            aria-label="Searching areas"
            data-testid="area-search-spinner"
          />
        )}

        {(query || selectedArea) && (
          <button
            type="button"
            onClick={handleClear}
            className={styles.clearButton}
            aria-label="Clear area search"
            data-testid="area-search-clear"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              width="16"
              height="16"
              aria-hidden="true"
            >
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        )}
      </div>

      {/* Autocomplete dropdown */}
      {isOpen && (results.length > 0 || isLoading) && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label="Area search suggestions"
          className={styles.dropdown}
          data-testid="area-search-listbox"
        >
          {results.map((area, index) => {
            const isHighlighted = index === highlightedIndex;
            return (
              <li
                key={area.id}
                id={`area-option-${area.id}`}
                role="option"
                aria-selected={isHighlighted}
                className={`${styles.option} ${isHighlighted ? styles.optionActive : ''}`}
                onMouseEnter={() => setHighlightedIndex(index)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  handleSelect(area);
                }}
                data-testid={`area-option-${area.id}`}
              >
                <div className={styles.optionMain}>
                  <span className={styles.optionName}>{area.name}</span>
                  <span className={styles.optionSub}>{area.displayName}</span>
                </div>
                <span
                  className={`${styles.optionBadge} ${
                    area.isLiveZone ? styles.optionBadgeLive : ''
                  }`}
                >
                  {area.isLiveZone ? 'Live Zone' : area.category}
                </span>
              </li>
            );
          })}
          {results.length === 0 && isLoading && (
            <li className={styles.emptyOption} role="status">
              Searching OpenStreetMap boundaries...
            </li>
          )}
        </ul>
      )}

      {/* Selected area coverage status pill */}
      {selectedArea && !isOpen && (
        <div
          className={`${styles.statusPill} ${
            selectedArea.isLiveZone ? styles.statusPillLive : styles.statusPillOutside
          }`}
          data-testid="area-status-pill"
          role="status"
          aria-live="polite"
        >
          <span className={styles.statusDot} aria-hidden="true" />
          <span className={styles.statusText}>
            {selectedArea.isLiveZone
              ? `${selectedArea.name} · Live MMR Zone`
              : `${selectedArea.name} · Outside 16 live MMR zones (Coming soon)`}
          </span>
          <button
            type="button"
            className={styles.statusClearBtn}
            onClick={handleClear}
            aria-label={`Clear ${selectedArea.name} boundary`}
            data-testid="area-status-clear"
          >
            Clear
          </button>
        </div>
      )}
    </div>
  );
};

export default AreaSearchBar;
