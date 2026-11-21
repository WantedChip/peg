/**
 * src/app/ui/happyHourFormatters.ts
 *
 * Pure normalization and formatting utilities for Happy Hour schedules and items.
 * Isolated from React component files to satisfy react-refresh/only-export-components.
 */

import type { HappyHour, ZoneDetailHappyHour } from '../../core/types';
import type { HappyHourInput, NormalizedHappyHourItem } from './HappyHourCard';

export function normalizeHappyHourItem(
  hh: HappyHourInput,
  index = 0
): NormalizedHappyHourItem {
  if ('dowMask' in hh) {
    const isZoneDetail = 'start' in hh;
    return {
      id: (hh as NormalizedHappyHourItem).id || `hh_${index}`,
      dowMask: hh.dowMask,
      startMin: isZoneDetail ? (hh as ZoneDetailHappyHour).start : (hh as NormalizedHappyHourItem).startMin,
      endMin: isZoneDetail ? (hh as ZoneDetailHappyHour).end : (hh as NormalizedHappyHourItem).endMin,
      summary: hh.summary,
      ruleType: isZoneDetail ? (hh as ZoneDetailHappyHour).rule?.type : (hh as NormalizedHappyHourItem).ruleType,
      verifiedAt: (hh as NormalizedHappyHourItem).verifiedAt,
    };
  }

  // Raw domain HappyHour
  const rawHh = hh as HappyHour;
  return {
    id: rawHh.id || `hh_${index}`,
    dowMask: rawHh.dow_mask,
    startMin: rawHh.start_min,
    endMin: rawHh.end_min,
    summary: rawHh.summary,
    ruleType: rawHh.rule_type,
    appliesCategory: rawHh.applies_category,
    verifiedAt: rawHh.verified_at,
  };
}
