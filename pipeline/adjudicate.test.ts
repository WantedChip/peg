/**
 * pipeline/adjudicate.test.ts
 *
 * Comprehensive unit and integration test suite for Stage S4/S5 Quarantine Adjudicator.
 * Runs 100% offline using isolated temporary directories.
 *
 * Verifies:
 * - Roadmap §7.2 Adjudication rules:
 *   - Adjudicator can choose S1 with cited evidence.
 *   - Adjudicator can choose S2 with cited evidence.
 *   - Adjudicator CANNOT invent a third value.
 *   - Adjudicator logs reviewer ID (`adjudicated_by`) and timestamp (`adjudicated_at`).
 *   - Promotes approved items into dataset/work/s3_eligible.json.
 *   - Updates dataset/work/quarantine.json for human review by Soham.
 *   - Quarantined items are never published without cited adjudication.
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

import {
  adjudicateSingleItem,
  adjudicateBatch,
  getPendingQuarantineItems,
  runAdjudicateStage,
} from './adjudicate';
import type {
  QuarantineItem,
  AdjudicationAction,
  CandidateMenuItemValue,
  CandidateEvidence,
} from './types';

describe('Stage S4/S5 Pipeline — Quarantine Adjudicator', () => {
  let tempDir: string;
  let workOutputDir: string;
  let quarantineFilePath: string;
  let eligibleFilePath: string;

  const validEvidence: CandidateEvidence = {
    kind: 'url',
    ref: 'https://official.instagram.com/p/verified-menu-photo',
    snippet: 'Verified from official menu card photo uploaded Nov 2026: Kingfisher Pint ₹350',
    captured_at: '2026-11-23T11:00:00Z',
    source_type: 'human_verified',
  };

  const sampleQuarantineItem: QuarantineItem<CandidateMenuItemValue> = {
    id: '01ARZ3NDEKTSV4RRFFQ69G5F20',
    venue_ref: 'osm:node/501',
    venue_id: '01ARZ3NDEKTSV4RRFFQ69G5F10',
    venue_name: 'Bombay Canteen',
    field: 'menu_item',
    item_key: 'beer:kingfisher premium:pint',
    reason: 'price_conflict',
    message: 'Price conflict for Kingfisher: S1=₹350 vs S2=₹400',
    s1_value: {
      category: 'beer',
      name: 'Kingfisher Premium',
      serving: 'pint',
      volume_ml: 473,
      price_inr: 350,
    },
    s1_evidence: {
      kind: 'url',
      ref: 'https://official.venue/menu',
      snippet: 'Kingfisher Pint 350',
      captured_at: '2026-11-23T10:00:00Z',
      source_type: 'venue_official',
    },
    s2_value: {
      category: 'beer',
      name: 'Kingfisher Premium',
      serving: 'pint',
      volume_ml: 473,
      price_inr: 400,
    },
    s2_evidence: {
      kind: 'url',
      ref: 'https://directory.com/menu',
      snippet: 'Kingfisher Pint: Rs. 400',
      captured_at: '2026-11-23T10:05:00Z',
      source_type: 'listing_directory',
    },
    status: 'quarantined',
    created_at: '2026-11-23T10:30:00Z',
    adjudicated_by: null,
    adjudicated_at: null,
    adjudication_choice: null,
    adjudication_evidence: null,
    adjudication_notes: null,
  };

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'peg-adjudicate-test-'));
    workOutputDir = path.join(tempDir, 'dataset', 'work');
    quarantineFilePath = path.join(workOutputDir, 'quarantine.json');
    eligibleFilePath = path.join(workOutputDir, 's3_eligible.json');
  });

  afterEach(() => {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
    } catch {
      // Ignore cleanup error
    }
  });

  // -------------------------------------------------------------------------
  // 1. Core Adjudication Rules (Roadmap §7.2)
  // -------------------------------------------------------------------------
  describe('Adjudication Selection Rules', () => {
    it('adjudicates in favor of S1 with cited evidence and logs reviewer ID and timestamp', () => {
      const action: AdjudicationAction = {
        quarantine_id: sampleQuarantineItem.id,
        choice: 's1',
        evidence: validEvidence,
        adjudicated_by: 'agent_c',
        notes: 'Confirmed from venue official story update',
      };

      const { updatedQuarantine, promotedEligible } = adjudicateSingleItem(
        sampleQuarantineItem,
        action,
      );

      // Verify quarantine record updated
      expect(updatedQuarantine.status).toBe('adjudicated');
      expect(updatedQuarantine.adjudicated_by).toBe('agent_c');
      expect(updatedQuarantine.adjudicated_at).toBeTruthy();
      expect(updatedQuarantine.adjudication_choice).toBe('s1');
      expect(updatedQuarantine.adjudication_evidence).toEqual(validEvidence);
      expect(updatedQuarantine.adjudication_notes).toBe('Confirmed from venue official story update');

      // Verify promoted item promoted with S1 value
      expect(promotedEligible).toBeDefined();
      expect(promotedEligible?.status).toBe('eligible');
      expect(promotedEligible?.verified_by).toBe('agent_c');
      expect(promotedEligible?.confidence).toBe(1.0);
      expect((promotedEligible?.value as CandidateMenuItemValue).price_inr).toBe(350);
      expect(promotedEligible?.sources).toHaveLength(2); // S1 evidence + cited adjudication evidence
    });

    it('adjudicates in favor of S2 with cited evidence and logs human reviewer ID', () => {
      const action: AdjudicationAction = {
        quarantine_id: sampleQuarantineItem.id,
        choice: 's2',
        evidence: {
          kind: 'photo',
          ref: 'file:///bills/canteen_nov2026.jpg',
          snippet: 'Physical bill copy shows ₹400 for Kingfisher pint',
          captured_at: '2026-11-23T11:30:00Z',
          source_type: 'human_verified',
        },
        adjudicated_by: 'human',
        notes: 'Soham verified physical customer bill photo',
      };

      const { updatedQuarantine, promotedEligible } = adjudicateSingleItem(
        sampleQuarantineItem,
        action,
      );

      expect(updatedQuarantine.status).toBe('adjudicated');
      expect(updatedQuarantine.adjudicated_by).toBe('human');
      expect(updatedQuarantine.adjudication_choice).toBe('s2');

      expect(promotedEligible).toBeDefined();
      expect(promotedEligible?.verified_by).toBe('human');
      expect((promotedEligible?.value as CandidateMenuItemValue).price_inr).toBe(400); // S2 price
    });

    it('allows rejecting an item with cited explanation without promoting to eligible', () => {
      const action: AdjudicationAction = {
        quarantine_id: sampleQuarantineItem.id,
        choice: 'reject',
        evidence: {
          kind: 'text',
          ref: 'venue_call',
          snippet: 'Manager stated this brand is discontinued',
          captured_at: '2026-11-23T11:45:00Z',
        },
        adjudicated_by: 'human',
        notes: 'Discontinued item; do not publish',
      };

      const { updatedQuarantine, promotedEligible } = adjudicateSingleItem(
        sampleQuarantineItem,
        action,
      );

      expect(updatedQuarantine.status).toBe('rejected');
      expect(updatedQuarantine.adjudicated_by).toBe('human');
      expect(updatedQuarantine.adjudication_notes).toBe('Discontinued item; do not publish');
      expect(promotedEligible).toBeUndefined(); // Strictly NOT promoted
    });
  });

  // -------------------------------------------------------------------------
  // 2. Critical Invariant: May NEVER Invent a Third Value
  // -------------------------------------------------------------------------
  describe('Third Value Prohibition (Roadmap §7.2)', () => {
    it('strictly prohibits inventing a third value through choice constraints', () => {
      const invalidAction = {
        quarantine_id: sampleQuarantineItem.id,
        choice: 'third_price', // Invalid choice
        custom_value: 375, // Attempting to invent a split compromise price of ₹375
        evidence: validEvidence,
        adjudicated_by: 'agent_c',
      } as unknown as AdjudicationAction;

      expect(() =>
        adjudicateSingleItem(sampleQuarantineItem, invalidAction),
      ).toThrow();
    });

    it('prevents choosing S1 when S1 is null (single-source S2 item)', () => {
      const singleSourceS2Item: QuarantineItem = {
        ...sampleQuarantineItem,
        s1_value: null,
        s1_evidence: null,
      };

      const action: AdjudicationAction = {
        quarantine_id: singleSourceS2Item.id,
        choice: 's1', // Invalid: S1 is null
        evidence: validEvidence,
        adjudicated_by: 'agent_c',
      };

      expect(() =>
        adjudicateSingleItem(singleSourceS2Item, action),
      ).toThrow(/Cannot choose S1/);
    });

    it('prevents choosing S2 when S2 is null (single-source S1 item)', () => {
      const singleSourceS1Item: QuarantineItem = {
        ...sampleQuarantineItem,
        s2_value: null,
        s2_evidence: null,
      };

      const action: AdjudicationAction = {
        quarantine_id: singleSourceS1Item.id,
        choice: 's2', // Invalid: S2 is null
        evidence: validEvidence,
        adjudicated_by: 'agent_c',
      };

      expect(() =>
        adjudicateSingleItem(singleSourceS1Item, action),
      ).toThrow(/Cannot choose S2/);
    });

    it('rejects adjudication when cited evidence is missing or empty', () => {
      const emptyEvidenceAction: AdjudicationAction = {
        quarantine_id: sampleQuarantineItem.id,
        choice: 's1',
        evidence: {
          kind: 'url',
          ref: '', // Empty ref
          snippet: '', // Empty snippet
          captured_at: '2026-11-23T10:00:00Z',
        },
        adjudicated_by: 'agent_c',
      };

      expect(() =>
        adjudicateSingleItem(sampleQuarantineItem, emptyEvidenceAction),
      ).toThrow();
    });
  });

  // -------------------------------------------------------------------------
  // 3. Batch Adjudication & Publishing Gate Integrity
  // -------------------------------------------------------------------------
  describe('Batch Adjudication & Publish Gate Integrity', () => {
    it('promotes approved items, updates quarantine queue, and leaves unadjudicated items in quarantine', () => {
      const item1: QuarantineItem = {
        ...sampleQuarantineItem,
        id: 'ITEM_1',
        item_key: 'beer:bira white:pint',
      };

      const item2: QuarantineItem = {
        ...sampleQuarantineItem,
        id: 'ITEM_2',
        item_key: 'gin:stranger and sons:peg60',
      };

      fs.mkdirSync(workOutputDir, { recursive: true });
      fs.writeFileSync(quarantineFilePath, JSON.stringify([item1, item2], null, 2));
      fs.writeFileSync(eligibleFilePath, JSON.stringify([], null, 2));

      // Only adjudicate ITEM_1; leave ITEM_2 unadjudicated
      const action: AdjudicationAction = {
        quarantine_id: 'ITEM_1',
        choice: 's1',
        evidence: validEvidence,
        adjudicated_by: 'agent_c',
      };

      const result = adjudicateBatch([action], {
        workOutputDir,
        quarantineFilePath,
        eligibleFilePath,
      });

      expect(result.success).toBe(true);
      expect(result.stats.adjudicatedCount).toBe(1);
      expect(result.stats.remainingQuarantinedCount).toBe(1); // ITEM_2 still quarantined

      // Verify eligible.json has ONLY the adjudicated item
      const eligibleOnDisk = JSON.parse(
        fs.readFileSync(eligibleFilePath, 'utf8'),
      );
      expect(eligibleOnDisk).toHaveLength(1);
      expect(eligibleOnDisk[0].item_key).toBe('beer:bira white:pint');

      // Crucial verification: unadjudicated ITEM_2 is NEVER in eligible.json
      const hasUnadjudicated = eligibleOnDisk.some(
        (e: { item_key: string }) => e.item_key === 'gin:stranger and sons:peg60',
      );
      expect(hasUnadjudicated).toBe(false);

      // Verify quarantine.json has ITEM_1 as adjudicated and ITEM_2 as quarantined
      const quarantineOnDisk = JSON.parse(
        fs.readFileSync(quarantineFilePath, 'utf8'),
      );
      expect(quarantineOnDisk).toHaveLength(2);
      const q1 = quarantineOnDisk.find((q: QuarantineItem) => q.id === 'ITEM_1');
      const q2 = quarantineOnDisk.find((q: QuarantineItem) => q.id === 'ITEM_2');

      expect(q1.status).toBe('adjudicated');
      expect(q1.adjudicated_by).toBe('agent_c');
      expect(q2.status).toBe('quarantined');
      expect(q2.adjudicated_by).toBeNull();
    });

    it('retrieves only pending quarantined items', () => {
      const item1: QuarantineItem = {
        ...sampleQuarantineItem,
        id: 'PENDING_ITEM',
        status: 'quarantined',
      };

      const item2: QuarantineItem = {
        ...sampleQuarantineItem,
        id: 'RESOLVED_ITEM',
        status: 'adjudicated',
      };

      fs.mkdirSync(workOutputDir, { recursive: true });
      fs.writeFileSync(quarantineFilePath, JSON.stringify([item1, item2], null, 2));

      const pending = getPendingQuarantineItems({ quarantineFilePath });
      expect(pending).toHaveLength(1);
      expect(pending[0].id).toBe('PENDING_ITEM');
    });

    it('runs runAdjudicateStage with actions from an actions file', async () => {
      const actionsFilePath = path.join(tempDir, 'actions.json');
      const action: AdjudicationAction = {
        quarantine_id: sampleQuarantineItem.id,
        choice: 's2',
        evidence: validEvidence,
        adjudicated_by: 'human',
      };

      fs.mkdirSync(workOutputDir, { recursive: true });
      fs.writeFileSync(quarantineFilePath, JSON.stringify([sampleQuarantineItem], null, 2));
      fs.writeFileSync(eligibleFilePath, JSON.stringify([], null, 2));
      fs.writeFileSync(actionsFilePath, JSON.stringify([action], null, 2));

      const result = await runAdjudicateStage({
        actionsFilePath,
        workOutputDir,
        quarantineFilePath,
        eligibleFilePath,
      });

      expect(result.success).toBe(true);
      expect(result.stats.adjudicatedCount).toBe(1);
      expect(result.stats.actionsApplied).toBe(1);

      const eligibleOnDisk = JSON.parse(
        fs.readFileSync(eligibleFilePath, 'utf8'),
      );
      expect(eligibleOnDisk).toHaveLength(1);
      expect(eligibleOnDisk[0].verified_by).toBe('human');
    });
  });
});
