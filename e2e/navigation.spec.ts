import { test, expect } from '@playwright/test';

test.describe('Navigation, Deep Links & Static Pages E2E Suite', () => {
  test.beforeEach(async ({ page }) => {
    // Pre-accept age gate to prevent overlay interference
    await page.addInitScript(() => {
      localStorage.setItem('peg_age_gate_accepted', 'true');
    });
  });

  test('deep links directly to venue modal on /app/v/:id', async ({ page }) => {
    // Navigate directly to a specific mock venue deep link
    await page.goto('/app/v/mock_v_bandra_craft_taproom');

    // Venue detail modal should be open immediately
    const modal = page.locator('[data-testid="venue-detail-modal"]:visible');
    await expect(modal).toBeVisible();

    const title = page.locator('[data-testid="venue-detail-title"]:visible');
    await expect(title).toBeVisible();
    await expect(title).toContainText('Bandra Craft Taproom');

    // Indicative price table and verification badge should be visible
    await expect(page.locator('[data-testid="venue-detail-verification-badge"]:visible')).toBeVisible();
  });

  test('handles page refresh on /app/v/:id without 404 and preserves open modal state', async ({ page }) => {
    await page.goto('/app/v/mock_v_bandra_craft_taproom');

    // Confirm initial modal visibility
    const modal = page.locator('[data-testid="venue-detail-modal"]:visible');
    await expect(modal).toBeVisible();
    const title = page.locator('[data-testid="venue-detail-title"]:visible');
    await expect(title).toContainText('Bandra Craft Taproom');

    // Trigger full page reload
    await page.reload();

    // Verify page loads without error and venue modal remains open
    await expect(modal).toBeVisible();
    await expect(title).toBeVisible();
    await expect(title).toContainText('Bandra Craft Taproom');
  });

  test('deep links directly to tab routes (/app/budget, /app/hop, /app/split, /app/explore)', async ({ page }) => {
    // 1. Budget route
    await page.goto('/app/budget');
    await expect(page.locator('[data-testid="budget-planner"]:visible')).toBeVisible();

    // 2. Hop route
    await page.goto('/app/hop');
    await expect(page.locator('[data-testid="hop-planner"]:visible')).toBeVisible();

    // 3. Split route
    await page.goto('/app/split');
    await expect(page.locator('[data-testid="tab-content-split"]:visible')).toBeVisible();

    // 4. Explore route
    await page.goto('/app/explore');
    await expect(page.locator('[data-testid="tab-content-explore"]:visible')).toBeVisible();
  });

  test('renders static informative and legal pages cleanly', async ({ page }) => {
    // 1. About page
    await page.goto('/about');
    await expect(page.locator('h1')).toContainText('The Mumbai Night Guide');

    // 2. Data page
    await page.goto('/data');
    await expect(page.locator('h1')).toContainText('Truth in Every Pint');

    // 3. Privacy page
    await page.goto('/privacy');
    await expect(page.locator('h1')).toContainText('Privacy by Architecture');

    // 4. Terms page
    await page.goto('/terms');
    await expect(page.locator('h1')).toContainText('Terms of Service');

    // 5. Legal page
    await page.goto('/legal');
    await expect(page.locator('h1')).toContainText('Legal & Disclaimers');
  });

  test('handles 404 routing with friendly error page and returns to /app', async ({ page }) => {
    await page.goto('/some-non-existent-random-route-404');

    // Verify 404 headers and messaging
    await expect(page.locator('text=Error 404 · Venue Not Found')).toBeVisible();
    await expect(page.locator('h1')).toContainText('Last Call — Lost in Mumbai?');

    // Click Return to App link
    const exploreLink = page.locator('a:has-text("Explore Mumbai App ↗")');
    await expect(exploreLink).toBeVisible();
    await exploreLink.click();

    // Verify app container loads
    await expect(page.locator('[data-testid="app-container"]')).toBeVisible();
    await expect(page.locator('[data-testid="venue-cards-list"]:visible')).toBeVisible();
  });
});
