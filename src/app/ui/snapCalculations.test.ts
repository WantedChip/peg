import { describe, it, expect } from 'vitest';
import {
  calculateSnapHeights,
  calculateTranslateY,
  resolveNearestSnap,
  getNextSnap,
  DEFAULT_PEEK_PX,
  DEFAULT_MID_RATIO,
  DEFAULT_FULL_RATIO,
  FLICK_VELOCITY_THRESHOLD,
} from './snapCalculations';

describe('snapCalculations engine', () => {
  it('calculates deterministic snap heights for standard 800px viewport', () => {
    const metrics = calculateSnapHeights(800);
    // peek: 84px default
    expect(metrics.peek).toBe(DEFAULT_PEEK_PX);
    // mid: 800 * 0.45 = 360px
    expect(metrics.mid).toBe(Math.round(800 * DEFAULT_MID_RATIO));
    // full: min(800 - 16, 800 * 0.9) = min(784, 720) = 720px
    expect(metrics.full).toBe(Math.round(800 * DEFAULT_FULL_RATIO));
  });

  it('calculates deterministic snap heights for compact 600px mobile viewport', () => {
    const metrics = calculateSnapHeights(600);
    expect(metrics.peek).toBe(84);
    expect(metrics.mid).toBe(270);
    expect(metrics.full).toBe(540);
  });

  it('respects custom snap ratios and safe-area top inset options', () => {
    const metrics = calculateSnapHeights(1000, {
      peekPx: 96,
      midRatio: 0.5,
      fullRatio: 0.95,
      safeAreaTop: 44,
    });
    expect(metrics.peek).toBe(96);
    expect(metrics.mid).toBe(500);
    // 1000 - 44 = 956, 1000 * 0.95 = 950 -> min is 950
    expect(metrics.full).toBe(950);
  });

  it('enforces minimum height constraints for tiny container viewports', () => {
    const metrics = calculateSnapHeights(60);
    expect(metrics.peek).toBeGreaterThanOrEqual(50);
    expect(metrics.full).toBeGreaterThanOrEqual(metrics.peek);
  });

  it('calculates accurate translateY offsets for each snap position', () => {
    const metrics = { peek: 84, mid: 360, full: 720 };
    // full: sheet is at top (offset 0)
    expect(calculateTranslateY('full', metrics)).toBe(0);
    // mid: offset = full - mid = 720 - 360 = 360
    expect(calculateTranslateY('mid', metrics)).toBe(360);
    // peek: offset = full - peek = 720 - 84 = 636
    expect(calculateTranslateY('peek', metrics)).toBe(636);
  });

  it('resolves nearest snap by distance when dragging with zero velocity', () => {
    const metrics = { peek: 84, mid: 360, full: 720 };
    // full snap is at translateY 0
    expect(resolveNearestSnap(50, metrics, 0)).toBe('full');
    expect(resolveNearestSnap(150, metrics, 0)).toBe('full');

    // mid snap is at translateY 360
    expect(resolveNearestSnap(300, metrics, 0)).toBe('mid');
    expect(resolveNearestSnap(400, metrics, 0)).toBe('mid');

    // peek snap is at translateY 636
    expect(resolveNearestSnap(550, metrics, 0)).toBe('peek');
    expect(resolveNearestSnap(630, metrics, 0)).toBe('peek');
  });

  it('resolves upward flick velocity to expand to higher snap positions', () => {
    const metrics = { peek: 84, mid: 360, full: 720 };
    const upwardVelocity = -(FLICK_VELOCITY_THRESHOLD + 0.1); // -0.45 px/ms

    // At translateY 500 (between peek and mid), upward flick snaps to mid
    expect(resolveNearestSnap(500, metrics, upwardVelocity)).toBe('mid');

    // At translateY 200 (between mid and full), upward flick snaps to full
    expect(resolveNearestSnap(200, metrics, upwardVelocity)).toBe('full');
  });

  it('resolves downward flick velocity to collapse to lower snap positions', () => {
    const metrics = { peek: 84, mid: 360, full: 720 };
    const downwardVelocity = FLICK_VELOCITY_THRESHOLD + 0.1; // +0.45 px/ms

    // At translateY 100 (near full), downward flick snaps to mid
    expect(resolveNearestSnap(100, metrics, downwardVelocity)).toBe('mid');

    // At translateY 450 (below mid), downward flick snaps to peek
    expect(resolveNearestSnap(450, metrics, downwardVelocity)).toBe('peek');
  });

  it('cycles snap positions in keyboard direction order', () => {
    // ArrowUp expansions
    expect(getNextSnap('peek', 'up')).toBe('mid');
    expect(getNextSnap('mid', 'up')).toBe('full');
    expect(getNextSnap('full', 'up')).toBe('full');

    // ArrowDown collapses
    expect(getNextSnap('full', 'down')).toBe('mid');
    expect(getNextSnap('mid', 'down')).toBe('peek');
    expect(getNextSnap('peek', 'down')).toBe('peek');
  });
});
