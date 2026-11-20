/**
 * src/app/ui/snapCalculations.ts
 *
 * Mathematical and geometric calculation engine for the PEG BottomSheet component.
 * Provides deterministic snap calculations, translation offsets, velocity resolution,
 * and keyboard navigation helpers.
 */

export type SheetSnap = 'peek' | 'mid' | 'full';

export interface SnapMetrics {
  peek: number;
  mid: number;
  full: number;
}

export const DEFAULT_PEEK_PX = 84;
export const DEFAULT_MID_RATIO = 0.45;
export const DEFAULT_FULL_RATIO = 0.90;
export const FLICK_VELOCITY_THRESHOLD = 0.35; // px/ms

/**
 * Computes exact pixel heights visible for peek, mid, and full snap points.
 */
export function calculateSnapHeights(
  containerHeight: number,
  options?: {
    peekPx?: number;
    midRatio?: number;
    fullRatio?: number;
    safeAreaTop?: number;
  }
): SnapMetrics {
  const peek = options?.peekPx ?? DEFAULT_PEEK_PX;
  const midRatio = options?.midRatio ?? DEFAULT_MID_RATIO;
  const fullRatio = options?.fullRatio ?? DEFAULT_FULL_RATIO;
  const safeAreaTop = options?.safeAreaTop ?? 16;

  const effectiveContainer = Math.max(100, containerHeight);
  const full = Math.min(
    effectiveContainer - safeAreaTop,
    Math.round(effectiveContainer * fullRatio)
  );
  const mid = Math.round(effectiveContainer * midRatio);

  return {
    peek: Math.min(peek, full),
    mid: Math.min(Math.max(mid, peek), full),
    full: Math.max(full, peek),
  };
}

/**
 * Calculates the translateY offset needed to show the given snap height.
 * At 'full', translateY is 0.
 * At 'mid', translateY is full - mid.
 * At 'peek', translateY is full - peek.
 */
export function calculateTranslateY(snap: SheetSnap, metrics: SnapMetrics): number {
  switch (snap) {
    case 'full':
      return 0;
    case 'mid':
      return Math.max(0, metrics.full - metrics.mid);
    case 'peek':
      return Math.max(0, metrics.full - metrics.peek);
  }
}

/**
 * Resolves the nearest snap position based on current translateY and flick velocity.
 * Negative velocity = upward flick (expanding sheet).
 * Positive velocity = downward flick (collapsing sheet).
 */
export function resolveNearestSnap(
  currentTranslateY: number,
  metrics: SnapMetrics,
  velocity: number = 0
): SheetSnap {
  const tFull = 0;
  const tMid = metrics.full - metrics.mid;
  const tPeek = metrics.full - metrics.peek;

  if (velocity < -FLICK_VELOCITY_THRESHOLD) {
    // Flicking upwards
    if (currentTranslateY > tMid) return 'mid';
    return 'full';
  } else if (velocity > FLICK_VELOCITY_THRESHOLD) {
    // Flicking downwards
    if (currentTranslateY < tMid) return 'mid';
    return 'peek';
  }

  // Distance-based closest snap
  const distFull = Math.abs(currentTranslateY - tFull);
  const distMid = Math.abs(currentTranslateY - tMid);
  const distPeek = Math.abs(currentTranslateY - tPeek);

  if (distFull <= distMid && distFull <= distPeek) return 'full';
  if (distMid <= distPeek) return 'mid';
  return 'peek';
}

/**
 * Cycles to the next or previous snap point (for keyboard accessibility).
 */
export function getNextSnap(current: SheetSnap, direction: 'up' | 'down'): SheetSnap {
  if (direction === 'up') {
    if (current === 'peek') return 'mid';
    return 'full';
  } else {
    if (current === 'full') return 'mid';
    return 'peek';
  }
}

/**
 * Event isolation helper preventing pointer/touch gestures on the sheet from bubbling to MapLibre.
 */
export function isolateSheetEvents(e: { stopPropagation: () => void }): void {
  e.stopPropagation();
}
