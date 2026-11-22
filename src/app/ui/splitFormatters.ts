/**
 * src/app/ui/splitFormatters.ts
 *
 * Formatting and spend breakdown computation utilities for PEG bill splitter
 * and comparative visualization views.
 *
 * Isolated from React component files to satisfy react-refresh/only-export-components
 * and enable 100% pure unit test coverage.
 */

import type { BillSplitResult, PersonBillSplit } from '../../core/billSplit';
import type { StopSplitResult } from '../../core/stopSplit';
import { isAlcoholCategory } from '../../core/tax';

/**
 * Generates plain text summary for stop-by-stop crawl budget allocations,
 * suitable for clipboard copying to WhatsApp or messaging apps.
 */
export function generateStopSummaryText(
  stopResult: StopSplitResult,
  people = 1,
  appName = 'Peg'
): string {
  const safePeople = Math.max(1, people);
  const lines: string[] = [
    `🍻 ${appName} Pub Crawl Budget Plan`,
    `Total Budget: ₹${stopResult.totalBudgetInr.toLocaleString('en-IN')} (${safePeople} ${safePeople === 1 ? 'person' : 'people'})`,
    `Total Spent: ₹${stopResult.totalSpentInr.toLocaleString('en-IN')} · Leftover Buffer: ₹${stopResult.finalLeftoverInr.toLocaleString('en-IN')}`,
    '----------------------------------------',
  ];

  for (let i = 0; i < stopResult.stops.length; i++) {
    const s = stopResult.stops[i];
    const perPerson = Math.round(s.availableBudgetInr / safePeople);
    lines.push(`Stop ${i + 1}: ${s.venueName}`);
    lines.push(
      `  • Budget: ₹${s.availableBudgetInr.toLocaleString('en-IN')} (₹${perPerson.toLocaleString('en-IN')}/person)`
    );
    if (s.spilloverInInr > 0) {
      lines.push(`  • Includes ₹${s.spilloverInInr.toLocaleString('en-IN')} spillover from Stop ${i}`);
    }
    if (s.plan && s.plan.items.length > 0) {
      lines.push(
        `  • ${s.plan.items.length} drink items verified (spent ₹${s.spentInr.toLocaleString('en-IN')})`
      );
    }
  }

  lines.push('----------------------------------------');
  lines.push(`Retained for Ride Home: ₹${stopResult.finalLeftoverInr.toLocaleString('en-IN')}`);
  lines.push(`Calculated on ${appName}`);

  return lines.join('\n');
}

export interface PersonComponentSpend {
  foodBaseInr: number;
  alcoholBaseInr: number;
  taxInr: number;
  serviceChargeInr: number;
}

/**
 * Calculates per-person food vs alcohol base spend breakdown.
 */
export function getPersonComponentSpend(
  person: PersonBillSplit,
  billResult: BillSplitResult
): PersonComponentSpend {
  let alcoholBaseInr = 0;
  let foodBaseInr = 0;

  if (person.assignedItems && person.assignedItems.length > 0) {
    for (const item of person.assignedItems) {
      if (isAlcoholCategory(item.category)) {
        alcoholBaseInr += item.individualBaseShareInr;
      } else {
        foodBaseInr += item.individualBaseShareInr;
      }
    }
  } else if (person.vatInr > 0 && person.gstInr === 0) {
    alcoholBaseInr = person.baseInr;
    foodBaseInr = 0;
  } else if (person.gstInr > 0 && person.vatInr === 0) {
    foodBaseInr = person.baseInr;
    alcoholBaseInr = 0;
  } else if (billResult.vatTotalInr > 0 || billResult.gstTotalInr > 0) {
    const totalTax = billResult.vatTotalInr + billResult.gstTotalInr;
    const vatRatio = totalTax > 0 ? billResult.vatTotalInr / totalTax : 0.5;
    alcoholBaseInr = Math.round(person.baseInr * vatRatio);
    foodBaseInr = Math.max(0, person.baseInr - alcoholBaseInr);
  } else {
    // Default: treat base as general consumption/food
    foodBaseInr = person.baseInr;
    alcoholBaseInr = 0;
  }

  return {
    foodBaseInr,
    alcoholBaseInr,
    taxInr: person.taxInr,
    serviceChargeInr: person.serviceChargeInr,
  };
}
