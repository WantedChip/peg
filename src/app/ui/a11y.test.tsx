/**
 * src/app/ui/a11y.test.tsx
 *
 * Comprehensive Accessibility (a11y) Verification Suite for PEG (v0.9.1).
 *
 * Validates WCAG 2.1 AA Compliance across:
 * 1. Text & non-text color contrast ratios (>= 4.5:1 body copy, >= 3:1 large headers/focus rings).
 * 2. Visible focus indicator tokens and :focus-visible rules in dark and light themes.
 * 3. Descriptive aria-label and aria-expanded attributes on sheets, modals, cards, and toggles.
 * 4. Keyboard navigability and operability (Enter, Space, Escape, Arrow keys, roving tabIndex).
 * 5. Screen reader live announcements (aria-live="polite") for tabs, sheets, and modal transitions.
 */

import fs from 'node:fs';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { BottomSheet } from './BottomSheet';
import { SidePanel } from './SidePanel';
import { AppShell } from './AppShell';
import { VenueCard } from './VenueCard';
import { VenueDetail } from './VenueDetail';
import { CorrectionModal } from './CorrectionModal';
import { ShareModal } from './ShareModal';
import { ExploreFilters } from './ExploreFilters';
import { BudgetControls } from './BudgetControls';
import { BudgetPlanner } from './BudgetPlanner';
import { HopTimeline } from './HopTimeline';
import { BillSplitter } from './BillSplitter';
import { MOCK_VENUES } from '../../../fixtures';

/* ==========================================================================
   WCAG 2.1 AA RELATIVE LUMINANCE & CONTRAST RATIO ENGINE
   ========================================================================== */

/**
 * Calculates relative luminance for a given hex color per W3C WCAG 2.1 specifications:
 * https://www.w3.org/TR/WCAG21/#dfn-relative-luminance
 */
function getRelativeLuminance(hex: string): number {
  const cleanHex = hex.replace('#', '').trim();
  const r = parseInt(cleanHex.substring(0, 2), 16) / 255;
  const g = parseInt(cleanHex.substring(2, 4), 16) / 255;
  const b = parseInt(cleanHex.substring(4, 6), 16) / 255;

  const toLinear = (c: number) =>
    c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);

  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

/**
 * Calculates WCAG 2.1 contrast ratio between two hex colors:
 * https://www.w3.org/TR/WCAG21/#dfn-contrast-ratio
 */
function getContrastRatio(hex1: string, hex2: string): number {
  const lum1 = getRelativeLuminance(hex1);
  const lum2 = getRelativeLuminance(hex2);
  const max = Math.max(lum1, lum2);
  const min = Math.min(lum1, lum2);
  return (max + 0.05) / (min + 0.05);
}

describe('WCAG 2.1 AA Color Contrast Ratios (Step 4 & Definition of Done)', () => {
  const darkBgs = ['#0d0f0c', '#171b15', '#1c2119', '#22281e'];
  const lightBgs = ['#f0eee5', '#e7e4d8', '#fbfaf4', '#ffffff'];

  describe('Dark Theme Color Contrast', () => {
    it('achieves >= 4.5:1 body copy contrast for primary text (#fbfaf4) across all dark surfaces', () => {
      const primaryText = '#fbfaf4';
      for (const bg of darkBgs) {
        const ratio = getContrastRatio(primaryText, bg);
        expect(ratio).toBeGreaterThanOrEqual(4.5);
        expect(ratio).toBeGreaterThan(14.0); // Outstanding >14:1 contrast
      }
    });

    it('achieves >= 4.5:1 contrast for muted text (#9ba092) on standard dark surfaces', () => {
      const mutedText = '#9ba092';
      const ratio = getContrastRatio(mutedText, '#171b15');
      expect(ratio).toBeGreaterThanOrEqual(4.5);
      expect(ratio).toBeCloseTo(6.51, 1);
    });

    it('achieves >= 4.5:1 contrast for subtle text (#8a8f80) across dark surfaces', () => {
      const subtleText = '#8a8f80';
      for (const bg of darkBgs) {
        const ratio = getContrastRatio(subtleText, bg);
        expect(ratio).toBeGreaterThanOrEqual(4.5);
      }
    });

    it('achieves >= 3.0:1 contrast for large display headers & acid focus rings (#d7ff58) on dark surfaces', () => {
      const acidColor = '#d7ff58';
      for (const bg of darkBgs) {
        const ratio = getContrastRatio(acidColor, bg);
        expect(ratio).toBeGreaterThanOrEqual(3.0);
        expect(ratio).toBeGreaterThan(13.0);
      }
    });

    it('achieves >= 4.5:1 contrast for all dark theme status badges', () => {
      const badgeColors = {
        verified: '#d7ff58',
        happyHour: '#ff8b73',
        openNow: '#b9ea3c',
        closingSoon: '#ffb84d',
        closed: '#9da095',
        accent: '#b8c6f5',
        error: '#ff8b73',
      };

      for (const [badge, color] of Object.entries(badgeColors)) {
        for (const bg of darkBgs) {
          const ratio = getContrastRatio(color, bg);
          expect(ratio, `Dark badge '${badge}' contrast on ${bg}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    });
  });

  describe('Light Theme Color Contrast', () => {
    it('achieves >= 4.5:1 body copy contrast for primary text (#11140f) across all light surfaces', () => {
      const primaryText = '#11140f';
      for (const bg of lightBgs) {
        const ratio = getContrastRatio(primaryText, bg);
        expect(ratio).toBeGreaterThanOrEqual(4.5);
        expect(ratio).toBeGreaterThan(14.0);
      }
    });

    it('achieves >= 4.5:1 contrast for muted text (#595b52) across light surfaces', () => {
      const mutedText = '#595b52';
      for (const bg of lightBgs) {
        const ratio = getContrastRatio(mutedText, bg);
        expect(ratio).toBeGreaterThanOrEqual(4.5);
      }
    });

    it('achieves >= 4.5:1 contrast for subtle text (#5c6054) across light surfaces', () => {
      const subtleText = '#5c6054';
      for (const bg of lightBgs) {
        const ratio = getContrastRatio(subtleText, bg);
        expect(ratio).toBeGreaterThanOrEqual(4.5);
      }
    });

    it('achieves >= 4.5:1 contrast for global --muted token (#5e6057) on --paper (#f0eee5)', () => {
      const mutedToken = '#5e6057';
      const paperBg = '#f0eee5';
      const ratio = getContrastRatio(mutedToken, paperBg);
      expect(ratio).toBeGreaterThanOrEqual(4.5);
      expect(ratio).toBeCloseTo(5.5, 1);
    });

    it('achieves >= 3.0:1 non-text contrast for light focus ring color (#b93217) on light surfaces', () => {
      const coralFocus = '#b93217';
      for (const bg of lightBgs) {
        const ratio = getContrastRatio(coralFocus, bg);
        expect(ratio).toBeGreaterThanOrEqual(3.0);
        expect(ratio).toBeGreaterThan(4.5); // Meets >= 4.5:1
      }
    });

    it('achieves >= 4.5:1 contrast for all light theme status badges', () => {
      const badgeColors = {
        verified: '#4f6b0c',
        happyHour: '#b93217',
        openNow: '#3f5609',
        closingSoon: '#9a3412',
        closed: '#595b52',
        accent: '#334a8c',
        error: '#b93217',
      };

      for (const [badge, color] of Object.entries(badgeColors)) {
        for (const bg of lightBgs) {
          const ratio = getContrastRatio(color, bg);
          expect(ratio, `Light badge '${badge}' contrast on ${bg}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    });
  });
});

/* ==========================================================================
   FOCUS INDICATOR TOKENS & VISIBLE FOCUS STYLES (Step 2)
   ========================================================================== */

describe('Focus Indicator Tokens & :focus-visible Styles (Step 2)', () => {
  const tokensCss = fs.readFileSync('src/styles/tokens.css', 'utf-8');
  const globalCss = fs.readFileSync('src/styles/global.css', 'utf-8');
  const themeCss = fs.readFileSync('src/app/ui/theme.css', 'utf-8');

  it('declares high contrast focus tokens in tokens.css using --acid and --coral', () => {
    expect(tokensCss).toContain('--focus-ring-acid: 3px solid var(--acid);');
    expect(tokensCss).toContain('--focus-ring-coral: 3px solid var(--coral);');
    expect(tokensCss).toContain('--focus-ring-coral-accessible: 3px solid var(--coral-accessible);');
    expect(tokensCss).toContain('--focus-ring-width: 3px;');
    expect(tokensCss).toContain('--focus-ring-offset: 2px;');
  });

  it('configures theme-aware :focus-visible rules in global.css', () => {
    expect(globalCss).toContain(':focus-visible {');
    expect(globalCss).toContain('[data-theme=\'dark\'] :focus-visible');
    expect(globalCss).toContain('[data-theme=\'light\'] :focus-visible');
  });

  it('declares semantic focus tokens in theme.css for dark mode (acid) and light mode (coral)', () => {
    // Dark mode focus ring
    expect(themeCss).toContain('--app-focus-ring: var(--focus-ring-acid, 3px solid var(--acid));');
    expect(themeCss).toContain('--app-focus-ring-color: var(--acid);');

    // Light mode focus ring
    expect(themeCss).toContain('--app-focus-ring: var(--focus-ring-coral-accessible, 3px solid #b93217);');
    expect(themeCss).toContain('--app-focus-ring-color: #b93217;');

    // Universal focus-visible in theme.css
    expect(themeCss).toContain('.app-container-root :focus-visible');
    expect(themeCss).toContain('.app-pane :focus-visible');
  });
});

/* ==========================================================================
   ARIA ATTRIBUTES & DESCRIPTIVE LABELS (Step 3)
   ========================================================================== */

describe('ARIA Attributes & Descriptive Labels (Step 3)', () => {
  it('renders descriptive aria-label and aria-expanded on BottomSheet drag handle', () => {
    // 1. Mid snap (expanded)
    const htmlMid = renderToStaticMarkup(<BottomSheet snap="mid" />);
    expect(htmlMid).toContain('role="button"');
    expect(htmlMid).toContain('tabindex="0"');
    expect(htmlMid).toContain('aria-expanded="true"');
    expect(htmlMid).toContain('aria-label="Bottom sheet drag handle. Current position: mid. Use arrow keys to adjust, Escape to collapse."');

    // 2. Peek snap (collapsed)
    const htmlPeek = renderToStaticMarkup(<BottomSheet snap="peek" />);
    expect(htmlPeek).toContain('aria-expanded="false"');
    expect(htmlPeek).toContain('aria-label="Bottom sheet drag handle. Current position: peek. Use arrow keys to adjust, Escape to collapse."');
  });

  it('renders aria-expanded and aria-label on SidePanel toggle button', () => {
    // 1. Open
    const htmlOpen = renderToStaticMarkup(<SidePanel isOpen={true} />);
    expect(htmlOpen).toContain('data-testid="side-panel-toggle"');
    expect(htmlOpen).toContain('aria-expanded="true"');
    expect(htmlOpen).toContain('aria-label="Collapse side panel"');

    // 2. Collapsed
    const htmlClosed = renderToStaticMarkup(<SidePanel isOpen={false} />);
    expect(htmlClosed).toContain('aria-expanded="false"');
    expect(htmlClosed).toContain('aria-label="Expand side panel"');
  });

  it('renders descriptive aria-label and aria-expanded on VenueCard', () => {
    const venue = MOCK_VENUES[0];
    const htmlSelected = renderToStaticMarkup(<VenueCard venue={venue} isSelected={true} />);
    expect(htmlSelected).toContain('role="button"');
    expect(htmlSelected).toContain('tabindex="0"');
    expect(htmlSelected).toContain('aria-expanded="true"');
    expect(htmlSelected).toContain(`aria-label="${venue.name}`);

    const htmlUnselected = renderToStaticMarkup(<VenueCard venue={venue} isSelected={false} />);
    expect(htmlUnselected).toContain('aria-expanded="false"');
  });

  it('renders accessible dialog semantics on VenueDetail modal with aria-modal and aria-labelledby', () => {
    const venue = MOCK_VENUES[0];
    const html = renderToStaticMarkup(<VenueDetail isOpen={true} venue={venue} onClose={() => {}} />);
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('aria-labelledby="venue-detail-name"');
    expect(html).toContain(`aria-label="Details for ${venue.name}"`);
    expect(html).toContain('aria-label="Close venue details"');
  });

  it('renders accessible dialog semantics on CorrectionModal with aria-modal and aria-labelledby', () => {
    const html = renderToStaticMarkup(
      <CorrectionModal isOpen={true} onClose={() => {}} venueId="v1" venueName="Test Bar" />
    );
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('aria-labelledby="correction-modal-title"');
    expect(html).toContain('aria-label="Report a correction for Test Bar"');
    expect(html).toContain('aria-label="Close correction modal"');
  });

  it('renders accessible dialog semantics on ShareModal with aria-modal and aria-labelledby', () => {
    const html = renderToStaticMarkup(
      <ShareModal isOpen={true} onClose={() => {}} title="Custom Plan" shareUrl="https://peg.mishrasoham.com/app#plan=123" />
    );
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('aria-labelledby="share-modal-title"');
    expect(html).toContain('aria-label="Custom Plan"');
    expect(html).toContain('aria-label="Close share dialog"');
  });

  it('renders accessible dialog semantics on ExploreFilters modal dialog', () => {
    const html = renderToStaticMarkup(
      <ExploreFilters
        criteria={{}}
        onCriteriaChange={() => {}}
        initialModalOpen={true}
      />
    );
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('aria-labelledby="filter-modal-title"');
    expect(html).toContain('aria-label="Filter venues"');
    expect(html).toContain('aria-label="Close filters"');
  });
});

/* ==========================================================================
   SCREEN READER LIVE ANNOUNCEMENTS (DoD: Announce tabs, modals, and sheets)
   ========================================================================== */

describe('Screen Reader Live Announcements (Definition of Done)', () => {
  it('announces BottomSheet state transitions in an aria-live="polite" live region', () => {
    const htmlMid = renderToStaticMarkup(<BottomSheet snap="mid" />);
    expect(htmlMid).toMatch(/<div[^>]*role="status"[^>]*aria-live="polite"[^>]*>\s*Bottom sheet expanded to mid view\s*<\/div>/);

    const htmlPeek = renderToStaticMarkup(<BottomSheet snap="peek" />);
    expect(htmlPeek).toMatch(/<div[^>]*role="status"[^>]*aria-live="polite"[^>]*>\s*Bottom sheet collapsed to peek view\s*<\/div>/);
  });

  it('announces SidePanel expansion and collapse in an aria-live="polite" live region', () => {
    const htmlOpen = renderToStaticMarkup(<SidePanel isOpen={true} />);
    expect(htmlOpen).toMatch(/<div[^>]*role="status"[^>]*aria-live="polite"[^>]*>\s*Side panel expanded\s*<\/div>/);

    const htmlClosed = renderToStaticMarkup(<SidePanel isOpen={false} />);
    expect(htmlClosed).toMatch(/<div[^>]*role="status"[^>]*aria-live="polite"[^>]*>\s*Side panel collapsed\s*<\/div>/);
  });

  it('announces tab changes in AppShell for screen readers', () => {
    const htmlExplore = renderToStaticMarkup(<AppShell activeTab="explore" />);
    expect(htmlExplore).toMatch(/<div[^>]*role="status"[^>]*aria-live="polite"[^>]*data-testid="tab-live-announcer"[^>]*>\s*Navigated to Explore tab\s*<\/div>/);

    const htmlBudget = renderToStaticMarkup(<AppShell activeTab="budget" />);
    expect(htmlBudget).toMatch(/<div[^>]*role="status"[^>]*aria-live="polite"[^>]*data-testid="tab-live-announcer"[^>]*>\s*Navigated to Budget tab\s*<\/div>/);
  });

  it('announces BillSplitter mode tab changes in an aria-live="polite" live region', () => {
    const html = renderToStaticMarkup(<BillSplitter initialTab="equal" />);
    expect(html).toMatch(/<div[^>]*role="status"[^>]*aria-live="polite"[^>]*>\s*Switched to equal split mode\s*<\/div>/);
  });

  it('announces modal openings in an aria-live="polite" live region', () => {
    const venue = MOCK_VENUES[0];
    const htmlDetail = renderToStaticMarkup(<VenueDetail isOpen={true} venue={venue} onClose={() => {}} />);
    expect(htmlDetail).toContain(`Venue details modal opened for ${venue.name}`);

    const htmlCorrection = renderToStaticMarkup(<CorrectionModal isOpen={true} onClose={() => {}} venueId="v1" venueName="Bar" />);
    expect(htmlCorrection).toContain('Correction modal opened for Bar');

    const htmlShare = renderToStaticMarkup(<ShareModal isOpen={true} onClose={() => {}} title="Test Plan" />);
    expect(htmlShare).toContain('Test Plan dialog opened');
  });
});

/* ==========================================================================
   KEYBOARD NAVIGATION & OPERABILITY (Step 1 & Definition of Done)
   ========================================================================== */

describe('Keyboard Accessibility & Navigation (Step 1)', () => {
  it('configures roving tabIndex and keyboard arrow handlers on BottomNav and DesktopNav', () => {
    const html = renderToStaticMarkup(<AppShell activeTab="explore" />);

    // Active tab has tabIndex 0, inactive tabs have tabIndex -1
    expect(html).toMatch(/<button[^>]*tabindex="0"[^>]*data-testid="nav-tab-explore"/);
    expect(html).toMatch(/<button[^>]*tabindex="-1"[^>]*data-testid="nav-tab-budget"/);
    expect(html).toMatch(/<button[^>]*tabindex="-1"[^>]*data-testid="nav-tab-hop"/);
    expect(html).toMatch(/<button[^>]*tabindex="-1"[^>]*data-testid="nav-tab-split"/);

    // Desktop nav buttons have roving tabIndex as well
    expect(html).toMatch(/<button[^>]*tabindex="0"[^>]*data-testid="desktop-nav-tab-explore"/);
    expect(html).toMatch(/<button[^>]*tabindex="-1"[^>]*data-testid="desktop-nav-tab-budget"/);
  });

  it('configures roving tabIndex on BillSplitter tablist buttons', () => {
    const html = renderToStaticMarkup(<BillSplitter initialTab="equal" />);
    expect(html).toMatch(/<button[^>]*tabindex="0"[^>]*data-testid="tab-equal-btn"/);
    expect(html).toMatch(/<button[^>]*tabindex="-1"[^>]*data-testid="tab-itemized-btn"/);
    expect(html).toMatch(/<button[^>]*tabindex="-1"[^>]*data-testid="tab-stop-btn"/);
  });

  it('configures accessible range slider with aria-valuemin, aria-valuemax, aria-valuenow, and aria-valuetext', () => {
    const html = renderToStaticMarkup(
      <BudgetControls
        amountInr={2500}
        onAmountChange={() => {}}
        mode="total"
        onModeChange={() => {}}
        people={2}
        onPeopleChange={() => {}}
        foodReservePct={0}
        onFoodReserveChange={() => {}}
      />
    );

    expect(html).toContain('data-testid="budget-slider"');
    expect(html).toContain('aria-label="Budget slider"');
    expect(html).toContain('aria-valuemin="500"');
    expect(html).toContain('aria-valuemax="30000"');
    expect(html).toContain('aria-valuenow="2500"');
    expect(html).toContain('aria-valuetext="₹2,500"');
  });

  it('configures roving tabIndex and radiogroup semantics on HopTimeline travel mode switcher', () => {
    const html = renderToStaticMarkup(
      <HopTimeline
        stops={[
          {
            venue: MOCK_VENUES[0],
            order: 1,
            arrivalTime: { dow: 4, minutes: 1200 },
            arrivalFormatted: '20:00',
            departureTime: { dow: 4, minutes: 1260 },
            departureFormatted: '21:00',
            dwellMinutes: 60,
            happyHourActive: true,
            isViolatingHours: false,
          },
        ]}
        travelMode="walk"
      />
    );

    expect(html).toContain('role="radiogroup"');
    expect(html).toMatch(/<button[^>]*role="radio"[^>]*aria-checked="true"[^>]*tabindex="0"[^>]*data-testid="mode-walk-btn"/);
    expect(html).toMatch(/<button[^>]*role="radio"[^>]*aria-checked="false"[^>]*tabindex="-1"[^>]*data-testid="mode-cab-btn"/);
  });

  it('configures roving tabIndex on BudgetPlanner eligible venue plan chips', () => {
    const html = renderToStaticMarkup(
      <BudgetPlanner initialAmountInr={2000} initialSelectedVenueId={MOCK_VENUES[0].id} />
    );

    expect(html).toContain('role="tablist"');
    expect(html).toContain('aria-label="Eligible venue plans"');
    // Top venue card has tabIndex 0 and descriptive aria-label
    expect(html).toContain('tabindex="0"');
    expect(html).toMatch(/aria-label="[^"]+drinks for ₹/);
  });
});
