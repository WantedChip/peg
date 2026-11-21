/**
 * src/app/ui/budgetFormatters.ts
 *
 * Formatting and plain-text conversion utilities for PEG budget planner and receipt views.
 *
 * Isolated from React component files to satisfy react-refresh/only-export-components
 * and enable 100% pure unit test coverage.
 */

import type { VenueBudgetPlan } from '../../core/budget';
import {
  PRESET_PREFERENCES,
  type ResolvedBudgetParameters,
} from '../../core/budgetPresets';
import type { Venue } from '../../core/types';
import { formatVerificationDate } from './venueFormatters';

export const PREFERENCE_OPTIONS = [
  { id: 'all', label: 'All Drinks', description: 'All verified alcoholic & zero-proof beverages' },
  { id: 'beer_only', label: PRESET_PREFERENCES.BEER_ONLY.label, description: PRESET_PREFERENCES.BEER_ONLY.description },
  { id: 'cocktails_preferred', label: PRESET_PREFERENCES.COCKTAILS_PREFERRED.label, description: PRESET_PREFERENCES.COCKTAILS_PREFERRED.description },
  { id: 'no_whisky', label: PRESET_PREFERENCES.NO_WHISKY.label, description: PRESET_PREFERENCES.NO_WHISKY.description },
  { id: 'craft_beer_and_cocktails', label: PRESET_PREFERENCES.CRAFT_BEER_AND_COCKTAILS.label, description: PRESET_PREFERENCES.CRAFT_BEER_AND_COCKTAILS.description },
  { id: 'spirits_only', label: PRESET_PREFERENCES.SPIRITS_ONLY.label, description: PRESET_PREFERENCES.SPIRITS_ONLY.description },
  { id: 'wine_and_cocktails', label: PRESET_PREFERENCES.WINE_AND_COCKTAILS.label, description: PRESET_PREFERENCES.WINE_AND_COCKTAILS.description },
  { id: 'non_alcoholic', label: PRESET_PREFERENCES.NON_ALCOHOLIC.label, description: PRESET_PREFERENCES.NON_ALCOHOLIC.description },
];

export const FOOD_RESERVE_PRESETS = [
  { label: 'None (0%)', value: 0 },
  { label: '15%', value: 0.15 },
  { label: '20%', value: 0.20 },
  { label: '30%', value: 0.30 },
];

export const SERVICE_CHARGE_PRESETS = [
  { label: '0%', value: 0 },
  { label: '5%', value: 5 },
  { label: '10%', value: 10 },
];

/**
 * Extracts the most recent verified_at ISO timestamp from a venue's menus, hours, or happy hours.
 */
export function getVenueVerifiedAt(venue?: Venue | null): string | null {
  if (!venue) return null;
  const timestamps: string[] = [];
  if (Array.isArray(venue.menu)) {
    for (const m of venue.menu) {
      if (m?.verified_at) timestamps.push(m.verified_at);
    }
  }
  if (Array.isArray(venue.happy_hours)) {
    for (const hh of venue.happy_hours) {
      if (hh?.verified_at) timestamps.push(hh.verified_at);
    }
  }
  if (Array.isArray(venue.hours)) {
    for (const hr of venue.hours) {
      if (hr?.verified_at) timestamps.push(hr.verified_at);
    }
  }
  const vAny = venue as unknown as Record<string, unknown>;
  if (typeof vAny.verified_at === 'string') timestamps.push(vAny.verified_at);
  if (typeof vAny.verifiedAt === 'string') timestamps.push(vAny.verifiedAt);

  if (timestamps.length === 0) return null;
  timestamps.sort();
  return timestamps[timestamps.length - 1];
}

/**
 * Retrieves the verification source count for a venue. Defaults to 2 (blind secondary verification).
 */
export function getVenueSourceCount(venue?: Venue | null): number {
  if (!venue) return 2;
  const vAny = venue as unknown as Record<string, unknown>;
  const count = Number(vAny.source_count ?? vAny.sourceCount);
  return Number.isFinite(count) && count > 0 ? count : 2;
}

/**
 * Formats an integer rupee amount into Indian localized currency string.
 * Example: 1840 -> "₹1,840"
 */
export function formatInr(amount: number | null | undefined): string {
  const value = Math.round(Number(amount) || 0);
  return `₹${value.toLocaleString('en-IN')}`;
}

/**
 * Formats a budget plan as clean, shareable plain text suitable for clipboard copy
 * to WhatsApp, Telegram, iMessage, or notes.
 */
export function formatPlanAsPlainText(
  plan: VenueBudgetPlan,
  resolvedBudget: ResolvedBudgetParameters,
  venue?: Venue | null
): string {
  const divider = '----------------------------------------';
  const lines: string[] = [];

  // 1. Header
  lines.push(`🧾 PEG BUDGET PLAN — ${plan.venueName}`);
  lines.push(divider);

  // 2. Budget & Group Context
  const peopleText =
    resolvedBudget.people === 1 ? '1 person' : `${resolvedBudget.people} people`;
  const perPersonText = formatInr(resolvedBudget.perPersonBudgetInr);
  lines.push(`Budget: ${formatInr(resolvedBudget.totalBudgetInr)} (${peopleText} • ${perPersonText}/person)`);

  // 3. Provenance & Verification
  const verifiedAt = getVenueVerifiedAt(venue);
  const verifiedDateStr = formatVerificationDate(verifiedAt);
  if (verifiedDateStr) {
    const sourceCount = getVenueSourceCount(venue);
    lines.push(`Provenance: Verified by ${sourceCount} sources (${verifiedDateStr})`);
  } else {
    lines.push('Provenance: Price verified in Maharashtra database');
  }

  // 4. Venue Metadata
  const venueTypeStr = plan.venueType ? plan.venueType.toUpperCase() : 'BAR';
  const zoneStr = venue?.zone_id ?? '';
  lines.push(`Venue: ${plan.venueName} • ${venueTypeStr}${zoneStr ? ` • ${zoneStr}` : ''}`);
  if (plan.hasActiveHappyHour) {
    lines.push('⚡ Happy Hour active during plan');
  }

  lines.push('');

  // 5. Itemized Drinks
  lines.push('ITEMIZED DRINKS:');
  if (plan.items.length === 0) {
    lines.push('• (No drinks selected within allocated budget)');
  } else {
    for (const item of plan.items) {
      const servingStr = item.serving ? ` (${item.serving})` : '';
      const unitBase = formatInr(item.basePriceInr);
      const lineTotal = formatInr(item.lineEffectiveTotalInr);
      const signatureTag = item.isSignature ? ' ★' : '';
      lines.push(
        `• ${item.quantity}x ${item.name}${servingStr}${signatureTag} — ${lineTotal} (@ ${unitBase} base)`
      );
    }
  }

  lines.push('');

  // 6. Financial Breakdown
  lines.push('FINANCIAL BREAKDOWN:');
  lines.push(`Drinks Base Total: ${formatInr(plan.drinksBaseTotalInr)}`);

  if (plan.estimatedVatInr > 0) {
    lines.push(`Maharashtra Alcohol VAT (10%): ${formatInr(plan.estimatedVatInr)}`);
  }

  if (plan.estimatedGstInr > 0) {
    lines.push(`GST (5%): ${formatInr(plan.estimatedGstInr)}`);
  }

  if (plan.serviceChargeInr > 0) {
    const scPct = resolvedBudget.serviceChargePercent || 10;
    lines.push(`Service Charge (${scPct}%): ${formatInr(plan.serviceChargeInr)}`);
  }

  if (resolvedBudget.foodReserveInr > 0) {
    const foodPct = Math.round(resolvedBudget.foodReservePct * 100);
    lines.push(
      `Food & Bites Reserve (${foodPct}%): ${formatInr(resolvedBudget.foodReserveInr)}`
    );
  }

  lines.push(divider);

  // 7. Net Totals & Leftover
  const effectiveTotalSpent =
    plan.totalSpentInr + (resolvedBudget.foodReserveInr || 0);
  lines.push(`Net Total Spent: ${formatInr(effectiveTotalSpent)}`);

  const leftover =
    resolvedBudget.totalBudgetInr - effectiveTotalSpent;
  const safeLeftover = Math.max(0, leftover);
  const perPersonLeftover = Math.floor(safeLeftover / resolvedBudget.people);

  lines.push(`Leftover Balance: ${formatInr(safeLeftover)} (${formatInr(perPersonLeftover)}/person)`);

  if (resolvedBudget.people > 1) {
    const perPersonSpent = Math.ceil(effectiveTotalSpent / resolvedBudget.people);
    lines.push(`Effective Split: ${formatInr(perPersonSpent)} / person`);
  }

  lines.push('');
  lines.push('Generated with Peg • Verified Maharashtra bar prices & tax engine');

  return lines.join('\n');
}
