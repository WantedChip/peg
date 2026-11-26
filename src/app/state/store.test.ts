import { describe, it, expect, beforeEach } from 'vitest';
import { useAppStore, initialAppState } from './store';

describe('Zustand AppState Store', () => {
  beforeEach(() => {
    // Reset store data fields to initial state before each test
    useAppStore.getState().resetAll();
  });

  it('initializes with default state values', () => {
    const state = useAppStore.getState();

    expect(state.selectedVenueId).toBeNull();
    expect(state.activeZoneId).toBeNull();
    expect(state.activeTab).toBe('explore');
    expect(state.searchQuery).toBe('');
    expect(state.selectedCategory).toBeNull();
    expect(state.sortBy).toBe('recommended');
    expect(state.theme).toBe('dark');
  });

  it('updates theme between dark and light via setTheme', () => {
    expect(useAppStore.getState().theme).toBe('dark');
    useAppStore.getState().setTheme('light');
    expect(useAppStore.getState().theme).toBe('light');
    useAppStore.getState().setTheme('dark');
    expect(useAppStore.getState().theme).toBe('dark');
  });

  it('updates selectedVenueId via setSelectedVenueId', () => {
    expect(useAppStore.getState().selectedVenueId).toBeNull();

    useAppStore.getState().setSelectedVenueId('venue-bandra-toit');
    expect(useAppStore.getState().selectedVenueId).toBe('venue-bandra-toit');

    useAppStore.getState().setSelectedVenueId(null);
    expect(useAppStore.getState().selectedVenueId).toBeNull();
  });

  it('updates activeZoneId via setActiveZoneId', () => {
    expect(useAppStore.getState().activeZoneId).toBeNull();

    useAppStore.getState().setActiveZoneId('bandra-west');
    expect(useAppStore.getState().activeZoneId).toBe('bandra-west');

    useAppStore.getState().setActiveZoneId(null);
    expect(useAppStore.getState().activeZoneId).toBeNull();
  });

  it('transitions activeTab between navigation tabs via setActiveTab', () => {
    expect(useAppStore.getState().activeTab).toBe('explore');

    useAppStore.getState().setActiveTab('budget');
    expect(useAppStore.getState().activeTab).toBe('budget');

    useAppStore.getState().setActiveTab('hop');
    expect(useAppStore.getState().activeTab).toBe('hop');

    useAppStore.getState().setActiveTab('split');
    expect(useAppStore.getState().activeTab).toBe('split');

    useAppStore.getState().setActiveTab('explore');
    expect(useAppStore.getState().activeTab).toBe('explore');
  });

  it('updates searchQuery via setSearchQuery', () => {
    expect(useAppStore.getState().searchQuery).toBe('');

    useAppStore.getState().setSearchQuery('stout craft beer');
    expect(useAppStore.getState().searchQuery).toBe('stout craft beer');

    useAppStore.getState().setSearchQuery('');
    expect(useAppStore.getState().searchQuery).toBe('');
  });

  it('updates selectedCategory via setSelectedCategory', () => {
    expect(useAppStore.getState().selectedCategory).toBeNull();

    useAppStore.getState().setSelectedCategory('brewery');
    expect(useAppStore.getState().selectedCategory).toBe('brewery');

    useAppStore.getState().setSelectedCategory(null);
    expect(useAppStore.getState().selectedCategory).toBeNull();
  });

  it('updates sortBy via setSortBy', () => {
    expect(useAppStore.getState().sortBy).toBe('recommended');

    useAppStore.getState().setSortBy('price_asc');
    expect(useAppStore.getState().sortBy).toBe('price_asc');

    useAppStore.getState().setSortBy('open_first');
    expect(useAppStore.getState().sortBy).toBe('open_first');
  });

  it('resets filters via resetFilters while preserving active tab and selections', () => {
    // Set up dirty state
    useAppStore.setState({
      selectedVenueId: 'v-1',
      activeZoneId: 'z-1',
      activeTab: 'budget',
      searchQuery: 'downtown pub',
      selectedCategory: 'pub',
      sortBy: 'price_desc',
    });

    useAppStore.getState().resetFilters();

    const state = useAppStore.getState();
    // Filters should be reset to defaults
    expect(state.searchQuery).toBe('');
    expect(state.selectedCategory).toBeNull();
    expect(state.sortBy).toBe('recommended');

    // Tab and selections should remain unchanged
    expect(state.selectedVenueId).toBe('v-1');
    expect(state.activeZoneId).toBe('z-1');
    expect(state.activeTab).toBe('budget');
  });

  it('resets venue and zone selection via resetSelection while preserving filters', () => {
    useAppStore.setState({
      selectedVenueId: 'v-1',
      activeZoneId: 'z-1',
      activeTab: 'hop',
      searchQuery: 'beer',
      selectedCategory: 'brewery',
      sortBy: 'name_asc',
    });

    useAppStore.getState().resetSelection();

    const state = useAppStore.getState();
    expect(state.selectedVenueId).toBeNull();
    expect(state.activeZoneId).toBeNull();

    // Filters and tab preserved
    expect(state.activeTab).toBe('hop');
    expect(state.searchQuery).toBe('beer');
    expect(state.selectedCategory).toBe('brewery');
    expect(state.sortBy).toBe('name_asc');
  });

  it('resets entire state back to initial state via resetAll', () => {
    useAppStore.setState({
      selectedVenueId: 'v-special',
      activeZoneId: 'z-andheri',
      activeTab: 'split',
      searchQuery: 'cocktails',
      selectedCategory: 'bar',
      sortBy: 'price_asc',
    });

    useAppStore.getState().resetAll();

    expect(useAppStore.getState()).toEqual(expect.objectContaining(initialAppState));
  });

  it('notifies subscribers upon state change', () => {
    let callCount = 0;
    let lastVenueId: string | null = null;

    const unsubscribe = useAppStore.subscribe((state) => {
      callCount += 1;
      lastVenueId = state.selectedVenueId;
    });

    useAppStore.getState().setSelectedVenueId('v-notified');
    expect(callCount).toBe(1);
    expect(lastVenueId).toBe('v-notified');

    useAppStore.getState().setSelectedVenueId('v-second');
    expect(callCount).toBe(2);
    expect(lastVenueId).toBe('v-second');

    unsubscribe();

    useAppStore.getState().setSelectedVenueId('v-third');
    // Call count should not increase after unsubscribe
    expect(callCount).toBe(2);
  });

  describe('Hop planner state and preset loading', () => {
    it('initializes with default hop planner state', () => {
      const state = useAppStore.getState();
      expect(state.hopVenueIds).toEqual([]);
      expect(state.selectedHopPresetId).toBeNull();
      expect(state.hopTravelMode).toBe('walk');
      expect(state.hopDwellMinutes).toBe(60);
    });

    it('manages hopVenueIds via setHopVenueIds, addHopVenueId, removeHopVenueId, clearHopVenues', () => {
      const store = useAppStore.getState();

      store.setHopVenueIds(['v1', 'v2']);
      expect(useAppStore.getState().hopVenueIds).toEqual(['v1', 'v2']);

      store.addHopVenueId('v3');
      expect(useAppStore.getState().hopVenueIds).toEqual(['v1', 'v2', 'v3']);

      // Duplicate addition should be ignored
      store.addHopVenueId('v2');
      expect(useAppStore.getState().hopVenueIds).toEqual(['v1', 'v2', 'v3']);

      store.removeHopVenueId('v2');
      expect(useAppStore.getState().hopVenueIds).toEqual(['v1', 'v3']);

      store.clearHopVenues();
      expect(useAppStore.getState().hopVenueIds).toEqual([]);
    });

    it('updates hop travel mode and dwell minutes', () => {
      const store = useAppStore.getState();

      store.setHopTravelMode('cab');
      expect(useAppStore.getState().hopTravelMode).toBe('cab');

      store.setHopDwellMinutes(90);
      expect(useAppStore.getState().hopDwellMinutes).toBe(90);
    });

    it('loads a curated preset cleanly into planner state by preset ID', () => {
      const store = useAppStore.getState();

      store.loadHopPreset('bandra_craft_sunset');

      const state = useAppStore.getState();
      expect(state.selectedHopPresetId).toBe('bandra_craft_sunset');
      expect(state.activeZoneId).toBe('bandra');
      expect(state.activeTab).toBe('hop');
      expect(state.hopVenueIds).toEqual([
        'mock_v_bandra_craft_taproom',
        'mock_v_bandra_rooftop_lounge',
        'mock_v_bandra_irish_pub',
      ]);
      expect(state.hopTravelMode).toBe('walk');
      expect(state.hopDwellMinutes).toBe(60);
    });

    it('ignores invalid preset IDs when loading preset into state', () => {
      const store = useAppStore.getState();
      store.setHopVenueIds(['existing_v1']);

      store.loadHopPreset('non_existent_preset_xyz');

      // State should not be overwritten by non-existent preset
      expect(useAppStore.getState().hopVenueIds).toEqual(['existing_v1']);
    });
  });

  describe('Shared plan state loading (v0.7.3)', () => {
    it('loads a hop plan into store and sets activeTab to hop', () => {
      const store = useAppStore.getState();

      const success = store.loadSharedPlan({
        type: 'hop',
        venueIds: ['v_subko', 'v_effingut'],
        zoneId: 'bandra-west',
        travelMode: 'cab',
        dwellMinutes: 75,
      });

      expect(success).toBe(true);
      const state = useAppStore.getState();
      expect(state.activeTab).toBe('hop');
      expect(state.hopVenueIds).toEqual(['v_subko', 'v_effingut']);
      expect(state.activeZoneId).toBe('bandra-west');
      expect(state.hopTravelMode).toBe('cab');
      expect(state.hopDwellMinutes).toBe(75);
      expect(state.planLoadNotification).toContain('Loaded 2-stop pub crawl itinerary');
    });

    it('loads a budget plan into store and sets activeTab to budget', () => {
      const store = useAppStore.getState();

      const success = store.loadSharedPlan({
        type: 'budget',
        venueId: 'v_toit',
        zoneId: 'lower-parel',
        totalBudgetInr: 4000,
        people: 4,
      });

      expect(success).toBe(true);
      const state = useAppStore.getState();
      expect(state.activeTab).toBe('budget');
      expect(state.selectedVenueId).toBe('v_toit');
      expect(state.activeZoneId).toBe('lower-parel');
      expect(state.sharedBudgetOptions?.totalBudgetInr).toBe(4000);
      expect(state.planLoadNotification).toContain('Loaded ₹4000 budget knapsack plan');
    });

    it('loads a split plan into store and sets activeTab to split', () => {
      const store = useAppStore.getState();

      const success = store.loadSharedPlan({
        type: 'split',
        splitMode: 'itemized',
        totalBillInr: 3500,
        peopleCount: 3,
      });

      expect(success).toBe(true);
      const state = useAppStore.getState();
      expect(state.activeTab).toBe('split');
      expect(state.sharedSplitOptions?.splitMode).toBe('itemized');
      expect(state.planLoadNotification).toContain('Loaded fair-share bill split plan');
    });

    it('returns false for invalid plan', () => {
      const store = useAppStore.getState();
      // @ts-expect-error Testing invalid runtime input
      expect(store.loadSharedPlan(null)).toBe(false);
      // @ts-expect-error Testing invalid runtime input
      expect(store.loadSharedPlan({})).toBe(false);
    });

    it('clears plan notification via clearPlanNotification', () => {
      const store = useAppStore.getState();
      store.loadSharedPlan({ type: 'hop', venueIds: ['v1'] });
      expect(useAppStore.getState().planLoadNotification).not.toBeNull();

      store.clearPlanNotification();
      expect(useAppStore.getState().planLoadNotification).toBeNull();
    });
  });
});
