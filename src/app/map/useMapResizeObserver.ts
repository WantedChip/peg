import { useEffect, type RefObject } from 'react';
import type { Map } from 'maplibre-gl';

/**
 * Options for useMapResizeObserver.
 */
export interface UseMapResizeObserverOptions {
  debounceMs?: number;
}

/**
 * React hook to observe size changes on a container or element and resize the MapLibre map.
 * Ensures 60fps rendering when bottom sheets drag, drawers expand, or viewports resize.
 *
 * @param map - Active MapLibre Map instance or null.
 * @param targetRef - Optional ref to the target element being resized. Defaults to the map container.
 * @param options - Configurable debounce options.
 */
export function useMapResizeObserver(
  map: Map | null,
  targetRef?: RefObject<HTMLElement | null>,
  options: UseMapResizeObserverOptions = {}
): void {
  const { debounceMs = 0 } = options;

  useEffect(() => {
    if (!map) return;
    const target = targetRef ? targetRef.current : map.getContainer();
    if (!target) return;

    let timeoutId: number | undefined;

    const triggerResize = () => {
      if (debounceMs > 0) {
        if (timeoutId) window.clearTimeout(timeoutId);
        timeoutId = window.setTimeout(() => {
          map.resize();
        }, debounceMs);
      } else {
        map.resize();
      }
    };

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => {
        triggerResize();
      });
      observer.observe(target);

      return () => {
        if (timeoutId) window.clearTimeout(timeoutId);
        observer.disconnect();
      };
    } else {
      window.addEventListener('resize', triggerResize);
      return () => {
        if (timeoutId) window.clearTimeout(timeoutId);
        window.removeEventListener('resize', triggerResize);
      };
    }
  }, [map, targetRef, debounceMs]);
}

export default useMapResizeObserver;
