import fs from 'node:fs';
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { BottomSheet } from './BottomSheet';
import { isolateSheetEvents } from './snapCalculations';

describe('BottomSheet component specifications & rendering', () => {
  it('renders with region role, bottom sheet aria-label and default mid snap', () => {
    const html = renderToStaticMarkup(
      <BottomSheet defaultSnap="mid">
        <div data-testid="sheet-inner">Sheet Body</div>
      </BottomSheet>
    );

    expect(html).toContain('role="region"');
    expect(html).toContain('aria-label="Bottom Sheet"');
    expect(html).toContain('data-snap="mid"');
    expect(html).toContain('data-testid="bottom-sheet"');
    expect(html).toContain('data-testid="sheet-inner"');
    expect(html).toContain('Sheet Body');
  });

  it('renders accessible drag handle button with tabIndex 0', () => {
    const html = renderToStaticMarkup(<BottomSheet snap="mid" />);

    expect(html).toContain('data-testid="bottom-sheet-handle"');
    expect(html).toContain('role="button"');
    expect(html).toContain('tabindex="0"');
    expect(html).toContain('aria-label="Bottom sheet drag handle');
  });

  it('renders custom header content when provided', () => {
    const html = renderToStaticMarkup(
      <BottomSheet header={<div data-testid="custom-header">Search Header</div>} />
    );

    expect(html).toContain('data-testid="custom-header"');
    expect(html).toContain('Search Header');
  });

  it('applies calculated translateY style based on snap prop', () => {
    // 1. snap="full"
    const htmlFull = renderToStaticMarkup(<BottomSheet snap="full" />);
    expect(htmlFull).toContain('data-snap="full"');
    expect(htmlFull).toContain('transform:translateY(0px)');

    // 2. snap="peek"
    const htmlPeek = renderToStaticMarkup(<BottomSheet snap="peek" />);
    expect(htmlPeek).toContain('data-snap="peek"');
    expect(htmlPeek).toMatch(/transform:translateY\(\d+px\)/);
  });

  it('supports custom bottomOffset prop', () => {
    const html = renderToStaticMarkup(<BottomSheet bottomOffset={72} />);
    expect(html).toContain('bottom:72px');
  });
});

describe('BottomSheet event isolation and interaction mechanics', () => {
  it('prevents event propagation on pointer down and touch to isolate underlying map', () => {
    const mockEvent = {
      stopPropagation: vi.fn(),
    };

    isolateSheetEvents(mockEvent);
    expect(mockEvent.stopPropagation).toHaveBeenCalledTimes(1);
  });
});

describe('BottomSheet CSS styling and design tokens', () => {
  const css = fs.readFileSync('src/app/ui/BottomSheet.module.css', 'utf-8');

  it('uses app-z-sheet token for proper stacking above map layer', () => {
    expect(css).toContain('z-index: var(--app-z-sheet, 20);');
  });

  it('enforces minimum 44px touch target on drag handle container', () => {
    expect(css).toContain('min-height: var(--touch-min, 44px);');
    expect(css).toContain('height: var(--touch-min, 44px);');
  });

  it('applies touch-action none on drag handle to prevent native page scrolling', () => {
    expect(css).toContain('touch-action: none;');
  });

  it('uses hardware-accelerated transform transition and disables it during active dragging', () => {
    expect(css).toContain('will-change: transform;');
    expect(css).toContain('transition: transform 0.28s cubic-bezier(0.2, 0.9, 0.3, 1);');
    expect(css).toContain('.dragging {');
    expect(css).toContain('transition: none !important;');
  });

  it('hides bottom sheet on tablet and desktop viewports (>=640px)', () => {
    expect(css).toMatch(/@media\s*\(min-width:\s*640px\)/);
    expect(css).toContain('display: none !important;');
  });

  it('contains strictly zero Tailwind CSS utility classes or directives', () => {
    expect(css).not.toContain('@tailwind');
    expect(css).not.toContain('@apply');
  });
});
