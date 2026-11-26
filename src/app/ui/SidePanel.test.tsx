import fs from 'node:fs';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { SidePanel } from './SidePanel';

describe('SidePanel component specifications & rendering', () => {
  it('renders complementary landmark role and accessible panel label', () => {
    const html = renderToStaticMarkup(
      <SidePanel title="PEG Desktop Sidebar">
        <div data-testid="panel-child">Panel Content</div>
      </SidePanel>
    );

    expect(html).toContain('role="complementary"');
    expect(html).toContain('aria-label="PEG Desktop Sidebar"');
    expect(html).toContain('data-testid="side-panel"');
    expect(html).toContain('data-testid="panel-child"');
    expect(html).toContain('Panel Content');
  });

  it('renders open by default with default 380px width and aria-expanded true', () => {
    const html = renderToStaticMarkup(<SidePanel />);

    expect(html).toContain('data-open="true"');
    expect(html).toContain('width:380px');
    expect(html).toContain('data-testid="side-panel-toggle"');
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('aria-label="Collapse side panel"');
  });

  it('renders collapsed state when isOpen={false} with width 0 and aria-expanded false', () => {
    const html = renderToStaticMarkup(<SidePanel isOpen={false} />);

    expect(html).toContain('data-open="false"');
    expect(html).toContain('width:0px');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('aria-label="Expand side panel"');
  });

  it('supports custom width within desktop 360px-400px specification range', () => {
    const html360 = renderToStaticMarkup(<SidePanel width={360} />);
    expect(html360).toContain('width:360px');

    const html400 = renderToStaticMarkup(<SidePanel width={400} />);
    expect(html400).toContain('width:400px');
  });

  it('renders custom header content when provided', () => {
    const html = renderToStaticMarkup(
      <SidePanel header={<div data-testid="custom-tabs">Desktop Nav Tabs</div>} />
    );

    expect(html).toContain('data-testid="custom-tabs"');
    expect(html).toContain('Desktop Nav Tabs');
  });

  it('accepts custom className and data-testid overrides', () => {
    const html = renderToStaticMarkup(
      <SidePanel className="custom-panel-class" data-testid="custom-side-panel" />
    );

    expect(html).toContain('custom-panel-class');
    expect(html).toContain('data-testid="custom-side-panel"');
  });

  it('renders PEG brand mark, THE NIGHT GUIDE micro-label, and home Link when inside Router', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <SidePanel title="PEG" />
      </MemoryRouter>
    );

    expect(html).toContain('href="/"');
    expect(html).toContain('aria-label="Back to PEG home"');
    expect(html).toContain('PEG');
    expect(html).toContain('THE NIGHT GUIDE');
    expect(html).toContain('<svg');
  });
});

describe('SidePanel CSS styling and touch target tokens', () => {
  const css = fs.readFileSync('src/app/ui/SidePanel.module.css', 'utf-8');

  it('enforces minimum 44px touch targets on the collapse toggle button', () => {
    expect(css).toContain('width: var(--touch-min, 44px);');
    expect(css).toContain('height: var(--touch-min, 44px);');
    expect(css).toContain('min-width: var(--touch-min, 44px);');
    expect(css).toContain('min-height: var(--touch-min, 44px);');
  });

  it('uses app-z-sheet token scale for stacking', () => {
    expect(css).toContain('z-index: var(--app-z-sheet, 20);');
    expect(css).toContain('z-index: calc(var(--app-z-sheet, 20) + 1);');
  });

  it('implements smooth GPU-accelerated width transition', () => {
    expect(css).toContain('transition: width 0.25s cubic-bezier(0.2, 0.9, 0.3, 1);');
  });

  it('hides desktop side panel on mobile screens (<640px)', () => {
    expect(css).toMatch(/@media\s*\(max-width:\s*639(?:\.98)?px\)/);
    expect(css).toContain('display: none !important;');
  });

  it('contains strictly zero Tailwind CSS utility classes or directives', () => {
    expect(css).not.toContain('@tailwind');
    expect(css).not.toContain('@apply');
  });
});
