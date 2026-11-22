/**
 * src/app/ui/ShareModal.test.tsx
 *
 * Unit tests for ShareModal dialog component.
 */

import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ShareModal } from './ShareModal';
import type { SharedHopPlan, SharedBudgetPlan } from '../../core/shareLink';

describe('ShareModal component', () => {
  const sampleHopPlan: SharedHopPlan = {
    type: 'hop',
    venueIds: ['v_subko', 'v_effingut', 'v_bonobo'],
    zoneId: 'bandra-west',
    travelMode: 'walk',
  };

  it('renders nothing when isOpen is false', () => {
    const html = renderToStaticMarkup(
      <ShareModal isOpen={false} onClose={vi.fn()} plan={sampleHopPlan} />
    );
    expect(html).toBe('');
  });

  it('renders modal dialog with accessible ARIA semantics when isOpen is true', () => {
    const html = renderToStaticMarkup(
      <ShareModal isOpen={true} onClose={vi.fn()} plan={sampleHopPlan} />
    );

    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('aria-labelledby="share-modal-title"');
    expect(html).toContain('data-testid="share-modal"');
    expect(html).toContain('data-testid="share-modal-dialog"');
  });

  it('renders header with title, zero-exposure badge, and close button', () => {
    const html = renderToStaticMarkup(
      <ShareModal
        isOpen={true}
        onClose={vi.fn()}
        plan={sampleHopPlan}
        title="Share Pub Crawl"
      />
    );

    expect(html).toContain('Share Pub Crawl');
    expect(html).toContain('ZERO SERVER EXPOSURE');
    expect(html).toContain('ON-DEVICE HASH');
    expect(html).toContain('data-testid="share-modal-close-btn"');
    expect(html).toContain('aria-label="Close share dialog"');
  });

  it('renders shareable URL input with generated #plan= hash', () => {
    const html = renderToStaticMarkup(
      <ShareModal isOpen={true} onClose={vi.fn()} plan={sampleHopPlan} />
    );

    expect(html).toContain('data-testid="share-modal-url-input"');
    expect(html).toContain('#plan=v1.');
    expect(html).toContain('/app/hop');
  });

  it('renders Copy Link button and Web Share button', () => {
    const html = renderToStaticMarkup(
      <ShareModal isOpen={true} onClose={vi.fn()} plan={sampleHopPlan} />
    );

    expect(html).toContain('data-testid="share-modal-copy-btn"');
    expect(html).toContain('Copy');
    expect(html).toContain('data-testid="share-modal-native-share-btn"');
  });

  it('renders accessible SVG QR code section', () => {
    const html = renderToStaticMarkup(
      <ShareModal isOpen={true} onClose={vi.fn()} plan={sampleHopPlan} />
    );

    expect(html).toContain('data-testid="share-modal-qr-section"');
    expect(html).toContain('data-testid="share-modal-qr-wrapper"');
    expect(html).toContain('<svg');
    expect(html).toContain('role="img"');
    expect(html).toContain('Scan with your phone camera to open on mobile');
  });

  it('renders budget plan summary and budget route correctly', () => {
    const budgetPlan: SharedBudgetPlan = {
      type: 'budget',
      totalBudgetInr: 4500,
      people: 3,
    };

    const html = renderToStaticMarkup(
      <ShareModal isOpen={true} onClose={vi.fn()} plan={budgetPlan} />
    );

    expect(html).toContain('/app/budget#plan=v1.');
    expect(html).toContain('₹4,500');
    expect(html).toContain('3 people');
  });

  it('accepts explicit shareUrl override', () => {
    const customUrl = 'https://peg.mishrasoham.com/app/split#plan=v1.CUSTOM_SPLIT';

    const html = renderToStaticMarkup(
      <ShareModal
        isOpen={true}
        onClose={vi.fn()}
        shareUrl={customUrl}
        title="Custom Share"
      />
    );

    expect(html).toContain('value="https://peg.mishrasoham.com/app/split#plan=v1.CUSTOM_SPLIT"');
    expect(html).toContain('Custom Share');
  });
});
