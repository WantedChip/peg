import React, {
  useEffect,
  useRef,
  useState,
  useImperativeHandle,
  forwardRef,
  useCallback,
} from 'react';
import {
  Map,
  Marker,
  setWorkerUrl,
  type LngLatBoundsLike,
  type PaddingOptions,
  type StyleSpecification,
} from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Venue, DryDayItem } from '../../core/types';
import type { AreaSearchResult } from '../api/geocoder';
import {
  DEFAULT_CENTER,
  DEFAULT_ZOOM,
  DEFAULT_MIN_ZOOM,
  DEFAULT_MAX_ZOOM,
  DEFAULT_MAX_BOUNDS,
  OSM_LIGHT_STYLE,
  OSM_BACKGROUND_LAYER_ID,
  OSM_RASTER_LAYER_ID,
  VECTOR_TILE_SOURCE_ID,
  ZONES_SOURCE_ID,
  VENUE_PINS_SOURCE_ID,
  OUTSIDE_ZONE_TOAST_MESSAGE,
  TIER1_FOG_TOAST_MESSAGE,
  TOAST_AUTO_DISMISS_MS,
  computeMobileCameraPadding,
} from './constants';
import { PEG_DARK_STYLE, PEG_LIGHT_STYLE } from './styles/pegStyle';
import { registerSprites, registerSpriteById } from './sprites';
import rawCitiesData from './cities.geojson';
import type { FeatureCollection, LineString } from 'geojson';
import { useHopRoute } from '../api/queries';
import { useMapResizeObserver } from './useMapResizeObserver';
import {
  setupCoverageLayers,
  updateActiveZoneHighlight,
  setupSearchedAreaLayers,
  setupVenuePinsLayers,
  setupHopRouteLayers,
  applyOverlayTheme,
  computeNext3DCameraOptions,
  computeContinuousAutoPitch,
  type HopStopLocation,
  type HopRouteLayersController,
  type SearchedAreaLayersController,
  type VenuePinsLayersController,
  type VenueHoverInfo,
} from './layers';
import { findCityAtPoint, type ZoneMatchResult } from './mask';
import { useAppStore } from '../state/store';
import { AreaSearchBar } from './AreaSearchBar';
import type { SheetSnap } from '../ui/snapCalculations';
import styles from './MapView.module.css';

if (typeof window !== 'undefined' && typeof setWorkerUrl === 'function' && maplibreWorkerUrl) {
  setWorkerUrl(maplibreWorkerUrl);
}

export interface MapViewProps {
  className?: string;
  styleUrl?: string | StyleSpecification;
  theme?: 'dark' | 'light';
  center?: [number, number];
  zoom?: number;
  minZoom?: number;
  maxZoom?: number;
  maxBounds?: LngLatBoundsLike;
  interactive?: boolean;
  showCoverageLayers?: boolean;
  showAreaSearch?: boolean;
  initialToastMessage?: string | null;
  toastTimeoutMs?: number;
  onMapReady?: (map: Map) => void;
  onMapError?: (error: Error) => void;
  onOutsideZoneClick?: (coords: [number, number]) => void;
  onZoneClick?: (zone: ZoneMatchResult) => void;
  venues?: Venue[];
  selectedVenueId?: string | null;
  activeZoneId?: string | null;
  onVenueClick?: (venue: Venue) => void;
  referenceDate?: Date;
  dryDays?: DryDayItem[];
  hopStops?: HopStopLocation[];
  hopTravelMode?: 'cab' | 'walk';
  hopRouteGeometry?: LineString | null;
  showHopRoute?: boolean;
  onStopClick?: (stopIndex: number, venueId?: string) => void;
  sheetSnap?: SheetSnap;
  isDesktop?: boolean;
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
 * camera constraints for Mumbai, OpenStreetMap Standard raster tile styling, 16 MMR zone coverage layers,
 * inverted grey mask layer, Google-Maps-style area search overlay, interactive venue pins,
 * floating map controls, and outside-zone tap feedback toast.
 */
export const MapView = forwardRef<MapViewRef, MapViewProps>(
  (
    {
      className = '',
      styleUrl = PEG_DARK_STYLE,
      theme: themeProp,
      center = DEFAULT_CENTER,
      zoom = DEFAULT_ZOOM,
      minZoom = DEFAULT_MIN_ZOOM,
      maxZoom = DEFAULT_MAX_ZOOM,
      maxBounds = DEFAULT_MAX_BOUNDS,
      interactive = true,
      showCoverageLayers = true,
      showAreaSearch = true,
      initialToastMessage = null,
      toastTimeoutMs = TOAST_AUTO_DISMISS_MS,
      onMapReady,
      onMapError,
      onOutsideZoneClick,
      onZoneClick,
      venues,
      selectedVenueId = null,
      activeZoneId: controlledActiveZoneId,
      onVenueClick,
      referenceDate,
      dryDays,
      hopStops,
      hopTravelMode = 'walk',
      hopRouteGeometry: hopRouteGeometryProp,
      showHopRoute = true,
      onStopClick,
      sheetSnap,
      isDesktop,
      children,
      'data-testid': testId = 'map-view',
    },
    ref
  ) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const mapRef = useRef<Map | null>(null);
    const userLocationMarkerRef = useRef<Marker | null>(null);
    const [mapInstance, setMapInstance] = useState<Map | null>(null);
    const [isLocating, setIsLocating] = useState<boolean>(false);
    const cleanupLayersRef = useRef<(() => void) | null>(null);
    const searchedAreaLayersRef = useRef<SearchedAreaLayersController | null>(null);
    const venuePinsLayersRef = useRef<VenuePinsLayersController | null>(null);
    const hopLayersRef = useRef<HopRouteLayersController | null>(null);
    const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const storeActiveZoneId = useAppStore((state) => state.activeZoneId);
    const setActiveZoneId = useAppStore((state) => state.setActiveZoneId);
    const storeTheme = useAppStore((state) => state.theme);
    const effectiveTheme: 'dark' | 'light' =
      themeProp ??
      (styleUrl === PEG_LIGHT_STYLE || styleUrl === OSM_LIGHT_STYLE ? 'light' : storeTheme);
    const effectiveActiveZoneId =
      controlledActiveZoneId !== undefined ? controlledActiveZoneId : storeActiveZoneId;

    const [selectedArea, setSelectedArea] = useState<AreaSearchResult | null>(null);
    const [hoveredVenue, setHoveredVenue] = useState<VenueHoverInfo | null>(null);
    const [mapError, setMapError] = useState<string | null>(null);
    const [toastMessage, setToastMessage] = useState<string | null>(initialToastMessage);
    const [is3DEnabled, setIs3DEnabled] = useState<boolean>(true);
    const [is3DPitched, setIs3DPitched] = useState<boolean>(false);
    const is3DEnabledRef = useRef(is3DEnabled);
    is3DEnabledRef.current = is3DEnabled;
    const explicit3DCameraRef = useRef<boolean>(false);

    const prevMobilePaddingRef = useRef<PaddingOptions>({
      top: 72,
      bottom: 130,
      left: 16,
      right: 16,
    });
    const cameraPaddingRef = useRef<PaddingOptions | undefined>(undefined);
    if (isDesktop === false && sheetSnap) {
      if (sheetSnap === 'peek' || sheetSnap === 'mid') {
        const vh = typeof window !== 'undefined' && window.innerHeight ? window.innerHeight : 800;
        const computed = computeMobileCameraPadding(sheetSnap, vh);
        prevMobilePaddingRef.current = computed;
        cameraPaddingRef.current = computed;
      } else {
        cameraPaddingRef.current = prevMobilePaddingRef.current;
      }
    } else {
      cameraPaddingRef.current = undefined;
    }

    const hopRouteProfile = hopTravelMode === 'cab' ? 'driving' : 'foot';
    const hopRouteQuery = useHopRoute(hopStops, hopRouteProfile, {
      enabled:
        showHopRoute &&
        (hopStops?.length ?? 0) >= 2 &&
        hopRouteGeometryProp === undefined &&
        typeof window !== 'undefined',
    });
    const resolvedHopRouteGeometry =
      hopRouteGeometryProp !== undefined
        ? hopRouteGeometryProp
        : (hopRouteQuery.data?.geometry ?? null);

    // Refs to keep map-init effect stable across prop updates
    const venuesRef = useRef(venues);
    venuesRef.current = venues;
    const selectedVenueIdRef = useRef(selectedVenueId);
    selectedVenueIdRef.current = selectedVenueId;
    const activeZoneIdRef = useRef(effectiveActiveZoneId);
    activeZoneIdRef.current = effectiveActiveZoneId;
    const onVenueClickRef = useRef(onVenueClick);
    onVenueClickRef.current = onVenueClick;
    const selectedAreaRef = useRef(selectedArea);
    selectedAreaRef.current = selectedArea;
    const hopStopsRef = useRef(hopStops);
    hopStopsRef.current = hopStops;
    const hopRouteGeometryRef = useRef(resolvedHopRouteGeometry);
    hopRouteGeometryRef.current = resolvedHopRouteGeometry;
    const onStopClickRef = useRef(onStopClick);
    onStopClickRef.current = onStopClick;
    const showHopRouteRef = useRef(showHopRoute);
    showHopRouteRef.current = showHopRoute;
    const referenceDateRef = useRef(referenceDate);
    referenceDateRef.current = referenceDate;
    const dryDaysRef = useRef(dryDays);
    dryDaysRef.current = dryDays;
    const onMapReadyRef = useRef(onMapReady);
    onMapReadyRef.current = onMapReady;
    const onMapErrorRef = useRef(onMapError);
    onMapErrorRef.current = onMapError;
    const onOutsideZoneClickRef = useRef(onOutsideZoneClick);
    onOutsideZoneClickRef.current = onOutsideZoneClick;
    const onZoneClickRef = useRef(onZoneClick);
    onZoneClickRef.current = onZoneClick;
    const setActiveZoneIdRef = useRef(setActiveZoneId);
    setActiveZoneIdRef.current = setActiveZoneId;
    const initialStyleUrlRef = useRef(styleUrl);
    const prevStyleUrlRef = useRef(styleUrl);
    const initialCenterRef = useRef(center);
    const initialZoomRef = useRef(zoom);
    const initialMinZoomRef = useRef(minZoom);
    const initialMaxZoomRef = useRef(maxZoom);
    const initialMaxBoundsRef = useRef(maxBounds);
    const isMapLoadedRef = useRef(false);
    const isStyleReadyRef = useRef(false);
    const effectiveThemeRef = useRef(effectiveTheme);
    effectiveThemeRef.current = effectiveTheme;

    const prevSelectedVenueIdRef = useRef<string | null>(selectedVenueId);
    const prevActiveZoneIdRef = useRef<string | null>(effectiveActiveZoneId);
    const skipNextZoneFitRef = useRef<boolean>(false);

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

    const hideToastRef = useRef(hideToast);
    hideToastRef.current = hideToast;
    const showToastRef = useRef(showToast);
    showToastRef.current = showToast;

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
    useMapResizeObserver(mapInstance, containerRef);

    const registerMapOverlays = useCallback((mapInstance: Map) => {
      // Explicitly enforce flat Web Mercator projection
      try {
        mapInstance.setProjection({ type: 'mercator' });
      } catch {
        // Projection already defaults to mercator
      }

      registerSprites(mapInstance);

      if (cleanupLayersRef.current) {
        cleanupLayersRef.current();
        cleanupLayersRef.current = null;
      }
      if (searchedAreaLayersRef.current) {
        searchedAreaLayersRef.current.cleanup();
        searchedAreaLayersRef.current = null;
      }
      if (venuePinsLayersRef.current) {
        venuePinsLayersRef.current.cleanup();
        venuePinsLayersRef.current = null;
      }
      if (hopLayersRef.current) {
        hopLayersRef.current.cleanup();
        hopLayersRef.current = null;
      }

      if (showCoverageLayers) {
        cleanupLayersRef.current = setupCoverageLayers(mapInstance, {
          onOutsideZoneClick: (coords) => {
            setActiveZoneIdRef.current(null);
            const cityMatch = findCityAtPoint(coords, rawCitiesData as FeatureCollection);
            showToastRef.current(
              cityMatch.isInside ? OUTSIDE_ZONE_TOAST_MESSAGE : TIER1_FOG_TOAST_MESSAGE
            );
            onOutsideZoneClickRef.current?.(coords);
          },
          onZoneClick: (zone) => {
            if (zone.isInside && zone.zoneId) {
              setActiveZoneIdRef.current(zone.zoneId);
            }
            hideToastRef.current();
            onZoneClickRef.current?.(zone);
          },
        });

        if (activeZoneIdRef.current) {
          updateActiveZoneHighlight(mapInstance, activeZoneIdRef.current, {
            fitToZone: false,
          });
        }
      }

      searchedAreaLayersRef.current = setupSearchedAreaLayers(
        mapInstance,
        selectedAreaRef.current
      );

      if (venuesRef.current) {
        venuePinsLayersRef.current = setupVenuePinsLayers(mapInstance, venuesRef.current, {
          selectedVenueId: selectedVenueIdRef.current,
          referenceDate: referenceDateRef.current,
          dryDays: dryDaysRef.current,
          is3DEnabled: () => is3DEnabledRef.current,
          onVenueClick: (venue) => onVenueClickRef.current?.(venue),
          onVenueHover: (info) => setHoveredVenue(info),
        });
      }

      if (showHopRouteRef.current && hopStopsRef.current && hopStopsRef.current.length > 0) {
        hopLayersRef.current = setupHopRouteLayers(mapInstance, hopStopsRef.current, {
          routeGeometry: hopRouteGeometryRef.current,
          onStopClick: onStopClickRef.current,
        });
      }

      applyOverlayTheme(mapInstance, effectiveThemeRef.current);
    }, [showCoverageLayers]);

    useEffect(() => {
      // Guard against SSR / non-DOM environments
      if (typeof window === 'undefined' || !containerRef.current) return;

      let instance: Map | null = null;
      isMapLoadedRef.current = false;
      isStyleReadyRef.current = false;

      let handleStyleLoad: (() => void) | undefined;
      let handleMapLoaded: (() => void) | undefined;
      let handleStyleImageMissing: ((e: { id: string }) => void) | undefined;
      let handleZoom: (() => void) | undefined;
      let handleMoveEnd: (() => void) | undefined;
      let handlePitchEnd: (() => void) | undefined;

      try {
        instance = new Map({
          container: containerRef.current,
          style: initialStyleUrlRef.current,
          center: initialCenterRef.current,
          zoom: initialZoomRef.current,
          minZoom: initialMinZoomRef.current,
          maxZoom: initialMaxZoomRef.current,
          maxBounds: initialMaxBoundsRef.current,
          interactive,
          pitch: 0,
          maxPitch: 60,
          dragRotate: true,
          pitchWithRotate: true,
          touchPitch: true,
          attributionControl: false, // Map attributions are documented on /terms, /privacy, and /legal
        });

        mapRef.current = instance;
        setMapInstance(instance);

        handleStyleLoad = () => {
          if (!instance || mapRef.current !== instance) return;
          isStyleReadyRef.current = true;
          registerMapOverlays(instance);
        };

        handleStyleImageMissing = (e: { id: string }) => {
          if (!instance || mapRef.current !== instance) return;
          registerSpriteById(instance, e.id);
        };

        handlePitchEnd = () => {
          if (!instance || mapRef.current !== instance) return;
          try {
            const currentPitch = typeof instance.getPitch === 'function' ? instance.getPitch() : 0;
            setIs3DPitched(currentPitch > 5);
          } catch {
            // Ignore
          }
        };

        handleZoom = () => {
          if (!instance || mapRef.current !== instance || explicit3DCameraRef.current) return;
          if (!is3DEnabledRef.current) return;
          try {
            const currentZoom =
              typeof instance.getZoom === 'function' ? instance.getZoom() : DEFAULT_ZOOM;
            const currentPitch = typeof instance.getPitch === 'function' ? instance.getPitch() : 0;
            const targetPitch = computeContinuousAutoPitch(currentZoom, true);
            if (
              Math.abs(currentPitch - targetPitch) >= 0.5 &&
              typeof instance.setPitch === 'function'
            ) {
              instance.setPitch(targetPitch);
              setIs3DPitched(targetPitch > 5);
            }
          } catch {
            // Ignore in mock environments
          }
        };

        handleMoveEnd = () => {
          if (!instance || mapRef.current !== instance) return;
          explicit3DCameraRef.current = false;
          try {
            const currentPitch = typeof instance.getPitch === 'function' ? instance.getPitch() : 0;
            setIs3DPitched(currentPitch > 5);
          } catch {
            // Ignore in mock environments
          }
        };

        handleMapLoaded = () => {
          if (!instance || mapRef.current !== instance) return;
          isMapLoadedRef.current = true;
          try {
            instance.resize();
          } catch {
            // Ignore in mock environments
          }

          const hasGetSource = typeof instance.getSource === 'function';
          const missingZones = showCoverageLayers && hasGetSource && !instance.getSource(ZONES_SOURCE_ID);
          const missingPins =
            Boolean(venuesRef.current) && hasGetSource && !instance.getSource(VENUE_PINS_SOURCE_ID);

          if (!isStyleReadyRef.current || missingZones || missingPins) {
            isStyleReadyRef.current = true;
            registerMapOverlays(instance);
          }
          if (cameraPaddingRef.current && typeof instance.easeTo === 'function') {
            try {
              instance.easeTo({ padding: cameraPaddingRef.current, duration: 250 });
            } catch {
              // Ignore in mock environments
            }
          }
          onMapReadyRef.current?.(instance);
        };

        instance.on('style.load', handleStyleLoad);
        instance.on('load', handleMapLoaded);
        instance.on('styleimagemissing', handleStyleImageMissing);
        instance.on('zoom', handleZoom);
        instance.on('moveend', handleMoveEnd);
        instance.on('pitchend', handlePitchEnd);

        instance.on('error', (e) => {
          // Non-fatal tile fetch warnings are ignored; fatal context losses report error
          if (e.error) {
            const err = e.error instanceof Error ? e.error : new Error(e.error.message);
            onMapErrorRef.current?.(err);
          }
        });
      } catch (err) {
        const error = err instanceof Error ? err : new Error(String(err));
        setMapError(error.message);
        onMapErrorRef.current?.(error);
      }

      return () => {
        isMapLoadedRef.current = false;
        isStyleReadyRef.current = false;
        if (userLocationMarkerRef.current) {
          userLocationMarkerRef.current.remove();
          userLocationMarkerRef.current = null;
        }
        if (hopLayersRef.current) {
          hopLayersRef.current.cleanup();
          hopLayersRef.current = null;
        }
        if (venuePinsLayersRef.current) {
          venuePinsLayersRef.current.cleanup();
          venuePinsLayersRef.current = null;
        }
        if (searchedAreaLayersRef.current) {
          searchedAreaLayersRef.current.cleanup();
          searchedAreaLayersRef.current = null;
        }
        if (cleanupLayersRef.current) {
          cleanupLayersRef.current();
          cleanupLayersRef.current = null;
        }
        if (instance) {
          if (handleStyleLoad) instance.off('style.load', handleStyleLoad);
          if (handleMapLoaded) instance.off('load', handleMapLoaded);
          if (handleStyleImageMissing) instance.off('styleimagemissing', handleStyleImageMissing);
          if (handleZoom) instance.off('zoom', handleZoom);
          if (handleMoveEnd) instance.off('moveend', handleMoveEnd);
          if (handlePitchEnd) instance.off('pitchend', handlePitchEnd);
          instance.remove();
          mapRef.current = null;
          setMapInstance(null);
        }
      };
    }, [interactive, registerMapOverlays, showCoverageLayers]);

    // Switch base map style cleanly without tearing down WebGL context or worker
    useEffect(() => {
      const map = mapRef.current;
      if (!map || prevStyleUrlRef.current === styleUrl) return;
      prevStyleUrlRef.current = styleUrl;

      // Fast-path GPU style diffing when switching between PEG vector dark/light styles
      if (
        typeof styleUrl === 'object' &&
        styleUrl !== null &&
        styleUrl.sources &&
        VECTOR_TILE_SOURCE_ID in styleUrl.sources &&
        typeof map.getSource === 'function' &&
        map.getSource(VECTOR_TILE_SOURCE_ID) &&
        typeof map.setStyle === 'function'
      ) {
        registerSprites(map);
        map.setStyle(styleUrl, {
          diff: true,
          transformStyle: (prevStyle, nextStyle) => {
            if (!prevStyle) return nextStyle;
            const baseLayerIds = new Set(nextStyle.layers.map((l) => l.id));
            const customSources: Record<string, (typeof prevStyle.sources)[string]> = {};
            for (const [key, src] of Object.entries(prevStyle.sources)) {
              if (!(key in nextStyle.sources)) {
                customSources[key] = src;
              }
            }
            const customLayers = prevStyle.layers.filter((l) => !baseLayerIds.has(l.id));
            return {
              ...nextStyle,
              sources: { ...nextStyle.sources, ...customSources },
              layers: [...nextStyle.layers, ...customLayers],
            };
          },
        });
        applyOverlayTheme(map, effectiveTheme);
        return undefined;
      }

      // Fast-path paint update when switching between inline OSM dark/light styles
      if (
        typeof styleUrl === 'object' &&
        styleUrl !== null &&
        typeof map.getLayer === 'function' &&
        map.getLayer(OSM_RASTER_LAYER_ID) &&
        typeof map.setPaintProperty === 'function'
      ) {
        const bgLayer = styleUrl.layers.find((l) => l.id === OSM_BACKGROUND_LAYER_ID);
        const rasterLayer = styleUrl.layers.find((l) => l.id === OSM_RASTER_LAYER_ID);
        if (bgLayer && 'paint' in bgLayer && bgLayer.paint && 'background-color' in bgLayer.paint) {
          map.setPaintProperty(
            OSM_BACKGROUND_LAYER_ID,
            'background-color',
            bgLayer.paint['background-color']
          );
        }
        if (rasterLayer && rasterLayer.type === 'raster' && rasterLayer.paint) {
          const rasterPaint = rasterLayer.paint;
          const paintProps = [
            'raster-brightness-max',
            'raster-contrast',
            'raster-saturation',
          ] as const;
          for (const prop of paintProps) {
            if (rasterPaint[prop] !== undefined) {
              map.setPaintProperty(OSM_RASTER_LAYER_ID, prop, rasterPaint[prop]);
            }
          }
        }
        applyOverlayTheme(map, effectiveTheme);
        return undefined;
      }

      if (typeof map.setStyle === 'function') {
        isStyleReadyRef.current = false;
        const handleStyleReload = () => {
          if (mapRef.current === map) {
            isStyleReadyRef.current = true;
            registerMapOverlays(map);
          }
        };
        map.once('style.load', handleStyleReload);
        map.setStyle(styleUrl);
        return () => {
          map.off('style.load', handleStyleReload);
        };
      }
      return undefined;
    }, [styleUrl, effectiveTheme, registerMapOverlays]);

    // Dynamically update venue pins and ease camera when selectedVenueId changes
    useEffect(() => {
      const map = mapRef.current;
      if (!map || !isStyleReadyRef.current) return;

      if (venues) {
        if (venuePinsLayersRef.current) {
          venuePinsLayersRef.current.updateVenues(venues, selectedVenueId);
        } else {
          venuePinsLayersRef.current = setupVenuePinsLayers(map, venues, {
            selectedVenueId,
            referenceDate,
            dryDays,
            is3DEnabled: () => is3DEnabledRef.current,
            onVenueClick: (venue) => onVenueClickRef.current?.(venue),
            onVenueHover: (info) => setHoveredVenue(info),
          });
        }
        applyOverlayTheme(map, effectiveThemeRef.current);
      }

      if (selectedVenueId && selectedVenueId !== prevSelectedVenueIdRef.current && venues) {
        const target = venues.find((v) => v.id === selectedVenueId);
        if (
          target &&
          typeof target.lat === 'number' &&
          typeof target.lng === 'number' &&
          Number.isFinite(target.lat) &&
          Number.isFinite(target.lng)
        ) {
          try {
            const bounds = typeof map.getBounds === 'function' ? map.getBounds() : null;
            const currentZoom = typeof map.getZoom === 'function' ? map.getZoom() : DEFAULT_ZOOM;
            const isInView = bounds ? bounds.contains([target.lng, target.lat]) : false;

            if ((!isInView || currentZoom < 12) && typeof map.flyTo === 'function') {
              const targetPitch = is3DEnabledRef.current ? 55 : 0;
              const targetBearing = is3DEnabledRef.current ? -18 : 0;
              explicit3DCameraRef.current = true;
              map.flyTo({
                center: [target.lng, target.lat],
                zoom: Math.max(currentZoom, 14.5),
                pitch: targetPitch,
                bearing: targetBearing,
                padding: cameraPaddingRef.current,
                duration: 750,
              });
              setIs3DPitched(targetPitch > 5);
            }
          } catch {
            // Ignore in mock environments
          }
        }
      }
      prevSelectedVenueIdRef.current = selectedVenueId;
    }, [venues, selectedVenueId, referenceDate, dryDays]);

    // Highlight active zone and smoothly fit bounds when activeZoneId changes
    useEffect(() => {
      const map = mapRef.current;
      if (!map || !showCoverageLayers || !isStyleReadyRef.current) return;

      const zoneChanged = effectiveActiveZoneId !== prevActiveZoneIdRef.current;
      prevActiveZoneIdRef.current = effectiveActiveZoneId;

      const shouldFit = zoneChanged && Boolean(effectiveActiveZoneId) && !skipNextZoneFitRef.current;
      skipNextZoneFitRef.current = false;

      const targetPitch = shouldFit && is3DEnabledRef.current ? 55 : undefined;
      const targetBearing = shouldFit && is3DEnabledRef.current ? -18 : undefined;
      if (targetPitch !== undefined) {
        explicit3DCameraRef.current = true;
      }
      updateActiveZoneHighlight(map, effectiveActiveZoneId, {
        fitToZone: shouldFit,
        pitch: targetPitch,
        bearing: targetBearing,
        padding: cameraPaddingRef.current,
      });
      if (targetPitch !== undefined) {
        setIs3DPitched(targetPitch > 5);
      }
    }, [effectiveActiveZoneId, showCoverageLayers]);

    // Dynamically ease map camera padding when mobile BottomSheet snap changes
    useEffect(() => {
      const map = mapRef.current;
      if (!map || !isStyleReadyRef.current) return;
      if (isDesktop !== false || !sheetSnap || sheetSnap === 'full') return;

      try {
        map.easeTo?.({
          padding: cameraPaddingRef.current,
          duration: 250,
        });
      } catch {
        // Ignore in mock environments
      }
    }, [sheetSnap, isDesktop]);

    // Dynamically update hop route lines and pins when hopStops or route geometry change
    useEffect(() => {
      const map = mapRef.current;
      if (!map || !isStyleReadyRef.current) return;

      if (showHopRoute && hopStops && hopStops.length > 0) {
        if (hopLayersRef.current) {
          hopLayersRef.current.updateStops(hopStops, resolvedHopRouteGeometry);
        } else {
          hopLayersRef.current = setupHopRouteLayers(map, hopStops, {
            routeGeometry: resolvedHopRouteGeometry,
            onStopClick,
          });
        }
      } else if (hopLayersRef.current) {
        hopLayersRef.current.updateStops([], null);
      }
    }, [hopStops, resolvedHopRouteGeometry, showHopRoute, onStopClick]);

    const handleSelectArea = useCallback(
      (area: AreaSearchResult) => {
        setSelectedArea(area);
        hideToast();
        searchedAreaLayersRef.current?.updateArea(area);

        const map = mapRef.current;
        if (map && typeof map.fitBounds === 'function') {
          try {
            map.fitBounds(
              [
                [area.bbox[0], area.bbox[1]],
                [area.bbox[2], area.bbox[3]],
              ],
              { padding: cameraPaddingRef.current ?? 70, maxZoom: 14, duration: 900 }
            );
          } catch {
            // Ignore in mock environments
          }
        }

        if (area.isLiveZone && area.zoneId) {
          skipNextZoneFitRef.current = true;
          setActiveZoneId(area.zoneId);
        }
      },
      [hideToast, setActiveZoneId]
    );

    const handleClearArea = useCallback(() => {
      setSelectedArea((prev) => {
        if (prev?.isLiveZone && prev.zoneId && effectiveActiveZoneId === prev.zoneId) {
          setActiveZoneId(null);
        }
        return null;
      });
      searchedAreaLayersRef.current?.updateArea(null);
    }, [effectiveActiveZoneId, setActiveZoneId]);

    const handleZoomIn = useCallback(() => {
      const map = mapRef.current;
      if (!map) return;
      try {
        const currentZoom = typeof map.getZoom === 'function' ? map.getZoom() : DEFAULT_ZOOM;
        const nextZoom = Math.min(maxZoom, currentZoom + 1);
        const targetPitch = computeContinuousAutoPitch(nextZoom, is3DEnabledRef.current);
        explicit3DCameraRef.current = true;
        map.easeTo?.({
          zoom: nextZoom,
          pitch: targetPitch,
          duration: 260,
        });
        setIs3DPitched(targetPitch > 5);
      } catch {
        // Ignore in mock environments
      }
    }, [maxZoom]);

    const handleZoomOut = useCallback(() => {
      const map = mapRef.current;
      if (!map) return;
      try {
        const currentZoom = typeof map.getZoom === 'function' ? map.getZoom() : DEFAULT_ZOOM;
        const nextZoom = Math.max(minZoom, currentZoom - 1);
        const targetPitch = computeContinuousAutoPitch(nextZoom, is3DEnabledRef.current);
        explicit3DCameraRef.current = true;
        map.easeTo?.({
          zoom: nextZoom,
          pitch: targetPitch,
          ...(targetPitch === 0 ? { bearing: 0 } : {}),
          duration: 260,
        });
        setIs3DPitched(targetPitch > 5);
      } catch {
        // Ignore in mock environments
      }
    }, [minZoom]);

    const handleResetView = useCallback(() => {
      try {
        explicit3DCameraRef.current = true;
        mapRef.current?.flyTo?.({
          center,
          zoom,
          pitch: 0,
          bearing: 0,
          padding: cameraPaddingRef.current,
          duration: 700,
        });
        setIs3DPitched(false);
      } catch {
        // Ignore in mock environments
      }
    }, [center, zoom]);

    const handleLocateMe = useCallback(() => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        showToast('Location services are not available in this browser.');
        return;
      }

      setIsLocating(true);
      navigator.geolocation.getCurrentPosition(
        (position) => {
          setIsLocating(false);
          const map = mapRef.current;
          if (!map) return;

          const { latitude, longitude } = position.coords;
          const withinIndia =
            longitude >= 68.0 && longitude <= 97.5 && latitude >= 6.5 && latitude <= 37.5;

          if (!withinIndia) {
            showToast('Your location is outside the India map bounds.');
            return;
          }

          hideToast();

          try {
            if (!userLocationMarkerRef.current) {
              const el = document.createElement('div');
              el.className = styles.userLocationDot;
              el.setAttribute('aria-label', 'Your current location');
              el.setAttribute('data-testid', 'user-location-marker');
              userLocationMarkerRef.current = new Marker({ element: el, anchor: 'center' })
                .setLngLat([longitude, latitude])
                .addTo(map);
            } else {
              userLocationMarkerRef.current.setLngLat([longitude, latitude]);
            }
          } catch {
            // Ignore in mock environments
          }

          try {
            const currentZoom =
              typeof map.getZoom === 'function' ? map.getZoom() : DEFAULT_ZOOM;
            // Do NOT set explicit3DCameraRef or override pitch so the existing
            // auto 2D-to-3D zoom effect runs naturally as the camera zooms in.
            map.flyTo?.({
              center: [longitude, latitude],
              zoom: Math.max(currentZoom, 15.5),
              padding: cameraPaddingRef.current,
              duration: 900,
            });
          } catch {
            // Ignore in mock environments
          }
        },
        (error) => {
          setIsLocating(false);
          if (error.code === error.PERMISSION_DENIED) {
            showToast('Location permission denied. Allow access to center on you.');
          } else if (error.code === error.TIMEOUT) {
            showToast('Could not get your location in time. Please try again.');
          } else {
            showToast('Unable to determine your current location.');
          }
        },
        {
          enableHighAccuracy: true,
          timeout: 10000,
          maximumAge: 30000,
        }
      );
    }, [hideToast, showToast]);

    const handleToggle3D = useCallback(() => {
      const map = mapRef.current;
      let currentPitch = is3DPitched ? 50 : 0;
      let currentZoom = zoom;
      try {
        if (map && typeof map.getPitch === 'function') {
          currentPitch = map.getPitch();
        }
        if (map && typeof map.getZoom === 'function') {
          currentZoom = map.getZoom();
        }
      } catch {
        // Ignore in mock environments
      }

      const nextCamera = computeNext3DCameraOptions(currentPitch, currentZoom);
      explicit3DCameraRef.current = true;
      if (!nextCamera.enabled) {
        setIs3DEnabled(false);
        setIs3DPitched(false);
        try {
          map?.easeTo?.({
            pitch: nextCamera.pitch,
            bearing: nextCamera.bearing,
            duration: nextCamera.duration,
          });
        } catch {
          // Ignore in mock environments
        }
      } else {
        setIs3DEnabled(true);
        setIs3DPitched(true);
        try {
          map?.easeTo?.({
            pitch: nextCamera.pitch,
            bearing: nextCamera.bearing,
            zoom: nextCamera.zoom,
            duration: nextCamera.duration,
          });
        } catch {
          // Ignore in mock environments
        }
      }
    }, [is3DPitched, zoom]);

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

        {/* Google-Maps-style area, town, and city boundary search bar */}
        {showAreaSearch && (
          <AreaSearchBar
            selectedArea={selectedArea}
            onSelectArea={handleSelectArea}
            onClearArea={handleClearArea}
          />
        )}

        {/* Venue pin hover tooltip card */}
        {hoveredVenue && (
          <div
            className={styles.venueTooltip}
            style={{
              left: `${hoveredVenue.x}px`,
              top: `${hoveredVenue.y}px`,
            }}
            data-testid="venue-pin-tooltip"
            role="tooltip"
          >
            <div className={styles.tooltipHeader}>
              <span className={styles.tooltipName}>{hoveredVenue.venue.name}</span>
              <span className={styles.tooltipZone}>{hoveredVenue.zoneName}</span>
            </div>
            <div className={styles.tooltipMeta}>
              <span
                className={`${styles.tooltipStatus} ${
                  hoveredVenue.isOpen && !hoveredVenue.isDryDay
                    ? styles.tooltipStatusOpen
                    : styles.tooltipStatusClosed
                }`}
              >
                {hoveredVenue.statusLabel}
              </span>
              {hoveredVenue.venue.cost_for_two_inr !== null && (
                <span className={styles.tooltipCost}>
                  ₹{hoveredVenue.venue.cost_for_two_inr.toLocaleString('en-IN')} for two
                </span>
              )}
            </div>
          </div>
        )}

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
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  width="18"
                  height="18"
                >
                  <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                  <circle cx="12" cy="10" r="3" />
                </svg>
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

        {/* Minimal floating map zoom & reset controls */}
        <div
          className={styles.mapControls}
          role="group"
          aria-label="Map zoom and view controls"
          data-testid="map-controls"
        >
          <button
            type="button"
            className={`${styles.controlButton} ${styles.controlButton3D} ${
              is3DPitched || is3DEnabled ? styles.controlButton3DActive : ''
            }`.trim()}
            onClick={handleToggle3D}
            aria-label={is3DPitched ? 'Switch to 2D top-down view' : 'Switch to 3D tilted view'}
            aria-pressed={is3DPitched || is3DEnabled}
            title={is3DPitched ? 'Switch to 2D view' : 'Switch to 3D view'}
            data-testid="map-toggle-3d"
          >
            3D
          </button>
          <div className={styles.controlDivider} aria-hidden="true" />
          <button
            type="button"
            className={styles.controlButton}
            onClick={handleZoomIn}
            aria-label="Zoom in"
            title="Zoom in"
            data-testid="map-zoom-in"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              width="16"
              height="16"
              aria-hidden="true"
            >
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
          </button>
          <button
            type="button"
            className={styles.controlButton}
            onClick={handleZoomOut}
            aria-label="Zoom out"
            title="Zoom out"
            data-testid="map-zoom-out"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              width="16"
              height="16"
              aria-hidden="true"
            >
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
          </button>
          <button
            type="button"
            className={`${styles.controlButton} ${isLocating ? styles.controlButtonLocating : ''}`.trim()}
            onClick={handleLocateMe}
            aria-label="Center on my current location"
            title="My location"
            disabled={isLocating}
            data-testid="map-locate-me"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              width="16"
              height="16"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="7" />
              <circle cx="12" cy="12" r="2" />
              <line x1="12" y1="2" x2="12" y2="5" />
              <line x1="12" y1="19" x2="12" y2="22" />
              <line x1="2" y1="12" x2="5" y2="12" />
              <line x1="19" y1="12" x2="22" y2="12" />
            </svg>
          </button>
          <button
            type="button"
            className={styles.controlButton}
            onClick={handleResetView}
            aria-label="Reset Mumbai view"
            title="Reset Mumbai view"
            data-testid="map-reset-view"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              width="16"
              height="16"
              aria-hidden="true"
            >
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
              <polyline points="3 3 3 8 8 8" />
            </svg>
          </button>
        </div>

        {children && <div className={styles.overlays}>{children}</div>}
      </div>
    );
  }
);

MapView.displayName = 'MapView';
export default MapView;
