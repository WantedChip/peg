import React, {
  useEffect,
  useRef,
  useState,
  useImperativeHandle,
  forwardRef,
  useCallback,
} from 'react';
import { Map, setWorkerUrl, type LngLatBoundsLike } from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  DEFAULT_CENTER,
  DEFAULT_ZOOM,
  DEFAULT_MIN_ZOOM,
  DEFAULT_MAX_ZOOM,
  DEFAULT_MAX_BOUNDS,
  DEFAULT_MAP_STYLE,
  OUTSIDE_ZONE_TOAST_MESSAGE,
  TOAST_AUTO_DISMISS_MS,
} from './constants';
import { useMapResizeObserver } from './useMapResizeObserver';
import {
  setupCoverageLayers,
  setupHopRouteLayers,
  type HopStopLocation,
  type HopRouteLayersController,
} from './layers';
import type { ZoneMatchResult } from './mask';
import { useAppStore } from '../state/store';
import styles from './MapView.module.css';

if (typeof window !== 'undefined' && typeof setWorkerUrl === 'function' && maplibreWorkerUrl) {
  setWorkerUrl(maplibreWorkerUrl);
}

export interface MapViewProps {
  className?: string;
  styleUrl?: string;
  center?: [number, number];
  zoom?: number;
  minZoom?: number;
  maxZoom?: number;
  maxBounds?: LngLatBoundsLike;
  interactive?: boolean;
  showCoverageLayers?: boolean;
  initialToastMessage?: string | null;
  toastTimeoutMs?: number;
  onMapReady?: (map: Map) => void;
  onMapError?: (error: Error) => void;
  onOutsideZoneClick?: (coords: [number, number]) => void;
  onZoneClick?: (zone: ZoneMatchResult) => void;
  hopStops?: HopStopLocation[];
  showHopRoute?: boolean;
  onStopClick?: (stopIndex: number, venueId?: string) => void;
  children?: React.ReactNode;
  'data-testid'?: string;
}

export interface MapViewRef {
  getMap: () => Map | null;
  getContainer: () => HTMLDivElement | null;
  resize: () => void;
  showToast: (message?: string) => void;
  hideToast: () => void;
  isToastVisible: () => boolean;
}

/**
 * MapView encapsulates the MapLibre GL JS map instance, flat Mercator projection,
 * camera constraints for Mumbai, OpenFreeMap vector styling, 16 MMR zone coverage layers,
 * inverted grey mask layer, coming soon markers, and outside-zone tap feedback toast.
 */
export const MapView = forwardRef<MapViewRef, MapViewProps>(
  (
    {
      className = '',
      styleUrl = DEFAULT_MAP_STYLE,
      center = DEFAULT_CENTER,
      zoom = DEFAULT_ZOOM,
      minZoom = DEFAULT_MIN_ZOOM,
      maxZoom = DEFAULT_MAX_ZOOM,
      maxBounds = DEFAULT_MAX_BOUNDS,
      interactive = true,
      showCoverageLayers = true,
      initialToastMessage = null,
      toastTimeoutMs = TOAST_AUTO_DISMISS_MS,
      onMapReady,
      onMapError,
      onOutsideZoneClick,
      onZoneClick,
      hopStops,
      showHopRoute = true,
      onStopClick,
      children,
      'data-testid': testId = 'map-view',
    },
    ref
  ) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const mapRef = useRef<Map | null>(null);
    const cleanupLayersRef = useRef<(() => void) | null>(null);
    const hopLayersRef = useRef<HopRouteLayersController | null>(null);
    const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const setActiveZoneId = useAppStore((state) => state.setActiveZoneId);

    const hopStopsRef = useRef(hopStops);
    hopStopsRef.current = hopStops;
    const onStopClickRef = useRef(onStopClick);
    onStopClickRef.current = onStopClick;
    const showHopRouteRef = useRef(showHopRoute);
    showHopRouteRef.current = showHopRoute;

    const [mapError, setMapError] = useState<string | null>(null);
    const [toastMessage, setToastMessage] = useState<string | null>(initialToastMessage);

    const hideToast = useCallback(() => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
      setToastMessage(null);
    }, []);

    const showToast = useCallback(
      (message: string = OUTSIDE_ZONE_TOAST_MESSAGE) => {
        if (toastTimerRef.current) {
          clearTimeout(toastTimerRef.current);
        }
        setToastMessage(message);
        if (toastTimeoutMs > 0) {
          toastTimerRef.current = setTimeout(() => {
            setToastMessage(null);
          }, toastTimeoutMs);
        }
      },
      [toastTimeoutMs]
    );

    useImperativeHandle(ref, () => ({
      getMap: () => mapRef.current,
      getContainer: () => containerRef.current,
      resize: () => mapRef.current?.resize(),
      showToast,
      hideToast,
      isToastVisible: () => Boolean(toastMessage),
    }));

    // Clean up active toast timers on unmount
    useEffect(() => {
      return () => {
        if (toastTimerRef.current) {
          clearTimeout(toastTimerRef.current);
        }
      };
    }, []);

    // Attach resize observer hook to the active map instance and container
    useMapResizeObserver(mapRef.current, containerRef);

    useEffect(() => {
      // Guard against SSR / non-DOM environments
      if (typeof window === 'undefined' || !containerRef.current) return;

      let mapInstance: Map | null = null;

      try {
        mapInstance = new Map({
          container: containerRef.current,
          style: styleUrl,
          center,
          zoom,
          minZoom,
          maxZoom,
          maxBounds,
          interactive,
          pitch: 0,
          dragRotate: false,
          pitchWithRotate: false,
          attributionControl: false, // Managed via permanent React attribution overlay
        });

        mapRef.current = mapInstance;

        const handleMapLoaded = () => {
          // Explicitly enforce flat Web Mercator projection
          try {
            mapInstance?.setProjection({ type: 'mercator' });
          } catch {
            // Projection already defaults to mercator
          }

          if (showCoverageLayers && mapInstance) {
            cleanupLayersRef.current = setupCoverageLayers(mapInstance, {
              onOutsideZoneClick: (coords) => {
                setActiveZoneId(null);
                showToast(OUTSIDE_ZONE_TOAST_MESSAGE);
                onOutsideZoneClick?.(coords);
              },
              onZoneClick: (zone) => {
                if (zone.isInside && zone.zoneId) {
                  setActiveZoneId(zone.zoneId);
                }
                hideToast();
                onZoneClick?.(zone);
              },
            });
          }

          if (showHopRouteRef.current && hopStopsRef.current && hopStopsRef.current.length > 0 && mapInstance) {
            hopLayersRef.current = setupHopRouteLayers(mapInstance, hopStopsRef.current, {
              onStopClick: onStopClickRef.current,
            });
          }

          if (mapInstance) {
            onMapReady?.(mapInstance);
          }
        };

        mapInstance.on('load', handleMapLoaded);

        mapInstance.on('error', (e) => {
          // Non-fatal tile fetch warnings are ignored; fatal context losses report error
          if (e.error) {
            const err = e.error instanceof Error ? e.error : new Error(e.error.message);
            onMapError?.(err);
          }
        });
      } catch (err) {
        const error = err instanceof Error ? err : new Error(String(err));
        setMapError(error.message);
        onMapError?.(error);
      }

      return () => {
        if (hopLayersRef.current) {
          hopLayersRef.current.cleanup();
          hopLayersRef.current = null;
        }
        if (cleanupLayersRef.current) {
          cleanupLayersRef.current();
          cleanupLayersRef.current = null;
        }
        if (mapInstance) {
          mapInstance.remove();
          mapRef.current = null;
        }
      };
    }, [
      styleUrl,
      center,
      zoom,
      minZoom,
      maxZoom,
      maxBounds,
      interactive,
      showCoverageLayers,
      onMapReady,
      onMapError,
      onOutsideZoneClick,
      onZoneClick,
      showToast,
      hideToast,
      setActiveZoneId,
    ]);

    // Dynamically update hop route lines and pins when hopStops change
    useEffect(() => {
      const map = mapRef.current;
      if (!map) return;

      if (showHopRoute && hopStops && hopStops.length > 0) {
        if (hopLayersRef.current) {
          hopLayersRef.current.updateStops(hopStops);
        } else {
          hopLayersRef.current = setupHopRouteLayers(map, hopStops, {
            onStopClick,
          });
        }
      } else if (hopLayersRef.current) {
        hopLayersRef.current.updateStops([]);
      }
    }, [hopStops, showHopRoute, onStopClick]);

    return (
      <div
        className={`${styles.mapContainer} ${className}`.trim()}
        data-testid={testId}
        role="region"
        aria-label="Interactive Map of Mumbai"
      >
        <div
          ref={containerRef}
          className={styles.mapCanvas}
          data-testid="map-canvas"
          tabIndex={interactive ? 0 : -1}
          aria-label="Map Canvas"
        />

        {/* Outside-zone "Not covered yet" notification toast */}
        {toastMessage && (
          <div
            className={styles.toast}
            data-testid="coverage-toast"
            role="status"
            aria-live="polite"
          >
            <div className={styles.toastContent}>
              <span className={styles.toastIcon} aria-hidden="true">
                📍
              </span>
              <div className={styles.toastText}>
                <p className={styles.toastTitle}>Not covered yet</p>
                <p className={styles.toastDescription}>{toastMessage}</p>
              </div>
            </div>
            <button
              type="button"
              className={styles.toastDismiss}
              onClick={hideToast}
              aria-label="Dismiss notification"
              data-testid="coverage-toast-dismiss"
            >
              &times;
            </button>
          </div>
        )}

        {mapError && (
          <div className={styles.errorFallback} data-testid="map-error-fallback">
            <p className={styles.errorTitle}>Map Unavailable</p>
            <p className={styles.errorMessage}>{mapError}</p>
          </div>
        )}

        {/* Permanently visible map attribution for OpenFreeMap, OpenStreetMap contributors & MapLibre */}
        <div
          className={styles.attribution}
          data-testid="map-attribution"
          role="contentinfo"
          aria-label="Map data attribution"
        >
          <a
            href="https://openfreemap.org"
            target="_blank"
            rel="noopener noreferrer"
            className={styles.attributionLink}
          >
            OpenFreeMap
          </a>
          <span className={styles.attributionSeparator}>&copy;</span>
          <a
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noopener noreferrer"
            className={styles.attributionLink}
          >
            OpenStreetMap contributors
          </a>
          <span className={styles.attributionSeparator}>&middot;</span>
          <a
            href="https://maplibre.org"
            target="_blank"
            rel="noopener noreferrer"
            className={styles.attributionLink}
          >
            MapLibre
          </a>
        </div>

        {children && <div className={styles.overlays}>{children}</div>}
      </div>
    );
  }
);

MapView.displayName = 'MapView';
export default MapView;
