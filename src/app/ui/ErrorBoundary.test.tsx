import fs from 'node:fs';
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ErrorBoundary } from './ErrorBoundary';

describe('ErrorBoundary component specifications & rendering', () => {
  it('renders children cleanly when no error state exists', () => {
    const html = renderToStaticMarkup(
      <ErrorBoundary>
        <div data-testid="safe-child">Explore View Running Smoothly</div>
      </ErrorBoundary>
    );

    expect(html).toContain('data-testid="safe-child"');
    expect(html).toContain('Explore View Running Smoothly');
    expect(html).not.toContain('role="alert"');
  });

  it('updates state via getDerivedStateFromError when render error is caught', () => {
    const testError = new Error('Test explosive crash');
    const derived = ErrorBoundary.getDerivedStateFromError(testError);

    expect(derived).toEqual({
      hasError: true,
      error: testError,
    });
  });

  it('captures error in componentDidCatch and invokes onError callback', () => {
    const onError = vi.fn();
    const boundary = new ErrorBoundary({ onError });
    boundary.setState = vi.fn();

    const testError = new Error('Database connection failed');
    const errorInfo: React.ErrorInfo = {
      componentStack: '\n    at CrashingVenueList\n    at AppShell',
    };

    boundary.componentDidCatch(testError, errorInfo);

    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith(testError, errorInfo);
    expect(boundary.state.errorInfo).toEqual(errorInfo);
  });

  it('renders accessible fallback UI when in error state', () => {
    const boundary = new ErrorBoundary({
      title: 'Failed to load venue data',
      description: 'Could not connect to Mumbai Metropolitan Region index.',
    });

    boundary.state = {
      hasError: true,
      error: new Error('Network timeout 504'),
      errorInfo: { componentStack: '\n    at VenueList' },
      showDetails: false,
    };

    const rendered = boundary.render();
    const html = renderToStaticMarkup(rendered as React.ReactElement);

    expect(html).toContain('role="alert"');
    expect(html).toContain('aria-live="assertive"');
    expect(html).toContain('data-testid="error-boundary"');
    expect(html).toContain('Failed to load venue data');
    expect(html).toContain('Could not connect to Mumbai Metropolitan Region index.');
    expect(html).toContain('data-testid="error-boundary-retry"');
    expect(html).toContain('Try again');
    expect(html).toContain('data-testid="error-boundary-details-toggle"');
    expect(html).toContain('Show details');
    // Details collapsed initially
    expect(html).not.toContain('data-testid="error-boundary-details"');
  });

  it('resets error state and triggers onReset when resetError is called', () => {
    const onReset = vi.fn();
    const boundary = new ErrorBoundary({ onReset });
    boundary.setState = vi.fn();

    boundary.state = {
      hasError: true,
      error: new Error('Render crash'),
      errorInfo: { componentStack: '\n    at HopPlanner' },
      showDetails: true,
    };

    boundary.resetError();

    expect(boundary.state.hasError).toBe(false);
    expect(boundary.state.error).toBeNull();
    expect(boundary.state.errorInfo).toBeNull();
    expect(boundary.state.showDetails).toBe(false);
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it('toggles technical details visibility with toggleDetails', () => {
    const boundary = new ErrorBoundary({});
    boundary.setState = vi.fn();
    const testError = new Error('Out of bounds geojson coordinates [180, 90]');
    const errorInfo: React.ErrorInfo = { componentStack: '\n    at MapView\n    at AppShell' };

    boundary.state = {
      hasError: true,
      error: testError,
      errorInfo,
      showDetails: false,
    };

    // Toggle open
    boundary.toggleDetails();
    expect(boundary.state.showDetails).toBe(true);

    const openHtml = renderToStaticMarkup(boundary.render() as React.ReactElement);
    expect(openHtml).toContain('data-testid="error-boundary-details"');
    expect(openHtml).toContain('Out of bounds geojson coordinates [180, 90]');
    expect(openHtml).toContain('at MapView');
    expect(openHtml).toContain('Hide details');

    // Toggle closed
    boundary.toggleDetails();
    expect(boundary.state.showDetails).toBe(false);

    const closedHtml = renderToStaticMarkup(boundary.render() as React.ReactElement);
    expect(closedHtml).not.toContain('data-testid="error-boundary-details"');
    expect(closedHtml).toContain('Show details');
  });

  it('renders custom fallback ReactNode when supplied', () => {
    const boundary = new ErrorBoundary({
      fallback: <div data-testid="custom-fallback-node">Custom Server Error Screen</div>,
    });

    boundary.state = {
      hasError: true,
      error: new Error('Unhandled exception'),
      errorInfo: null,
      showDetails: false,
    };

    const html = renderToStaticMarkup(boundary.render() as React.ReactElement);
    expect(html).toContain('data-testid="custom-fallback-node"');
    expect(html).toContain('Custom Server Error Screen');
    expect(html).not.toContain('data-testid="error-boundary"');
  });

  it('renders custom fallback render function with error and reset callback', () => {
    const boundary = new ErrorBoundary({
      fallback: ({ error, resetError }) => (
        <div data-testid="custom-fn-fallback">
          <span>Captured: {error.message}</span>
          <button type="button" onClick={resetError} data-testid="custom-retry-btn">
            Retry Custom
          </button>
        </div>
      ),
    });

    boundary.state = {
      hasError: true,
      error: new Error('Custom function crash message'),
      errorInfo: null,
      showDetails: false,
    };

    const html = renderToStaticMarkup(boundary.render() as React.ReactElement);
    expect(html).toContain('data-testid="custom-fn-fallback"');
    expect(html).toContain('Captured: Custom function crash message');
    expect(html).toContain('data-testid="custom-retry-btn"');
  });
});

describe('ErrorBoundary CSS styling specifications', () => {
  const css = fs.readFileSync('src/app/ui/ErrorBoundary.module.css', 'utf-8');

  it('enforces minimum 44px touch targets on retry and details buttons', () => {
    expect(css).toContain('min-height: var(--touch-min, 44px);');
    expect(css).toContain('min-width: var(--touch-min, 44px);');
  });

  it('uses semantic error tokens (--app-error-border, --app-error-text)', () => {
    expect(css).toContain('var(--app-error-border');
    expect(css).toContain('var(--app-error-text');
  });

  it('contains strictly zero Tailwind utility classes or directives', () => {
    expect(css).not.toContain('@tailwind');
    expect(css).not.toContain('@apply');
  });
});
