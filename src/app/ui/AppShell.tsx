import React, { useState } from 'react';
import type { Venue, DryDayItem } from '../../core/types';
import { useAppStore } from '../state/store';
import { MapView } from '../map/MapView';
import { BottomSheet } from './BottomSheet';
import { SidePanel } from './SidePanel';
import { BottomNav } from './BottomNav';
import { NAV_TABS, type NavTab } from './navTypes';
import { type SheetSnap } from './snapCalculations';
import { useMediaQuery } from './useMediaQuery';
import { VenueList } from './VenueList';
import { BudgetPlanner } from './BudgetPlanner';
import { DryDayBanner } from './DryDayBanner';
import { ThemeToggle } from './ThemeToggle';
import { ErrorBoundary } from './ErrorBoundary';
import styles from './AppShell.module.css';

export interface AppShellProps {
  children?: React.ReactNode;
  activeTab?: NavTab;
  defaultTab?: NavTab;
  onTabChange?: (tab: NavTab) => void;
  showMap?: boolean;
  sidePanelOpen?: boolean;
  defaultSidePanelOpen?: boolean;
  onSidePanelToggle?: (open: boolean) => void;
  sheetSnap?: SheetSnap;
  defaultSheetSnap?: SheetSnap;
  onSheetSnapChange?: (snap: SheetSnap) => void;
  renderContent?: (tab: NavTab) => React.ReactNode;
  onSelectVenue?: (venue: Venue) => void;
  selectedVenueId?: string | null;
  dryDays?: DryDayItem[];
  referenceDate?: Date;
  className?: string;
  'data-testid'?: string;
}

/**
 * Default view content rendered when no custom children or renderContent are passed.
 */
const DefaultTabContent: React.FC<{
  tab: NavTab;
  onSelectVenue?: (venue: Venue) => void;
  selectedVenueId?: string | null;
  dryDays?: DryDayItem[];
  referenceDate?: Date;
}> = ({ tab, onSelectVenue, selectedVenueId, dryDays, referenceDate }) => {
  switch (tab) {
    case 'explore':
      return (
        <div className={styles.tabContent} data-testid="tab-content-explore">
          <DryDayBanner dryDays={dryDays} now={referenceDate} data-testid="dry-day-banner" />
          <div className={styles.tabHeader}>
            <div className={styles.tabBadgeRow}>
              <span className={`${styles.pillBadge} ${styles.acidBadge}`}>16 ZONES LIVE</span>
              <span className={styles.pillBadge}>00:00-04:00 AM IST</span>
            </div>
            <h3 className={styles.tabTitle}>Explore MMR Venues</h3>
            <p className={styles.tabDescription}>
              Live happy hours, menus &amp; real-time closing schedules across 16 Mumbai Metropolitan
              Region zones.
            </p>
          </div>
          <VenueList
            onSelectVenue={onSelectVenue}
            selectedVenueId={selectedVenueId}
            referenceDate={referenceDate}
            dryDays={dryDays}
          />
        </div>
      );
    case 'budget':
      return (
        <div className={styles.tabContent} data-testid="tab-content-budget">
          <div className={styles.tabHeader}>
            <div className={styles.tabBadgeRow}>
              <span className={`${styles.pillBadge} ${styles.acidBadge}`}>₹ KNAPSACK ENGINE</span>
              <span className={styles.pillBadge}>10% VAT + 5% GST</span>
            </div>
            <h3 className={styles.tabTitle}>Budget Optimizer</h3>
            <p className={styles.tabDescription}>
              Bounded knapsack drink optimization with verified Maharashtra alcohol taxes and
              itemized bill receipts.
            </p>
          </div>
          <BudgetPlanner
            dryDays={dryDays}
            referenceDate={referenceDate}
            onSelectVenue={onSelectVenue}
            initialSelectedVenueId={selectedVenueId}
          />
        </div>
      );
    case 'hop':
      return (
        <div className={styles.tabContent} data-testid="tab-content-hop">
          <div className={styles.tabHeader}>
            <div className={styles.tabBadgeRow}>
              <span className={`${styles.pillBadge} ${styles.acidBadge}`}>ROUTE SOLVER</span>
              <span className={styles.pillBadge}>TRAVEL MATRIX</span>
            </div>
            <h3 className={styles.tabTitle}>Hop Route Planner</h3>
            <p className={styles.tabDescription}>
              Multi-stop pub crawl optimization, walking/transit travel estimations, and last-call
              ride handoffs.
            </p>
          </div>
        </div>
      );
    case 'split':
      return (
        <div className={styles.tabContent} data-testid="tab-content-split">
          <div className={styles.tabHeader}>
            <div className={styles.tabBadgeRow}>
              <span className={`${styles.pillBadge} ${styles.acidBadge}`}>BILL SPLITTER</span>
              <span className={styles.pillBadge}>LARGEST REMAINDER</span>
            </div>
            <h3 className={styles.tabTitle}>Fair-Share Splitter</h3>
            <p className={styles.tabDescription}>
              Equal and fair-share itemized bill calculations with largest-remainder rounding and
              instant share links.
            </p>
          </div>
        </div>
      );
  }
};

/**
 * AppShell coordinates the responsive layout for /app:
 * - Mobile (<640px): Draggable BottomSheet with 3 snap points, MapView, and BottomNav.
 * - Tablet/Desktop (>=640px): Collapsible SidePanel (360px-400px) with desktop navigation and MapView.
 * - Single persistent MapView across responsive breakpoint switches.
 * - Zero event propagation leakage to map gestures.
 */
export const AppShell: React.FC<AppShellProps> = ({
  children,
  activeTab: controlledTab,
  defaultTab = 'explore',
  onTabChange,
  showMap = true,
  sidePanelOpen: controlledSidePanelOpen,
  defaultSidePanelOpen = true,
  onSidePanelToggle,
  sheetSnap: controlledSheetSnap,
  defaultSheetSnap = 'mid',
  onSheetSnapChange,
  onSelectVenue,
  selectedVenueId,
  dryDays,
  referenceDate,
  renderContent,
  className = '',
  'data-testid': testId = 'app-shell',
}) => {
  const storeActiveTab = useAppStore((state) => state.activeTab);
  const setStoreActiveTab = useAppStore((state) => state.setActiveTab);
  const storeSelectedVenueId = useAppStore((state) => state.selectedVenueId);
  const setStoreSelectedVenueId = useAppStore((state) => state.setSelectedVenueId);

  const [internalTab, setInternalTab] = useState<NavTab>(defaultTab);
  const activeTab = controlledTab ?? (storeActiveTab || internalTab);
  const effectiveSelectedVenueId =
    selectedVenueId !== undefined ? selectedVenueId : storeSelectedVenueId;

  const [internalSidePanelOpen, setInternalSidePanelOpen] = useState<boolean>(defaultSidePanelOpen);
  const sidePanelOpen =
    controlledSidePanelOpen !== undefined ? controlledSidePanelOpen : internalSidePanelOpen;

  const [internalSheetSnap, setInternalSheetSnap] = useState<SheetSnap>(defaultSheetSnap);
  const sheetSnap = controlledSheetSnap ?? internalSheetSnap;

  const isDesktop = useMediaQuery('(min-width: 640px)', false);

  const handleTabChange = (tab: NavTab) => {
    if (controlledTab === undefined) {
      setInternalTab(tab);
      setStoreActiveTab(tab);
    }
    onTabChange?.(tab);
  };

  const handleSelectVenue = (venue: Venue) => {
    setStoreSelectedVenueId(venue.id);
    onSelectVenue?.(venue);
  };

  const handleSidePanelToggle = (open: boolean) => {
    if (controlledSidePanelOpen === undefined) {
      setInternalSidePanelOpen(open);
    }
    onSidePanelToggle?.(open);
  };

  const handleSheetSnapChange = (snap: SheetSnap) => {
    if (controlledSheetSnap === undefined) {
      setInternalSheetSnap(snap);
    }
    onSheetSnapChange?.(snap);
  };

  // Resolve content to render inside SidePanel / BottomSheet
  const renderedContent = renderContent ? (
    renderContent(activeTab)
  ) : children ? (
    children
  ) : (
    <DefaultTabContent
      tab={activeTab}
      onSelectVenue={handleSelectVenue}
      selectedVenueId={effectiveSelectedVenueId}
      dryDays={dryDays}
      referenceDate={referenceDate}
    />
  );

  return (
    <div
      className={`${styles.appShell} ${className}`.trim()}
      data-testid={testId}
      data-layout={isDesktop ? 'desktop' : 'mobile'}
      data-active-tab={activeTab}
    >
      {/* Desktop / Tablet SidePanel (>=640px) */}
      <SidePanel
        isOpen={sidePanelOpen}
        onToggle={handleSidePanelToggle}
        title="PEG"
        actions={<ThemeToggle data-testid="theme-toggle" />}
        header={
          <nav
            className={styles.desktopNav}
            role="tablist"
            aria-label="Desktop primary navigation"
            data-testid="desktop-nav"
          >
            {NAV_TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  aria-label={`${tab.label} tab`}
                  className={`${styles.desktopTabButton} ${isActive ? styles.desktopTabActive : ''}`}
                  onClick={() => handleTabChange(tab.id)}
                  data-testid={`desktop-nav-tab-${tab.id}`}
                >
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>
        }
      >
        <ErrorBoundary data-testid="side-panel-error-boundary">
          {renderedContent}
        </ErrorBoundary>
      </SidePanel>

      {/* Main Map View Area */}
      <div className={styles.mapArea} data-testid="app-map-area">
        {showMap && <MapView />}
      </div>

      {/* Mobile Floating Theme Toggle (<640px) */}
      <div className={styles.mobileFloatingActions} data-testid="mobile-theme-toggle-container">
        <ThemeToggle floating data-testid="theme-toggle-mobile" />
      </div>

      {/* Mobile Draggable Bottom Sheet (<640px) */}
      <BottomSheet snap={sheetSnap} onSnapChange={handleSheetSnapChange}>
        <ErrorBoundary data-testid="sheet-error-boundary">
          {renderedContent}
        </ErrorBoundary>
      </BottomSheet>

      {/* Mobile Bottom Navigation (<640px) */}
      <BottomNav activeTab={activeTab} onTabChange={handleTabChange} />
    </div>
  );
};

export default AppShell;
