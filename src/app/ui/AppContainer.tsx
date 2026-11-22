import React from 'react';
import { Outlet } from 'react-router-dom';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { queryClient as defaultQueryClient } from '../api/queryClient';
import { AppShell } from './AppShell';
import { ErrorBoundary } from './ErrorBoundary';
import { usePlanHashSync } from '../hooks/usePlanHashSync';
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

/**
 * AppContainer acts as the primary layout and styling boundary for all /app screens.
 *
 * Enforces:
 * - Full viewport dimensions (100dvh) with zero document-level scroll leakage.
 * - Persistent MapLibre GL map layer below (MapView) with OpenFreeMap vector styles.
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
  theme = 'dark',
  showMap = true,
  className = '',
  onError,
  queryClient = defaultQueryClient,
  'data-testid': testId = 'app-container',
}) => {
  usePlanHashSync({ clearHashOnInvalid: true });

  return (
    <QueryClientProvider client={queryClient}>
      <div
        className={`${styles.container} ${theme === 'light' ? 'theme-light' : 'theme-dark'} app-container-root ${className}`.trim()}
        data-theme={theme}
        data-testid={testId}
        role="region"
        aria-label="PEG App Container"
      >
        <div className={styles.layoutInner}>
          <main className={styles.content}>
            <ErrorBoundary data-testid="app-error-boundary" onError={onError}>
              <AppShell showMap={showMap}>{children ?? <Outlet />}</AppShell>
            </ErrorBoundary>
          </main>
        </div>
      </div>
    </QueryClientProvider>
  );
};

export default AppContainer;
