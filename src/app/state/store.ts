/**
 * src/app/state/store.ts
 *
 * Client UI, selection, and planner state store built with Zustand.
 *
 * Coordinates:
 * - Selected venue across MapView and BottomSheet / SidePanel
 * - Active zone filter for geographic navigation
 * - Active navigation tab ('explore' | 'budget' | 'hop' | 'split')
 * - Search query and category filter chips
 * - Sorting options
 */

import { create } from 'zustand';
import type { NavTab } from '../ui/navTypes';

export interface AppState {
  // Selection and navigation state
  selectedVenueId: string | null;
  activeZoneId: string | null;
  activeTab: NavTab;

  // Search and filter state
  searchQuery: string;
  selectedCategory: string | null;
  sortBy: string;

  // Actions
  setSelectedVenueId: (id: string | null) => void;
  setActiveZoneId: (zoneId: string | null) => void;
  setActiveTab: (tab: NavTab) => void;
  setSearchQuery: (query: string) => void;
  setSelectedCategory: (category: string | null) => void;
  setSortBy: (sortBy: string) => void;
  resetFilters: () => void;
  resetSelection: () => void;
  resetAll: () => void;
}

export const initialAppState = {
  selectedVenueId: null as string | null,
  activeZoneId: null as string | null,
  activeTab: 'explore' as NavTab,
  searchQuery: '',
  selectedCategory: null as string | null,
  sortBy: 'recommended',
};

export const useAppStore = create<AppState>()((set) => ({
  ...initialAppState,

  setSelectedVenueId: (id) => set({ selectedVenueId: id }),
  setActiveZoneId: (zoneId) => set({ activeZoneId: zoneId }),
  setActiveTab: (tab) => set({ activeTab: tab }),
  setSearchQuery: (query) => set({ searchQuery: query }),
  setSelectedCategory: (category) => set({ selectedCategory: category }),
  setSortBy: (sortBy) => set({ sortBy }),

  resetFilters: () =>
    set({
      searchQuery: '',
      selectedCategory: null,
      sortBy: 'recommended',
    }),

  resetSelection: () =>
    set({
      selectedVenueId: null,
      activeZoneId: null,
    }),

  resetAll: () =>
    set({
      ...initialAppState,
    }),
}));

export default useAppStore;
