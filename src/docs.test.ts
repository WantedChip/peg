import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { describe, it, expect } from 'vitest';

describe('Documentation and Deployment Runbook Verification', () => {
  it('validates docs/navigation.md covers all routes, parameters, flows, and privacy rules', () => {
    const navPath = path.resolve('docs/navigation.md');
    expect(fs.existsSync(navPath)).toBe(true);

    const navContent = fs.readFileSync(navPath, 'utf-8');
    expect(navContent.length).toBeGreaterThan(500);

    // Routes
    expect(navContent).toContain('`/`');
    expect(navContent).toContain('`/app`');
    expect(navContent).toContain('`/about`');
    expect(navContent).toContain('`/data`');
    expect(navContent).toContain('`/privacy`');
    expect(navContent).toContain('`/terms`');
    expect(navContent).toContain('`/legal`');
    expect(navContent).toContain('`*`');

    // Query parameters & hash strings
    expect(navContent).toContain('`?z=`');
    expect(navContent).toContain('`?open=1`');
    expect(navContent).toContain('`?q=`');
    expect(navContent).toContain('`#plan=`');

    // User flow walkthroughs
    expect(navContent).toMatch(/discovery/i);
    expect(navContent).toMatch(/budget/i);
    expect(navContent).toMatch(/hop/i);
    expect(navContent).toMatch(/split/i);

    // Strict privacy: no references to private .agents/ directory
    expect(navContent).not.toContain('.agents');
  });

  it('validates docs/architecture.md details codebase structure, G12 rule, animation isolation, and edge caching', () => {
    const archPath = path.resolve('docs/architecture.md');
    expect(fs.existsSync(archPath)).toBe(true);

    const archContent = fs.readFileSync(archPath, 'utf-8');
    expect(archContent.length).toBeGreaterThan(500);

    // Directory structure & G12 rule
    expect(archContent).toContain('src/app/ui/');
    expect(archContent).toContain('src/core/');
    expect(archContent).toContain('src/app/api/');
    expect(archContent).toMatch(/G12/i);

    // Animation & performance isolation
    expect(archContent).toContain('Landing.tsx');
    expect(archContent).toContain('GSAP');
    expect(archContent).toContain('Lenis');
    expect(archContent).toContain('MapLibre');

    // Browser execution model & edge caching strategy
    expect(archContent).toContain('Cloudflare Worker');
    expect(archContent).toContain('D1');
    expect(archContent).toContain('Cache-Control');

    // Strict privacy: no references to private .agents/ directory
    expect(archContent).not.toContain('.agents');
  });

  it('validates .agents/deployment-guide.md contains simplified dashboard runbook for Soham', () => {
    const deployGuidePath = path.resolve('.agents/deployment-guide.md');
    if (!fs.existsSync(deployGuidePath) && process.env.CI === 'true') {
      // .agents/ is gitignored and intentionally absent on clean CI checkouts
      return;
    }
    expect(fs.existsSync(deployGuidePath)).toBe(true);

    const guideContent = fs.readFileSync(deployGuidePath, 'utf-8');
    expect(guideContent.length).toBeGreaterThan(500);

    // Human operator designation & dashboard URL
    expect(guideContent).toContain('Soham');
    expect(guideContent).toContain('dash.cloudflare.com');

    // Dashboard D1 & Worker setup
    expect(guideContent).toContain('0001_init.sql');
    expect(guideContent).toContain('exports/production_d1.sql');
    expect(guideContent).toContain('D1 SQL Database');

    // Secrets & Turnstile configuration
    expect(guideContent).toContain('Turnstile');
    expect(guideContent).toContain('TURNSTILE_SITE_KEY');
    expect(guideContent).toContain('TURNSTILE_SECRET_KEY');

    // Rollback procedures
    expect(guideContent).toMatch(/rollback/i);
    expect(guideContent).toContain('Time Travel');
  });
});
