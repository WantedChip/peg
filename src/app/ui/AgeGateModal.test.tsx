import fs from 'node:fs';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { AgeGateModal } from './AgeGateModal';
import {
  DEFAULT_AGE_GATE_STORAGE_KEY,
  isAgeGateAccepted,
  setAgeGateAccepted,
} from './ageGateUtils';

describe('AgeGateModal Component (v0.9.3)', () => {
  const originalWindow = (globalThis as unknown as { window?: unknown }).window;
  const originalLocalStorage = (globalThis as unknown as { localStorage?: unknown }).localStorage;

  let storageMap: Record<string, string> = {};

  beforeEach(() => {
    storageMap = {};

    const mockStorage = {
      getItem: vi.fn((key: string) => storageMap[key] ?? null),
      setItem: vi.fn((key: string, val: string) => {
        storageMap[key] = val;
      }),
      removeItem: vi.fn((key: string) => {
        delete storageMap[key];
      }),
      clear: vi.fn(() => {
        storageMap = {};
      }),
    };

    (globalThis as unknown as { window: unknown }).window = {
      localStorage: mockStorage,
    };
    (globalThis as unknown as { localStorage: unknown }).localStorage = mockStorage;
  });

  afterEach(() => {
    (globalThis as unknown as { window?: unknown }).window = originalWindow;
    (globalThis as unknown as { localStorage?: unknown }).localStorage = originalLocalStorage;
    vi.clearAllMocks();
  });

  describe('Static & SSR Markup Validation', () => {
    it('renders closed by default under SSR without forced state', () => {
      const html = renderToStaticMarkup(<AgeGateModal />);
      expect(html).toBe('');
    });

    it('renders full modal structure when forceShow={true}', () => {
      const html = renderToStaticMarkup(<AgeGateModal forceShow={true} />);

      expect(html).toContain('data-testid="age-gate-modal"');
      expect(html).toContain('data-testid="age-gate-backdrop"');
      expect(html).toContain('role="dialog"');
      expect(html).toContain('aria-modal="true"');
      expect(html).toContain('aria-labelledby="age-gate-title"');
      expect(html).toContain('aria-describedby="age-gate-description"');
      expect(html).toContain('Legal Drinking Age Confirmation');
      expect(html).toContain('AGE VERIFICATION');
    });

    it('displays Maharashtra drinking age thresholds (21+ beer/wine, 25+ spirits)', () => {
      const html = renderToStaticMarkup(<AgeGateModal forceShow={true} />);

      expect(html).toContain('In Maharashtra, the legal drinking age is');
      expect(html).toContain('21 years of age');
      expect(html).toContain('mild beer and wine');
      expect(html).toContain('25 years of age');
      expect(html).toContain('spirits and hard liquor');
      expect(html).toContain('Bombay Prohibition Act');
    });

    it('displays the exact standard legal disclaimer', () => {
      const html = renderToStaticMarkup(<AgeGateModal forceShow={true} />);

      expect(html).toContain('data-testid="age-gate-standard-disclaimer"');
      expect(html).toContain(
        'Prices are indicative and may vary by venue. Timings and dry days can change. Please confirm with the venue. Drink responsibly; never drink and drive.'
      );
    });

    it('displays responsible drinking and Section 185 Motor Vehicles Act notice', () => {
      const html = renderToStaticMarkup(<AgeGateModal forceShow={true} />);

      expect(html).toContain('Section 185 of the Motor Vehicles Act');
      expect(html).toContain('Zero Tolerance');
      expect(html).toContain('Always plan your ride home');
    });

    it('contains non-transactional clarification note', () => {
      const html = renderToStaticMarkup(<AgeGateModal forceShow={true} />);

      expect(html).toContain('PEG does not sell, deliver, retail, or order alcohol');
    });

    it('renders primary acceptance and decline buttons with proper test IDs', () => {
      const html = renderToStaticMarkup(<AgeGateModal forceShow={true} />);

      expect(html).toContain('data-testid="age-gate-accept-btn"');
      expect(html).toContain('I am of legal drinking age (Enter PEG)');
      expect(html).toContain('data-testid="age-gate-decline-btn"');
      expect(html).toContain('I am under legal drinking age');
    });

    it('respects isOpen controlled prop when set to false', () => {
      const html = renderToStaticMarkup(<AgeGateModal isOpen={false} />);
      expect(html).toBe('');
    });

    it('respects isOpen controlled prop when set to true', () => {
      const html = renderToStaticMarkup(<AgeGateModal isOpen={true} />);
      expect(html).toContain('data-testid="age-gate-modal"');
    });
  });

  describe('LocalStorage Persistence Helpers (isAgeGateAccepted & setAgeGateAccepted)', () => {
    it('returns false when localStorage has no entry', () => {
      expect(isAgeGateAccepted()).toBe(false);
    });

    it('returns false when localStorage has invalid or non-true entry', () => {
      storageMap[DEFAULT_AGE_GATE_STORAGE_KEY] = 'false';
      expect(isAgeGateAccepted()).toBe(false);

      storageMap[DEFAULT_AGE_GATE_STORAGE_KEY] = 'null';
      expect(isAgeGateAccepted()).toBe(false);
    });

    it('returns true when localStorage contains "true"', () => {
      storageMap[DEFAULT_AGE_GATE_STORAGE_KEY] = 'true';
      expect(isAgeGateAccepted()).toBe(true);
    });

    it('persists acceptance cleanly using setAgeGateAccepted()', () => {
      expect(storageMap[DEFAULT_AGE_GATE_STORAGE_KEY]).toBeUndefined();
      setAgeGateAccepted();
      expect(storageMap[DEFAULT_AGE_GATE_STORAGE_KEY]).toBe('true');
      expect(isAgeGateAccepted()).toBe(true);
    });

    it('supports custom storage keys across checking and writing', () => {
      const customKey = 'custom_peg_age_gate';
      expect(isAgeGateAccepted(customKey)).toBe(false);

      setAgeGateAccepted(customKey);
      expect(storageMap[customKey]).toBe('true');
      expect(isAgeGateAccepted(customKey)).toBe(true);

      // Default key remains untouched
      expect(storageMap[DEFAULT_AGE_GATE_STORAGE_KEY]).toBeUndefined();
    });

    it('gracefully handles localStorage exceptions when storage is disabled', () => {
      const mockDisabledStorage = {
        getItem: vi.fn(() => {
          throw new Error('SecurityError: LocalStorage disabled');
        }),
        setItem: vi.fn(() => {
          throw new Error('SecurityError: LocalStorage disabled');
        }),
      };

      (globalThis as unknown as { window: unknown }).window = {
        localStorage: mockDisabledStorage,
      };
      (globalThis as unknown as { localStorage: unknown }).localStorage = mockDisabledStorage;

      expect(isAgeGateAccepted()).toBe(false);
      // setAgeGateAccepted should not throw
      expect(() => setAgeGateAccepted()).not.toThrow();
    });
  });

  describe('CSS Modules & Touch Target Compliance', () => {
    const css = fs.readFileSync('src/app/ui/AgeGateModal.module.css', 'utf-8');

    it('enforces 44px minimum touch targets on all interactive buttons', () => {
      expect(css).toContain('.acceptButton {');
      expect(css).toContain('min-height: var(--touch-min, 44px);');
      expect(css).toContain('.declineButton {');
      expect(css).toContain('.exitButton {');
      expect(css).toContain('.backButton {');
    });

    it('uses dynamic viewport units and safe-area insets', () => {
      expect(css).toContain('max-height: calc(100vh - 32px);');
      expect(css).toContain('max-height: calc(100dvh - 32px);');
      expect(css).toContain('var(--safe-area-top, 0px)');
      expect(css).toContain('var(--safe-area-bottom, 0px)');
    });

    it('strictly contains zero Tailwind CSS directives', () => {
      expect(css).not.toContain('@tailwind');
      expect(css).not.toContain('@apply');
    });
  });
});
