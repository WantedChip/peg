import React from 'react';
import { Outlet } from 'react-router-dom';
import { AppShell } from './AppShell';
import './theme.css';
import styles from './AppContainer.module.css';

export interface AppContainerProps {
  children?: React.ReactNode;
  theme?: 'dark' | 'light';
  showMap?: boolean;
  className?: string;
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
 * - React Router integration via Outlet when no explicit children are passed.
 */
export const AppContainer: React.FC<AppContainerProps> = ({
  children,
  theme = 'dark',
  showMap = true,
  className = '',
  'data-testid': testId = 'app-container',
}) => {
  return (
    <div
      className={`${styles.container} ${theme === 'light' ? 'theme-light' : 'theme-dark'} app-container-root ${className}`.trim()}
      data-theme={theme}
      data-testid={testId}
      role="region"
      aria-label="PEG App Container"
    >
      <div className={styles.layoutInner}>
        <main className={styles.content}>
          <AppShell showMap={showMap}>{children ?? <Outlet />}</AppShell>
        </main>
      </div>
    </div>
  );
};

export default AppContainer;
