/**
 * pipeline/adjudicate.ts
 *
 * Stage S4/S5: Quarantine Resolver & Adjudicator
 *
 * Facilitates review and resolution of quarantined items from Stage S3 (Reconcile).
 * Supports automated Agent C resolution (Stage S4) and human review by Soham (Stage S5).
 *
 * Adjudication Rules (Roadmap §7.2):
 * - May choose one side (S1 or S2) WITH cited evidence, or leave it quarantined/rejected.
 * - May NEVER invent a third value. Values are strictly derived from S1 or S2 candidates.
 * - Logs reviewer ID (`adjudicated_by`, e.g. 'agent_c' or 'human') and timestamp (`adjudicated_at`).
 * - Promotes approved items into dataset/work/s3_eligible.json.
 * - Updates dataset/work/quarantine.json for ongoing auditability.
 * - Quarantined items are NEVER published without cited adjudication.
 *
 * Adheres strictly to:
 * - Rule G1: Never Fabricate Data (third values strictly forbidden).
 * - Rule G2: Provenance on all data (cited evidence required on all adjudications).
 * - Rule G5: Data Isolation (Work files strictly under dataset/work/).
 * - Rule G8: Currency is integer INR, timestamps ISO 8601 UTC.
 */

import fs from 'node:fs';
import path from 'node:path';
import type {
  QuarantineItem,
  ReconciledEligibleItem,
  AdjudicationAction,
  AdjudicateOptions,
  AdjudicateResult,
  AdjudicateStats,
  CandidateEvidence,
} from './types';
import {
  adjudicationActionSchema,
  reconciledEligibleItemSchema,
  quarantineItemSchema,
} from './types';
import { generateUlid } from './utils/ulid';

/**
 * Resolves file paths for work directory files.
 */
export function resolveWorkPaths(options: AdjudicateOptions = {}): {
  workOutputDir: string;
  quarantineFilePath: string;
  eligibleFilePath: string;
} {
  const workOutputDir =
    options.workOutputDir ?? path.resolve(process.cwd(), 'dataset/work');
  const quarantineFilePath =
    options.quarantineFilePath ?? path.join(workOutputDir, 'quarantine.json');
  const eligibleFilePath =
    options.eligibleFilePath ?? path.join(workOutputDir, 's3_eligible.json');

  return { workOutputDir, quarantineFilePath, eligibleFilePath };
}

/**
 * Loads the current quarantine items from disk.
 */
export function loadQuarantineItems(quarantineFilePath: string): QuarantineItem[] {
  if (!fs.existsSync(quarantineFilePath)) {
    return [];
  }

  try {
    const raw = fs.readFileSync(quarantineFilePath, 'utf8');
    return JSON.parse(raw) as QuarantineItem[];
  } catch (err) {
    throw new Error(`Failed to parse quarantine file at ${quarantineFilePath}: ${String(err)}`);
  }
}

/**
 * Loads the current eligible items from disk.
 */
export function loadEligibleItems(eligibleFilePath: string): ReconciledEligibleItem[] {
  if (!fs.existsSync(eligibleFilePath)) {
    return [];
  }

  try {
    const raw = fs.readFileSync(eligibleFilePath, 'utf8');
    return JSON.parse(raw) as ReconciledEligibleItem[];
  } catch (err) {
    throw new Error(`Failed to parse eligible file at ${eligibleFilePath}: ${String(err)}`);
  }
}

/**
 * Returns pending items from the quarantine queue (status === 'quarantined').
 */
export function getPendingQuarantineItems(options: AdjudicateOptions = {}): QuarantineItem[] {
  const { quarantineFilePath } = resolveWorkPaths(options);
  const items = loadQuarantineItems(quarantineFilePath);
  return items.filter((item) => item.status === 'quarantined');
}

/**
 * Adjudicates a single quarantined item following Roadmap §7.2.
 *
 * CRITICAL INVARIANT:
 * - May choose one side (S1 or S2) WITH cited evidence, or reject.
 * - May NEVER invent a third value.
 */
export function adjudicateSingleItem(
  quarantineItem: QuarantineItem,
  action: AdjudicationAction,
): {
  updatedQuarantine: QuarantineItem;
  promotedEligible?: ReconciledEligibleItem;
} {
  // 1. Strict schema validation of the action
  adjudicationActionSchema.parse(action);

  if (quarantineItem.id !== action.quarantine_id) {
    throw new Error(
      `Quarantine ID mismatch: expected ${quarantineItem.id}, got ${action.quarantine_id}`,
    );
  }

  // 2. Validate cited evidence is non-empty
  if (!action.evidence.ref || !action.evidence.snippet) {
    throw new Error(
      `Cited evidence must contain non-empty ref and snippet to adjudicate quarantine item ${action.quarantine_id}`,
    );
  }

  // 3. Choice verification and value selection
  const now = new Date().toISOString();

  if (action.choice === 'reject') {
    const updatedQuarantine: QuarantineItem = {
      ...quarantineItem,
      status: 'rejected',
      adjudicated_by: action.adjudicated_by,
      adjudicated_at: now,
      adjudication_choice: null,
      adjudication_evidence: action.evidence,
      adjudication_notes: action.notes ?? null,
    };
    quarantineItemSchema.parse(updatedQuarantine);
    return { updatedQuarantine };
  }

  if (action.choice === 's1') {
    if (quarantineItem.s1_value === null || quarantineItem.s1_value === undefined) {
      throw new Error(
        `Cannot choose S1 for quarantine item ${action.quarantine_id}: S1 value is null (single-source S2)`,
      );
    }
  } else if (action.choice === 's2') {
    if (quarantineItem.s2_value === null || quarantineItem.s2_value === undefined) {
      throw new Error(
        `Cannot choose S2 for quarantine item ${action.quarantine_id}: S2 value is null (single-source S1)`,
      );
    }
  } else {
    // TypeScript safety check
    throw new Error(
      `Invalid choice '${String(action.choice)}'. Must be 's1', 's2', or 'reject'. Third values are strictly prohibited.`,
    );
  }

  // Value is strictly taken from the chosen source — NEVER a third value
  const chosenValue =
    action.choice === 's1' ? quarantineItem.s1_value : quarantineItem.s2_value;
  const chosenCandidateEvidence =
    action.choice === 's1'
      ? quarantineItem.s1_evidence
      : quarantineItem.s2_evidence;

  const sources: CandidateEvidence[] = [];
  if (chosenCandidateEvidence) {
    sources.push(chosenCandidateEvidence);
  }
  sources.push(action.evidence);

  const updatedQuarantine: QuarantineItem = {
    ...quarantineItem,
    status: 'adjudicated',
    adjudicated_by: action.adjudicated_by,
    adjudicated_at: now,
    adjudication_choice: action.choice,
    adjudication_evidence: action.evidence,
    adjudication_notes: action.notes ?? null,
  };
  quarantineItemSchema.parse(updatedQuarantine);

  // Promote to eligible queue
  const promotedEligible: ReconciledEligibleItem = {
    id: generateUlid(),
    venue_ref: quarantineItem.venue_ref,
    venue_id: quarantineItem.venue_id,
    venue_name: quarantineItem.venue_name,
    field: quarantineItem.field,
    item_key: quarantineItem.item_key,
    value: chosenValue,
    sources,
    confidence: 1.0, // Adjudicated with verified cited evidence
    status: 'eligible',
    verified_at: now,
    verified_by: action.adjudicated_by,
    reconciled_at: now,
  };
  reconciledEligibleItemSchema.parse(promotedEligible);

  return { updatedQuarantine, promotedEligible };
}

/**
 * Adjudicates a batch of quarantine actions, saving results to disk.
 */
export function adjudicateBatch(
  actions: AdjudicationAction[],
  options: AdjudicateOptions = {},
): AdjudicateResult {
  const startedAt = new Date().toISOString();
  const runId = generateUlid();

  const { workOutputDir, quarantineFilePath, eligibleFilePath } =
    resolveWorkPaths(options);

  fs.mkdirSync(workOutputDir, { recursive: true });

  const quarantineItems = loadQuarantineItems(quarantineFilePath);
  const eligibleItems = loadEligibleItems(eligibleFilePath);

  const quarantineById = new Map<string, QuarantineItem>();
  for (const item of quarantineItems) {
    quarantineById.set(item.id, item);
  }

  let adjudicatedCount = 0;
  let rejectedCount = 0;

  for (const action of actions) {
    const item = quarantineById.get(action.quarantine_id);
    if (!item) {
      throw new Error(
        `Quarantined item with ID ${action.quarantine_id} not found in ${quarantineFilePath}`,
      );
    }

    const { updatedQuarantine, promotedEligible } = adjudicateSingleItem(
      item,
      action,
    );

    quarantineById.set(action.quarantine_id, updatedQuarantine);

    if (promotedEligible) {
      eligibleItems.push(promotedEligible);
      adjudicatedCount++;
    } else if (action.choice === 'reject') {
      rejectedCount++;
    }
  }

  const updatedQuarantineList = Array.from(quarantineById.values());

  // Save updated files
  fs.writeFileSync(
    quarantineFilePath,
    JSON.stringify(updatedQuarantineList, null, 2),
    'utf8',
  );

  fs.writeFileSync(
    eligibleFilePath,
    JSON.stringify(eligibleItems, null, 2),
    'utf8',
  );

  const completedAt = new Date().toISOString();
  const remainingQuarantinedCount = updatedQuarantineList.filter(
    (q) => q.status === 'quarantined',
  ).length;

  const stats: AdjudicateStats = {
    runId,
    startedAt,
    completedAt,
    totalQuarantined: updatedQuarantineList.length,
    actionsApplied: actions.length,
    adjudicatedCount,
    rejectedCount,
    remainingQuarantinedCount,
  };

  return {
    success: true,
    eligible: eligibleItems,
    quarantine: updatedQuarantineList,
    stats,
    eligibleFilePath,
    quarantineFilePath,
  };
}

/**
 * Main Stage S4/S5 Adjudication Runner.
 */
export async function runAdjudicateStage(
  options: AdjudicateOptions = {},
): Promise<AdjudicateResult> {
  let actions: AdjudicationAction[] = options.actions ?? [];

  if (actions.length === 0 && options.actionsFilePath) {
    if (fs.existsSync(options.actionsFilePath)) {
      const rawActions = fs.readFileSync(options.actionsFilePath, 'utf8');
      actions = JSON.parse(rawActions) as AdjudicationAction[];
    } else {
      throw new Error(
        `Actions file not found at ${options.actionsFilePath}`,
      );
    }
  }

  return adjudicateBatch(actions, options);
}

// ---------------------------------------------------------------------------
// Standalone CLI Execution Entry Point
// ---------------------------------------------------------------------------
if (process.argv[1] && process.argv[1].endsWith('adjudicate.ts')) {
  const args = process.argv.slice(2);
  const actionsArg = args.find((a) => a.startsWith('--actions='));
  let actionsFilePath = actionsArg
    ? actionsArg.replace('--actions=', '')
    : undefined;
  const outArg = args.find((a) => a.startsWith('--out='));
  const workOutputDir = outArg ? outArg.replace('--out=', '') : undefined;

  const { quarantineFilePath } = resolveWorkPaths({ workOutputDir });

  // If no explicit actions file passed, check if default adjudications.json exists in work dir
  if (!actionsFilePath) {
    const defaultActionsPath = path.resolve(
      workOutputDir ?? path.resolve(process.cwd(), 'dataset/work'),
      'adjudications.json',
    );
    if (fs.existsSync(defaultActionsPath)) {
      actionsFilePath = defaultActionsPath;
    }
  }

  if (!actionsFilePath) {
    // If no actions file provided, inspect and report pending quarantine queue
    const pending = getPendingQuarantineItems({ workOutputDir });
    console.log(`=== Peg Pipeline Stage S4/S5: Quarantine Review Queue ===`);
    console.log(`Quarantine file: ${quarantineFilePath}`);
    console.log(`Pending quarantined items: ${pending.length}`);

    if (pending.length > 0) {
      console.log('\nTop pending items requiring adjudication:');
      const sample = pending.slice(0, 5);
      for (const item of sample) {
        console.log(`- [${item.id}] ${item.venue_name ?? item.venue_ref} | Field: ${item.field} | Reason: ${item.reason}`);
        console.log(`  Message: ${item.message}`);
        console.log(`  S1: ${JSON.stringify(item.s1_value)}`);
        console.log(`  S2: ${JSON.stringify(item.s2_value)}`);
      }
      if (pending.length > 5) {
        console.log(`  ... and ${pending.length - 5} more items.`);
      }
      console.log('\nTo adjudicate items, provide an actions file:');
      console.log('  npm run pipeline:adjudicate -- --actions=path/to/actions.json');
    }
  } else {
    runAdjudicateStage({
      actionsFilePath,
      workOutputDir,
    })
      .then((result) => {
        console.log('Stage S4/S5 Adjudication Successful!');
        console.log(`- Run ID: ${result.stats.runId}`);
        console.log(`- Actions Applied: ${result.stats.actionsApplied}`);
        console.log(`- Items Promoted to Eligible: ${result.stats.adjudicatedCount}`);
        console.log(`- Items Rejected: ${result.stats.rejectedCount}`);
        console.log(`- Remaining Quarantined: ${result.stats.remainingQuarantinedCount}`);
        console.log(`- Eligible File: ${result.eligibleFilePath}`);
        console.log(`- Quarantine File: ${result.quarantineFilePath}`);
      })
      .catch((err) => {
        console.error('Stage S4/S5 Adjudication Failed:', err);
        process.exit(1);
      });
  }
}
