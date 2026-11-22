/**
 * src/core/billSplit.ts
 *
 * Fair-Share Bill Splitter Engine with Largest Remainder Rounding for Peg.
 *
 * Implements:
 * - v0.7.1: Pure bill-splitting domain logic supporting equal, itemized, and custom shares.
 * - Largest Remainder Method (Hamilton-Hare method) to eliminate fractional rupee
 *   discrepancies and strictly guarantee that rounded integer shares sum exactly to the bill total.
 * - Category-aware Maharashtra VAT and food GST proportional tax distribution (via src/core/tax.ts).
 * - Proportional service charge distribution across all participants.
 * - Non-drinker protection: alcohol VAT is only attributed to participants who drank alcohol.
 * - Transparent per-person itemized bill breakdowns.
 * - Formatted summary copy text for WhatsApp and clipboard sharing.
 * - NPCI-compliant UPI deep link generation (stretch goal per Roadmap §10.4).
 *
 * Rules:
 * - G1: Never Fabricate Data. Missing or unknown data is explicitly null or handled with safe defaults.
 * - G8: Currency is integer INR (whole rupees). All final shares are whole integers.
 * - G12: Pure TypeScript domain logic, 100% unit-tested.
 */

import type { Category, TaxProfile } from './types';
import {
  getTaxRate,
  isAlcoholCategory,
  normalizeTaxInclusion,
  ASSUME_EXCLUSIVE_WHEN_UNKNOWN,
} from './tax';

// ---------------------------------------------------------------------------
// 1. Types & Interfaces
// ---------------------------------------------------------------------------

export type BillSplitMode = 'equal' | 'itemized' | 'custom';

export interface BillParticipant {
  id: string;
  name: string;
}

export type BillParticipantInput = string | { id?: string; name: string };

export interface BillItem {
  id?: string;
  name: string;
  priceInr: number;
  quantity?: number;
  category?: Category | string;
  priceIncludesTax?: boolean | number | null;
  /**
   * Participant IDs or names assigned to this item.
   * If empty, omitted, or contains '*', item is shared equally by ALL participants.
   */
  assignedTo?: string[];
  /**
   * If true, explicitly marks the item as shared equally by all participants.
   */
  isShared?: boolean;
}

export interface BillTaxOptions {
  /**
   * Venue tax profile ('standalone' | 'star_hotel' | 'unknown').
   * Default: 'standalone' (10% VAT on alcohol, 5% GST on food/non-alcohol).
   */
  taxProfile?: TaxProfile;
  /**
   * Optional manual override of alcohol VAT rate (decimal, e.g. 0.10 for 10%).
   */
  vatRate?: number;
  /**
   * Optional manual override of food GST rate (decimal, e.g. 0.05 for 5%).
   */
  gstRate?: number;
  /**
   * Flat tax amount in INR entered directly by the user (overrides calculated VAT/GST).
   */
  manualTaxInr?: number;
  /**
   * Optional manual VAT amount in INR (distributed proportionally to alcohol spend).
   */
  manualVatInr?: number;
  /**
   * Optional manual GST amount in INR (distributed proportionally to food/non-alcohol spend).
   */
  manualGstInr?: number;
  /**
   * Service charge percentage (e.g. 5, 10, or 0. Default: 0).
   */
  serviceChargePercent?: number;
  /**
   * Flat service charge amount in INR entered directly by the user.
   */
  manualServiceChargeInr?: number;
  /**
   * Whether to assume prices are tax-exclusive when tax-inclusion is unknown.
   * Default: true (Rule G1 / tax engine policy).
   */
  assumeExclusiveWhenUnknown?: boolean;
  /**
   * Rounding mode for computing total bill from floating point sums.
   * Default: 'round' (standard Math.round).
   */
  totalBillRounding?: 'round' | 'ceil';
}

export interface PersonItemShare {
  itemId: string;
  name: string;
  category: Category | string;
  unitPriceInr: number;
  quantity: number;
  lineTotalInr: number;
  sharedWithCount: number;
  individualBaseShareInr: number;
}

export interface PersonBillSplit {
  personId: string;
  name: string;
  /** Final integer share in INR to be paid by this person (strictly integer) */
  totalInr: number;
  /** Convenient alias for totalInr */
  shareInr: number;
  /** Exact unrounded share before largest remainder rounding */
  exactShareInr: number;
  /** Decimal fractional remainder (exactShareInr - floor) */
  remainder: number;
  /** Whether this person received a +1 rupee leftover unit from largest remainder rounding */
  receivedRemainderUnit: boolean;
  /** Base items share in integer INR */
  baseInr: number;
  /** Exact unrounded base items share */
  exactBaseInr: number;
  /** Total tax share (VAT + GST) in integer INR */
  taxInr: number;
  /** Exact unrounded total tax share */
  exactTaxInr: number;
  /** VAT share in integer INR (attributed to alcohol items) */
  vatInr: number;
  /** Exact unrounded VAT share */
  exactVatInr: number;
  /** GST share in integer INR (attributed to food/non-alcohol items) */
  gstInr: number;
  /** Exact unrounded GST share */
  exactGstInr: number;
  /** Service charge share in integer INR */
  serviceChargeInr: number;
  /** Exact unrounded service charge share */
  exactServiceChargeInr: number;
  /** List of item shares assigned to this person */
  assignedItems: PersonItemShare[];
  /** Optional UPI payment deep link for this person */
  upiUrl?: string;
}

export interface BillSplitResult {
  mode: BillSplitMode;
  totalBillInr: number;
  baseTotalInr: number;
  taxTotalInr: number;
  vatTotalInr: number;
  gstTotalInr: number;
  serviceChargeTotalInr: number;
  participants: PersonBillSplit[];
  summaryText: string;
  /** Strict mathematical verification: sum of participant totalInr === totalBillInr */
  isBalanced: boolean;
}

export interface EqualSplitInput {
  totalBillInr?: number;
  subtotalInr?: number;
  participants: BillParticipantInput[];
  items?: BillItem[];
  taxOptions?: BillTaxOptions;
  payeeUpiId?: string;
  payeeName?: string;
}

export interface ItemizedSplitInput {
  items: BillItem[];
  participants?: BillParticipantInput[];
  taxOptions?: BillTaxOptions;
  totalBillInr?: number;
  payeeUpiId?: string;
  payeeName?: string;
}

export interface CustomSplitInput {
  totalBillInr: number;
  participants: BillParticipantInput[];
  shares:
    | Record<string, number>
    | number[]
    | Array<{ personId?: string; name?: string; share: number }>;
  taxOptions?: BillTaxOptions;
  payeeUpiId?: string;
  payeeName?: string;
}

export interface BillSplitInput {
  mode?: BillSplitMode;
  totalBillInr?: number;
  subtotalInr?: number;
  participants?: BillParticipantInput[];
  items?: BillItem[];
  shares?:
    | Record<string, number>
    | number[]
    | Array<{ personId?: string; name?: string; share: number }>;
  taxOptions?: BillTaxOptions;
  payeeUpiId?: string;
  payeeName?: string;
}

export interface UpiPaymentUrlOptions {
  payeeUpiId: string;
  payeeName?: string;
  amountInr: number;
  note?: string;
}

export interface BillSummaryTextOptions {
  includeBreakdown?: boolean;
  includeUpiLinks?: boolean;
  appName?: string;
}

// ---------------------------------------------------------------------------
// 2. Largest Remainder Rounding Method (Hamilton-Hare Method)
// ---------------------------------------------------------------------------

/**
 * Distributes an integer rupee total across N recipients using the Largest Remainder Method
 * (Hamilton-Hare method).
 *
 * Algorithm:
 * 1. For each recipient, compute exact fractional quota q_i = total * (w_i / sum(w)).
 * 2. Floor each quota to integer INR: f_i = floor(q_i).
 * 3. Calculate sum of floors: F = sum(f_i).
 * 4. Remainder to distribute: R = total - F (where 0 <= R < N).
 * 5. Compute fractional remainder: r_i = q_i - f_i in [0, 1).
 * 6. Sort recipients descending by r_i with stable tie-break by original index.
 * 7. Allocate +1 rupee to the top R recipients.
 *
 * Guarantees:
 * - Every share is an integer INR (whole rupee).
 * - Zero negative numbers.
 * - Sum of allocated shares strictly equals targetTotalInr (0 leftover discrepancy).
 */
export function distributeWithLargestRemainder(
  targetTotalInr: number,
  quotasOrWeights: number[]
): number[] {
  const n = quotasOrWeights.length;
  if (n === 0) return [];

  // Integer target total per Rule G8
  const integerTarget = Math.max(0, Math.round(Number(targetTotalInr) || 0));
  if (integerTarget === 0) {
    return new Array<number>(n).fill(0);
  }

  // Sanitize non-negative weights
  const sanitizedWeights = quotasOrWeights.map((w) =>
    Number.isFinite(w) && w > 0 ? w : 0
  );
  const totalWeight = sanitizedWeights.reduce((acc, w) => acc + w, 0);

  // If all weights are 0, fall back to equal distribution
  if (totalWeight <= 0) {
    return distributeWithLargestRemainder(integerTarget, new Array<number>(n).fill(1));
  }

  // Step 1: Compute exact quota per recipient
  const quotas = sanitizedWeights.map((w) => (integerTarget * w) / totalWeight);

  // Step 2: Floor each quota
  const floors = quotas.map((q) => Math.floor(q));
  const floorSum = floors.reduce((acc, f) => acc + f, 0);

  // Step 3: Compute remainder units to distribute
  let remainder = integerTarget - floorSum;

  // Step 4: Extract fractional remainders with index
  // Round fraction to 9 decimal places to eliminate IEEE 754 micro-epsilon noise
  const remainderEntries = quotas.map((q, idx) => ({
    index: idx,
    fraction: Math.round((q - floors[idx]) * 1e9) / 1e9,
  }));

  // Step 5: Sort descending by fractional remainder, stable tie-break by index
  remainderEntries.sort((a, b) => {
    if (Math.abs(b.fraction - a.fraction) > 1e-9) {
      return b.fraction - a.fraction;
    }
    return a.index - b.index;
  });

  // Step 6: Allocate leftover 1-rupee units to top remainder recipients
  const result = [...floors];
  for (let i = 0; i < remainderEntries.length && remainder > 0; i++) {
    result[remainderEntries[i].index] += 1;
    remainder -= 1;
  }

  return result;
}

// ---------------------------------------------------------------------------
// 3. Normalization Helpers
// ---------------------------------------------------------------------------

/**
 * Normalizes participant inputs into uniform BillParticipant objects.
 */
export function normalizeParticipants(
  inputs?: BillParticipantInput[]
): BillParticipant[] {
  if (!inputs || inputs.length === 0) return [];

  const seenIds = new Set<string>();
  const normalized: BillParticipant[] = [];

  for (let i = 0; i < inputs.length; i++) {
    const item = inputs[i];
    let rawName = '';
    let rawId = '';

    if (typeof item === 'string') {
      rawName = item.trim();
      rawId = item.trim();
    } else if (typeof item === 'object' && item !== null) {
      rawName = String(item.name ?? `Person ${i + 1}`).trim();
      rawId = String(item.id ?? rawName).trim();
    }

    if (!rawName) {
      rawName = `Person ${i + 1}`;
    }
    if (!rawId) {
      rawId = `p${i + 1}`;
    }

    // Ensure ID uniqueness
    let uniqueId = rawId;
    let counter = 1;
    while (seenIds.has(uniqueId)) {
      counter++;
      uniqueId = `${rawId}_${counter}`;
    }
    seenIds.add(uniqueId);

    normalized.push({
      id: uniqueId,
      name: rawName,
    });
  }

  return normalized;
}

/**
 * Resolves participant identifier (id or name) against a list of normalized participants.
 */
function resolveParticipantId(
  idOrName: string,
  participants: BillParticipant[]
): string | null {
  const query = idOrName.trim().toLowerCase();
  // Exact ID match
  const byId = participants.find((p) => p.id.toLowerCase() === query);
  if (byId) return byId.id;
  // Exact Name match
  const byName = participants.find((p) => p.name.toLowerCase() === query);
  if (byName) return byName.id;
  return null;
}

// ---------------------------------------------------------------------------
// 4. Equal Split Mode
// ---------------------------------------------------------------------------

/**
 * Splits a bill equally across N participants.
 */
export function splitBillEqual(options: EqualSplitInput): BillSplitResult {
  const participants = normalizeParticipants(options.participants);
  const n = participants.length;

  if (n === 0) {
    return {
      mode: 'equal',
      totalBillInr: 0,
      baseTotalInr: 0,
      taxTotalInr: 0,
      vatTotalInr: 0,
      gstTotalInr: 0,
      serviceChargeTotalInr: 0,
      participants: [],
      summaryText: 'No participants to split the bill.',
      isBalanced: true,
    };
  }

  // Calculate base, tax, and service charge totals
  let baseTotalInr = 0;
  let vatTotalInr = 0;
  let gstTotalInr = 0;
  let serviceChargeTotalInr = 0;

  const taxOpts = options.taxOptions ?? {};
  const profile = taxOpts.taxProfile ?? 'standalone';
  const scPercent = Math.max(0, taxOpts.serviceChargePercent ?? 0);

  if (options.items && options.items.length > 0) {
    // Items provided: compute from items
    for (const item of options.items) {
      const qty = Math.max(1, Math.floor(Number(item.quantity) || 1));
      const unitPrice = Math.max(0, Math.round(Number(item.priceInr) || 0));
      const lineBase = unitPrice * qty;
      baseTotalInr += lineBase;

      const inclTax = normalizeTaxInclusion(item.priceIncludesTax);
      const isInclusive = inclTax === true;
      const isUnknown = inclTax === null;
      const assumeExcl = taxOpts.assumeExclusiveWhenUnknown ?? ASSUME_EXCLUSIVE_WHEN_UNKNOWN;
      const shouldApplyTax = !isInclusive && (!isUnknown || assumeExcl);

      const category = item.category ?? 'other';
      const isAlcohol = isAlcoholCategory(category);
      const taxRate = isAlcohol
        ? (taxOpts.vatRate ?? getTaxRate(category, profile))
        : (taxOpts.gstRate ?? getTaxRate(category, profile));

      if (shouldApplyTax) {
        const lineTax = lineBase * taxRate;
        if (isAlcohol) {
          vatTotalInr += lineTax;
        } else {
          gstTotalInr += lineTax;
        }
      }

      if (scPercent > 0) {
        serviceChargeTotalInr += lineBase * (scPercent / 100);
      }
    }
  } else if (options.subtotalInr != null && options.subtotalInr > 0) {
    baseTotalInr = Math.max(0, Math.round(Number(options.subtotalInr) || 0));
    // Apply manual or profile taxes on subtotal
    if (taxOpts.manualTaxInr != null) {
      gstTotalInr = Math.max(0, Number(taxOpts.manualTaxInr));
    } else {
      const defaultRate = taxOpts.gstRate ?? getTaxRate('food', profile);
      gstTotalInr = baseTotalInr * defaultRate;
    }
    if (scPercent > 0) {
      serviceChargeTotalInr = baseTotalInr * (scPercent / 100);
    }
  }

  // Handle manual tax & service charge overrides
  if (taxOpts.manualVatInr != null) {
    vatTotalInr = Math.max(0, Number(taxOpts.manualVatInr));
  }
  if (taxOpts.manualGstInr != null) {
    gstTotalInr = Math.max(0, Number(taxOpts.manualGstInr));
  }
  if (taxOpts.manualTaxInr != null && taxOpts.manualVatInr == null && taxOpts.manualGstInr == null) {
    gstTotalInr = Math.max(0, Number(taxOpts.manualTaxInr));
    vatTotalInr = 0;
  }
  if (taxOpts.manualServiceChargeInr != null) {
    serviceChargeTotalInr = Math.max(0, Number(taxOpts.manualServiceChargeInr));
  }

  // Determine final integer total bill
  let totalBillInr = 0;
  if (options.totalBillInr != null && Number.isFinite(Number(options.totalBillInr))) {
    totalBillInr = Math.max(0, Math.round(Number(options.totalBillInr)));
  } else {
    const rawTotal = baseTotalInr + vatTotalInr + gstTotalInr + serviceChargeTotalInr;
    totalBillInr =
      taxOpts.totalBillRounding === 'ceil'
        ? Math.ceil(rawTotal)
        : Math.round(rawTotal);
  }

  // Distribute totalBillInr equally via Largest Remainder
  const equalWeights = new Array<number>(n).fill(1);
  const integerShares = distributeWithLargestRemainder(totalBillInr, equalWeights);

  const exactSharePerPerson = totalBillInr / n;
  const exactBasePerPerson = baseTotalInr / n;
  const exactVatPerPerson = vatTotalInr / n;
  const exactGstPerPerson = gstTotalInr / n;
  const exactScPerPerson = serviceChargeTotalInr / n;

  const resultParticipants: PersonBillSplit[] = participants.map((p, idx) => {
    const totalInr = integerShares[idx];
    const floorShare = Math.floor(exactSharePerPerson);
    const receivedRemainderUnit = totalInr > floorShare;
    const remainder = Math.round((exactSharePerPerson - floorShare) * 1e9) / 1e9;

    const personSplit: PersonBillSplit = {
      personId: p.id,
      name: p.name,
      totalInr,
      shareInr: totalInr,
      exactShareInr: exactSharePerPerson,
      remainder,
      receivedRemainderUnit,
      baseInr: Math.round(exactBasePerPerson),
      exactBaseInr: exactBasePerPerson,
      taxInr: Math.round(exactVatPerPerson + exactGstPerPerson),
      exactTaxInr: exactVatPerPerson + exactGstPerPerson,
      vatInr: Math.round(exactVatPerPerson),
      exactVatInr: exactVatPerPerson,
      gstInr: Math.round(exactGstPerPerson),
      exactGstInr: exactGstPerPerson,
      serviceChargeInr: Math.round(exactScPerPerson),
      exactServiceChargeInr: exactScPerPerson,
      assignedItems: [],
    };

    if (options.payeeUpiId) {
      personSplit.upiUrl = generateUpiPaymentUrl({
        payeeUpiId: options.payeeUpiId,
        payeeName: options.payeeName,
        amountInr: totalInr,
        note: `Peg: Bill Split - ${p.name}`,
      });
    }

    return personSplit;
  });

  const sumOfShares = resultParticipants.reduce((acc, p) => acc + p.totalInr, 0);

  const result: BillSplitResult = {
    mode: 'equal',
    totalBillInr,
    baseTotalInr: Math.round(baseTotalInr),
    taxTotalInr: Math.round(vatTotalInr + gstTotalInr),
    vatTotalInr: Math.round(vatTotalInr),
    gstTotalInr: Math.round(gstTotalInr),
    serviceChargeTotalInr: Math.round(serviceChargeTotalInr),
    participants: resultParticipants,
    summaryText: '',
    isBalanced: sumOfShares === totalBillInr,
  };

  result.summaryText = generateBillSummaryText(result);
  return result;
}

// ---------------------------------------------------------------------------
// 5. Itemized Split Mode
// ---------------------------------------------------------------------------

/**
 * Splits a bill based on item assignments, attributing specific drinks, food,
 * and proportional taxes/service charges to each participant.
 */
export function splitBillItemized(options: ItemizedSplitInput): BillSplitResult {
  // Step 1: Resolve participants
  let participants = normalizeParticipants(options.participants);

  // If participants list is empty or omitted, deduce from assignedTo fields
  if (participants.length === 0 && options.items && options.items.length > 0) {
    const deducedNames = new Set<string>();
    for (const item of options.items) {
      if (item.assignedTo && Array.isArray(item.assignedTo)) {
        for (const target of item.assignedTo) {
          if (target && target !== '*') {
            deducedNames.add(target.trim());
          }
        }
      }
    }
    if (deducedNames.size > 0) {
      participants = normalizeParticipants(Array.from(deducedNames));
    }
  }

  // Fallback to single participant if still none
  if (participants.length === 0) {
    participants = normalizeParticipants(['Group']);
  }

  const n = participants.length;
  const participantIds = participants.map((p) => p.id);

  // Initialize per-person accumulators
  const personBaseMap = new Map<string, number>();
  const personAlcoholMap = new Map<string, number>();
  const personFoodMap = new Map<string, number>();
  const personVatMap = new Map<string, number>();
  const personGstMap = new Map<string, number>();
  const personItemsMap = new Map<string, PersonItemShare[]>();

  for (const id of participantIds) {
    personBaseMap.set(id, 0);
    personAlcoholMap.set(id, 0);
    personFoodMap.set(id, 0);
    personVatMap.set(id, 0);
    personGstMap.set(id, 0);
    personItemsMap.set(id, []);
  }

  const taxOpts = options.taxOptions ?? {};
  const profile = taxOpts.taxProfile ?? 'standalone';
  const scPercent = Math.max(0, taxOpts.serviceChargePercent ?? 0);
  const assumeExcl = taxOpts.assumeExclusiveWhenUnknown ?? ASSUME_EXCLUSIVE_WHEN_UNKNOWN;

  let totalBaseInr = 0;
  let totalAlcoholBaseInr = 0;
  let totalFoodBaseInr = 0;
  let totalCalculatedVat = 0;
  let totalCalculatedGst = 0;

  // Process items
  const items = options.items ?? [];
  for (let itemIdx = 0; itemIdx < items.length; itemIdx++) {
    const item = items[itemIdx];
    const itemId = String(item.id ?? `item_${itemIdx + 1}`);
    const name = String(item.name || `Item ${itemIdx + 1}`);
    const qty = Math.max(1, Math.floor(Number(item.quantity) || 1));
    const unitPrice = Math.max(0, Math.round(Number(item.priceInr) || 0));
    const lineTotal = unitPrice * qty;
    const category = item.category ?? 'other';
    const isAlcohol = isAlcoholCategory(category);

    totalBaseInr += lineTotal;
    if (isAlcohol) {
      totalAlcoholBaseInr += lineTotal;
    } else {
      totalFoodBaseInr += lineTotal;
    }

    // Resolve assignees
    let assignees: string[] = [];
    if (item.isShared || !item.assignedTo || item.assignedTo.length === 0) {
      assignees = [...participantIds];
    } else if (item.assignedTo.includes('*')) {
      assignees = [...participantIds];
    } else {
      for (const target of item.assignedTo) {
        const matchedId = resolveParticipantId(target, participants);
        if (matchedId) {
          assignees.push(matchedId);
        }
      }
      // If none matched, share among all
      if (assignees.length === 0) {
        assignees = [...participantIds];
      }
    }

    const shareCount = assignees.length;
    const individualBaseShare = lineTotal / shareCount;

    // Calculate tax on item
    const inclTax = normalizeTaxInclusion(item.priceIncludesTax);
    const isInclusive = inclTax === true;
    const isUnknown = inclTax === null;
    const shouldApplyTax = !isInclusive && (!isUnknown || assumeExcl);

    const taxRate = isAlcohol
      ? (taxOpts.vatRate ?? getTaxRate(category, profile))
      : (taxOpts.gstRate ?? getTaxRate(category, profile));

    const lineTax = shouldApplyTax ? lineTotal * taxRate : 0;
    const individualTaxShare = lineTax / shareCount;

    if (isAlcohol) {
      totalCalculatedVat += lineTax;
    } else {
      totalCalculatedGst += lineTax;
    }

    // Attribute to each assignee
    for (const pId of assignees) {
      personBaseMap.set(pId, (personBaseMap.get(pId) ?? 0) + individualBaseShare);
      if (isAlcohol) {
        personAlcoholMap.set(pId, (personAlcoholMap.get(pId) ?? 0) + individualBaseShare);
        personVatMap.set(pId, (personVatMap.get(pId) ?? 0) + individualTaxShare);
      } else {
        personFoodMap.set(pId, (personFoodMap.get(pId) ?? 0) + individualBaseShare);
        personGstMap.set(pId, (personGstMap.get(pId) ?? 0) + individualTaxShare);
      }

      const itemShare: PersonItemShare = {
        itemId,
        name,
        category,
        unitPriceInr: unitPrice,
        quantity: qty,
        lineTotalInr: lineTotal,
        sharedWithCount: shareCount,
        individualBaseShareInr: individualBaseShare,
      };
      personItemsMap.get(pId)?.push(itemShare);
    }
  }

  // Handle manual tax overrides if provided
  let effectiveTotalVat = totalCalculatedVat;
  let effectiveTotalGst = totalCalculatedGst;

  if (taxOpts.manualVatInr != null) {
    effectiveTotalVat = Math.max(0, Number(taxOpts.manualVatInr));
    // Redistribute proportional to alcohol spend
    for (const id of participantIds) {
      const pAlcohol = personAlcoholMap.get(id) ?? 0;
      const shareRatio = totalAlcoholBaseInr > 0 ? pAlcohol / totalAlcoholBaseInr : 1 / n;
      personVatMap.set(id, effectiveTotalVat * shareRatio);
    }
  }

  if (taxOpts.manualGstInr != null) {
    effectiveTotalGst = Math.max(0, Number(taxOpts.manualGstInr));
    // Redistribute proportional to food spend
    for (const id of participantIds) {
      const pFood = personFoodMap.get(id) ?? 0;
      const shareRatio = totalFoodBaseInr > 0 ? pFood / totalFoodBaseInr : 1 / n;
      personGstMap.set(id, effectiveTotalGst * shareRatio);
    }
  }

  if (taxOpts.manualTaxInr != null && taxOpts.manualVatInr == null && taxOpts.manualGstInr == null) {
    const manualTax = Math.max(0, Number(taxOpts.manualTaxInr));
    effectiveTotalGst = manualTax;
    effectiveTotalVat = 0;
    // Redistribute proportional to total base spend
    for (const id of participantIds) {
      const pBase = personBaseMap.get(id) ?? 0;
      const shareRatio = totalBaseInr > 0 ? pBase / totalBaseInr : 1 / n;
      personVatMap.set(id, 0);
      personGstMap.set(id, manualTax * shareRatio);
    }
  }

  // Service charge calculation
  let totalServiceCharge = 0;
  const personServiceChargeMap = new Map<string, number>();

  if (taxOpts.manualServiceChargeInr != null) {
    totalServiceCharge = Math.max(0, Number(taxOpts.manualServiceChargeInr));
    for (const id of participantIds) {
      const pBase = personBaseMap.get(id) ?? 0;
      const shareRatio = totalBaseInr > 0 ? pBase / totalBaseInr : 1 / n;
      personServiceChargeMap.set(id, totalServiceCharge * shareRatio);
    }
  } else if (scPercent > 0) {
    totalServiceCharge = totalBaseInr * (scPercent / 100);
    for (const id of participantIds) {
      const pBase = personBaseMap.get(id) ?? 0;
      personServiceChargeMap.set(id, pBase * (scPercent / 100));
    }
  } else {
    for (const id of participantIds) {
      personServiceChargeMap.set(id, 0);
    }
  }

  // Exact unrounded total per person
  const exactTotals: number[] = [];
  for (const id of participantIds) {
    const base = personBaseMap.get(id) ?? 0;
    const vat = personVatMap.get(id) ?? 0;
    const gst = personGstMap.get(id) ?? 0;
    const sc = personServiceChargeMap.get(id) ?? 0;
    exactTotals.push(base + vat + gst + sc);
  }

  // Determine total bill in integer INR
  let totalBillInr = 0;
  if (options.totalBillInr != null && Number.isFinite(Number(options.totalBillInr))) {
    totalBillInr = Math.max(0, Math.round(Number(options.totalBillInr)));
  } else {
    const rawTotal = totalBaseInr + effectiveTotalVat + effectiveTotalGst + totalServiceCharge;
    totalBillInr =
      taxOpts.totalBillRounding === 'ceil'
        ? Math.ceil(rawTotal)
        : Math.round(rawTotal);
  }

  // Apply Largest Remainder Method on exactTotals to distribute totalBillInr
  const integerShares = distributeWithLargestRemainder(totalBillInr, exactTotals);

  const exactTotalSum = exactTotals.reduce((a, b) => a + b, 0);

  const resultParticipants: PersonBillSplit[] = participants.map((p, idx) => {
    const id = p.id;
    const totalInr = integerShares[idx];
    const exactBaseInr = personBaseMap.get(id) ?? 0;
    const exactVatInr = personVatMap.get(id) ?? 0;
    const exactGstInr = personGstMap.get(id) ?? 0;
    const exactTaxInr = exactVatInr + exactGstInr;
    const exactServiceChargeInr = personServiceChargeMap.get(id) ?? 0;
    const exactShareInr = exactTotals[idx];

    // Compute expected scaled quota to get exact remainder
    const scaledQuota = exactTotalSum > 0 ? (totalBillInr * exactShareInr) / exactTotalSum : totalBillInr / n;
    const floorQuota = Math.floor(scaledQuota);
    const remainder = Math.round((scaledQuota - floorQuota) * 1e9) / 1e9;
    const receivedRemainderUnit = totalInr > floorQuota;

    const personSplit: PersonBillSplit = {
      personId: p.id,
      name: p.name,
      totalInr,
      shareInr: totalInr,
      exactShareInr,
      remainder,
      receivedRemainderUnit,
      baseInr: Math.round(exactBaseInr),
      exactBaseInr,
      taxInr: Math.round(exactTaxInr),
      exactTaxInr,
      vatInr: Math.round(exactVatInr),
      exactVatInr,
      gstInr: Math.round(exactGstInr),
      exactGstInr,
      serviceChargeInr: Math.round(exactServiceChargeInr),
      exactServiceChargeInr,
      assignedItems: personItemsMap.get(id) ?? [],
    };

    if (options.payeeUpiId) {
      personSplit.upiUrl = generateUpiPaymentUrl({
        payeeUpiId: options.payeeUpiId,
        payeeName: options.payeeName,
        amountInr: totalInr,
        note: `Peg: Bill Split - ${p.name}`,
      });
    }

    return personSplit;
  });

  const sumOfShares = resultParticipants.reduce((acc, p) => acc + p.totalInr, 0);

  const result: BillSplitResult = {
    mode: 'itemized',
    totalBillInr,
    baseTotalInr: Math.round(totalBaseInr),
    taxTotalInr: Math.round(effectiveTotalVat + effectiveTotalGst),
    vatTotalInr: Math.round(effectiveTotalVat),
    gstTotalInr: Math.round(effectiveTotalGst),
    serviceChargeTotalInr: Math.round(totalServiceCharge),
    participants: resultParticipants,
    summaryText: '',
    isBalanced: sumOfShares === totalBillInr,
  };

  result.summaryText = generateBillSummaryText(result);
  return result;
}

// ---------------------------------------------------------------------------
// 6. Custom Shares Mode
// ---------------------------------------------------------------------------

/**
 * Splits a bill based on custom participant weights, fractions, or ratios.
 */
export function splitBillCustom(options: CustomSplitInput): BillSplitResult {
  const participants = normalizeParticipants(options.participants);
  const n = participants.length;

  if (n === 0) {
    return {
      mode: 'custom',
      totalBillInr: 0,
      baseTotalInr: 0,
      taxTotalInr: 0,
      vatTotalInr: 0,
      gstTotalInr: 0,
      serviceChargeTotalInr: 0,
      participants: [],
      summaryText: 'No participants to split the bill.',
      isBalanced: true,
    };
  }

  const integerTotalBill = Math.max(0, Math.round(Number(options.totalBillInr) || 0));

  // Extract weights for each participant
  const weights: number[] = [];
  const sharesInput = options.shares;

  for (let i = 0; i < n; i++) {
    const p = participants[i];
    let w = 1;

    if (Array.isArray(sharesInput)) {
      if (sharesInput.length > 0 && typeof sharesInput[0] === 'number') {
        w = Number(sharesInput[i]) || 0;
      } else if (sharesInput.length > 0 && typeof sharesInput[0] === 'object') {
        const objArray = sharesInput as Array<{ personId?: string; name?: string; share: number }>;
        const matched = objArray.find(
          (item) =>
            (item.personId && item.personId.toLowerCase() === p.id.toLowerCase()) ||
            (item.name && item.name.toLowerCase() === p.name.toLowerCase())
        );
        w = matched ? Number(matched.share) || 0 : (Number(objArray[i]?.share) || 0);
      }
    } else if (typeof sharesInput === 'object' && sharesInput !== null) {
      const rec = sharesInput as Record<string, number>;
      if (rec[p.id] != null) {
        w = Number(rec[p.id]) || 0;
      } else if (rec[p.name] != null) {
        w = Number(rec[p.name]) || 0;
      } else if (rec[String(i)] != null) {
        w = Number(rec[String(i)]) || 0;
      }
    }

    weights.push(Math.max(0, w));
  }

  const totalWeight = weights.reduce((acc, val) => acc + val, 0);
  const effectiveWeights = totalWeight > 0 ? weights : new Array<number>(n).fill(1);
  const integerShares = distributeWithLargestRemainder(integerTotalBill, effectiveWeights);

  const effTotalWeight = effectiveWeights.reduce((a, b) => a + b, 0);

  const resultParticipants: PersonBillSplit[] = participants.map((p, idx) => {
    const totalInr = integerShares[idx];
    const exactQuota = (integerTotalBill * effectiveWeights[idx]) / effTotalWeight;
    const floorQuota = Math.floor(exactQuota);
    const remainder = Math.round((exactQuota - floorQuota) * 1e9) / 1e9;
    const receivedRemainderUnit = totalInr > floorQuota;

    const personSplit: PersonBillSplit = {
      personId: p.id,
      name: p.name,
      totalInr,
      shareInr: totalInr,
      exactShareInr: exactQuota,
      remainder,
      receivedRemainderUnit,
      baseInr: totalInr,
      exactBaseInr: exactQuota,
      taxInr: 0,
      exactTaxInr: 0,
      vatInr: 0,
      exactVatInr: 0,
      gstInr: 0,
      exactGstInr: 0,
      serviceChargeInr: 0,
      exactServiceChargeInr: 0,
      assignedItems: [],
    };

    if (options.payeeUpiId) {
      personSplit.upiUrl = generateUpiPaymentUrl({
        payeeUpiId: options.payeeUpiId,
        payeeName: options.payeeName,
        amountInr: totalInr,
        note: `Peg: Bill Split - ${p.name}`,
      });
    }

    return personSplit;
  });

  const sumOfShares = resultParticipants.reduce((acc, p) => acc + p.totalInr, 0);

  const result: BillSplitResult = {
    mode: 'custom',
    totalBillInr: integerTotalBill,
    baseTotalInr: integerTotalBill,
    taxTotalInr: 0,
    vatTotalInr: 0,
    gstTotalInr: 0,
    serviceChargeTotalInr: 0,
    participants: resultParticipants,
    summaryText: '',
    isBalanced: sumOfShares === integerTotalBill,
  };

  result.summaryText = generateBillSummaryText(result);
  return result;
}

// ---------------------------------------------------------------------------
// 7. Unified Entry Point
// ---------------------------------------------------------------------------

/**
 * Unified entry point to split a bill in equal, itemized, or custom mode.
 */
export function splitBill(options: BillSplitInput): BillSplitResult {
  const mode =
    options.mode ??
    (options.items && options.items.length > 0
      ? 'itemized'
      : options.shares
        ? 'custom'
        : 'equal');

  switch (mode) {
    case 'itemized':
      return splitBillItemized({
        items: options.items ?? [],
        participants: options.participants,
        taxOptions: options.taxOptions,
        totalBillInr: options.totalBillInr,
        payeeUpiId: options.payeeUpiId,
        payeeName: options.payeeName,
      });

    case 'custom':
      return splitBillCustom({
        totalBillInr: options.totalBillInr ?? options.subtotalInr ?? 0,
        participants: options.participants ?? [],
        shares: options.shares ?? {},
        taxOptions: options.taxOptions,
        payeeUpiId: options.payeeUpiId,
        payeeName: options.payeeName,
      });

    case 'equal':
    default:
      return splitBillEqual({
        totalBillInr: options.totalBillInr,
        subtotalInr: options.subtotalInr,
        participants: options.participants ?? [],
        items: options.items,
        taxOptions: options.taxOptions,
        payeeUpiId: options.payeeUpiId,
        payeeName: options.payeeName,
      });
  }
}

// ---------------------------------------------------------------------------
// 8. Sharing & UPI Payment Utilities
// ---------------------------------------------------------------------------

/**
 * Generates an NPCI-compliant UPI deep link URL.
 * Specification: upi://pay?pa=<payeeVpa>&pn=<payeeName>&am=<amount>&cu=INR&tn=<note>
 */
export function generateUpiPaymentUrl(options: UpiPaymentUrlOptions): string {
  const vpa = (options.payeeUpiId || '').trim();
  if (!vpa || !vpa.includes('@')) {
    return '';
  }

  const amount = Math.max(0, Math.round(Number(options.amountInr) || 0));
  if (amount <= 0) {
    return '';
  }

  const params = new URLSearchParams();
  params.set('pa', vpa);
  if (options.payeeName) {
    params.set('pn', options.payeeName.trim());
  }
  params.set('am', String(amount));
  params.set('cu', 'INR');
  if (options.note) {
    params.set('tn', options.note.trim());
  }

  return `upi://pay?${params.toString()}`;
}

/**
 * Formats a clean, readable text summary of the bill split suitable for
 * clipboard copying or sharing via WhatsApp / messaging apps.
 */
export function generateBillSummaryText(
  result: BillSplitResult,
  options?: BillSummaryTextOptions
): string {
  if (result.participants.length === 0) {
    return 'No participants in bill split.';
  }

  const appName = options?.appName ?? 'Peg';
  const modeLabel =
    result.mode === 'equal'
      ? 'Equal Split'
      : result.mode === 'itemized'
        ? 'Fair-Share Itemized'
        : 'Custom Split';

  const lines: string[] = [
    `🧾 ${appName} Bill Split`,
    `Total: ₹${result.totalBillInr.toLocaleString('en-IN')} · ${result.participants.length} people (${modeLabel})`,
  ];

  if (options?.includeBreakdown && (result.taxTotalInr > 0 || result.serviceChargeTotalInr > 0)) {
    lines.push(`Base: ₹${result.baseTotalInr.toLocaleString('en-IN')}`);
    if (result.vatTotalInr > 0) {
      lines.push(`VAT: ₹${result.vatTotalInr.toLocaleString('en-IN')}`);
    }
    if (result.gstTotalInr > 0) {
      lines.push(`GST: ₹${result.gstTotalInr.toLocaleString('en-IN')}`);
    }
    if (result.serviceChargeTotalInr > 0) {
      lines.push(`Service Charge: ₹${result.serviceChargeTotalInr.toLocaleString('en-IN')}`);
    }
  }

  lines.push('---------------------------');

  for (const p of result.participants) {
    const formattedAmount = `₹${p.totalInr.toLocaleString('en-IN')}`;
    lines.push(`• ${p.name}: ${formattedAmount}`);

    if (options?.includeBreakdown && p.assignedItems.length > 0) {
      for (const item of p.assignedItems) {
        const itemShareStr =
          item.sharedWithCount > 1
            ? `${item.name} (1/${item.sharedWithCount})`
            : item.name;
        lines.push(`  - ${itemShareStr}`);
      }
    }

    if (options?.includeUpiLinks && p.upiUrl) {
      lines.push(`  Pay: ${p.upiUrl}`);
    }
  }

  lines.push('---------------------------');
  lines.push(`Exact balance: ₹${result.totalBillInr.toLocaleString('en-IN')} (100% matched)`);
  lines.push(`Calculated with Fair-Share on ${appName}`);

  return lines.join('\n');
}
