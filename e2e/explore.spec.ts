import { test, expect } from '@playwright/test';

test.describe('Explore Flow E2E Suite', () => {
  test.beforeEach(async ({ page }) => {
    // Pre-accept age gate to prevent overlay interference across general explore tests
    await page.addInitScript(() => {
      localStorage.setItem('peg_age_gate_accepted', 'true');
    });
  });

  test('loads map view, vector container, attribution and venue listing', async ({ page }) => {
    await page.goto('/app');

    // 1. Verify primary app container and layout
    const appContainer = page.locator('[data-testid="app-container"]');
    await expect(appContainer).toBeVisible();

    // 2. Verify MapView rendering and attribution
    const mapArea = page.locator('[data-testid="app-map-area"]');
    await expect(mapArea).toBeVisible();

    const mapAttribution = page.locator('[data-testid="map-attribution"]');
    await expect(mapAttribution).toBeVisible();
    await expect(mapAttribution).toContainText('OpenFreeMap');
    await expect(mapAttribution).toContainText('OpenStreetMap contributors');
    await expect(mapAttribution).toContainText('MapLibre');

    // 3. Verify Venue cards list is loaded with venues
    const cardsList = page.locator('[data-testid="venue-cards-list"]:visible');
    await expect(cardsList).toBeVisible();

    const venueCards = page.locator('[data-testid^="venue-card-"]:visible');
    const cardCount = await venueCards.count();
    expect(cardCount).toBeGreaterThan(0);
  });

  test('verifies one-time age gate verification workflow when not pre-accepted', async ({ browser, isMobile, viewport }) => {
    // Launch an isolated context without pre-accepted localStorage
    const context = await browser.newContext({
      viewport: viewport || (isMobile ? { width: 375, height: 667 } : { width: 1280, height: 800 }),
    });
    const page = await context.newPage();

    await page.goto('/app');

    // Age gate modal should be visible
    const ageGate = page.locator('[data-testid="app-age-gate-modal"]');
    await expect(ageGate).toBeVisible();

    // Verify legal drinking age notice
    await expect(ageGate).toContainText('Legal Drinking Age Confirmation');
    await expect(ageGate).toContainText('Maharashtra');

    // Click accept button
    const acceptBtn = page.locator('[data-testid="age-gate-accept-btn"]');
    await expect(acceptBtn).toBeVisible();
    await acceptBtn.click();

    // Age gate should disappear
    await expect(ageGate).not.toBeVisible();

    // Verify venue list is accessible
    await expect(page.locator('[data-testid="venue-cards-list"]:visible')).toBeVisible();

    await context.close();
  });

  test('applies full-text search filtering on venue names', async ({ page }) => {
    await page.goto('/app');

    const searchInput = page.locator('[data-testid="venue-search-input"]:visible');
    await expect(searchInput).toBeVisible();

    const initialCards = page.locator('[data-testid^="venue-card-"]:visible');
    const initialCount = await initialCards.count();
    expect(initialCount).toBeGreaterThan(1);

    // Search for a specific term like "Taproom"
    await searchInput.fill('Taproom');
    await page.waitForTimeout(300); // Debounce / state sync

    const filteredCards = page.locator('[data-testid^="venue-card-"]:visible');
    const filteredCount = await filteredCards.count();
    expect(filteredCount).toBeGreaterThan(0);
    expect(filteredCount).toBeLessThanOrEqual(initialCount);

    // Clear search and confirm restore
    await searchInput.fill('');
    await page.waitForTimeout(300);
    const restoredCount = await page.locator('[data-testid^="venue-card-"]:visible').count();
    expect(restoredCount).toBe(initialCount);
  });

  test('applies category filter chips (Happy Hour, Brewery, All)', async ({ page }) => {
    await page.goto('/app');

    // Click Happy Hour chip
    const hhChip = page.locator('[data-testid="filter-chip-happy_hour"]:visible');
    await expect(hhChip).toBeVisible();
    await hhChip.click();

    await expect(hhChip).toHaveAttribute('aria-pressed', 'true');

    // Reset with All Venues chip
    const allChip = page.locator('[data-testid="filter-chip-all"]:visible');
    await expect(allChip).toBeVisible();
    await allChip.click();
    await expect(allChip).toHaveAttribute('aria-pressed', 'true');

    // Click Brewery chip
    const breweryChip = page.locator('[data-testid="filter-chip-brewery"]:visible');
    if (await breweryChip.isVisible()) {
      await breweryChip.click();
      await expect(breweryChip).toHaveAttribute('aria-pressed', 'true');
    }
  });

  test('switches zones via comprehensive filter modal', async ({ page }) => {
    await page.goto('/app');

    const filterModalBtn = page.locator('[data-testid="filter-button-modal"]:visible');
    await expect(filterModalBtn).toBeVisible();
    await filterModalBtn.click();

    // Filter modal should open
    const modal = page.locator('[data-testid="filter-modal"]:visible');
    await expect(modal).toBeVisible();

    // Select Bandra zone
    const bandraBtn = page.locator('[data-testid="filter-zone-bandra"]:visible');
    if (await bandraBtn.isVisible()) {
      await bandraBtn.click();
      await expect(bandraBtn).toHaveAttribute('aria-pressed', 'true');
    }

    // Close modal
    const closeBtn = page.locator('[data-testid="filter-modal-close"]:visible');
    await closeBtn.click();
    await expect(modal).not.toBeVisible();

    // Reopen modal and select All Zones
    await filterModalBtn.click();
    await expect(modal).toBeVisible();

    const allZonesBtn = page.locator('[data-testid="filter-zone-all"]:visible');
    await allZonesBtn.click();
    await expect(allZonesBtn).toHaveAttribute('aria-pressed', 'true');

    await closeBtn.click();
    await expect(modal).not.toBeVisible();
  });

  test('opens and dismisses venue detail modal via card click, close button, and Escape key', async ({ page, isMobile }) => {
    await page.goto('/app');

    const firstCard = page.locator('[data-testid^="venue-card-"]:visible').first();
    await expect(firstCard).toBeVisible();

    // Click venue card to open detail modal
    await firstCard.click();

    const detailModal = page.locator('[data-testid="venue-detail-modal"]:visible');
    await expect(detailModal).toBeVisible();

    // Verify detail header, provenance, and indicative price disclaimer
    const venueTitle = page.locator('[data-testid="venue-detail-title"]:visible');
    await expect(venueTitle).toBeVisible();
    const titleText = await venueTitle.textContent();
    expect(titleText?.trim().length).toBeGreaterThan(0);

    const provenanceBadge = page.locator('[data-testid="venue-detail-verification-badge"]:visible');
    await expect(provenanceBadge).toBeVisible();

    // Dismiss with close button
    const closeBtn = page.locator('[data-testid="venue-detail-close-btn"]:visible');
    await expect(closeBtn).toBeVisible();
    await closeBtn.click();
    await expect(detailModal).not.toBeVisible();

    // Re-open and test dismissal
    await firstCard.click();
    await expect(detailModal).toBeVisible();
    if (isMobile) {
      await page.locator('[data-testid="venue-detail-close-btn"]:visible').click();
    } else {
      await page.keyboard.press('Escape');
    }
    await expect(detailModal).not.toBeVisible();
  });
});
