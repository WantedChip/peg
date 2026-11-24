/**
 * src/app/ui/BudgetControls.tsx
 *
 * Interactive controls for PEG Budget Planner:
 * - Preset chips: ₹1,000, ₹2,000, ₹3,000, and Custom tier selection.
 * - Group stepper: Increment/decrement party size with accessible controls.
 * - Mode switcher: Seamless switching between 'total' and 'perPerson' budget.
 * - Range slider: Immediate, responsive budget updates on drag or touch.
 * - Food reserve & service charge toggles.
 * - Drink category preference chips.
 * - Operating status opening-soon toggle.
 *
 * Adheres to:
 * - G8: Currency is integer INR.
 * - G12: Pure component logic and accessible ARIA attributes.
 */

import React, { useCallback, useId } from 'react';
import {
  BUDGET_PRESET_TIERS,
  switchBudgetMode,
  type BudgetPresetTier,
  type PresetTierId,
} from '../../core/budgetPresets';
import {
  formatInr,
  PREFERENCE_OPTIONS,
  FOOD_RESERVE_PRESETS,
  SERVICE_CHARGE_PRESETS,
} from './budgetFormatters';
import styles from './BudgetControls.module.css';

export interface BudgetControlsProps {
  amountInr: number;
  onAmountChange: (newAmount: number) => void;
  mode: 'total' | 'perPerson';
  onModeChange: (newMode: 'total' | 'perPerson') => void;
  people: number;
  onPeopleChange: (newPeople: number) => void;
  foodReservePct: number;
  onFoodReserveChange: (newPct: number) => void;
  serviceChargePercent?: number;
  onServiceChargeChange?: (newPercent: number) => void;
  selectedPresetId?: PresetTierId;
  onPresetSelect?: (tier: BudgetPresetTier) => void;
  preferenceProfileId?: string;
  onPreferenceProfileChange?: (profileId: string) => void;
  includeOpeningSoon?: boolean;
  onIncludeOpeningSoonChange?: (include: boolean) => void;
  className?: string;
  'data-testid'?: string;
}

export const BudgetControls: React.FC<BudgetControlsProps> = ({
  amountInr,
  onAmountChange,
  mode,
  onModeChange,
  people,
  onPeopleChange,
  foodReservePct,
  onFoodReserveChange,
  serviceChargePercent = 0,
  onServiceChargeChange,
  selectedPresetId,
  onPresetSelect,
  preferenceProfileId = 'all',
  onPreferenceProfileChange,
  includeOpeningSoon = true,
  onIncludeOpeningSoonChange,
  className = '',
  'data-testid': testId = 'budget-controls',
}) => {
  const sliderId = useId();
  const openingSoonId = useId();

  // Slider min, max, step configuration based on budget mode
  const isPerPerson = mode === 'perPerson';
  const minBudget = isPerPerson ? 300 : 500;
  const maxBudget = isPerPerson ? 10000 : 30000;
  const sliderStep = isPerPerson ? 50 : 100;

  // Handle mode toggle with seamless rupee conversion
  const handleModeSwitch = useCallback(
    (newMode: 'total' | 'perPerson') => {
      if (newMode === mode) return;
      const converted = switchBudgetMode(amountInr, mode, newMode, people);
      onAmountChange(converted);
      onModeChange(newMode);
    },
    [amountInr, mode, people, onAmountChange, onModeChange]
  );

  // Group stepper handlers
  const handleDecrementPeople = useCallback(() => {
    if (people > 1) {
      const nextPeople = people - 1;
      onPeopleChange(nextPeople);
      // If in total mode, per person amount automatically adjusts in resolution
    }
  }, [people, onPeopleChange]);

  const handleIncrementPeople = useCallback(() => {
    const nextPeople = people + 1;
    onPeopleChange(nextPeople);
  }, [people, onPeopleChange]);

  // Preset selection handler
  const handlePresetClick = useCallback(
    (preset: BudgetPresetTier) => {
      if (preset.id === 'custom') {
        onPresetSelect?.(preset);
        return;
      }
      onPresetSelect?.(preset);
      onAmountChange(preset.amountInr);
    },
    [onAmountChange, onPresetSelect]
  );

  // Range slider change handler (DoD 1: updates instantly)
  const handleSliderChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const val = parseInt(e.target.value, 10);
      if (!Number.isNaN(val)) {
        onAmountChange(val);
      }
    },
    [onAmountChange]
  );

  // Determine current active preset tier (if matching)
  const activePreset =
    selectedPresetId ??
    (BUDGET_PRESET_TIERS.find((tier) => tier.amountInr === amountInr)?.id || 'custom');

  return (
    <section className={`${styles.container} ${className}`.trim()} data-testid={testId}>
      {/* 1. Preset Chips Row */}
      <div className={styles.presetSection}>
        <span className={styles.sectionLabel}>Budget Tiers</span>
        <div className={styles.presetChipsRow} role="radiogroup" aria-label="Budget preset tiers">
          {BUDGET_PRESET_TIERS.map((tier) => {
            const isActive = activePreset === tier.id && tier.amountInr === amountInr;
            return (
              <button
                key={tier.id}
                data-testid={`preset-chip-${tier.id}`}
                type="button"
                role="radio"
                aria-checked={isActive}
                tabIndex={isActive ? 0 : -1}
                className={`${styles.presetChip} ${isActive ? styles.presetChipActive : ''}`}
                onClick={() => handlePresetClick(tier)}
              >
                <span className={styles.presetChipAmount}>{tier.label}</span>
                <span className={styles.presetChipLabel}>{tier.title}</span>
              </button>
            );
          })}
          <button
            data-testid="preset-chip-custom"
            type="button"
            role="radio"
            aria-checked={activePreset === 'custom'}
            tabIndex={activePreset === 'custom' ? 0 : -1}
            className={`${styles.presetChip} ${activePreset === 'custom' ? styles.presetChipActive : ''}`}
            onClick={() => onPresetSelect?.({
              id: 'custom',
              amountInr,
              label: formatInr(amountInr),
              title: 'Custom',
              description: `Custom budget of ${formatInr(amountInr)}`,
              isCustom: true,
              vibe: 'custom',
            })}
          >
            <span className={styles.presetChipAmount}>Custom</span>
            <span className={styles.presetChipLabel}>Adjust below</span>
          </button>
        </div>
      </div>

      {/* 2. Budget Mode Switcher & Group Stepper */}
      <div className={styles.modeAndGroupRow}>
        <div className={styles.presetSection}>
          <span className={styles.sectionLabel}>Budget Mode</span>
          <div className={styles.segmentedControl} role="tablist" aria-label="Budget mode selection">
            <button
              data-testid="mode-total-btn"
              type="button"
              role="tab"
              aria-selected={mode === 'total'}
              tabIndex={mode === 'total' ? 0 : -1}
              className={`${styles.segmentedButton} ${mode === 'total' ? styles.segmentedButtonActive : ''}`}
              onClick={() => handleModeSwitch('total')}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  handleModeSwitch('perPerson');
                }
              }}
            >
              Total Budget
            </button>
            <button
              data-testid="mode-per-person-btn"
              type="button"
              role="tab"
              aria-selected={mode === 'perPerson'}
              tabIndex={mode === 'perPerson' ? 0 : -1}
              className={`${styles.segmentedButton} ${mode === 'perPerson' ? styles.segmentedButtonActive : ''}`}
              onClick={() => handleModeSwitch('perPerson')}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  handleModeSwitch('total');
                }
              }}
            >
              Per Person
            </button>
          </div>
        </div>

        <div className={styles.presetSection}>
          <span className={styles.sectionLabel}>Group Size</span>
          <div className={styles.stepperControl} data-testid="group-stepper">
            <button
              type="button"
              aria-label="Decrease group size"
              data-testid="stepper-decrement-btn"
              disabled={people <= 1}
              className={styles.stepperBtn}
              onClick={handleDecrementPeople}
            >
              −
            </button>
            <span className={styles.stepperValue} data-testid="stepper-value">
              {people} {people === 1 ? 'person' : 'people'}
            </span>
            <button
              type="button"
              aria-label="Increase group size"
              data-testid="stepper-increment-btn"
              className={styles.stepperBtn}
              onClick={handleIncrementPeople}
            >
              +
            </button>
          </div>
        </div>
      </div>

      {/* 3. Custom Budget Slider & Live Display */}
      <div className={styles.sliderCard}>
        <div className={styles.sliderHeader}>
          <div className={styles.optionLabelCol}>
            <label htmlFor={sliderId} className={styles.sectionLabel}>
              {isPerPerson ? 'Budget Per Person' : 'Total Group Budget'}
            </label>
            <span className={styles.sliderSubtitle}>
              {isPerPerson
                ? `Total for group: ${formatInr(amountInr * people)}`
                : `${formatInr(Math.floor(amountInr / people))} per person`}
            </span>
          </div>
          <span className={styles.sliderAmountDisplay} data-testid="budget-amount-display">
            {formatInr(amountInr)}
          </span>
        </div>

        <input
          id={sliderId}
          type="range"
          min={minBudget}
          max={maxBudget}
          step={sliderStep}
          value={amountInr}
          onChange={handleSliderChange}
          className={styles.sliderRange}
          aria-label="Budget slider"
          aria-valuemin={minBudget}
          aria-valuemax={maxBudget}
          aria-valuenow={amountInr}
          aria-valuetext={formatInr(amountInr)}
          data-testid="budget-slider"
        />

        <div className={styles.sliderBounds}>
          <span>{formatInr(minBudget)}</span>
          <span>{formatInr(maxBudget)}</span>
        </div>
      </div>

      {/* 4. Drink Preferences Chips */}
      <div className={styles.presetSection}>
        <span className={styles.sectionLabel}>Drink Preferences</span>
        <div className={styles.preferencesRow} role="radiogroup" aria-label="Drink preferences">
          {PREFERENCE_OPTIONS.map((opt) => {
            const isSelected = preferenceProfileId === opt.id;
            return (
              <button
                key={opt.id}
                data-testid={`pref-chip-${opt.id}`}
                type="button"
                role="radio"
                aria-checked={isSelected}
                tabIndex={isSelected ? 0 : -1}
                className={`${styles.preferenceChip} ${isSelected ? styles.preferenceChipActive : ''}`}
                onClick={() => onPreferenceProfileChange?.(opt.id)}
                title={opt.description}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 5. Food Reserve & Service Charge Options */}
      <div className={styles.optionsAccordion}>
        {/* Food Reserve */}
        <div className={styles.optionRow}>
          <div className={styles.optionLabelCol}>
            <span className={styles.optionTitle}>Food & Bites Reserve</span>
            <span className={styles.optionDesc}>
              {foodReservePct > 0
                ? `${Math.round(foodReservePct * 100)}% of budget held for snacks`
                : '100% of budget allocated for drinks'}
            </span>
          </div>
          <div className={styles.miniChipGroup} role="radiogroup" aria-label="Food reserve percentage">
            {FOOD_RESERVE_PRESETS.map((p) => {
              const isSelected = Math.abs(foodReservePct - p.value) < 0.01;
              return (
                <button
                  key={p.value}
                  data-testid={`food-reserve-${p.value * 100}`}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  tabIndex={isSelected ? 0 : -1}
                  className={`${styles.miniChip} ${isSelected ? styles.miniChipActive : ''}`}
                  onClick={() => onFoodReserveChange(p.value)}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Service Charge */}
        {onServiceChargeChange && (
          <div className={styles.optionRow}>
            <div className={styles.optionLabelCol}>
              <span className={styles.optionTitle}>Service Charge</span>
              <span className={styles.optionDesc}>
                {serviceChargePercent > 0
                  ? `Simulates ${serviceChargePercent}% discretionary charge`
                  : 'Zero service charge calculated'}
              </span>
            </div>
            <div className={styles.miniChipGroup} role="radiogroup" aria-label="Service charge percentage">
              {SERVICE_CHARGE_PRESETS.map((sc) => {
                const isSelected = serviceChargePercent === sc.value;
                return (
                  <button
                    key={sc.value}
                    data-testid={`service-charge-${sc.value}`}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    tabIndex={isSelected ? 0 : -1}
                    className={`${styles.miniChip} ${isSelected ? styles.miniChipActive : ''}`}
                    onClick={() => onServiceChargeChange(sc.value)}
                  >
                    {sc.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Opening Soon Toggle */}
        {onIncludeOpeningSoonChange && (
          <label htmlFor={openingSoonId} className={styles.toggleRow} data-testid="opening-soon-toggle-label">
            <div className={styles.optionLabelCol}>
              <span className={styles.optionTitle}>Include Opening Soon</span>
              <span className={styles.optionDesc}>Include venues opening within 90 minutes</span>
            </div>
            <input
              id={openingSoonId}
              type="checkbox"
              checked={includeOpeningSoon}
              onChange={(e) => onIncludeOpeningSoonChange(e.target.checked)}
              className={styles.toggleInput}
              data-testid="opening-soon-toggle"
            />
          </label>
        )}
      </div>
    </section>
  );
};

export default BudgetControls;
