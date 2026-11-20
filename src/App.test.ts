import React from 'react';
import fs from 'node:fs';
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
import { AppContainer } from './app/ui/AppContainer';
import { Footer } from './components/Footer/Footer';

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
    expect(routes.find((r) => r.props.path === '/app/*')?.props.element?.type).toBe(AppContainer);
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

  it('renders Footer with links to all static pages and mandatory legal disclaimer', () => {
    const footerElem = Footer({});
    expect(React.isValidElement(footerElem)).toBe(true);
    if (!React.isValidElement<{ children: React.ReactNode }>(footerElem)) return;

    // Extract wrap div
    const wrapDiv = footerElem.props.children;
    expect(React.isValidElement(wrapDiv)).toBe(true);
    if (!React.isValidElement<{ children: React.ReactNode[] }>(wrapDiv)) return;

    const wrapChildren = React.Children.toArray(wrapDiv.props.children);
    // Find nav and disclaimer paragraph
    const navElem = wrapChildren.find(
      (c) => React.isValidElement<{ 'aria-label'?: string }>(c) && c.props['aria-label'] === 'Site pages'
    ) as React.ReactElement<{ children: React.ReactNode[] }> | undefined;
    expect(navElem).toBeDefined();

    if (navElem && React.isValidElement<{ children: React.ReactNode[] }>(navElem)) {
      const links = React.Children.toArray(navElem.props.children) as React.ReactElement<{ to?: string }>[];
      const linkTargets = links.map((l) => l.props.to);
      expect(linkTargets).toContain('/about');
      expect(linkTargets).toContain('/data');
      expect(linkTargets).toContain('/privacy');
      expect(linkTargets).toContain('/terms');
      expect(linkTargets).toContain('/legal');
      expect(linkTargets).toContain('/app');
    }

    const disclaimerElem = wrapChildren.find(
      (c) => React.isValidElement<{ className?: string; children?: React.ReactNode }>(c) && c.type === 'p'
    ) as React.ReactElement<{ children?: React.ReactNode }> | undefined;
    expect(disclaimerElem).toBeDefined();
    expect(disclaimerElem?.props.children).toBe(
      'Prices are indicative and may vary by venue. Timings and dry days can change. Please confirm with the venue. Drink responsibly; never drink and drive.'
    );
  });
});

describe('Landing Page CTA and Metadata configuration', () => {
  it('configures Header primary CTA to link directly to /app', () => {
    const headerCode = fs.readFileSync('src/components/Header/Header.tsx', 'utf-8');
    expect(headerCode).toContain('to="/app"');
    expect(headerCode).toContain('Launch App');
  });

  it('configures Hero primary explore CTA to link directly to /app', () => {
    const heroCode = fs.readFileSync('src/components/Hero/Hero.tsx', 'utf-8');
    expect(heroCode).toContain('to="/app"');
    expect(heroCode).toContain('Explore Mumbai');
  });

  it('validates index.html contains canonical URL and absolute og/twitter image URLs', () => {
    const html = fs.readFileSync('index.html', 'utf-8');
    expect(html).toContain('<link rel="canonical" href="https://peg.mishrasoham.com/" />');
    expect(html).toContain('property="og:image" content="https://peg.mishrasoham.com/og.png"');
    expect(html).toContain('name="twitter:image" content="https://peg.mishrasoham.com/og.png"');
    expect(html).toContain('property="og:url" content="https://peg.mishrasoham.com/"');
    expect(html).not.toContain('peg-mumbai.vercel.app');
  });
});
