import React, { useRef } from 'react';
import { NAV_TABS, type NavTab, type NavTabItem } from './navTypes';
import styles from './BottomNav.module.css';

export type { NavTab, NavTabItem };

export interface BottomNavProps {
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  className?: string;
  'data-testid'?: string;
}

/**
 * BottomNav provides the primary mobile navigation bar for /app.
 * Offers 4 tabs: Explore, Budget, Hop, Split, each with minimum 44px touch targets.
 */
export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  onTabChange,
  className = '',
  'data-testid': testId = 'bottom-nav',
}) => {
  const tablistRef = useRef<HTMLDivElement>(null);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    let nextIndex: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      nextIndex = (currentIndex + 1) % NAV_TABS.length;
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      nextIndex = (currentIndex - 1 + NAV_TABS.length) % NAV_TABS.length;
    } else if (e.key === 'Home') {
      nextIndex = 0;
    } else if (e.key === 'End') {
      nextIndex = NAV_TABS.length - 1;
    }

    if (nextIndex !== null) {
      e.preventDefault();
      const targetTab = NAV_TABS[nextIndex];
      onTabChange(targetTab.id);
      const buttons = tablistRef.current?.querySelectorAll<HTMLButtonElement>('button[role="tab"]');
      buttons?.[nextIndex]?.focus();
    }
  };

  return (
    <nav
      ref={tablistRef}
      className={`${styles.bottomNav} ${className}`.trim()}
      role="tablist"
      aria-label="Application primary navigation"
      data-testid={testId}
    >
      {NAV_TABS.map((tab, index) => {
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            aria-label={`${tab.label} tab: ${tab.description}`}
            tabIndex={isActive ? 0 : -1}
            className={`${styles.tabButton} ${isActive ? styles.tabActive : ''}`}
            data-testid={`nav-tab-${tab.id}`}
            onClick={() => onTabChange(tab.id)}
            onKeyDown={(e) => handleKeyDown(e, index)}
          >
            {isActive && <span className={styles.activeIndicator} aria-hidden="true" />}
            <span className={styles.iconWrapper}>{tab.icon(isActive)}</span>
            <span className={styles.tabLabel}>{tab.label}</span>
          </button>
        );
      })}
    </nav>
  );
};

export default BottomNav;
