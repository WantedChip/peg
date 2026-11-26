/**
 * src/app/ui/BudgetPlanner.tsx
 *
 * Interactive Budget Planner Screen for PEG (v0.5.3).
 *
 * Coordinates:
 * - User budget controls: preset tiers (₹1,000, ₹2,000, ₹3,000, custom), group stepper,
 *   mode switcher ('total' vs 'perPerson'), custom budget slider, and drink preference chips.
 * - Dynamic optimization engine: runs bounded knapsack algorithm and multi-factor ranking
 *   via planBudgetWithPresets, updating calculations and receipt instantly on every slider move.
 * - Ranked venues selector: allows browsing the top-recommended venue and alternatives.
 * - Itemized Receipt View: detailed drinks basket, Maharashtra VAT (10%), GST (5%),
 *   service charge, leftover balance, animated counters, provenance badges, and plain-text copy.
 *
 * Adheres to:
 * - G1: Never Fabricate Data.
 * - G8: Currency is integer INR (whole rupees), time is Asia/Kolkata (IST).
 * - G12: Replaceable UI presentation architecture.
 */

import React, { useState, useMemo, useCallback, useEffect } from 'react';
import type { Venue, DryDayItem } from '../../core/types';
import { MOCK_VENUES } from '../../../fixtures';
import { useAppStore } from '../state/store';
import {
  planBudgetWithPresets,
  PRESET_PREFERENCES,
  type BudgetMode,
  type BudgetPresetTier,
  type PresetTierId,
  type PresetBudgetPlanOptions,
} from '../../core/budgetPresets';
import type { VenueBudgetPlan } from '../../core/budget';
import type { SharedBudgetPlan } from '../../core/shareLink';
import { BudgetControls } from './BudgetControls';
import { ReceiptView } from './ReceiptView';
import { ShareModal } from './ShareModal';
import { formatInr } from './budgetFormatters';
import { BoltIcon, GlassIcon } from './icons';
import styles from './BudgetPlanner.module.css';

export interface BudgetPlannerProps {
  venues?: Venue[];
  dryDays?: DryDayItem[];
  referenceDate?: Date;
  initialAmountInr?: number;
  initialMode?: BudgetMode;
  initialPeople?: number;
  initialFoodReservePct?: number;
  initialServiceChargePercent?: number;
  initialPreferenceProfileId?: string;
  initialSelectedVenueId?: string | null;
  onSelectVenue?: (venue: Venue) => void;
  hideHeader?: boolean;
  className?: string;
  'data-testid'?: string;
}

export const BudgetPlanner: React.FC<BudgetPlannerProps> = ({
  venues = MOCK_VENUES,
  dryDays,
  referenceDate,
  initialAmountInr = 2000,
  initialMode = 'total',
  initialPeople = 2,
  initialFoodReservePct = 0,
  initialServiceChargePercent = 0,
  initialPreferenceProfileId = 'all',
  initialSelectedVenueId = null,
  onSelectVenue,
  hideHeader = false,
  className = '',
  'data-testid': testId = 'budget-planner',
}) => {
  const sharedBudgetOptions = useAppStore((state) => state.sharedBudgetOptions);
  const activeZoneId = useAppStore((state) => state.activeZoneId);

  // 1. User Budget & Group State
  const [amountInr, setAmountInr] = useState<number>(
    sharedBudgetOptions?.totalBudgetInr ?? initialAmountInr
  );
  const [mode, setMode] = useState<'total' | 'perPerson'>(
    initialMode === 'perPerson' ? 'perPerson' : 'total'
  );
  const [people, setPeople] = useState<number>(
    sharedBudgetOptions?.people ?? initialPeople
  );
  const [foodReservePct, setFoodReservePct] = useState<number>(
    sharedBudgetOptions?.foodReservePct ?? initialFoodReservePct
  );
  const [serviceChargePercent, setServiceChargePercent] = useState<number>(
    sharedBudgetOptions?.serviceChargePercent ?? initialServiceChargePercent
  );
  const [selectedPresetId, setSelectedPresetId] = useState<PresetTierId | undefined>(
    undefined
  );
  const [preferenceProfileId, setPreferenceProfileId] = useState<string>(
    initialPreferenceProfileId
  );
  const [includeOpeningSoon, setIncludeOpeningSoon] = useState<boolean>(true);
  const [selectedVenueId, setSelectedVenueId] = useState<string | null>(
    sharedBudgetOptions?.venueId ?? initialSelectedVenueId
  );
  const [isShareModalOpen, setIsShareModalOpen] = useState<boolean>(false);

  // Sync state if shared budget options change in store
  useEffect(() => {
    if (sharedBudgetOptions) {
      if (sharedBudgetOptions.totalBudgetInr) setAmountInr(sharedBudgetOptions.totalBudgetInr);
      if (sharedBudgetOptions.people) setPeople(sharedBudgetOptions.people);
      if (sharedBudgetOptions.foodReservePct !== undefined) {
        setFoodReservePct(sharedBudgetOptions.foodReservePct);
      }
      if (sharedBudgetOptions.serviceChargePercent !== undefined) {
        setServiceChargePercent(sharedBudgetOptions.serviceChargePercent);
      }
      if (sharedBudgetOptions.venueId) setSelectedVenueId(sharedBudgetOptions.venueId);
    }
  }, [sharedBudgetOptions]);

  // 2. Derive Category Preferences from Profile ID
  const preferences = useMemo(() => {
    switch (preferenceProfileId) {
      case 'beer_only':
        return PRESET_PREFERENCES.BEER_ONLY.preferences;
      case 'cocktails_preferred':
        return PRESET_PREFERENCES.COCKTAILS_PREFERRED.preferences;
      case 'no_whisky':
        return PRESET_PREFERENCES.NO_WHISKY.preferences;
      case 'craft_beer_and_cocktails':
        return PRESET_PREFERENCES.CRAFT_BEER_AND_COCKTAILS.preferences;
      case 'spirits_only':
        return PRESET_PREFERENCES.SPIRITS_ONLY.preferences;
      case 'wine_and_cocktails':
        return PRESET_PREFERENCES.WINE_AND_COCKTAILS.preferences;
      case 'non_alcoholic':
        return PRESET_PREFERENCES.NON_ALCOHOLIC.preferences;
      default:
        return undefined;
    }
  }, [preferenceProfileId]);

  // 3. Instant Optimization Execution via Knapsack Engine (DoD 1)
  const optimizationResult = useMemo(() => {
    const options: PresetBudgetPlanOptions = {
      amountInr,
      mode,
      people,
      foodReservePct,
      serviceChargePercent,
      preferences,
      includeOpeningSoon,
      dryDays,
      when: referenceDate,
    };

    return planBudgetWithPresets(venues, options);
  }, [
    venues,
    amountInr,
    mode,
    people,
    foodReservePct,
    serviceChargePercent,
    preferences,
    includeOpeningSoon,
    dryDays,
    referenceDate,
  ]);

  const { rankedPlans, resolvedBudget } = optimizationResult;

  // 4. Viable plans with at least 1 drink within allocated budget
  const viablePlans = useMemo(() => {
    return rankedPlans.filter((p) => p.totalDrinkCount > 0);
  }, [rankedPlans]);

  // Determine Active Plan to Display in ReceiptView
  const activePlan: VenueBudgetPlan | null = useMemo(() => {
    if (selectedVenueId) {
      const match = viablePlans.find((p) => p.venueId === selectedVenueId);
      if (match) return match;
    }
    return viablePlans[0] ?? null;
  }, [selectedVenueId, viablePlans]);

  // Find corresponding venue object for provenance metadata
  const activeVenue: Venue | null = useMemo(() => {
    if (!activePlan) return null;
    return venues.find((v) => v.id === activePlan.venueId) ?? null;
  }, [activePlan, venues]);

  // Derive SharedBudgetPlan for ShareModal
  const currentBudgetPlan: SharedBudgetPlan | null = useMemo(() => {
    if (!activePlan) return null;
    return {
      type: 'budget',
      venueId: activePlan.venueId,
      zoneId: activeZoneId ?? undefined,
      totalBudgetInr: activePlan.totalBudgetInr,
      people,
      foodReservePct,
      serviceChargePercent,
    };
  }, [activePlan, activeZoneId, people, foodReservePct, serviceChargePercent]);

  // Handle preset selection
  const handlePresetSelect = useCallback((tier: BudgetPresetTier) => {
    setSelectedPresetId(tier.id);
  }, []);

  // Handle amount change (clears specific preset if amount differs from preset amount)
  const handleAmountChange = useCallback((newAmount: number) => {
    setAmountInr(newAmount);
  }, []);

  // Handle venue selection from ranked venues strip
  const handleVenueChipClick = useCallback(
    (plan: VenueBudgetPlan) => {
      setSelectedVenueId(plan.venueId);
      const matchedVenue = venues.find((v) => v.id === plan.venueId);
      if (matchedVenue && onSelectVenue) {
        onSelectVenue(matchedVenue);
      }
    },
    [venues, onSelectVenue]
  );

  return (
    <div
      className={`${styles.plannerContainer} ${hideHeader ? styles.plannerContainerEmbedded : ''} ${className}`.trim()}
      data-testid={testId}
    >
      {/* 1. Header & Overview */}
      {!hideHeader && (
        <header className={styles.plannerHeader}>
          <span className={styles.eyebrow}>02 · KNAPSACK · 10% VAT + 5% GST</span>
          <h3 className={styles.plannerTitle}>
            YOUR NIGHT, <em className={styles.plannerTitleAccent}>Budgeted.</em>
          </h3>
          <p className={styles.plannerDescription}>
            Optimize your drink round with bounded knapsack algorithms, verified Maharashtra alcohol
            VAT &amp; GST calculations, and an itemized receipt.
          </p>
        </header>
      )}

      {/* 2. Interactive Budget Controls */}
      <BudgetControls
        amountInr={amountInr}
        onAmountChange={handleAmountChange}
        mode={mode}
        onModeChange={setMode}
        people={people}
        onPeopleChange={setPeople}
        foodReservePct={foodReservePct}
        onFoodReserveChange={setFoodReservePct}
        serviceChargePercent={serviceChargePercent}
        onServiceChargeChange={setServiceChargePercent}
        selectedPresetId={selectedPresetId}
        onPresetSelect={handlePresetSelect}
        preferenceProfileId={preferenceProfileId}
        onPreferenceProfileChange={setPreferenceProfileId}
        includeOpeningSoon={includeOpeningSoon}
        onIncludeOpeningSoonChange={setIncludeOpeningSoon}
        data-testid="planner-budget-controls"
      />

      {/* 3. Ranked Recommended Venues Strip */}
      {viablePlans.length > 0 && (
        <section
          className={styles.rankedVenuesSection}
          aria-label="Recommended Venues for Budget"
          data-testid="ranked-venues-section"
        >
          <div className={styles.sectionTitleRow}>
            <span className={styles.sectionTitle}>Recommended Venues</span>
            <span className={styles.venuesCountBadge} data-testid="eligible-venues-count">
              {viablePlans.length} eligible
            </span>
          </div>

          <div className={styles.venuesStrip} role="tablist" aria-label="Eligible venue plans">
            {viablePlans.map((p, idx) => {
              const isSelected = activePlan?.venueId === p.venueId;
              const rank = idx + 1;
              return (
                <button
                  key={p.venueId}
                  data-testid={`venue-plan-chip-${p.venueId}`}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-label={`${p.venueName}, rank ${rank}, ${p.totalDrinkCount} drinks for ${formatInr(p.totalSpentInr)}`}
                  tabIndex={isSelected ? 0 : -1}
                  className={`${styles.venuePlanChip} ${isSelected ? styles.venuePlanChipActive : ''}`}
                  onClick={() => handleVenueChipClick(p)}
                >
                  <div className={styles.chipHeaderRow}>
                    <span
                      className={`${styles.rankBadge} ${rank === 1 ? styles.topRankBadge : ''}`}
                    >
                      {rank === 1 ? 'TOP MATCH' : `#${rank}`}
                    </span>
                    {p.hasActiveHappyHour && (
                      <span className={styles.chipActiveHighlight}>
                        <BoltIcon size={11} />
                        <span>Happy Hour</span>
                      </span>
                    )}
                  </div>
                  <span className={styles.chipVenueName} title={p.venueName}>
                    {p.venueName}
                  </span>
                  <span className={styles.chipDetails}>
                    {p.totalDrinkCount} drinks • {formatInr(p.totalSpentInr)} spent
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* 4. Ineligible State (If no venues match budget / open status) */}
      {viablePlans.length === 0 && (
        <div className={styles.ineligibleCard} data-testid="planner-ineligible-card">
          <div className={styles.ineligibleIcon} aria-hidden="true">
            <GlassIcon size={28} />
          </div>
          <span className={styles.ineligibleTitle}>No Eligible Venues Within Budget</span>
          <p className={styles.ineligibleDesc}>
            No venues with verified prices could fulfill a drink round within{' '}
            <strong>{formatInr(resolvedBudget.allocatedDrinkBudgetInr)}</strong> allocated drink
            budget.
          </p>
          <span className={styles.ineligibleAdvice}>
            Try increasing the budget or switching to &ldquo;All Drinks&rdquo; preferences.
          </span>
        </div>
      )}

      {/* 5. Animated Itemized Receipt View */}
      {activePlan && (
        <ReceiptView
          plan={activePlan}
          resolvedBudget={resolvedBudget}
          venue={activeVenue}
          onSharePlan={() => setIsShareModalOpen(true)}
          data-testid="planner-receipt-view"
        />
      )}

      {/* Share Budget Plan Modal */}
      <ShareModal
        isOpen={isShareModalOpen}
        onClose={() => setIsShareModalOpen(false)}
        plan={currentBudgetPlan}
        title="Share Budget Plan"
        data-testid="budget-share-modal"
      />
    </div>
  );
};

export default BudgetPlanner;
