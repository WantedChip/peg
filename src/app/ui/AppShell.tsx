import React, { useState } from 'react';
import type { Venue, DryDayItem } from '../../core/types';
import { useAppStore } from '../state/store';
import {
  useVenueIndex,
  useZoneDetail,
  useDryDays,
  mergeIndexAndZoneVenues,
} from '../api/queries';
import { MapView } from '../map/MapView';
import { OPENFREEMAP_DARK_STYLE, OPENFREEMAP_POSITRON_STYLE } from '../map/constants';
import { BottomSheet } from './BottomSheet';
import { SidePanel } from './SidePanel';
import { BottomNav } from './BottomNav';
import { NAV_TABS, type NavTab } from './navTypes';
import { type SheetSnap } from './snapCalculations';
import { useMediaQuery } from './useMediaQuery';
import { VenueList } from './VenueList';
import { BudgetPlanner } from './BudgetPlanner';
import { HopPlanner } from './HopPlanner';
import { BillSplitter } from './BillSplitter';
import { DryDayBanner } from './DryDayBanner';
import { ThemeToggle } from './ThemeToggle';
import { ErrorBoundary } from './ErrorBoundary';
import { AgeGateModal } from './AgeGateModal';
import { MOCK_VENUES } from '../../../fixtures';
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
  venues?: Venue[];
  planNotification?: string | null;
  onDismissNotification?: () => void;
  ageGateForceShow?: boolean;
  showAgeGate?: boolean;
  onAgeGateAccept?: () => void;
  onAgeGateDecline?: () => void;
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
  venues?: Venue[];
}> = ({ tab, onSelectVenue, selectedVenueId, dryDays, referenceDate, venues = MOCK_VENUES }) => {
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
            venues={venues}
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
            venues={venues}
            dryDays={dryDays}
            referenceDate={referenceDate}
            initialSelectedVenueId={selectedVenueId}
            hideHeader
          />
        </div>
      );
    case 'hop':
      return (
        <div className={styles.tabContent} data-testid="tab-content-hop">
          <HopPlanner
            venues={venues}
            dryDays={dryDays}
            referenceDate={referenceDate}
            onSelectVenue={onSelectVenue}
          />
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
          <BillSplitter
            venues={venues}
            dryDays={dryDays}
            referenceDate={referenceDate}
          />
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
  dryDays: dryDaysProp,
  referenceDate,
  venues: venuesProp,
  planNotification,
  onDismissNotification,
  ageGateForceShow,
  showAgeGate = true,
  onAgeGateAccept,
  onAgeGateDecline,
  renderContent,
  className = '',
  'data-testid': testId = 'app-shell',
}) => {
  const storeActiveTab = useAppStore((state) => state.activeTab);
  const setStoreActiveTab = useAppStore((state) => state.setActiveTab);
  const storeSelectedVenueId = useAppStore((state) => state.selectedVenueId);
  const setStoreSelectedVenueId = useAppStore((state) => state.setSelectedVenueId);
  const activeZoneId = useAppStore((state) => state.activeZoneId);
  const theme = useAppStore((state) => state.theme);
  const hopVenueIds = useAppStore((state) => state.hopVenueIds);
  const storePlanNotification = useAppStore((state) => state.planLoadNotification);
  const clearPlanNotification = useAppStore((state) => state.clearPlanNotification);

  const [internalTab, setInternalTab] = useState<NavTab>(defaultTab);
  const activeTab = controlledTab ?? (storeActiveTab || internalTab);
  const effectiveSelectedVenueId =
    selectedVenueId !== undefined ? selectedVenueId : storeSelectedVenueId;

  const venueIndexQuery = useVenueIndex({ enabled: venuesProp === undefined });
  const dryDaysQuery = useDryDays({ enabled: dryDaysProp === undefined });
  const indexVenues = venueIndexQuery.data?.venues;

  const selectedVenueZoneId = React.useMemo(() => {
    if (!effectiveSelectedVenueId) return null;
    const fromIndex = indexVenues?.find((v) => v.id === effectiveSelectedVenueId)?.z;
    if (fromIndex) return fromIndex;
    return MOCK_VENUES.find((v) => v.id === effectiveSelectedVenueId)?.zone_id ?? null;
  }, [effectiveSelectedVenueId, indexVenues]);

  const hasLoadedMenus = React.useMemo(() => {
    if (!indexVenues || indexVenues.length === 0) return true;
    return indexVenues.some((iv) =>
      MOCK_VENUES.some((mv) => mv.id === iv.id && mv.menu.length > 0)
    );
  }, [indexVenues]);

  const firstLiveZoneId = React.useMemo(() => {
    return venueIndexQuery.data?.zones.find((z) => z.status === 'live')?.id ?? null;
  }, [venueIndexQuery.data]);

  const targetZoneId =
    activeZoneId ??
    selectedVenueZoneId ??
    ((activeTab === 'budget' || activeTab === 'split') && !hasLoadedMenus
      ? firstLiveZoneId
      : null);

  const zoneDetailQuery = useZoneDetail(targetZoneId, {
    enabled: venuesProp === undefined && Boolean(targetZoneId),
    dataVersion: venueIndexQuery.data?.dataVersion,
  });

  const venues = React.useMemo(() => {
    if (venuesProp !== undefined) return venuesProp;
    return mergeIndexAndZoneVenues(
      indexVenues,
      zoneDetailQuery.data?.venues,
      MOCK_VENUES
    );
  }, [venuesProp, indexVenues, zoneDetailQuery.data]);

  const dryDays = dryDaysProp ?? dryDaysQuery.data?.dryDays;
  const mapStyleUrl = theme === 'light' ? OPENFREEMAP_POSITRON_STYLE : OPENFREEMAP_DARK_STYLE;

  const effectiveNotification =
    planNotification !== undefined ? planNotification : storePlanNotification;
  const handleDismissNotification = () => {
    clearPlanNotification();
    onDismissNotification?.();
  };

  const hopStops = React.useMemo(() => {
    return hopVenueIds
      .map((id) => venues.find((v) => v.id === id))
      .filter((v): v is Venue => Boolean(v))
      .map((v) => ({ lat: v.lat, lng: v.lng, name: v.name, id: v.id }));
  }, [hopVenueIds, venues]);

  const [internalSidePanelOpen, setInternalSidePanelOpen] = useState<boolean>(defaultSidePanelOpen);
  const sidePanelOpen =
    controlledSidePanelOpen !== undefined ? controlledSidePanelOpen : internalSidePanelOpen;

  const [internalSheetSnap, setInternalSheetSnap] = useState<SheetSnap>(defaultSheetSnap);
  const sheetSnap = controlledSheetSnap ?? internalSheetSnap;

  const isDesktop = useMediaQuery(
    '(min-width: 640px), (horizontal-viewport-segments: 2), (screen-spanning: single-fold-vertical)',
    false
  );
  const desktopTablistRef = React.useRef<HTMLDivElement>(null);

  const handleTabChange = (tab: NavTab) => {
    if (controlledTab === undefined) {
      setInternalTab(tab);
      setStoreActiveTab(tab);
    }
    onTabChange?.(tab);
  };

  const handleDesktopNavKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    currentIndex: number
  ) => {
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
      handleTabChange(targetTab.id);
      const buttons = desktopTablistRef.current?.querySelectorAll<HTMLButtonElement>(
        'button[role="tab"]'
      );
      buttons?.[nextIndex]?.focus();
    }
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
      venues={venues}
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
            ref={desktopTablistRef}
            className={styles.desktopNav}
            role="tablist"
            aria-label="Desktop primary navigation"
            data-testid="desktop-nav"
          >
            {NAV_TABS.map((tab, index) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  aria-label={`${tab.label} tab`}
                  tabIndex={isActive ? 0 : -1}
                  className={`${styles.desktopTabButton} ${isActive ? styles.desktopTabActive : ''}`}
                  onClick={() => handleTabChange(tab.id)}
                  onKeyDown={(e) => handleDesktopNavKeyDown(e, index)}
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
          {isDesktop ? renderedContent : null}
        </ErrorBoundary>
      </SidePanel>

      {/* Main Map View Area */}
      <div className={styles.mapArea} data-testid="app-map-area">
        {showMap && (
          <MapView
            styleUrl={mapStyleUrl}
            venues={venues}
            selectedVenueId={effectiveSelectedVenueId}
            activeZoneId={activeZoneId}
            onVenueClick={handleSelectVenue}
            referenceDate={referenceDate}
            dryDays={dryDays}
            hopStops={activeTab === 'hop' || hopStops.length > 0 ? hopStops : undefined}
            onStopClick={(_idx, venueId) => {
              if (venueId) {
                const venue = venues.find((v) => v.id === venueId);
                if (venue) handleSelectVenue(venue);
              }
            }}
          />
        )}
      </div>

      {/* Mobile Floating Theme Toggle (<640px) */}
      <div className={styles.mobileFloatingActions} data-testid="mobile-theme-toggle-container">
        <ThemeToggle floating data-testid="theme-toggle-mobile" />
      </div>

      {/* Mobile Draggable Bottom Sheet (<640px) */}
      <BottomSheet snap={sheetSnap} onSnapChange={handleSheetSnapChange}>
        <ErrorBoundary data-testid="sheet-error-boundary">
          {!isDesktop ? renderedContent : null}
        </ErrorBoundary>
      </BottomSheet>

      {/* Mobile Bottom Navigation (<640px) */}
      <BottomNav activeTab={activeTab} onTabChange={handleTabChange} />

      {/* Screen reader live announcement for tab navigation */}
      <div
        className="sr-only"
        role="status"
        aria-live="polite"
        aria-atomic="true"
        data-testid="tab-live-announcer"
      >
        {`Navigated to ${NAV_TABS.find((t) => t.id === activeTab)?.label || activeTab} tab`}
      </div>

      {/* Plan Hydration Notification Toast */}
      {effectiveNotification && (
        <div
          className={styles.planNotificationBanner}
          role="status"
          aria-live="polite"
          data-testid="plan-load-notification"
        >
          <span className={styles.planNotificationText}>
            ✓ {effectiveNotification}
          </span>
          <button
            type="button"
            className={styles.planNotificationClose}
            onClick={handleDismissNotification}
            aria-label="Dismiss notification"
          >
            ✕
          </button>
        </div>
      )}

      {/* One-time Age Gate Verification Modal */}
      {showAgeGate && (
        <AgeGateModal
          forceShow={ageGateForceShow}
          onAccept={onAgeGateAccept}
          onDecline={onAgeGateDecline}
          data-testid="app-age-gate-modal"
        />
      )}
    </div>
  );
};

export default AppShell;
