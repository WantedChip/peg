import React, {
  useEffect,
  useRef,
  useState,
  useImperativeHandle,
  forwardRef,
} from 'react';
import { Map, type LngLatBoundsLike } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import {
  DEFAULT_CENTER,
  DEFAULT_ZOOM,
  DEFAULT_MIN_ZOOM,
  DEFAULT_MAX_ZOOM,
  DEFAULT_MAX_BOUNDS,
  DEFAULT_MAP_STYLE,
} from './constants';
import { useMapResizeObserver } from './useMapResizeObserver';
import styles from './MapView.module.css';

export interface MapViewProps {
  className?: string;
  styleUrl?: string;
  center?: [number, number];
  zoom?: number;
  minZoom?: number;
  maxZoom?: number;
  maxBounds?: LngLatBoundsLike;
  interactive?: boolean;
  onMapReady?: (map: Map) => void;
  onMapError?: (error: Error) => void;
  children?: React.ReactNode;
  'data-testid'?: string;
}

export interface MapViewRef {
  getMap: () => Map | null;
  getContainer: () => HTMLDivElement | null;
  resize: () => void;
}

/**
 * MapView encapsulates the MapLibre GL JS map instance, flat Mercator projection,
 * camera constraints for Mumbai, OpenFreeMap vector styling, and automatic ResizeObserver.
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
      onMapReady,
      onMapError,
      children,
      'data-testid': testId = 'map-view',
    },
    ref
  ) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const mapRef = useRef<Map | null>(null);
    const [mapError, setMapError] = useState<string | null>(null);

    useImperativeHandle(ref, () => ({
      getMap: () => mapRef.current,
      getContainer: () => containerRef.current,
      resize: () => mapRef.current?.resize(),
    }));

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

        mapInstance.on('load', () => {
          // Explicitly enforce flat Web Mercator projection
          try {
            mapInstance?.setProjection({ type: 'mercator' });
          } catch {
            // Projection already defaults to mercator
          }
          if (mapInstance) {
            onMapReady?.(mapInstance);
          }
        });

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
        if (mapInstance) {
          mapInstance.remove();
          mapRef.current = null;
        }
      };
    }, [styleUrl, center, zoom, minZoom, maxZoom, maxBounds, interactive, onMapReady, onMapError]);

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

        {mapError && (
          <div className={styles.errorFallback} data-testid="map-error-fallback">
            <p className={styles.errorTitle}>Map Unavailable</p>
            <p className={styles.errorMessage}>{mapError}</p>
          </div>
        )}

        {/* Permanently visible map attribution for OpenFreeMap & OpenStreetMap contributors */}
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
        </div>

        {children && <div className={styles.overlays}>{children}</div>}
      </div>
    );
  }
);

MapView.displayName = 'MapView';
export default MapView;
