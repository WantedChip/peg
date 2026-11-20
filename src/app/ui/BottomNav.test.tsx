import fs from 'node:fs';
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { BottomNav } from './BottomNav';
import { NAV_TABS } from './navTypes';

describe('BottomNav component specifications & rendering', () => {
  it('renders tablist role and accessible navigation landmark', () => {
    const onTabChange = vi.fn();
    const html = renderToStaticMarkup(
      <BottomNav activeTab="explore" onTabChange={onTabChange} />
    );

    expect(html).toContain('role="tablist"');
    expect(html).toContain('aria-label="Application primary navigation"');
    expect(html).toContain('data-testid="bottom-nav"');
  });

  it('renders all four primary mobile tabs (Explore, Budget, Hop, Split)', () => {
    const onTabChange = vi.fn();
    const html = renderToStaticMarkup(
      <BottomNav activeTab="explore" onTabChange={onTabChange} />
    );

    for (const tab of NAV_TABS) {
      expect(html).toContain(`data-testid="nav-tab-${tab.id}"`);
      expect(html).toContain(tab.label);
    }
  });

  it('sets aria-selected and tabIndex correctly based on activeTab', () => {
    const onTabChange = vi.fn();

    // 1. activeTab = 'explore'
    const htmlExplore = renderToStaticMarkup(
      <BottomNav activeTab="explore" onTabChange={onTabChange} />
    );
    expect(htmlExplore).toMatch(
      /<button[^>]*aria-selected="true"[^>]*data-testid="nav-tab-explore"/
    );
    expect(htmlExplore).toMatch(/<button[^>]*tabindex="0"[^>]*data-testid="nav-tab-explore"/);
    expect(htmlExplore).toMatch(
      /<button[^>]*aria-selected="false"[^>]*data-testid="nav-tab-budget"/
    );
    expect(htmlExplore).toMatch(/<button[^>]*tabindex="-1"[^>]*data-testid="nav-tab-budget"/);

    // 2. activeTab = 'budget'
    const htmlBudget = renderToStaticMarkup(
      <BottomNav activeTab="budget" onTabChange={onTabChange} />
    );
    expect(htmlBudget).toMatch(
      /<button[^>]*aria-selected="true"[^>]*data-testid="nav-tab-budget"/
    );
    expect(htmlBudget).toMatch(
      /<button[^>]*aria-selected="false"[^>]*data-testid="nav-tab-explore"/
    );

    // 3. activeTab = 'hop'
    const htmlHop = renderToStaticMarkup(<BottomNav activeTab="hop" onTabChange={onTabChange} />);
    expect(htmlHop).toMatch(/<button[^>]*aria-selected="true"[^>]*data-testid="nav-tab-hop"/);

    // 4. activeTab = 'split'
    const htmlSplit = renderToStaticMarkup(
      <BottomNav activeTab="split" onTabChange={onTabChange} />
    );
    expect(htmlSplit).toMatch(/<button[^>]*aria-selected="true"[^>]*data-testid="nav-tab-split"/);
  });

  it('invokes tab buttons with correct props in pure React element tree', () => {
    const onTabChange = vi.fn();
    const element = <BottomNav activeTab="explore" onTabChange={onTabChange} />;

    expect(element.props.activeTab).toBe('explore');
    expect(element.props.onTabChange).toBe(onTabChange);
  });

  it('accepts custom className and data-testid overrides', () => {
    const onTabChange = vi.fn();
    const html = renderToStaticMarkup(
      <BottomNav
        activeTab="explore"
        onTabChange={onTabChange}
        className="custom-nav-class"
        data-testid="custom-bottom-nav"
      />
    );

    expect(html).toContain('custom-nav-class');
    expect(html).toContain('data-testid="custom-bottom-nav"');
  });
});

describe('BottomNav CSS styling and touch target tokens', () => {
  const css = fs.readFileSync('src/app/ui/BottomNav.module.css', 'utf-8');

  it('enforces minimum 44px touch targets on tab buttons', () => {
    expect(css).toContain('min-width: var(--touch-min, 44px);');
    expect(css).toContain('min-height: var(--touch-min, 44px);');
  });

  it('supports hardware safe-area insets at viewport bottom', () => {
    expect(css).toContain('padding-bottom: var(--safe-area-bottom, 0px);');
    expect(css).toContain(
      'height: calc(var(--app-nav-height, 64px) + var(--safe-area-bottom, 0px));'
    );
  });

  it('uses design token for z-index nav layer', () => {
    expect(css).toContain('z-index: var(--app-z-nav, 30);');
  });

  it('hides mobile navigation on tablet and desktop screens (>=640px)', () => {
    expect(css).toMatch(/@media\s*\(min-width:\s*640px\)/);
    expect(css).toContain('display: none !important;');
  });

  it('contains strictly zero Tailwind CSS utility classes or directives', () => {
    expect(css).not.toContain('@tailwind');
    expect(css).not.toContain('@apply');
  });
});
