/**
 * src/app/hooks/usePlanHashSync.test.tsx
 *
 * Tests for URL hash plan synchronization engine.
 */

import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { syncPlanFromHash, usePlanHashSync } from './usePlanHashSync';
import { useAppStore } from '../state/store';
import { serializePlan, type SharedHopPlan } from '../../core/shareLink';

const TestComponent: React.FC = () => {
  usePlanHashSync();
  return <div data-testid="test-hash-sync" />;
};

describe('usePlanHashSync & syncPlanFromHash', () => {
  beforeEach(() => {
    useAppStore.getState().resetAll();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders TestComponent using the hook cleanly', () => {
    const html = renderToStaticMarkup(<TestComponent />);
    expect(html).toContain('data-testid="test-hash-sync"');
  });

  it('does nothing when no hash is present', () => {
    const onPlanLoaded = vi.fn();
    const onError = vi.fn();

    const result = syncPlanFromHash('', { onPlanLoaded, onError });

    expect(result).toBe(false);
    expect(onPlanLoaded).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
    expect(useAppStore.getState().activeTab).toBe('explore');
  });

  it('detects #plan= parameter and hydrates hop plan into store', () => {
    const hopPlan: SharedHopPlan = {
      type: 'hop',
      venueIds: ['v_subko', 'v_effingut'],
      zoneId: 'bandra-west',
      travelMode: 'walk',
      dwellMinutes: 60,
    };
    const serialized = serializePlan(hopPlan);
    const hash = `#plan=${serialized}`;

    const onPlanLoaded = vi.fn();
    const result = syncPlanFromHash(hash, { onPlanLoaded });

    expect(result).toBe(true);
    expect(onPlanLoaded).toHaveBeenCalledTimes(1);
    expect(onPlanLoaded).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'hop',
        venueIds: ['v_subko', 'v_effingut'],
        zoneId: 'bandra-west',
      })
    );

    const state = useAppStore.getState();
    expect(state.activeTab).toBe('hop');
    expect(state.hopVenueIds).toEqual(['v_subko', 'v_effingut']);
    expect(state.activeZoneId).toBe('bandra-west');
  });

  it('detects #plan= and hydrates budget plan into store', () => {
    const budgetPlan = {
      type: 'budget' as const,
      totalBudgetInr: 4500,
      people: 3,
      venueId: 'v_toit',
      zoneId: 'lower-parel',
    };
    const serialized = serializePlan(budgetPlan);
    const hash = `#plan=${serialized}`;

    const result = syncPlanFromHash(hash);
    expect(result).toBe(true);

    const state = useAppStore.getState();
    expect(state.activeTab).toBe('budget');
    expect(state.selectedVenueId).toBe('v_toit');
    expect(state.activeZoneId).toBe('lower-parel');
    expect(state.sharedBudgetOptions?.totalBudgetInr).toBe(4500);
  });

  it('invokes onError when hash contains malformed or corrupted plan', () => {
    const onError = vi.fn();
    const result = syncPlanFromHash('#plan=v1.INVALID_CORRUPTED_BASE64_!!!', {
      onError,
    });

    expect(result).toBe(false);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(useAppStore.getState().activeTab).toBe('explore');
  });

  it('reads from mocked window.location.hash when hash is not passed explicitly', () => {
    const budgetPlan = {
      type: 'budget' as const,
      totalBudgetInr: 2500,
    };
    const serialized = serializePlan(budgetPlan);

    const mockReplaceState = vi.fn();
    (globalThis as unknown as { window?: unknown }).window = {
      location: {
        hash: `#plan=${serialized}`,
        pathname: '/app',
        search: '',
      },
      history: {
        replaceState: mockReplaceState,
      },
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };

    const result = syncPlanFromHash(undefined);
    expect(result).toBe(true);
    expect(useAppStore.getState().activeTab).toBe('budget');

    // Clean up
    delete (globalThis as unknown as { window?: unknown }).window;
  });
});
