import React from 'react';
import { describe, it, expect } from 'vitest';
import App from './App';
import Landing from './pages/Landing';

describe('App routing structure', () => {
  it('exports App and Landing components correctly', () => {
    expect(App).toBeDefined();
    expect(typeof App).toBe('function');
    expect(Landing).toBeDefined();
    expect(typeof Landing).toBe('function');
  });

  it('declares the expected routes hierarchy', () => {
    const appTree = App({});
    expect(React.isValidElement(appTree)).toBe(true);
    if (!React.isValidElement<{ children: React.ReactNode }>(appTree)) return;

    // App should return BrowserRouter
    expect(appTree.type).toBeDefined();

    const routesElement = appTree.props.children;
    expect(React.isValidElement(routesElement)).toBe(true);
    if (!React.isValidElement<{ children: React.ReactNode }>(routesElement)) return;

    // Inside Routes, extract all Route elements
    const routes = React.Children.toArray(routesElement.props.children) as React.ReactElement<{
      path?: string;
      element?: React.ReactElement;
    }>[];
    const routePaths = routes.map((r) => r.props.path);

    expect(routePaths).toContain('/');
    expect(routePaths).toContain('/app/*');
    expect(routePaths).toContain('/about');
    expect(routePaths).toContain('/data');
    expect(routePaths).toContain('/privacy');
    expect(routePaths).toContain('/terms');
    expect(routePaths).toContain('/legal');
    expect(routePaths).toContain('*');

    // Root route element should render Landing
    const rootRoute = routes.find((r) => r.props.path === '/');
    expect(rootRoute?.props.element?.type).toBe(Landing);
  });
});
