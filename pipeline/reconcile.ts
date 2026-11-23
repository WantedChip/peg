/**
 * pipeline/reconcile.ts
 *
 * Stage S3: Deterministic Candidate Reconciler
 *
 * Compares candidate facts between Stage S1 (primary venue official extractions)
 * and Stage S2 (blind secondary directory verifications).
 *
 * Publish Gate (Roadmap §7.2):
 * - Agreement between independent sources on price, serving/volume, operating hours,
 *   or happy hours -> approved as eligible for publish in dataset/work/s3_eligible.json.
 * - Disagreement (e.g. price conflict, serving conflict) or single-source only facts
 *   -> routed to quarantine queue in dataset/work/quarantine.json.
 * - Sanity range anomalies (Roadmap §7.4) flag candidates for quarantine review
 *   without mutating or clamping values.
 *
 * Adheres strictly to:
 * - Rule G1: Never Fabricate Data (unverified fields remain explicit null).
 * - Rule G2: Provenance on all data (all eligible facts retain source provenance).
 * - Rule G5: Data Isolation (Work files strictly under dataset/work/).
 * - Rule G8: Currency is integer INR (whole rupees), time is Asia/Kolkata minutes.
 * - Roadmap §7.2: Deterministic reconciliation gate.
 */

import fs from 'node:fs';
import path from 'node:path';
import type {
  VenueExtractionCandidate,
  CandidateField,
  CandidateMenuItemValue,
  CandidateHoursBlock,
  CandidateHappyHourValue,
  CandidateTaxHintValue,
  CandidateEvidence,
  ReconcileOptions,
  ReconcileResult,
  ReconcileStats,
  ReconciledEligibleItem,
  QuarantineItem,
  QuarantineReason,
} from './types';
import {
  reconciledEligibleItemSchema,
  quarantineItemSchema,
} from './types';
import { generateUlid } from './utils/ulid';

export interface SanityConfig {
  version?: number;
  cost_for_two_inr?: { min: number; max: number };
  operating_hours?: {
    open_min: { min: number; max: number };
    close_min: { min: number; max: number };
  };
  servings?: Record<string, { volume_ml?: { min: number; max: number } | null }>;
  price_ranges_inr?: Record<string, Record<string, { min: number; max: number }>>;
}

/**
 * Normalizes item names for deterministic deduplication and cross-source matching.
 */
export function normalizeDrinkName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Generates an item key for candidate pairing.
 */
export function getMenuItemKey(
  val: CandidateMenuItemValue,
  includeServing = true,
): string {
  const normName = normalizeDrinkName(val.name);
  const cat = val.category.toLowerCase().trim();
  const srv = includeServing && val.serving ? `:${val.serving.toLowerCase().trim()}` : '';
  return `${cat}:${normName}${srv}`;
}

/**
 * Loads sanity configuration from disk or returns safe baseline bounds.
 */
export function loadSanityConfig(configPath?: string): SanityConfig {
  const resolvedPath =
    configPath ?? path.resolve(process.cwd(), 'pipeline/config/sanity.json');

  if (fs.existsSync(resolvedPath)) {
    try {
      return JSON.parse(fs.readFileSync(resolvedPath, 'utf8')) as SanityConfig;
    } catch {
      // Fallback to baseline bounds
    }
  }

  return {
    version: 1,
    cost_for_two_inr: { min: 300, max: 25000 },
    operating_hours: {
      open_min: { min: 480, max: 1320 },
      close_min: { min: 600, max: 1680 },
    },
  };
}

/**
 * Validates a menu item against sanity bounds (Roadmap §7.4).
 * Returns true if valid, or false with an anomaly explanation.
 */
export function validateMenuItemSanity(
  val: CandidateMenuItemValue,
  sanity: SanityConfig,
): { valid: boolean; reason?: string } {
  // If price is missing/null, sanity range check is not applicable
  if (val.price_inr === null) {
    return { valid: true };
  }

  // Non-negative integer INR
  if (val.price_inr < 0 || !Number.isInteger(val.price_inr)) {
    return { valid: false, reason: `Invalid non-integer or negative price: ${val.price_inr}` };
  }

  // Check category and serving range if configured
  const cat = val.category.toLowerCase();
  const serving = typeof val.serving === 'string' ? val.serving.toLowerCase() : undefined;

  if (serving && sanity.price_ranges_inr?.[cat]?.[serving]) {
    const range = sanity.price_ranges_inr[cat][serving];
    if (val.price_inr < range.min || val.price_inr > range.max) {
      return {
        valid: false,
        reason: `Price ₹${val.price_inr} outside sanity range [₹${range.min}-₹${range.max}] for ${cat} ${serving}`,
      };
    }
  } else {
    // Broad sanity range check: 10 INR to 100,000 INR
    if (val.price_inr < 10 || val.price_inr > 100000) {
      return {
        valid: false,
        reason: `Price ₹${val.price_inr} exceeds broad sanity range [₹10-₹100,000]`,
      };
    }
  }

  // Check volume sanity if serving volume is configured
  if (val.volume_ml && serving && sanity.servings?.[serving]?.volume_ml) {
    const volRange = sanity.servings[serving].volume_ml;
    if (volRange && (val.volume_ml < volRange.min || val.volume_ml > volRange.max)) {
      return {
        valid: false,
        reason: `Volume ${val.volume_ml}ml outside sanity range [${volRange.min}-${volRange.max}ml] for ${serving}`,
      };
    }
  }

  return { valid: true };
}

/**
 * Validates operating hours block against sanity boundaries.
 */
export function validateHoursSanity(
  block: CandidateHoursBlock,
): { valid: boolean; reason?: string } {
  if (block.open_min < 0 || block.open_min >= 1440) {
    return { valid: false, reason: `Invalid open_min: ${block.open_min} (must be 0 <= open_min < 1440)` };
  }

  if (block.close_min < 0) {
    return { valid: false, reason: `Invalid close_min: ${block.close_min} (cannot be negative)` };
  }

  // Roadmap §7.4: reject close_min <= open_min unless it's an after-midnight block (close_min > 1440)
  if (block.close_min <= block.open_min && block.close_min <= 1440) {
    return {
      valid: false,
      reason: `Invalid hours span: close_min (${block.close_min}) <= open_min (${block.open_min}) without after-midnight extension`,
    };
  }

  return { valid: true };
}

/**
 * Validates cost for two against sanity bounds.
 */
export function validateCostForTwoSanity(
  cost: number,
  sanity: SanityConfig,
): { valid: boolean; reason?: string } {
  const min = sanity.cost_for_two_inr?.min ?? 300;
  const max = sanity.cost_for_two_inr?.max ?? 25000;

  if (cost < min || cost > max) {
    return {
      valid: false,
      reason: `Cost for two ₹${cost} outside sanity bounds [₹${min}-₹${max}]`,
    };
  }

  return { valid: true };
}

/**
 * Creates a quarantine item helper.
 */
function createQuarantineRecord<T = unknown>(params: {
  venue_ref: string;
  venue_id?: string;
  venue_name?: string;
  field: string;
  item_key?: string;
  reason: QuarantineReason;
  message: string;
  s1_value: T | null;
  s1_evidence: CandidateEvidence | null;
  s2_value: T | null;
  s2_evidence: CandidateEvidence | null;
}): QuarantineItem<T> {
  const item: QuarantineItem<T> = {
    id: generateUlid(),
    venue_ref: params.venue_ref,
    venue_id: params.venue_id,
    venue_name: params.venue_name,
    field: params.field,
    item_key: params.item_key,
    reason: params.reason,
    message: params.message,
    s1_value: params.s1_value,
    s1_evidence: params.s1_evidence,
    s2_value: params.s2_value,
    s2_evidence: params.s2_evidence,
    status: 'quarantined',
    created_at: new Date().toISOString(),
    adjudicated_by: null,
    adjudicated_at: null,
    adjudication_choice: null,
    adjudication_evidence: null,
    adjudication_notes: null,
  };

  quarantineItemSchema.parse(item);
  return item;
}

/**
 * Creates a reconciled eligible item helper.
 */
function createEligibleRecord<T = unknown>(params: {
  venue_ref: string;
  venue_id?: string;
  venue_name?: string;
  field: string;
  item_key?: string;
  value: T;
  sources: CandidateEvidence[];
  confidence: number;
}): ReconciledEligibleItem<T> {
  const now = new Date().toISOString();
  const item: ReconciledEligibleItem<T> = {
    id: generateUlid(),
    venue_ref: params.venue_ref,
    venue_id: params.venue_id,
    venue_name: params.venue_name,
    field: params.field,
    item_key: params.item_key,
    value: params.value,
    sources: params.sources,
    confidence: params.confidence,
    status: 'eligible',
    verified_at: now,
    verified_by: 'reconciler',
    reconciled_at: now,
  };

  reconciledEligibleItemSchema.parse(item);
  return item;
}

/**
 * Reconciles candidates between S1 and S2 for a single venue.
 */
export function reconcileVenueCandidates(
  venueRef: string,
  s1Candidate: VenueExtractionCandidate | undefined,
  s2Candidate: VenueExtractionCandidate | undefined,
  sanityConfig: SanityConfig,
  checkSanity: boolean,
): {
  eligible: ReconciledEligibleItem[];
  quarantine: QuarantineItem[];
  comparisonsCount: number;
} {
  const eligible: ReconciledEligibleItem[] = [];
  const quarantine: QuarantineItem[] = [];
  let comparisonsCount = 0;

  const venueId = s1Candidate?.venue_id ?? s2Candidate?.venue_id;
  const venueName = s1Candidate?.venue_name ?? s2Candidate?.venue_name;

  // Case 1: Single-source venue (present in S1 only)
  if (s1Candidate && !s2Candidate) {
    for (const field of s1Candidate.fields) {
      comparisonsCount++;
      quarantine.push(
        createQuarantineRecord({
          venue_ref: venueRef,
          venue_id: venueId,
          venue_name: venueName,
          field: field.field,
          reason: 'single_source',
          message: `Fact only observed in S1 (primary official venue capture) with no S2 verification`,
          s1_value: field.value,
          s1_evidence: field.evidence,
          s2_value: null,
          s2_evidence: null,
        }),
      );
    }
    return { eligible, quarantine, comparisonsCount };
  }

  // Case 2: Single-source venue (present in S2 only)
  if (!s1Candidate && s2Candidate) {
    for (const field of s2Candidate.fields) {
      comparisonsCount++;
      quarantine.push(
        createQuarantineRecord({
          venue_ref: venueRef,
          venue_id: venueId,
          venue_name: venueName,
          field: field.field,
          reason: 'single_source',
          message: `Fact only observed in S2 (secondary listing directory) with no S1 official menu capture`,
          s1_value: null,
          s1_evidence: null,
          s2_value: field.value,
          s2_evidence: field.evidence,
        }),
      );
    }
    return { eligible, quarantine, comparisonsCount };
  }

  // Case 3: Venue present in both S1 and S2 -> deterministic comparison
  const s1Fields = s1Candidate?.fields ?? [];
  const s2Fields = s2Candidate?.fields ?? [];

  // -------------------------------------------------------------------------
  // 3.1 Reconcile Menu Items
  // -------------------------------------------------------------------------
  const s1MenuItems = s1Fields.filter(
    (f): f is CandidateField<CandidateMenuItemValue> => f.field === 'menu_item',
  );
  const s2MenuItems = s2Fields.filter(
    (f): f is CandidateField<CandidateMenuItemValue> => f.field === 'menu_item',
  );

  const matchedS2ItemIndices = new Set<number>();

  for (const s1Field of s1MenuItems) {
    comparisonsCount++;
    const s1Item = s1Field.value;
    const exactKey = getMenuItemKey(s1Item, true);
    const baseKey = getMenuItemKey(s1Item, false);

    // Look for exact match in S2 first (name + category + serving)
    let s2Index = s2MenuItems.findIndex(
      (f, idx) => !matchedS2ItemIndices.has(idx) && getMenuItemKey(f.value, true) === exactKey,
    );

    // If no exact match, look for name + category match to detect serving/volume conflicts
    let isServingMismatch = false;
    if (s2Index === -1) {
      s2Index = s2MenuItems.findIndex(
        (f, idx) => !matchedS2ItemIndices.has(idx) && getMenuItemKey(f.value, false) === baseKey,
      );
      if (s2Index !== -1) {
        isServingMismatch = true;
      }
    }

    if (s2Index === -1) {
      // Single source item in S1
      quarantine.push(
        createQuarantineRecord({
          venue_ref: venueRef,
          venue_id: venueId,
          venue_name: venueName,
          field: 'menu_item',
          item_key: exactKey,
          reason: 'single_source',
          message: `Menu item '${s1Item.name}' (${s1Item.category}) found in S1 only with no S2 match`,
          s1_value: s1Item,
          s1_evidence: s1Field.evidence,
          s2_value: null,
          s2_evidence: null,
        }),
      );
      continue;
    }

    matchedS2ItemIndices.add(s2Index);
    const s2Field = s2MenuItems[s2Index];
    const s2Item = s2Field.value;

    // Check serving mismatch
    if (isServingMismatch) {
      quarantine.push(
        createQuarantineRecord({
          venue_ref: venueRef,
          venue_id: venueId,
          venue_name: venueName,
          field: 'menu_item',
          item_key: exactKey,
          reason: 'serving_conflict',
          message: `Serving conflict for '${s1Item.name}': S1 serving='${s1Item.serving}' vs S2 serving='${s2Item.serving}'`,
          s1_value: s1Item,
          s1_evidence: s1Field.evidence,
          s2_value: s2Item,
          s2_evidence: s2Field.evidence,
        }),
      );
      continue;
    }

    // Check volume mismatch
    if (
      s1Item.volume_ml !== null &&
      s1Item.volume_ml !== undefined &&
      s2Item.volume_ml !== null &&
      s2Item.volume_ml !== undefined &&
      s1Item.volume_ml !== s2Item.volume_ml
    ) {
      quarantine.push(
        createQuarantineRecord({
          venue_ref: venueRef,
          venue_id: venueId,
          venue_name: venueName,
          field: 'menu_item',
          item_key: exactKey,
          reason: 'serving_conflict',
          message: `Volume conflict for '${s1Item.name}': S1=${s1Item.volume_ml}ml vs S2=${s2Item.volume_ml}ml`,
          s1_value: s1Item,
          s1_evidence: s1Field.evidence,
          s2_value: s2Item,
          s2_evidence: s2Field.evidence,
        }),
      );
      continue;
    }

    // Check price agreement
    if (s1Item.price_inr === null && s2Item.price_inr === null) {
      // Both unpriced
      quarantine.push(
        createQuarantineRecord({
          venue_ref: venueRef,
          venue_id: venueId,
          venue_name: venueName,
          field: 'menu_item',
          item_key: exactKey,
          reason: 'unpriced_item',
          message: `Menu item '${s1Item.name}' is unpriced in both S1 and S2 (explicit null per G1)`,
          s1_value: s1Item,
          s1_evidence: s1Field.evidence,
          s2_value: s2Item,
          s2_evidence: s2Field.evidence,
        }),
      );
      continue;
    }

    if (s1Item.price_inr === null || s2Item.price_inr === null) {
      // Missing price in one source
      quarantine.push(
        createQuarantineRecord({
          venue_ref: venueRef,
          venue_id: venueId,
          venue_name: venueName,
          field: 'menu_item',
          item_key: exactKey,
          reason: 'price_conflict',
          message: `Price missing in one source for '${s1Item.name}': S1=${s1Item.price_inr ?? 'null'} vs S2=${s2Item.price_inr ?? 'null'}`,
          s1_value: s1Item,
          s1_evidence: s1Field.evidence,
          s2_value: s2Item,
          s2_evidence: s2Field.evidence,
        }),
      );
      continue;
    }

    if (s1Item.price_inr !== s2Item.price_inr) {
      // Conflicting price
      quarantine.push(
        createQuarantineRecord({
          venue_ref: venueRef,
          venue_id: venueId,
          venue_name: venueName,
          field: 'menu_item',
          item_key: exactKey,
          reason: 'price_conflict',
          message: `Price conflict for '${s1Item.name}': S1=₹${s1Item.price_inr} vs S2=₹${s2Item.price_inr}`,
          s1_value: s1Item,
          s1_evidence: s1Field.evidence,
          s2_value: s2Item,
          s2_evidence: s2Field.evidence,
        }),
      );
      continue;
    }

    // Check tax inclusion conflict
    if (
      s1Item.includes_tax !== undefined &&
      s1Item.includes_tax !== null &&
      s2Item.includes_tax !== undefined &&
      s2Item.includes_tax !== null &&
      s1Item.includes_tax !== s2Item.includes_tax
    ) {
      quarantine.push(
        createQuarantineRecord({
          venue_ref: venueRef,
          venue_id: venueId,
          venue_name: venueName,
          field: 'menu_item',
          item_key: exactKey,
          reason: 'tax_conflict',
          message: `Tax inclusion conflict for '${s1Item.name}': S1 includes_tax=${s1Item.includes_tax} vs S2 includes_tax=${s2Item.includes_tax}`,
          s1_value: s1Item,
          s1_evidence: s1Field.evidence,
          s2_value: s2Item,
          s2_evidence: s2Field.evidence,
        }),
      );
      continue;
    }

    // Sanity boundary check (Roadmap §7.4)
    if (checkSanity) {
      const sanityCheck = validateMenuItemSanity(s1Item, sanityConfig);
      if (!sanityCheck.valid) {
        quarantine.push(
          createQuarantineRecord({
            venue_ref: venueRef,
            venue_id: venueId,
            venue_name: venueName,
            field: 'menu_item',
            item_key: exactKey,
            reason: 'sanity_anomaly',
            message: `Sanity anomaly for '${s1Item.name}': ${sanityCheck.reason}`,
            s1_value: s1Item,
            s1_evidence: s1Field.evidence,
            s2_value: s2Item,
            s2_evidence: s2Field.evidence,
          }),
        );
        continue;
      }
    }

    // Agreement on price, serving, and volume! Approved as eligible.
    const mergedValue: CandidateMenuItemValue = {
      category: s1Item.category,
      name: s1Item.name,
      brand: s1Item.brand ?? s2Item.brand ?? null,
      serving: s1Item.serving ?? s2Item.serving ?? null,
      volume_ml: s1Item.volume_ml ?? s2Item.volume_ml ?? null,
      price_inr: s1Item.price_inr,
      includes_tax: s1Item.includes_tax ?? s2Item.includes_tax ?? null,
      is_signature: s1Item.is_signature || s2Item.is_signature || false,
    };

    eligible.push(
      createEligibleRecord({
        venue_ref: venueRef,
        venue_id: venueId,
        venue_name: venueName,
        field: 'menu_item',
        item_key: exactKey,
        value: mergedValue,
        sources: [s1Field.evidence, s2Field.evidence],
        confidence: Math.min(s1Field.confidence, s2Field.confidence),
      }),
    );
  }

  // Any remaining unmatched S2 menu items are single-source
  s2MenuItems.forEach((s2Field, idx) => {
    if (!matchedS2ItemIndices.has(idx)) {
      comparisonsCount++;
      const s2Item = s2Field.value;
      const key = getMenuItemKey(s2Item, true);
      quarantine.push(
        createQuarantineRecord({
          venue_ref: venueRef,
          venue_id: venueId,
          venue_name: venueName,
          field: 'menu_item',
          item_key: key,
          reason: 'single_source',
          message: `Menu item '${s2Item.name}' (${s2Item.category}) found in S2 only with no S1 match`,
          s1_value: null,
          s1_evidence: null,
          s2_value: s2Item,
          s2_evidence: s2Field.evidence,
        }),
      );
    }
  });

  // -------------------------------------------------------------------------
  // 3.2 Reconcile Operating Hours
  // -------------------------------------------------------------------------
  const s1HoursField = s1Fields.find(
    (f): f is CandidateField<CandidateHoursBlock[]> => f.field === 'hours',
  );
  const s2HoursField = s2Fields.find(
    (f): f is CandidateField<CandidateHoursBlock[]> => f.field === 'hours',
  );

  if (s1HoursField && !s2HoursField) {
    comparisonsCount++;
    quarantine.push(
      createQuarantineRecord({
        venue_ref: venueRef,
        venue_id: venueId,
        venue_name: venueName,
        field: 'hours',
        reason: 'single_source',
        message: 'Operating hours found in S1 only with no S2 confirmation',
        s1_value: s1HoursField.value,
        s1_evidence: s1HoursField.evidence,
        s2_value: null,
        s2_evidence: null,
      }),
    );
  } else if (!s1HoursField && s2HoursField) {
    comparisonsCount++;
    quarantine.push(
      createQuarantineRecord({
        venue_ref: venueRef,
        venue_id: venueId,
        venue_name: venueName,
        field: 'hours',
        reason: 'single_source',
        message: 'Operating hours found in S2 only with no S1 confirmation',
        s1_value: null,
        s1_evidence: null,
        s2_value: s2HoursField.value,
        s2_evidence: s2HoursField.evidence,
      }),
    );
  } else if (s1HoursField && s2HoursField) {
    // Both sources provide hours blocks. Reconcile per day-of-week (DOW 0..6).
    const s1BlocksByDow = new Map<number, CandidateHoursBlock>();
    for (const b of s1HoursField.value) {
      s1BlocksByDow.set(b.dow, b);
    }

    const s2BlocksByDow = new Map<number, CandidateHoursBlock>();
    for (const b of s2HoursField.value) {
      s2BlocksByDow.set(b.dow, b);
    }

    const allDows = new Set([...s1BlocksByDow.keys(), ...s2BlocksByDow.keys()]);
    for (const dow of allDows) {
      comparisonsCount++;
      const s1Block = s1BlocksByDow.get(dow);
      const s2Block = s2BlocksByDow.get(dow);

      if (s1Block && !s2Block) {
        quarantine.push(
          createQuarantineRecord({
            venue_ref: venueRef,
            venue_id: venueId,
            venue_name: venueName,
            field: 'hours',
            item_key: `dow:${dow}`,
            reason: 'single_source',
            message: `Operating hours for DOW ${dow} present in S1 only`,
            s1_value: s1Block,
            s1_evidence: s1HoursField.evidence,
            s2_value: null,
            s2_evidence: null,
          }),
        );
      } else if (!s1Block && s2Block) {
        quarantine.push(
          createQuarantineRecord({
            venue_ref: venueRef,
            venue_id: venueId,
            venue_name: venueName,
            field: 'hours',
            item_key: `dow:${dow}`,
            reason: 'single_source',
            message: `Operating hours for DOW ${dow} present in S2 only`,
            s1_value: null,
            s1_evidence: null,
            s2_value: s2Block,
            s2_evidence: s2HoursField.evidence,
          }),
        );
      } else if (s1Block && s2Block) {
        if (
          s1Block.open_min === s2Block.open_min &&
          s1Block.close_min === s2Block.close_min
        ) {
          // Check hours sanity
          if (checkSanity) {
            const sanityCheck = validateHoursSanity(s1Block);
            if (!sanityCheck.valid) {
              quarantine.push(
                createQuarantineRecord({
                  venue_ref: venueRef,
                  venue_id: venueId,
                  venue_name: venueName,
                  field: 'hours',
                  item_key: `dow:${dow}`,
                  reason: 'sanity_anomaly',
                  message: `Operating hours sanity anomaly for DOW ${dow}: ${sanityCheck.reason}`,
                  s1_value: s1Block,
                  s1_evidence: s1HoursField.evidence,
                  s2_value: s2Block,
                  s2_evidence: s2HoursField.evidence,
                }),
              );
              continue;
            }
          }

          eligible.push(
            createEligibleRecord({
              venue_ref: venueRef,
              venue_id: venueId,
              venue_name: venueName,
              field: 'hours',
              item_key: `dow:${dow}`,
              value: s1Block,
              sources: [s1HoursField.evidence, s2HoursField.evidence],
              confidence: Math.min(s1HoursField.confidence, s2HoursField.confidence),
            }),
          );
        } else {
          quarantine.push(
            createQuarantineRecord({
              venue_ref: venueRef,
              venue_id: venueId,
              venue_name: venueName,
              field: 'hours',
              item_key: `dow:${dow}`,
              reason: 'hours_conflict',
              message: `Hours conflict for DOW ${dow}: S1=${s1Block.open_min}-${s1Block.close_min} vs S2=${s2Block.open_min}-${s2Block.close_min}`,
              s1_value: s1Block,
              s1_evidence: s1HoursField.evidence,
              s2_value: s2Block,
              s2_evidence: s2HoursField.evidence,
            }),
          );
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // 3.3 Reconcile Happy Hours
  // -------------------------------------------------------------------------
  const s1HappyFields = s1Fields.filter(
    (f): f is CandidateField<CandidateHappyHourValue> => f.field === 'happy_hours',
  );
  const s2HappyFields = s2Fields.filter(
    (f): f is CandidateField<CandidateHappyHourValue> => f.field === 'happy_hours',
  );

  if (s1HappyFields.length > 0 && s2HappyFields.length === 0) {
    for (const hf of s1HappyFields) {
      comparisonsCount++;
      quarantine.push(
        createQuarantineRecord({
          venue_ref: venueRef,
          venue_id: venueId,
          venue_name: venueName,
          field: 'happy_hours',
          reason: 'single_source',
          message: 'Happy hour promotion found in S1 only with no S2 confirmation',
          s1_value: hf.value,
          s1_evidence: hf.evidence,
          s2_value: null,
          s2_evidence: null,
        }),
      );
    }
  } else if (s1HappyFields.length === 0 && s2HappyFields.length > 0) {
    for (const hf of s2HappyFields) {
      comparisonsCount++;
      quarantine.push(
        createQuarantineRecord({
          venue_ref: venueRef,
          venue_id: venueId,
          venue_name: venueName,
          field: 'happy_hours',
          reason: 'single_source',
          message: 'Happy hour promotion found in S2 only with no S1 confirmation',
          s1_value: null,
          s1_evidence: null,
          s2_value: hf.value,
          s2_evidence: hf.evidence,
        }),
      );
    }
  } else if (s1HappyFields.length > 0 && s2HappyFields.length > 0) {
    const matchedS2Happy = new Set<number>();
    for (const s1Hf of s1HappyFields) {
      comparisonsCount++;
      const s1Val = s1Hf.value;
      const s2Idx = s2HappyFields.findIndex(
        (hf, idx) =>
          !matchedS2Happy.has(idx) &&
          hf.value.start_min === s1Val.start_min &&
          hf.value.end_min === s1Val.end_min &&
          hf.value.dow_mask === s1Val.dow_mask,
      );

      if (s2Idx === -1) {
        // Find if window exists with differing times or rules
        const partialIdx = s2HappyFields.findIndex(
          (hf, idx) => !matchedS2Happy.has(idx) && hf.value.dow_mask === s1Val.dow_mask,
        );
        if (partialIdx !== -1) {
          matchedS2Happy.add(partialIdx);
          const s2Val = s2HappyFields[partialIdx].value;
          quarantine.push(
            createQuarantineRecord({
              venue_ref: venueRef,
              venue_id: venueId,
              venue_name: venueName,
              field: 'happy_hours',
              reason: 'happy_hour_conflict',
              message: `Happy hour timing conflict: S1=${s1Val.start_min}-${s1Val.end_min} vs S2=${s2Val.start_min}-${s2Val.end_min}`,
              s1_value: s1Val,
              s1_evidence: s1Hf.evidence,
              s2_value: s2Val,
              s2_evidence: s2HappyFields[partialIdx].evidence,
            }),
          );
        } else {
          quarantine.push(
            createQuarantineRecord({
              venue_ref: venueRef,
              venue_id: venueId,
              venue_name: venueName,
              field: 'happy_hours',
              reason: 'single_source',
              message: 'Happy hour window present in S1 only',
              s1_value: s1Val,
              s1_evidence: s1Hf.evidence,
              s2_value: null,
              s2_evidence: null,
            }),
          );
        }
      } else {
        matchedS2Happy.add(s2Idx);
        const s2Val = s2HappyFields[s2Idx].value;
        if (s1Val.rule.type === s2Val.rule.type) {
          eligible.push(
            createEligibleRecord({
              venue_ref: venueRef,
              venue_id: venueId,
              venue_name: venueName,
              field: 'happy_hours',
              item_key: `hh:${s1Val.dow_mask}:${s1Val.start_min}-${s1Val.end_min}`,
              value: s1Val,
              sources: [s1Hf.evidence, s2HappyFields[s2Idx].evidence],
              confidence: Math.min(s1Hf.confidence, s2HappyFields[s2Idx].confidence),
            }),
          );
        } else {
          quarantine.push(
            createQuarantineRecord({
              venue_ref: venueRef,
              venue_id: venueId,
              venue_name: venueName,
              field: 'happy_hours',
              reason: 'happy_hour_conflict',
              message: `Happy hour rule conflict: S1 rule='${s1Val.rule.type}' vs S2 rule='${s2Val.rule.type}'`,
              s1_value: s1Val,
              s1_evidence: s1Hf.evidence,
              s2_value: s2Val,
              s2_evidence: s2HappyFields[s2Idx].evidence,
            }),
          );
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // 3.4 Reconcile Tax Profile Hints
  // -------------------------------------------------------------------------
  const s1TaxField = s1Fields.find(
    (f): f is CandidateField<CandidateTaxHintValue> => f.field === 'tax_profile',
  );
  const s2TaxField = s2Fields.find(
    (f): f is CandidateField<CandidateTaxHintValue> => f.field === 'tax_profile',
  );

  if (s1TaxField && !s2TaxField) {
    comparisonsCount++;
    quarantine.push(
      createQuarantineRecord({
        venue_ref: venueRef,
        venue_id: venueId,
        venue_name: venueName,
        field: 'tax_profile',
        reason: 'single_source',
        message: 'Tax profile hint found in S1 only with no S2 confirmation',
        s1_value: s1TaxField.value,
        s1_evidence: s1TaxField.evidence,
        s2_value: null,
        s2_evidence: null,
      }),
    );
  } else if (!s1TaxField && s2TaxField) {
    comparisonsCount++;
    quarantine.push(
      createQuarantineRecord({
        venue_ref: venueRef,
        venue_id: venueId,
        venue_name: venueName,
        field: 'tax_profile',
        reason: 'single_source',
        message: 'Tax profile hint found in S2 only with no S1 confirmation',
        s1_value: null,
        s1_evidence: null,
        s2_value: s2TaxField.value,
        s2_evidence: s2TaxField.evidence,
      }),
    );
  } else if (s1TaxField && s2TaxField) {
    comparisonsCount++;
    if (s1TaxField.value.profile === s2TaxField.value.profile) {
      eligible.push(
        createEligibleRecord({
          venue_ref: venueRef,
          venue_id: venueId,
          venue_name: venueName,
          field: 'tax_profile',
          value: s1TaxField.value,
          sources: [s1TaxField.evidence, s2TaxField.evidence],
          confidence: Math.min(s1TaxField.confidence, s2TaxField.confidence),
        }),
      );
    } else {
      quarantine.push(
        createQuarantineRecord({
          venue_ref: venueRef,
          venue_id: venueId,
          venue_name: venueName,
          field: 'tax_profile',
          reason: 'tax_conflict',
          message: `Tax profile conflict: S1=${s1TaxField.value.profile} vs S2=${s2TaxField.value.profile}`,
          s1_value: s1TaxField.value,
          s1_evidence: s1TaxField.evidence,
          s2_value: s2TaxField.value,
          s2_evidence: s2TaxField.evidence,
        }),
      );
    }
  }

  // -------------------------------------------------------------------------
  // 3.5 Reconcile Cost for Two
  // -------------------------------------------------------------------------
  const s1CostField = s1Fields.find(
    (f): f is CandidateField<number> => f.field === 'cost_for_two',
  );
  const s2CostField = s2Fields.find(
    (f): f is CandidateField<number> => f.field === 'cost_for_two',
  );

  if (s1CostField && !s2CostField) {
    comparisonsCount++;
    quarantine.push(
      createQuarantineRecord({
        venue_ref: venueRef,
        venue_id: venueId,
        venue_name: venueName,
        field: 'cost_for_two',
        reason: 'single_source',
        message: 'Cost for two found in S1 only with no S2 confirmation',
        s1_value: s1CostField.value,
        s1_evidence: s1CostField.evidence,
        s2_value: null,
        s2_evidence: null,
      }),
    );
  } else if (!s1CostField && s2CostField) {
    comparisonsCount++;
    quarantine.push(
      createQuarantineRecord({
        venue_ref: venueRef,
        venue_id: venueId,
        venue_name: venueName,
        field: 'cost_for_two',
        reason: 'single_source',
        message: 'Cost for two found in S2 only with no S1 confirmation',
        s1_value: null,
        s1_evidence: null,
        s2_value: s2CostField.value,
        s2_evidence: s2CostField.evidence,
      }),
    );
  } else if (s1CostField && s2CostField) {
    comparisonsCount++;
    if (s1CostField.value === s2CostField.value) {
      if (checkSanity) {
        const sanityCheck = validateCostForTwoSanity(s1CostField.value, sanityConfig);
        if (!sanityCheck.valid) {
          quarantine.push(
            createQuarantineRecord({
              venue_ref: venueRef,
              venue_id: venueId,
              venue_name: venueName,
              field: 'cost_for_two',
              reason: 'sanity_anomaly',
              message: `Cost for two sanity anomaly: ${sanityCheck.reason}`,
              s1_value: s1CostField.value,
              s1_evidence: s1CostField.evidence,
              s2_value: s2CostField.value,
              s2_evidence: s2CostField.evidence,
            }),
          );
        } else {
          eligible.push(
            createEligibleRecord({
              venue_ref: venueRef,
              venue_id: venueId,
              venue_name: venueName,
              field: 'cost_for_two',
              value: s1CostField.value,
              sources: [s1CostField.evidence, s2CostField.evidence],
              confidence: Math.min(s1CostField.confidence, s2CostField.confidence),
            }),
          );
        }
      } else {
        eligible.push(
          createEligibleRecord({
            venue_ref: venueRef,
            venue_id: venueId,
            venue_name: venueName,
            field: 'cost_for_two',
            value: s1CostField.value,
            sources: [s1CostField.evidence, s2CostField.evidence],
            confidence: Math.min(s1CostField.confidence, s2CostField.confidence),
          }),
        );
      }
    } else {
      quarantine.push(
        createQuarantineRecord({
          venue_ref: venueRef,
          venue_id: venueId,
          venue_name: venueName,
          field: 'cost_for_two',
          reason: 'cost_for_two_conflict',
          message: `Cost for two conflict: S1=₹${s1CostField.value} vs S2=₹${s2CostField.value}`,
          s1_value: s1CostField.value,
          s1_evidence: s1CostField.evidence,
          s2_value: s2CostField.value,
          s2_evidence: s2CostField.evidence,
        }),
      );
    }
  }

  return { eligible, quarantine, comparisonsCount };
}

/**
 * Main Stage S3 Candidate Reconciliation Runner.
 */
export async function runReconcileStage(
  options: ReconcileOptions = {},
): Promise<ReconcileResult> {
  const startedAt = new Date().toISOString();
  const runId = generateUlid();

  const workOutputDir =
    options.workOutputDir ?? path.resolve(process.cwd(), 'dataset/work');
  const s1FilePath =
    options.s1FilePath ?? path.join(workOutputDir, 's1_candidates.json');
  const s2FilePath =
    options.s2FilePath ?? path.join(workOutputDir, 's2_candidates.json');
  const sanityConfigPath = options.sanityConfigPath;
  const checkSanity = options.checkSanity ?? true;

  const sanityConfig = loadSanityConfig(sanityConfigPath);

  // Ensure work output directory exists
  fs.mkdirSync(workOutputDir, { recursive: true });

  // 1. Load S1 candidates
  let s1Candidates: VenueExtractionCandidate[] = [];
  if (options.s1Candidates) {
    s1Candidates = options.s1Candidates;
  } else if (fs.existsSync(s1FilePath)) {
    s1Candidates = JSON.parse(
      fs.readFileSync(s1FilePath, 'utf8'),
    ) as VenueExtractionCandidate[];
  } else {
    throw new Error(
      `S1 candidates file not found at ${s1FilePath}. Run Stage S1 (npm run pipeline:extract) first or provide s1Candidates.`,
    );
  }

  // 2. Load S2 candidates
  let s2Candidates: VenueExtractionCandidate[] = [];
  if (options.s2Candidates) {
    s2Candidates = options.s2Candidates;
  } else if (fs.existsSync(s2FilePath)) {
    s2Candidates = JSON.parse(
      fs.readFileSync(s2FilePath, 'utf8'),
    ) as VenueExtractionCandidate[];
  } else {
    throw new Error(
      `S2 candidates file not found at ${s2FilePath}. Run Stage S2 (npm run pipeline:verify) first or provide s2Candidates.`,
    );
  }

  // Index candidates by venue_ref
  const venueRefMap = new Map<
    string,
    { s1?: VenueExtractionCandidate; s2?: VenueExtractionCandidate }
  >();

  for (const c of s1Candidates) {
    const entry = venueRefMap.get(c.venue_ref) ?? {};
    entry.s1 = c;
    venueRefMap.set(c.venue_ref, entry);
  }

  for (const c of s2Candidates) {
    const entry = venueRefMap.get(c.venue_ref) ?? {};
    entry.s2 = c;
    venueRefMap.set(c.venue_ref, entry);
  }

  const allEligible: ReconciledEligibleItem[] = [];
  const allQuarantine: QuarantineItem[] = [];
  let totalComparisons = 0;

  const conflictsByReason: Record<QuarantineReason, number> = {
    price_conflict: 0,
    serving_conflict: 0,
    hours_conflict: 0,
    tax_conflict: 0,
    happy_hour_conflict: 0,
    cost_for_two_conflict: 0,
    single_source: 0,
    sanity_anomaly: 0,
    unpriced_item: 0,
  };

  for (const [venueRef, entry] of venueRefMap.entries()) {
    const { eligible, quarantine, comparisonsCount } = reconcileVenueCandidates(
      venueRef,
      entry.s1,
      entry.s2,
      sanityConfig,
      checkSanity,
    );

    allEligible.push(...eligible);
    allQuarantine.push(...quarantine);
    totalComparisons += comparisonsCount;

    for (const q of quarantine) {
      conflictsByReason[q.reason] = (conflictsByReason[q.reason] ?? 0) + 1;
    }
  }

  // 3. Save outputs
  const eligibleFilePath = path.join(workOutputDir, 's3_eligible.json');
  const quarantineFilePath = path.join(workOutputDir, 'quarantine.json');

  fs.writeFileSync(
    eligibleFilePath,
    JSON.stringify(allEligible, null, 2),
    'utf8',
  );

  fs.writeFileSync(
    quarantineFilePath,
    JSON.stringify(allQuarantine, null, 2),
    'utf8',
  );

  const completedAt = new Date().toISOString();
  const stats: ReconcileStats = {
    runId,
    startedAt,
    completedAt,
    venuesProcessed: venueRefMap.size,
    totalCandidatesCompared: totalComparisons,
    eligibleCount: allEligible.length,
    quarantinedCount: allQuarantine.length,
    conflictsByReason,
  };

  return {
    success: true,
    eligible: allEligible,
    quarantine: allQuarantine,
    stats,
    eligibleFilePath,
    quarantineFilePath,
  };
}

// ---------------------------------------------------------------------------
// Standalone CLI Execution Entry Point
// ---------------------------------------------------------------------------
if (process.argv[1] && process.argv[1].endsWith('reconcile.ts')) {
  const args = process.argv.slice(2);
  const s1Arg = args.find((a) => a.startsWith('--s1='));
  const s1FilePath = s1Arg ? s1Arg.replace('--s1=', '') : undefined;
  const s2Arg = args.find((a) => a.startsWith('--s2='));
  const s2FilePath = s2Arg ? s2Arg.replace('--s2=', '') : undefined;
  const outArg = args.find((a) => a.startsWith('--out='));
  const workOutputDir = outArg ? outArg.replace('--out=', '') : undefined;

  runReconcileStage({
    s1FilePath,
    s2FilePath,
    workOutputDir,
  })
    .then((result) => {
      console.log('Stage S3 Deterministic Reconciliation Successful!');
      console.log(`- Run ID: ${result.stats.runId}`);
      console.log(`- Venues Processed: ${result.stats.venuesProcessed}`);
      console.log(`- Total Candidates Compared: ${result.stats.totalCandidatesCompared}`);
      console.log(`- Approved Eligible Facts: ${result.stats.eligibleCount}`);
      console.log(`- Quarantined Items: ${result.stats.quarantinedCount}`);
      console.log('- Conflicts Breakdown:', result.stats.conflictsByReason);
      console.log(`- Eligible Output: ${result.eligibleFilePath}`);
      console.log(`- Quarantine Output: ${result.quarantineFilePath}`);
    })
    .catch((err) => {
      console.error('Stage S3 Reconciliation Failed:', err);
      process.exit(1);
    });
}
