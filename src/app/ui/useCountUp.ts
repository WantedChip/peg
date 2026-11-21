/**
 * src/app/ui/useCountUp.ts
 *
 * Animated numeric counter hook for PEG receipt financial totals.
 *
 * Features:
 * - Smoothly interpolates integer values from a start value (or previous value)
 *   to the target value using requestAnimationFrame and cubic ease-out easing.
 * - Respects prefers-reduced-motion: returns the target value instantly without animation.
 * - Safe for SSR / non-browser test environments (returns target immediately if window is undefined).
 * - Cancels pending animation frames on unmount or when the target changes.
 * - Always returns clean integer values suitable for INR currency display.
 */

import { useState, useEffect, useRef } from 'react';

export interface UseCountUpOptions {
  /** Duration of the count-up animation in milliseconds (default: 400ms) */
  durationMs?: number;
  /** Whether the animation is enabled (default: true) */
  enabled?: boolean;
  /** Explicit starting value (defaults to previous target value or 0 on mount) */
  startValue?: number;
}

/**
 * Cubic ease-out curve: fast start, soft gentle landing.
 */
function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

/**
 * Checks whether the user has requested reduced motion.
 */
function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Hook to animate numeric values (e.g. receipt totals, tax amounts, leftover balances).
 */
export function useCountUp(
  targetValue: number,
  options: UseCountUpOptions = {}
): number {
  const { durationMs = 400, enabled = true, startValue } = options;
  const target = Math.round(Number.isFinite(targetValue) ? targetValue : 0);

  // Initialize display value
  const [displayValue, setDisplayValue] = useState<number>(() => {
    if (!enabled || durationMs <= 0 || prefersReducedMotion()) {
      return target;
    }
    return startValue !== undefined ? Math.round(startValue) : target;
  });

  const previousTargetRef = useRef<number>(target);
  const rafIdRef = useRef<number | null>(null);

  useEffect(() => {
    // If animations are disabled or duration is zero or reduced motion is requested, snap instantly
    if (!enabled || durationMs <= 0 || prefersReducedMotion()) {
      setDisplayValue(target);
      previousTargetRef.current = target;
      return;
    }

    const start = previousTargetRef.current;
    const diff = target - start;

    if (diff === 0) {
      setDisplayValue(target);
      return;
    }

    let startTime: number | null = null;

    const step = (timestamp: number) => {
      if (startTime === null) {
        startTime = timestamp;
      }
      const elapsed = timestamp - startTime;
      const progress = Math.min(elapsed / durationMs, 1);
      const easedProgress = easeOutCubic(progress);
      const current = Math.round(start + diff * easedProgress);

      setDisplayValue(current);

      if (progress < 1) {
        rafIdRef.current = requestAnimationFrame(step);
      } else {
        setDisplayValue(target);
        previousTargetRef.current = target;
        rafIdRef.current = null;
      }
    };

    rafIdRef.current = requestAnimationFrame(step);

    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, [target, durationMs, enabled]);

  return displayValue;
}

export default useCountUp;
