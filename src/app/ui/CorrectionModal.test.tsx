import fs from 'node:fs';
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { CorrectionModal } from './CorrectionModal';

describe('CorrectionModal component specifications & rendering', () => {
  const defaultProps = {
    isOpen: true,
    onClose: vi.fn(),
    venueId: 'v_bandra_taproom',
    venueName: 'Doolally Taproom',
    turnstileSiteKey: '1x00000000000000000000AA',
  };

  it('renders nothing when isOpen is false', () => {
    const html = renderToStaticMarkup(<CorrectionModal {...defaultProps} isOpen={false} />);
    expect(html).toBe('');
  });

  it('renders modal dialog container with accessible attributes when isOpen is true', () => {
    const html = renderToStaticMarkup(<CorrectionModal {...defaultProps} />);

    expect(html).toContain('data-testid="correction-modal"');
    expect(html).toContain('data-testid="correction-dialog"');
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('aria-labelledby="correction-modal-title"');
  });

  it('renders title, venue badge, and close button with touch target attributes', () => {
    const html = renderToStaticMarkup(<CorrectionModal {...defaultProps} />);

    expect(html).toContain('data-testid="correction-title"');
    expect(html).toContain('Report a Correction');
    expect(html).toContain('data-testid="correction-venue-name"');
    expect(html).toContain('Doolally Taproom');
    expect(html).toContain('data-testid="correction-close-btn"');
    expect(html).toContain('aria-label="Close correction modal"');
  });

  it('renders field selector options for price, hours, and closed', () => {
    const html = renderToStaticMarkup(<CorrectionModal {...defaultProps} />);

    expect(html).toContain('role="radiogroup"');
    expect(html).toContain('data-testid="field-option-price"');
    expect(html).toContain('data-testid="field-option-hours"');
    expect(html).toContain('data-testid="field-option-closed"');

    // Default active field is price
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('Drink Prices');
    expect(html).toContain('Hours &amp; Timing');
    expect(html).toContain('Closed / Moved');
  });

  it('renders required suggested correction textarea and optional note/contact inputs', () => {
    const html = renderToStaticMarkup(<CorrectionModal {...defaultProps} />);

    expect(html).toContain('data-testid="correction-details-input"');
    expect(html).toContain('required=""');
    expect(html).toContain('data-testid="correction-note-input"');
    expect(html).toContain('data-testid="correction-contact-input"');
  });

  it('renders Turnstile anti-spam widget container and Cloudflare security label', () => {
    const html = renderToStaticMarkup(<CorrectionModal {...defaultProps} />);

    expect(html).toContain('data-testid="turnstile-container"');
    expect(html).toContain('data-testid="turnstile-widget"');
    expect(html).toContain('Protected by Cloudflare Turnstile');
    expect(html).toContain('data-testid="turnstile-mock-verify-btn"');
  });

  it('renders disabled submit button when initial form is unverified', () => {
    const html = renderToStaticMarkup(<CorrectionModal {...defaultProps} />);

    expect(html).toContain('data-testid="correction-cancel-btn"');
    expect(html).toContain('data-testid="correction-submit-btn"');
    expect(html).toContain('disabled=""');
    expect(html).toContain('Submit Correction');
  });

  it('adheres to CSS design tokens and minimum touch targets in module stylesheet', () => {
    const css = fs.readFileSync('src/app/ui/CorrectionModal.module.css', 'utf-8');

    // Color tokens
    expect(css).toContain('var(--app-surface');
    expect(css).toContain('var(--app-surface-elevated');
    expect(css).toContain('var(--app-surface-subtle');
    expect(css).toContain('var(--app-border');
    expect(css).toContain('var(--app-text');
    expect(css).toContain('var(--acid');
    expect(css).toContain('var(--coral');

    // Touch targets >= 44px
    expect(css).toContain('var(--touch-min, 44px)');

    // Success feedback view styles
    expect(css).toContain('.successView');
    expect(css).toContain('.statusPendingBadge');
    expect(css).toContain('.turnstileVerifiedBadge');
  });
});
