import React from 'react';
import { useInRouterContext, useLocation, useNavigate } from 'react-router-dom';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { queryClient as defaultQueryClient } from '../api/queryClient';
import { AppShell } from './AppShell';
import { ErrorBoundary } from './ErrorBoundary';
import { usePlanHashSync } from '../hooks/usePlanHashSync';
import { useAppStore } from '../state/store';
import { resolveActiveTheme, applyThemeAtomically } from './themeUtils';
import type { NavTab } from './navTypes';
import type { Venue } from '../../core/types';
import './theme.css';
import styles from './AppContainer.module.css';

export interface AppContainerProps {
  children?: React.ReactNode;
  theme?: 'dark' | 'light';
  showMap?: boolean;
  className?: string;
  onError?: (error: Error, errorInfo: React.ErrorInfo) => void;
  queryClient?: QueryClient;
  'data-testid'?: string;
}

interface RouterBridgeProps {
  showMap: boolean;
  children?: React.ReactNode;
}

const RouterBridgeInner: React.FC<RouterBridgeProps> = ({ showMap, children }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const setSelectedVenueId = useAppStore((state) => state.setSelectedVenueId);
  const setActiveTab = useAppStore((state) => state.setActiveTab);
  const setActiveZoneId = useAppStore((state) => state.setActiveZoneId);

  React.useEffect(() => {
    const pathname = location.pathname;
    if (pathname.startsWith('/app/v/')) {
      const id = pathname.slice('/app/v/'.length).split('/')[0];
      if (id) {
        setSelectedVenueId(id);
        setActiveTab('explore');
      }
    } else if (pathname.startsWith('/app/venue/')) {
      const id = pathname.slice('/app/venue/'.length).split('/')[0];
      if (id) {
        setSelectedVenueId(id);
        setActiveTab('explore');
      }
    } else if (pathname === '/app/budget') {
      setActiveTab('budget');
    } else if (pathname === '/app/hop') {
      setActiveTab('hop');
    } else if (pathname === '/app/split') {
      setActiveTab('split');
    } else if (pathname === '/app/mrp') {
      setActiveTab('mrp');
    } else if (pathname === '/app/explore' || pathname === '/app' || pathname === '/app/') {
      setActiveTab('explore');
    }

    const params = new URLSearchParams(location.search);
    const vParam = params.get('v');
    if (vParam) {
      setSelectedVenueId(vParam);
    }
    const zParam = params.get('z');
    if (zParam) {
      setActiveZoneId(zParam);
    }
  }, [location.pathname, location.search, setSelectedVenueId, setActiveTab, setActiveZoneId]);

  const handleTabChange = React.useCallback(
    (tab: NavTab) => {
      setActiveTab(tab);
      if (tab === 'explore') {
        navigate('/app');
      } else {
        navigate(`/app/${tab}`);
      }
    },
    [navigate, setActiveTab]
  );

  const handleSelectVenue = React.useCallback(
    (venue: Venue) => {
      setSelectedVenueId(venue.id);
      navigate(`/app/v/${venue.id}`);
    },
    [navigate, setSelectedVenueId]
  );

  return (
    <AppShell
      showMap={showMap}
      onTabChange={handleTabChange}
      onSelectVenue={handleSelectVenue}
    >
      {children}
    </AppShell>
  );
};

const RouterBridge: React.FC<RouterBridgeProps> = (props) => {
  const inRouter = useInRouterContext();
  if (!inRouter) {
    return <AppShell showMap={props.showMap}>{props.children}</AppShell>;
  }
  return <RouterBridgeInner {...props} />;
};

/**
 * AppContainer acts as the primary layout and styling boundary for all /app screens.
 *
 * Enforces:
 * - Full viewport dimensions (100dvh) with zero document-level scroll leakage.
 * - Persistent MapLibre GL map layer below (MapView) with OpenStreetMap raster tiles.
 * - Container query boundary (`container-type: inline-size; container-name: app-container`).
 * - Hardware safe-area insets padding for mobile devices and notches.
 * - Theme scoping: dark mode by default, supporting explicit light mode overrides.
 * - TanStack QueryClientProvider wrapper for server state caching and revalidation.
 * - Error boundary isolation capturing uncaught rendering crashes.
 * - React Router integration via Outlet when no explicit children are passed.
 * - Automatic URL hash parameter synchronization (#plan=...) for shared itineraries.
 */
export const AppContainer: React.FC<AppContainerProps> = ({
  children,
  theme: themeProp,
  showMap = true,
  className = '',
  onError,
  queryClient = defaultQueryClient,
  'data-testid': testId = 'app-container',
}) => {
  usePlanHashSync({ clearHashOnInvalid: true });
  const storeTheme = useAppStore((state) => state.theme);
  const setStoreTheme = useAppStore((state) => state.setTheme);

  const activeTheme = themeProp ?? storeTheme;

  React.useEffect(() => {
    if (themeProp !== undefined) {
      setStoreTheme(themeProp);
      applyThemeAtomically(themeProp);
    } else {
      const resolved = resolveActiveTheme();
      if (resolved !== useAppStore.getState().theme) {
        setStoreTheme(resolved);
      }
      if (typeof document !== 'undefined') {
        document.documentElement.setAttribute('data-theme', resolved);
        document.documentElement.classList.toggle('theme-light', resolved === 'light');
        document.documentElement.classList.toggle('theme-dark', resolved === 'dark');
      }
    }
  }, [themeProp, setStoreTheme]);

  return (
    <QueryClientProvider client={queryClient}>
      <div
        className={`${styles.container} ${activeTheme === 'light' ? 'theme-light' : 'theme-dark'} app-container-root ${className}`.trim()}
        data-theme={activeTheme}
        data-testid={testId}
        role="region"
        aria-label="PEG App Container"
      >
        <div className={styles.layoutInner}>
          <main className={styles.content}>
            <ErrorBoundary data-testid="app-error-boundary" onError={onError}>
              <RouterBridge showMap={showMap}>{children}</RouterBridge>
            </ErrorBoundary>
          </main>
        </div>
      </div>
    </QueryClientProvider>
  );
};

export default AppContainer;
