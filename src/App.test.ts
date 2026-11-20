import React from 'react';
import { describe, it, expect } from 'vitest';
import App from './App';
import Landing from './pages/Landing';
import About from './pages/About';
import Data from './pages/Data';
import Privacy from './pages/Privacy';
import Terms from './pages/Terms';
import Legal from './pages/Legal';
import NotFound from './pages/NotFound';
import PageLayout from './pages/PageLayout';

describe('App routing structure', () => {
  it('exports App, PageLayout, and all page components correctly', () => {
    expect(App).toBeDefined();
    expect(typeof App).toBe('function');
    expect(Landing).toBeDefined();
    expect(typeof Landing).toBe('function');
    expect(About).toBeDefined();
    expect(typeof About).toBe('function');
    expect(Data).toBeDefined();
    expect(typeof Data).toBe('function');
    expect(Privacy).toBeDefined();
    expect(typeof Privacy).toBe('function');
    expect(Terms).toBeDefined();
    expect(typeof Terms).toBe('function');
    expect(Legal).toBeDefined();
    expect(typeof Legal).toBe('function');
    expect(NotFound).toBeDefined();
    expect(typeof NotFound).toBe('function');
    expect(PageLayout).toBeDefined();
    expect(typeof PageLayout).toBe('function');
  });

  it('declares and wires up the full route hierarchy with real page components', () => {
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

    // Verify route elements map to the actual page components
    expect(routes.find((r) => r.props.path === '/')?.props.element?.type).toBe(Landing);
    expect(routes.find((r) => r.props.path === '/about')?.props.element?.type).toBe(About);
    expect(routes.find((r) => r.props.path === '/data')?.props.element?.type).toBe(Data);
    expect(routes.find((r) => r.props.path === '/privacy')?.props.element?.type).toBe(Privacy);
    expect(routes.find((r) => r.props.path === '/terms')?.props.element?.type).toBe(Terms);
    expect(routes.find((r) => r.props.path === '/legal')?.props.element?.type).toBe(Legal);
    expect(routes.find((r) => r.props.path === '*')?.props.element?.type).toBe(NotFound);
  });

  it('instantiates all static page elements cleanly with PageLayout', () => {
    const aboutElem = About({});
    expect(React.isValidElement(aboutElem)).toBe(true);
    if (React.isValidElement(aboutElem)) {
      expect(aboutElem.type).toBe(PageLayout);
    }

    const dataElem = Data({});
    expect(React.isValidElement(dataElem)).toBe(true);
    if (React.isValidElement(dataElem)) {
      expect(dataElem.type).toBe(PageLayout);
    }

    const privacyElem = Privacy({});
    expect(React.isValidElement(privacyElem)).toBe(true);
    if (React.isValidElement(privacyElem)) {
      expect(privacyElem.type).toBe(PageLayout);
    }

    const termsElem = Terms({});
    expect(React.isValidElement(termsElem)).toBe(true);
    if (React.isValidElement(termsElem)) {
      expect(termsElem.type).toBe(PageLayout);
    }

    const legalElem = Legal({});
    expect(React.isValidElement(legalElem)).toBe(true);
    if (React.isValidElement(legalElem)) {
      expect(legalElem.type).toBe(PageLayout);
    }

    const notFoundElem = NotFound({});
    expect(React.isValidElement(notFoundElem)).toBe(true);
    if (React.isValidElement(notFoundElem)) {
      expect(notFoundElem.type).toBe(PageLayout);
    }
  });
});
