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
import { resolveActiveTheme, type ThemeMode } from '../ui/themeUtils';
import {
  type HopPreset,
  getHopPresetById,
} from '../../core/hopPresets';
import type { TravelMode } from '../../core/hop';
import type { VenueFilterCriteria } from '../../core/filter';
import type { PriceBand } from '../../core/types';
import type {
  SharedPlan,
  SharedBudgetPlan,
  SharedSplitPlan,
} from '../../core/shareLink';

export interface AppState {
  // Selection and navigation state
  selectedVenueId: string | null;
  activeZoneId: string | null;
  activeTab: NavTab;
  theme: ThemeMode;

  // Search and filter state
  searchQuery: string;
  selectedCategory: string | null;
  sortBy: string;
  openNowOnly: boolean;
  happyHourOnly: boolean;
  priceBands: (PriceBand | number)[];
  selectedTags: string[];
  venueTypes: string[];
  tagMatchMode: 'any' | 'all';

  // Hop planner state
  hopVenueIds: string[];
  selectedHopPresetId: string | null;
  hopTravelMode: TravelMode;
  hopDwellMinutes: number;

  // Shared plan state (v0.7.3)
  sharedBudgetOptions: SharedBudgetPlan | null;
  sharedSplitOptions: SharedSplitPlan | null;
  lastLoadedPlan: SharedPlan | null;
  planLoadNotification: string | null;

  // Actions
  setSelectedVenueId: (id: string | null) => void;
  setActiveZoneId: (zoneId: string | null) => void;
  setActiveTab: (tab: NavTab) => void;
  setTheme: (theme: ThemeMode) => void;
  setSearchQuery: (query: string) => void;
  setSelectedCategory: (category: string | null) => void;
  setSortBy: (sortBy: string) => void;
  setOpenNowOnly: (openNowOnly: boolean) => void;
  setHappyHourOnly: (happyHourOnly: boolean) => void;
  setPriceBands: (priceBands: (PriceBand | number)[]) => void;
  setSelectedTags: (tags: string[]) => void;
  setVenueTypes: (types: string[]) => void;
  setTagMatchMode: (mode: 'any' | 'all') => void;
  setExploreCriteria: (criteria: VenueFilterCriteria) => void;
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

  // Shared plan actions (v0.7.3)
  loadSharedPlan: (plan: SharedPlan) => boolean;
  clearPlanNotification: () => void;
}

export const initialAppState = {
  selectedVenueId: null as string | null,
  activeZoneId: null as string | null,
  activeTab: 'explore' as NavTab,
  theme: 'dark' as ThemeMode,
  searchQuery: '',
  selectedCategory: null as string | null,
  sortBy: 'recommended',
  openNowOnly: false,
  happyHourOnly: false,
  priceBands: [] as (PriceBand | number)[],
  selectedTags: [] as string[],
  venueTypes: [] as string[],
  tagMatchMode: 'any' as 'any' | 'all',
  hopVenueIds: [] as string[],
  selectedHopPresetId: null as string | null,
  hopTravelMode: 'walk' as TravelMode,
  hopDwellMinutes: 60,
  sharedBudgetOptions: null as SharedBudgetPlan | null,
  sharedSplitOptions: null as SharedSplitPlan | null,
  lastLoadedPlan: null as SharedPlan | null,
  planLoadNotification: null as string | null,
};

export const useAppStore = create<AppState>()((set) => ({
  ...initialAppState,
  theme: resolveActiveTheme(),

  setSelectedVenueId: (id) => set({ selectedVenueId: id }),
  setActiveZoneId: (zoneId) => set({ activeZoneId: zoneId }),
  setActiveTab: (tab) => set({ activeTab: tab }),
  setTheme: (theme) => set({ theme }),
  setSearchQuery: (query) => set({ searchQuery: query }),
  setSelectedCategory: (category) => set({ selectedCategory: category }),
  setSortBy: (sortBy) => set({ sortBy }),
  setOpenNowOnly: (openNowOnly) => set({ openNowOnly }),
  setHappyHourOnly: (happyHourOnly) => set({ happyHourOnly }),
  setPriceBands: (priceBands) => set({ priceBands: [...priceBands] }),
  setSelectedTags: (selectedTags) => set({ selectedTags: [...selectedTags] }),
  setVenueTypes: (venueTypes) => set({ venueTypes: [...venueTypes] }),
  setTagMatchMode: (tagMatchMode) => set({ tagMatchMode }),
  setExploreCriteria: (criteria) =>
    set((state) => {
      const types = criteria.types ? [...criteria.types.map(String)] : [];
      const hasHappyHour = Boolean(criteria.hasHappyHour);
      let nextCategory: string | null = null;
      if (hasHappyHour) {
        nextCategory = 'happy_hour';
      } else if (types.length === 1 && ['brewery', 'bar', 'pub', 'lounge'].includes(types[0])) {
        nextCategory = types[0];
      }
      return {
        searchQuery: criteria.searchQuery ?? state.searchQuery,
        activeZoneId: criteria.zoneId !== undefined ? criteria.zoneId : state.activeZoneId,
        openNowOnly: Boolean(criteria.openNow),
        happyHourOnly: hasHappyHour,
        priceBands: criteria.priceBands ? [...criteria.priceBands] : [],
        selectedTags: criteria.tags ? [...criteria.tags] : [],
        venueTypes: types,
        tagMatchMode: criteria.tagMatchMode ?? 'any',
        selectedCategory: nextCategory,
      };
    }),

  resetFilters: () =>
    set({
      searchQuery: '',
      selectedCategory: null,
      sortBy: 'recommended',
      openNowOnly: false,
      happyHourOnly: false,
      priceBands: [],
      selectedTags: [],
      venueTypes: [],
      tagMatchMode: 'any',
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

  loadSharedPlan: (plan: SharedPlan): boolean => {
    if (!plan || !plan.type) return false;

    if (plan.type === 'hop') {
      set({
        activeTab: 'hop',
        hopVenueIds: [...plan.venueIds],
        activeZoneId: plan.zoneId ?? null,
        hopTravelMode: plan.travelMode ?? 'walk',
        hopDwellMinutes: plan.dwellMinutes ?? 60,
        selectedHopPresetId: plan.presetId ?? null,
        lastLoadedPlan: plan,
        planLoadNotification: `Loaded ${plan.venueIds.length}-stop pub crawl itinerary`,
      });
      return true;
    }

    if (plan.type === 'budget') {
      set({
        activeTab: 'budget',
        selectedVenueId: plan.venueId ?? null,
        activeZoneId: plan.zoneId ?? null,
        sharedBudgetOptions: { ...plan },
        lastLoadedPlan: plan,
        planLoadNotification: `Loaded ₹${plan.totalBudgetInr} budget knapsack plan`,
      });
      return true;
    }

    if (plan.type === 'split') {
      set({
        activeTab: 'split',
        sharedSplitOptions: { ...plan },
        lastLoadedPlan: plan,
        planLoadNotification: 'Loaded fair-share bill split plan',
      });
      return true;
    }

    return false;
  },

  clearPlanNotification: () => set({ planLoadNotification: null }),
}));

export default useAppStore;
