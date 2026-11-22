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
import {
  type HopPreset,
  getHopPresetById,
} from '../../core/hopPresets';
import type { TravelMode } from '../../core/hop';

export interface AppState {
  // Selection and navigation state
  selectedVenueId: string | null;
  activeZoneId: string | null;
  activeTab: NavTab;

  // Search and filter state
  searchQuery: string;
  selectedCategory: string | null;
  sortBy: string;

  // Hop planner state
  hopVenueIds: string[];
  selectedHopPresetId: string | null;
  hopTravelMode: TravelMode;
  hopDwellMinutes: number;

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

  // Hop planner actions
  setHopVenueIds: (venueIds: string[]) => void;
  addHopVenueId: (venueId: string) => void;
  removeHopVenueId: (venueId: string) => void;
  clearHopVenues: () => void;
  setSelectedHopPresetId: (presetId: string | null) => void;
  setHopTravelMode: (mode: TravelMode) => void;
  setHopDwellMinutes: (minutes: number) => void;
  loadHopPreset: (presetOrId: HopPreset | string) => void;
}

export const initialAppState = {
  selectedVenueId: null as string | null,
  activeZoneId: null as string | null,
  activeTab: 'explore' as NavTab,
  searchQuery: '',
  selectedCategory: null as string | null,
  sortBy: 'recommended',
  hopVenueIds: [] as string[],
  selectedHopPresetId: null as string | null,
  hopTravelMode: 'walk' as TravelMode,
  hopDwellMinutes: 60,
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

  setHopVenueIds: (venueIds) => set({ hopVenueIds: [...venueIds] }),

  addHopVenueId: (venueId) =>
    set((state) => {
      if (state.hopVenueIds.includes(venueId)) return state;
      return { hopVenueIds: [...state.hopVenueIds, venueId] };
    }),

  removeHopVenueId: (venueId) =>
    set((state) => ({
      hopVenueIds: state.hopVenueIds.filter((id) => id !== venueId),
    })),

  clearHopVenues: () => set({ hopVenueIds: [], selectedHopPresetId: null }),

  setSelectedHopPresetId: (presetId) => set({ selectedHopPresetId: presetId }),

  setHopTravelMode: (mode) => set({ hopTravelMode: mode }),

  setHopDwellMinutes: (minutes) => set({ hopDwellMinutes: minutes }),

  loadHopPreset: (presetOrId) => {
    const preset =
      typeof presetOrId === 'string'
        ? getHopPresetById(presetOrId)
        : presetOrId;
    if (!preset) return;

    set({
      hopVenueIds: [...preset.venueIds],
      selectedHopPresetId: preset.id,
      activeZoneId: preset.zoneId,
      activeTab: 'hop',
      hopTravelMode: preset.recommendedMode,
      hopDwellMinutes: preset.defaultDwellMinutes,
    });
  },
}));

export default useAppStore;
