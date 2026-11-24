import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  type SheetSnap,
  type SnapMetrics,
  calculateSnapHeights,
  calculateTranslateY,
  resolveNearestSnap,
  getNextSnap,
  isolateSheetEvents,
  DEFAULT_PEEK_PX,
  DEFAULT_MID_RATIO,
  DEFAULT_FULL_RATIO,
} from './snapCalculations';
import styles from './BottomSheet.module.css';

export interface BottomSheetProps {
  snap?: SheetSnap;
  defaultSnap?: SheetSnap;
  onSnapChange?: (snap: SheetSnap) => void;
  peekPx?: number;
  midRatio?: number;
  fullRatio?: number;
  bottomOffset?: number | string;
  header?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
  'data-testid'?: string;
}

/**
 * BottomSheet presents a draggable bottom sheet for mobile viewports (<640px).
 * Supports three snap points (peek ~84px, half ~45vh, full ~90vh), native pointer
 * drag physics, and event isolation protecting underlying MapLibre map gestures.
 */
export const BottomSheet: React.FC<BottomSheetProps> = ({
  snap: controlledSnap,
  defaultSnap = 'mid',
  onSnapChange,
  peekPx = DEFAULT_PEEK_PX,
  midRatio = DEFAULT_MID_RATIO,
  fullRatio = DEFAULT_FULL_RATIO,
  bottomOffset,
  header,
  children,
  className = '',
  'data-testid': testId = 'bottom-sheet',
}) => {
  const [internalSnap, setInternalSnap] = useState<SheetSnap>(defaultSnap);
  const currentSnap = controlledSnap ?? internalSnap;

  const [viewportHeight, setViewportHeight] = useState<number>(() => {
    if (typeof window !== 'undefined' && window.innerHeight) {
      return window.innerHeight;
    }
    return 800; // Safe default for SSR / static markup
  });

  const [isDragging, setIsDragging] = useState(false);
  const [dragTranslateY, setDragTranslateY] = useState<number | null>(null);

  const sheetRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<HTMLDivElement>(null);

  // Drag tracking refs
  const isDraggingRef = useRef(false);
  const startYRef = useRef(0);
  const startTimeRef = useRef(0);
  const startTranslateYRef = useRef(0);
  const lastYRef = useRef(0);
  const lastTimeRef = useRef(0);
  const velocityRef = useRef(0);

  // Update viewport height on window resize
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleResize = () => {
      setViewportHeight(window.innerHeight);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const metrics: SnapMetrics = calculateSnapHeights(viewportHeight, {
    peekPx,
    midRatio,
    fullRatio,
  });

  const targetTranslateY = calculateTranslateY(currentSnap, metrics);
  const renderedTranslateY = dragTranslateY !== null ? dragTranslateY : targetTranslateY;

  const updateSnap = useCallback(
    (newSnap: SheetSnap) => {
      if (controlledSnap === undefined) {
        setInternalSnap(newSnap);
      }
      onSnapChange?.(newSnap);
    },
    [controlledSnap, onSnapChange]
  );

  // Pointer drag handlers on handle
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Mock environments may omit pointer capture
    }

    isDraggingRef.current = true;
    startYRef.current = e.clientY;
    startTimeRef.current = Date.now();
    startTranslateYRef.current = targetTranslateY;
    lastYRef.current = e.clientY;
    lastTimeRef.current = Date.now();
    velocityRef.current = 0;

    setIsDragging(true);
    setDragTranslateY(targetTranslateY);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    e.stopPropagation();

    const deltaY = e.clientY - startYRef.current;
    let nextTranslateY = startTranslateYRef.current + deltaY;

    // Boundary damping
    const minTranslate = 0; // Full
    const maxTranslate = metrics.full - metrics.peek; // Peek

    if (nextTranslateY < minTranslate) {
      nextTranslateY = minTranslate + (nextTranslateY - minTranslate) * 0.25;
    } else if (nextTranslateY > maxTranslate) {
      nextTranslateY = maxTranslate + (nextTranslateY - maxTranslate) * 0.25;
    }

    const now = Date.now();
    const dt = now - lastTimeRef.current;
    if (dt > 10) {
      velocityRef.current = (e.clientY - lastYRef.current) / dt;
      lastYRef.current = e.clientY;
      lastTimeRef.current = now;
    }

    setDragTranslateY(nextTranslateY);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    e.stopPropagation();

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }

    isDraggingRef.current = false;
    setIsDragging(false);

    const finalTranslateY = dragTranslateY !== null ? dragTranslateY : targetTranslateY;
    const nextSnap = resolveNearestSnap(finalTranslateY, metrics, velocityRef.current);
    setDragTranslateY(null);
    updateSnap(nextSnap);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      updateSnap(getNextSnap(currentSnap, 'up'));
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      updateSnap(getNextSnap(currentSnap, 'down'));
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (currentSnap === 'peek') updateSnap('mid');
      else if (currentSnap === 'mid') updateSnap('full');
      else updateSnap('peek');
    } else if (e.key === 'Escape') {
      e.preventDefault();
      updateSnap('peek');
    }
  };

  // Prevent gestures on the sheet from bubbling down to MapLibre map underneath
  const handleIsolateEvents = (e: React.SyntheticEvent) => {
    isolateSheetEvents(e);
  };

  // Determine bottom style
  const bottomStyle =
    bottomOffset !== undefined
      ? typeof bottomOffset === 'number'
        ? `${bottomOffset}px`
        : bottomOffset
      : 'calc(var(--app-nav-height, 64px) + var(--safe-area-bottom, 0px))';

  return (
    <div
      ref={sheetRef}
      className={`${styles.sheet} ${isDragging ? styles.dragging : ''} ${className}`.trim()}
      style={{
        height: `${metrics.full}px`,
        transform: `translateY(${renderedTranslateY}px)`,
        bottom: bottomStyle,
      }}
      data-snap={currentSnap}
      data-testid={testId}
      role="region"
      aria-label="Bottom Sheet"
      onPointerDown={handleIsolateEvents}
      onTouchStart={handleIsolateEvents}
      onTouchMove={handleIsolateEvents}
      onMouseDown={handleIsolateEvents}
    >
      {/* Drag handle header with accessible button semantics and min 44px touch target */}
      <div
        ref={handleRef}
        className={styles.handleContainer}
        data-testid="bottom-sheet-handle"
        role="button"
        tabIndex={0}
        aria-expanded={currentSnap !== 'peek'}
        aria-label={`Bottom sheet drag handle. Current position: ${currentSnap}. Use arrow keys to adjust, Escape to collapse.`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onKeyDown={handleKeyDown}
      >
        <div className={styles.handleBar} />
      </div>

      {/* Screen reader live announcement for sheet snap changes */}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {`Bottom sheet ${currentSnap === 'peek' ? 'collapsed to peek' : `expanded to ${currentSnap}`} view`}
      </div>

      {header && <div className={styles.header}>{header}</div>}

      <div
        className={styles.content}
        data-testid="bottom-sheet-content"
        onPointerDown={handleIsolateEvents}
        onTouchStart={handleIsolateEvents}
        onTouchMove={handleIsolateEvents}
      >
        {children}
      </div>
    </div>
  );
};

export default BottomSheet;
