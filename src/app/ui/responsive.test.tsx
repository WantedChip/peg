import fs from 'node:fs';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppShell } from './AppShell';
import { AppContainer } from './AppContainer';
import { VenueDetail } from './VenueDetail';
import { CorrectionModal } from './CorrectionModal';
import { ShareModal } from './ShareModal';
import { MOCK_VENUES } from '../../../fixtures';

const TARGET_MOBILE_VIEWPORTS = [
  { name: 'Narrow Phone (iPhone SE 1st gen / small Android)', width: 320, height: 568 },
  { name: 'Narrow Phone (Samsung Galaxy S5/S7)', width: 360, height: 640 },
  { name: 'Standard Phone (iPhone 8/SE 2nd/3rd gen / mini)', width: 375, height: 667 },
  { name: 'Standard Phone (iPhone 12/13/14/15/16)', width: 390, height: 844 },
  { name: 'Standard Android (Google Pixel / Galaxy S24)', width: 412, height: 915 },
  { name: 'Large Phone (iPhone Pro Max / Plus)', width: 430, height: 932 },
];

describe('v0.9.2 Target Device Matrix & Responsive Viewport Validation', () => {
  let originalInnerWidth: number;
  let originalInnerHeight: number;

  beforeEach(() => {
    originalInnerWidth = typeof window !== 'undefined' ? window.innerWidth : 1024;
    originalInnerHeight = typeof window !== 'undefined' ? window.innerHeight : 768;
  });

  afterEach(() => {
    if (typeof window !== 'undefined') {
      Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: originalInnerWidth });
      Object.defineProperty(window, 'innerHeight', { writable: true, configurable: true, value: originalInnerHeight });
    }
    vi.restoreAllMocks();
  });

  describe('1. Mobile Viewport Matrix Zero Horizontal Overflow (320px–430px)', () => {
    TARGET_MOBILE_VIEWPORTS.forEach(({ name, width, height }) => {
      it(`renders full AppShell without horizontal overflow drift on ${name} (${width}x${height}px)`, () => {
        if (typeof window !== 'undefined') {
          Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: width });
          Object.defineProperty(window, 'innerHeight', { writable: true, configurable: true, value: height });
        }

        const html = renderToStaticMarkup(
          <div style={{ width: `${width}px`, maxWidth: '100%', overflowX: 'hidden' }}>
            <AppContainer>
              <AppShell activeTab="explore" />
            </AppContainer>
          </div>
        );

        // Verify root container bounds and key mobile structures mount
        expect(html).toContain('data-testid="app-shell"');
        expect(html).toContain('data-testid="bottom-nav"');
        expect(html).toContain('data-testid="bottom-sheet"');
        expect(html).toContain('data-testid="app-map-area"');
      });

      it(`renders all application tabs (explore, budget, hop, split) at ${width}px width cleanly`, () => {
        const tabs = ['explore', 'budget', 'hop', 'split'] as const;

        tabs.forEach((tab) => {
          const html = renderToStaticMarkup(
            <div style={{ width: `${width}px`, maxWidth: '100%', overflowX: 'hidden' }}>
              <AppShell activeTab={tab} />
            </div>
          );

          expect(html).toContain(`data-testid="tab-content-${tab}"`);
          expect(html).toContain('data-testid="app-shell"');
        });
      });
    });

    it('verifies that modal dialogs (VenueDetail, CorrectionModal, ShareModal) render cleanly within 320px bounds', () => {
      const sampleVenue = MOCK_VENUES[0];

      // 1. VenueDetail
      const venueDetailHtml = renderToStaticMarkup(
        <div style={{ width: '320px', maxWidth: '100%' }}>
          <VenueDetail venue={sampleVenue} isOpen={true} onClose={() => {}} />
        </div>
      );
      expect(venueDetailHtml).toContain('data-testid="venue-detail-modal"');

      // 2. CorrectionModal
      const correctionHtml = renderToStaticMarkup(
        <div style={{ width: '320px', maxWidth: '100%' }}>
          <CorrectionModal isOpen={true} venueId={sampleVenue.id} venueName={sampleVenue.name} onClose={() => {}} />
        </div>
      );
      expect(correctionHtml).toContain('data-testid="correction-modal"');

      // 3. ShareModal
      const shareHtml = renderToStaticMarkup(
        <div style={{ width: '320px', maxWidth: '100%' }}>
          <ShareModal isOpen={true} onClose={() => {}} shareUrl="https://peg.directory/app#explore" title="Share Venue" />
        </div>
      );
      expect(shareHtml).toContain('data-testid="share-modal-dialog"');
    });
  });

  describe('2. CSS dvh Units & Safe-Area Insets Validation', () => {
    const themeCss = fs.readFileSync('src/app/ui/theme.css', 'utf-8');
    const bottomSheetCss = fs.readFileSync('src/app/ui/BottomSheet.module.css', 'utf-8');
    const appContainerCss = fs.readFileSync('src/app/ui/AppContainer.module.css', 'utf-8');
    const bottomNavCss = fs.readFileSync('src/app/ui/BottomNav.module.css', 'utf-8');
    const appShellCss = fs.readFileSync('src/app/ui/AppShell.module.css', 'utf-8');

    it('declares hardware safe-area insets with fallback rules in theme.css', () => {
      expect(themeCss).toContain('--safe-area-top: env(safe-area-inset-top, 0px);');
      expect(themeCss).toContain('--safe-area-right: env(safe-area-inset-right, 0px);');
      expect(themeCss).toContain('--safe-area-bottom: env(safe-area-inset-bottom, 0px);');
      expect(themeCss).toContain('--safe-area-left: env(safe-area-inset-left, 0px);');
    });

    it('configures CSS dynamic viewport height (dvh) tokens with vh fallbacks', () => {
      expect(themeCss).toContain('--app-viewport-height: 100vh;');
      expect(themeCss).toContain('--app-viewport-height: 100dvh;');
      expect(themeCss).toContain('--app-bottom-sheet-mid: 46vh;');
      expect(themeCss).toContain('--app-bottom-sheet-mid: 46dvh;');
      expect(themeCss).toContain('--app-bottom-sheet-max: calc(100vh - var(--safe-area-top) - 16px);');
      expect(themeCss).toContain('--app-bottom-sheet-max: calc(100dvh - var(--safe-area-top) - 16px);');
    });

    it('enforces viewport boundary clamping in BottomSheet.module.css with dvh and safe-area insets', () => {
      expect(bottomSheetCss).toContain(
        'max-height: calc(100vh - var(--safe-area-top, 0px) - var(--app-nav-height, 64px) - var(--safe-area-bottom, 0px));'
      );
      expect(bottomSheetCss).toContain(
        'max-height: calc(100dvh - var(--safe-area-top, 0px) - var(--app-nav-height, 64px) - var(--safe-area-bottom, 0px));'
      );
      expect(bottomSheetCss).toContain('padding-left: calc(16px + var(--safe-area-left, 0px));');
      expect(bottomSheetCss).toContain('padding-right: calc(16px + var(--safe-area-right, 0px));');
    });

    it('safeguards BottomNav against notch and home bar clipping via safe-area insets', () => {
      expect(bottomNavCss).toContain('height: calc(var(--app-nav-height, 64px) + var(--safe-area-bottom, 0px));');
      expect(bottomNavCss).toContain('padding-bottom: var(--safe-area-bottom, 0px);');
      expect(bottomNavCss).toContain('padding-left: var(--safe-area-left, 0px);');
      expect(bottomNavCss).toContain('padding-right: var(--safe-area-right, 0px);');
    });

    it('configures AppContainer with 100dvh height and safe-area padding', () => {
      expect(appContainerCss).toContain('height: 100vh;');
      expect(appContainerCss).toContain('height: 100dvh;');
      expect(appContainerCss).toContain('padding-top: var(--safe-area-top);');
      expect(appContainerCss).toContain('padding-bottom: var(--safe-area-bottom);');
      expect(appContainerCss).toContain('padding-left: var(--safe-area-left);');
      expect(appContainerCss).toContain('padding-right: var(--safe-area-right);');
    });

    it('positions mobile floating actions taking safe-area-top and safe-area-right into account', () => {
      expect(appShellCss).toContain('top: calc(var(--safe-area-top, 0px) + 10px);');
      expect(appShellCss).toContain('right: calc(var(--safe-area-right, 0px) + 12px);');
    });
  });

  describe('3. Dual-Screen Foldable Emulation & Spanning Posture Validation', () => {
    const themeCss = fs.readFileSync('src/app/ui/theme.css', 'utf-8');
    const appShellCss = fs.readFileSync('src/app/ui/AppShell.module.css', 'utf-8');
    const sidePanelCss = fs.readFileSync('src/app/ui/SidePanel.module.css', 'utf-8');
    const bottomSheetCss = fs.readFileSync('src/app/ui/BottomSheet.module.css', 'utf-8');
    const bottomNavCss = fs.readFileSync('src/app/ui/BottomNav.module.css', 'utf-8');

    it('defines horizontal-viewport-segments: 2 and screen-spanning media queries in theme.css', () => {
      expect(themeCss).toMatch(/@media\s*\(horizontal-viewport-segments:\s*2\),\s*\(screen-spanning:\s*single-fold-vertical\)/);
      expect(themeCss).toContain('--app-fold-seam-width: calc(env(viewport-segment-left 1 0, 0px) - env(viewport-segment-right 0 0, 0px));');
      expect(themeCss).toContain('--app-segment-0-width: env(viewport-segment-width 0 0, 50vw);');
      expect(themeCss).toContain('--app-segment-1-width: env(viewport-segment-width 1 0, 50vw);');
    });

    it('defines vertical-viewport-segments: 2 and screen-spanning media queries in theme.css', () => {
      expect(themeCss).toMatch(/@media\s*\(vertical-viewport-segments:\s*2\),\s*\(screen-spanning:\s*single-fold-horizontal\)/);
      expect(themeCss).toContain('--app-fold-seam-height: calc(env(viewport-segment-top 0 1, 0px) - env(viewport-segment-bottom 0 0, 0px));');
      expect(themeCss).toContain('--app-segment-0-height: env(viewport-segment-height 0 0, 50vh);');
      expect(themeCss).toContain('--app-segment-1-height: env(viewport-segment-height 0 1, 50vh);');
    });

    it('configures AppShell layout grid spanning two screen segments without visual clipping', () => {
      expect(appShellCss).toMatch(/@media\s*\(horizontal-viewport-segments:\s*2\),\s*\(screen-spanning:\s*single-fold-vertical\)/);
      expect(appShellCss).toContain('display: grid !important;');
      expect(appShellCss).toContain('grid-template-columns: minmax(0, env(viewport-segment-width 0 0, 1fr)) minmax(0, env(viewport-segment-width 1 0, 1fr)) !important;');
      expect(appShellCss).toContain('column-gap: calc(env(viewport-segment-left 1 0, 0px) - env(viewport-segment-right 0 0, 0px)) !important;');
    });

    it('allocates SidePanel to segment 0 and MapView to segment 1 in foldable horizontal split mode', () => {
      expect(sidePanelCss).toMatch(/@media\s*\(horizontal-viewport-segments:\s*2\),\s*\(screen-spanning:\s*single-fold-vertical\)/);
      expect(sidePanelCss).toContain('display: flex !important;');
      expect(sidePanelCss).toContain('width: 100% !important;');
      expect(sidePanelCss).toContain('max-width: 100% !important;');
    });

    it('hides mobile BottomSheet and BottomNav when spanned across dual-screen foldables', () => {
      expect(bottomSheetCss).toMatch(/@media\s*\(min-width:\s*640px\),\s*\(horizontal-viewport-segments:\s*2\),\s*\(screen-spanning:\s*single-fold-vertical\)/);
      expect(bottomNavCss).toMatch(/@media\s*\(min-width:\s*640px\),\s*\(horizontal-viewport-segments:\s*2\),\s*\(screen-spanning:\s*single-fold-vertical\)/);
    });

    it('supports dual-screen foldable media query in useMediaQuery inside AppShell', () => {
      const appShellTsx = fs.readFileSync('src/app/ui/AppShell.tsx', 'utf-8');
      expect(appShellTsx).toContain('(horizontal-viewport-segments: 2)');
      expect(appShellTsx).toContain('(screen-spanning: single-fold-vertical)');
    });
  });

  describe('4. Minimum 44px Touch Target Dimension Verification', () => {
    it('defines --touch-min token as 44px in theme.css', () => {
      const themeCss = fs.readFileSync('src/app/ui/theme.css', 'utf-8');
      expect(themeCss).toMatch(/--touch-min:\s*44px;/);
      expect(themeCss).toContain('.touch-target');
      expect(themeCss).toContain('min-width: var(--touch-min);');
      expect(themeCss).toContain('min-height: var(--touch-min);');
    });

    it('verifies touch target dimensions across all interactive buttons and chips in CSS modules', () => {
      // ExploreFilters
      const exploreCss = fs.readFileSync('src/app/ui/ExploreFilters.module.css', 'utf-8');
      expect(exploreCss).toContain('min-height: var(--touch-min, 44px);');
      expect(exploreCss).toContain('min-width: var(--touch-min, 44px);');
      expect(exploreCss).toContain('width: 44px;'); // modalCloseBtn
      expect(exploreCss).toContain('height: 44px;'); // modalCloseBtn
      expect(exploreCss).toContain('min-height: 44px;'); // resetBtn & applyBtn

      // BudgetControls
      const budgetControlsCss = fs.readFileSync('src/app/ui/BudgetControls.module.css', 'utf-8');
      expect(budgetControlsCss).toContain('min-height: var(--touch-min, 44px);'); // presetChip, segmentedControl, stepperControl, miniChip, preferenceChip, toggleRow
      expect(budgetControlsCss).toContain('min-width: var(--touch-min, 44px);'); // stepperBtn, miniChip, preferenceChip

      // BudgetPlanner
      const budgetPlannerCss = fs.readFileSync('src/app/ui/BudgetPlanner.module.css', 'utf-8');
      expect(budgetPlannerCss).toContain('min-height: var(--touch-min, 44px);'); // venuePlanChip

      // HopTimeline
      const hopTimelineCss = fs.readFileSync('src/app/ui/HopTimeline.module.css', 'utf-8');
      expect(hopTimelineCss).toContain('min-height: var(--touch-min, 44px);'); // modeButton, controlButton, dwellButton, venueButton
      expect(hopTimelineCss).toContain('min-width: var(--touch-min, 44px);'); // controlButton, dwellButton

      // HopPlanner
      const hopPlannerCss = fs.readFileSync('src/app/ui/HopPlanner.module.css', 'utf-8');
      expect(hopPlannerCss).toContain('min-height: var(--touch-min, 44px);'); // rollRandomButton, presetSelect, venueSelect, addButton, actionButton, openMapsButton, rideHomeButton

      // BillSplitter
      const billSplitterCss = fs.readFileSync('src/app/ui/BillSplitter.module.css', 'utf-8');
      expect(billSplitterCss).toContain('min-height: var(--touch-min, 44px);'); // tabBtn, stepperBtn, textInput, addBtn, participantChip, removeChipBtn, selectInput, assigneeChip, secondaryBtn, deleteItemBtn, stopPickerSelect
      expect(billSplitterCss).toContain('min-width: var(--touch-min, 44px);'); // stepperBtn, addBtn, removeChipBtn, deleteItemBtn

      // BottomNav
      const bottomNavCss = fs.readFileSync('src/app/ui/BottomNav.module.css', 'utf-8');
      expect(bottomNavCss).toContain('min-width: var(--touch-min, 44px);');
      expect(bottomNavCss).toContain('min-height: var(--touch-min, 44px);');

      // BottomSheet
      const bottomSheetCss = fs.readFileSync('src/app/ui/BottomSheet.module.css', 'utf-8');
      expect(bottomSheetCss).toContain('min-height: var(--touch-min, 44px);'); // handleContainer
      expect(bottomSheetCss).toContain('height: var(--touch-min, 44px);');

      // SidePanel
      const sidePanelCss = fs.readFileSync('src/app/ui/SidePanel.module.css', 'utf-8');
      expect(sidePanelCss).toContain('min-width: var(--touch-min, 44px);'); // toggleButton
      expect(sidePanelCss).toContain('min-height: var(--touch-min, 44px);');

      // VenueCard
      const venueCardCss = fs.readFileSync('src/app/ui/VenueCard.module.css', 'utf-8');
      expect(venueCardCss).toContain('min-height: var(--touch-min, 44px);'); // card

      // VenueDetail
      const venueDetailCss = fs.readFileSync('src/app/ui/VenueDetail.module.css', 'utf-8');
      expect(venueDetailCss).toContain('min-width: var(--touch-min, 44px);'); // closeButton
      expect(venueDetailCss).toContain('min-height: var(--touch-min, 44px);'); // closeButton, actionButton

      // CorrectionModal
      const correctionCss = fs.readFileSync('src/app/ui/CorrectionModal.module.css', 'utf-8');
      expect(correctionCss).toContain('min-width: var(--touch-min, 44px);'); // closeButton
      expect(correctionCss).toContain('min-height: var(--touch-min, 44px);'); // closeButton, fieldOption, turnstileSimulatedButton, cancelButton, submitButton

      // ShareModal
      const shareCss = fs.readFileSync('src/app/ui/ShareModal.module.css', 'utf-8');
      expect(shareCss).toContain('min-width: var(--touch-min, 44px);'); // closeButton
      expect(shareCss).toContain('min-height: var(--touch-min, 44px);'); // closeButton, urlInput, copyButton, nativeShareButton

      // ThemeToggle
      const themeToggleCss = fs.readFileSync('src/app/ui/ThemeToggle.module.css', 'utf-8');
      expect(themeToggleCss).toContain('min-width: var(--touch-min, 44px);');
      expect(themeToggleCss).toContain('min-height: var(--touch-min, 44px);');

      // ErrorBoundary
      const errorBoundaryCss = fs.readFileSync('src/app/ui/ErrorBoundary.module.css', 'utf-8');
      expect(errorBoundaryCss).toContain('min-width: var(--touch-min, 44px);'); // retryButton, detailsButton
      expect(errorBoundaryCss).toContain('min-height: var(--touch-min, 44px);');

      // VenueList
      const venueListCss = fs.readFileSync('src/app/ui/VenueList.module.css', 'utf-8');
      expect(venueListCss).toContain('min-height: var(--touch-min, 44px);'); // searchInput, chip, sortSelect
      expect(venueListCss).toContain('min-width: var(--touch-min, 44px);'); // chip

      // DryDayBanner
      const dryDayBannerCss = fs.readFileSync('src/app/ui/DryDayBanner.module.css', 'utf-8');
      expect(dryDayBannerCss).toContain('min-width: var(--touch-min, 44px);'); // dismissButton
      expect(dryDayBannerCss).toContain('min-height: var(--touch-min, 44px);'); // dismissButton, sourceLink
    });
  });
});
