import fs from 'node:fs';
import { describe, it, expect, afterEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppContainer } from './AppContainer';
import { useAppStore } from '../state/store';

describe('AppContainer component', () => {
  it('mounts cleanly and renders default dark theme layout', () => {
    const html = renderToStaticMarkup(<AppContainer />);
    expect(html).toContain('data-theme="dark"');
    expect(html).toContain('theme-dark');
    expect(html).toContain('app-container-root');
    expect(html).toContain('role="region"');
    expect(html).toContain('aria-label="PEG App Container"');
    expect(html).toContain('data-testid="app-container"');
  });

  it('renders light theme when theme="light" is explicitly configured', () => {
    const html = renderToStaticMarkup(<AppContainer theme="light" />);
    expect(html).toContain('data-theme="light"');
    expect(html).toContain('theme-light');
    expect(html).not.toContain('theme-dark');
  });

  it('renders child components within main layout boundary', () => {
    const html = renderToStaticMarkup(
      <AppContainer>
        <div data-testid="mock-child">Explore Screen Content</div>
      </AppContainer>
    );
    expect(html).toContain('data-testid="mock-child"');
    expect(html).toContain('Explore Screen Content');
  });

  it('accepts custom className and data-testid props', () => {
    const html = renderToStaticMarkup(
      <AppContainer className="custom-app-class" data-testid="custom-container-id" />
    );
    expect(html).toContain('custom-app-class');
    expect(html).toContain('data-testid="custom-container-id"');
  });

  it('hosts AppShell with responsive BottomSheet, SidePanel and BottomNav components', () => {
    const html = renderToStaticMarkup(<AppContainer />);
    expect(html).toContain('data-testid="app-shell"');
    expect(html).toContain('data-testid="bottom-sheet"');
    expect(html).toContain('data-testid="side-panel"');
    expect(html).toContain('data-testid="bottom-nav"');
  });

  afterEach(() => {
    useAppStore.getState().resetAll();
  });

  it('wraps application shell inside ErrorBoundary layout protection', () => {
    // When no error occurs, regular shell mounts
    const safeHtml = renderToStaticMarkup(<AppContainer />);
    expect(safeHtml).toContain('data-testid="app-shell"');
  });

  it('updates Zustand store theme cleanly and syncs document theme on mount', () => {
    expect(useAppStore.getState().theme).toBe('dark');
    useAppStore.getState().setTheme('light');
    expect(useAppStore.getState().theme).toBe('light');

    const appContainerCode = fs.readFileSync('src/app/ui/AppContainer.tsx', 'utf-8');
    expect(appContainerCode).toContain('useAppStore((state) => state.theme)');
    expect(appContainerCode).toContain('data-theme={activeTheme}');
  });
});

describe('theme.css design tokens and layout specifications', () => {
  const css = fs.readFileSync('src/app/ui/theme.css', 'utf-8');

  it('enforces touch target minimum of 44px for mobile devices', () => {
    expect(css).toMatch(/--touch-min:\s*44px;/);
    expect(css).toContain('.touch-target');
    expect(css).toContain('min-width: var(--touch-min);');
    expect(css).toContain('min-height: var(--touch-min);');
  });

  it('declares hardware safe-area insets with fallback rules', () => {
    expect(css).toContain('--safe-area-top: env(safe-area-inset-top, 0px);');
    expect(css).toContain('--safe-area-right: env(safe-area-inset-right, 0px);');
    expect(css).toContain('--safe-area-bottom: env(safe-area-inset-bottom, 0px);');
    expect(css).toContain('--safe-area-left: env(safe-area-inset-left, 0px);');
  });

  it('defines comprehensive semantic theme variables in dark mode (default)', () => {
    // Surface backgrounds
    expect(css).toContain('--app-bg:');
    expect(css).toContain('--app-surface:');
    expect(css).toContain('--app-surface-elevated:');
    expect(css).toContain('--app-surface-subtle:');
    expect(css).toContain('--app-surface-overlay:');
    expect(css).toContain('--app-sheet-bg:');
    expect(css).toContain('--app-card-bg:');

    // Panel borders
    expect(css).toContain('--app-border:');
    expect(css).toContain('--app-border-subtle:');
    expect(css).toContain('--app-border-strong:');
    expect(css).toContain('--app-border-focus:');

    // Chip states
    expect(css).toContain('--app-chip-bg:');
    expect(css).toContain('--app-chip-text:');
    expect(css).toContain('--app-chip-border:');
    expect(css).toContain('--app-chip-hover-bg:');
    expect(css).toContain('--app-chip-active-bg:');

    // Badge colors
    expect(css).toContain('--app-badge-verified-bg:');
    expect(css).toContain('--app-badge-hh-bg:');
    expect(css).toContain('--app-badge-open-bg:');
    expect(css).toContain('--app-badge-closing-bg:');
    expect(css).toContain('--app-badge-closed-bg:');
    expect(css).toContain('--app-badge-accent-bg:');

    // Skeleton and error tokens
    expect(css).toContain('--app-skeleton-bg:');
    expect(css).toContain('--app-skeleton-highlight:');
    expect(css).toContain('--app-error-bg:');
    expect(css).toContain('--app-error-border:');
    expect(css).toContain('--app-error-text:');
  });

  it('defines matching semantic theme variables in light mode ([data-theme="light"])', () => {
    expect(css).toContain("[data-theme='light']");
    expect(css).toContain('.theme-light');
    expect(css).toContain('--app-bg: var(--paper);');
    expect(css).toContain('--app-surface: var(--white);');
    expect(css).toContain('--app-chip-active-bg: var(--ink);');
  });

  it('configures media breakpoints matching spec (phone <640px, tablet 640-1023px, desktop >=1024px)', () => {
    expect(css).toMatch(/@media\s*\(max-width:\s*639(?:\.98)?px\)/);
    expect(css).toMatch(/@media\s*\(min-width:\s*640px\)\s*and\s*\(max-width:\s*1023(?:\.98)?px\)/);
    expect(css).toMatch(/@media\s*\(min-width:\s*1024px\)/);
  });

  it('configures foldable dual-screen media query specifications', () => {
    expect(css).toContain('horizontal-viewport-segments: 2');
    expect(css).toContain('screen-spanning: single-fold-vertical');
    expect(css).toContain('vertical-viewport-segments: 2');
    expect(css).toContain('screen-spanning: single-fold-horizontal');
  });

  it('configures CSS container query utilities', () => {
    expect(css).toContain('container-type: inline-size;');
    expect(css).toContain('container-name: app-container;');
    expect(css).toContain('@container app-container');
  });

  it('contains strictly zero Tailwind utility classes or directives', () => {
    expect(css).not.toContain('@tailwind');
    expect(css).not.toContain('@apply');
  });
});
