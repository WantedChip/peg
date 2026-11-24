import { test, expect } from '@playwright/test';

test.describe('Hop Planner Flow E2E Suite', () => {
  test.beforeEach(async ({ page }) => {
    // Pre-accept age gate
    await page.addInitScript(() => {
      localStorage.setItem('peg_age_gate_accepted', 'true');
    });
  });

  test('navigates to hop planner and loads route planning tools', async ({ page }) => {
    await page.goto('/app/hop');

    const hopPlanner = page.locator('[data-testid="hop-planner"]:visible');
    await expect(hopPlanner).toBeVisible();

    // Verify presets section and stops toolbar
    await expect(page.locator('[data-testid="presets-section"]:visible')).toBeVisible();
    await expect(page.locator('[data-testid="stops-toolbar"]:visible')).toBeVisible();
  });

  test('selects a curated crawl preset and loads multi-stop itinerary timeline', async ({ page }) => {
    await page.goto('/app/hop');

    const presetSelect = page.locator('[data-testid="preset-select"]:visible');
    await expect(presetSelect).toBeVisible();

    // Get available preset options
    const options = await presetSelect.locator('option').all();
    expect(options.length).toBeGreaterThan(1);

    // Select the first curated preset (index 1 after custom)
    const presetVal = await options[1].getAttribute('value');
    if (presetVal) {
      await presetSelect.selectOption(presetVal);
    }

    // Verify preset description is displayed
    const desc = page.locator('[data-testid="active-preset-desc"]:visible');
    await expect(desc).toBeVisible();

    // Verify timeline renders multiple stops
    const timeline = page.locator('[data-testid="planner-timeline"]:visible');
    await expect(timeline).toBeVisible();

    const stopCards = page.locator('[data-testid^="stop-card-"]:visible');
    const stopCount = await stopCards.count();
    expect(stopCount).toBeGreaterThanOrEqual(2);
  });

  test('manages custom stops by adding and removing venues from candidate dropdown', async ({ page }) => {
    await page.goto('/app/hop');

    // First clear existing stops if any
    const clearBtn = page.locator('[data-testid="clear-crawl-btn"]:visible');
    if (await clearBtn.isEnabled()) {
      await clearBtn.click();
    }

    const candidateSelect = page.locator('[data-testid="venue-candidate-select"]:visible');
    const addStopBtn = page.locator('[data-testid="add-stop-btn"]:visible');
    await expect(candidateSelect).toBeVisible();

    // Select first candidate venue and add
    const options = await candidateSelect.locator('option').all();
    expect(options.length).toBeGreaterThan(2);

    const firstVal = await options[1].getAttribute('value');
    if (firstVal) {
      await candidateSelect.selectOption(firstVal);
      await addStopBtn.click();
    }

    // Select second candidate venue and add
    const secondOptions = await candidateSelect.locator('option').all();
    const secondVal = await secondOptions[1].getAttribute('value');
    if (secondVal) {
      await candidateSelect.selectOption(secondVal);
      await addStopBtn.click();
    }

    // Verify timeline now has 2 stops
    const stopCards = page.locator('[data-testid^="stop-card-"]:visible');
    await expect(stopCards).toHaveCount(2);

    // Test remove stop action on first stop
    const removeBtn = page.locator('[data-testid="remove-stop-btn-0"]:visible');
    await expect(removeBtn).toBeVisible();
    await removeBtn.click();

    await expect(page.locator('[data-testid^="stop-card-"]:visible')).toHaveCount(1);
  });

  test('calculates travel duration estimates and toggles walking vs cab mode', async ({ page }) => {
    await page.goto('/app/hop');

    // Select a curated preset to ensure >= 2 stops with travel legs
    const presetSelect = page.locator('[data-testid="preset-select"]:visible');
    const options = await presetSelect.locator('option').all();
    const presetVal = await options[1].getAttribute('value');
    if (presetVal) {
      await presetSelect.selectOption(presetVal);
    }

    // Verify stats bar displays stop count and travel time
    const statsBar = page.locator('[data-testid="timeline-stats-bar"]:visible');
    await expect(statsBar).toBeVisible();
    await expect(statsBar).toContainText('Stops');
    await expect(statsBar).toContainText('travel');

    // Verify travel leg connector between stop 1 and stop 2
    const travelLeg0 = page.locator('[data-testid="travel-leg-0"]:visible');
    await expect(travelLeg0).toBeVisible();

    // Toggle travel mode between Walk and Cab
    const walkBtn = page.locator('[data-testid="mode-walk-btn"]:visible');
    const cabBtn = page.locator('[data-testid="mode-cab-btn"]:visible');

    await expect(walkBtn).toBeVisible();
    await expect(cabBtn).toBeVisible();

    // Click Cab mode
    await cabBtn.click();
    await expect(cabBtn).toHaveAttribute('aria-checked', 'true');
    await expect(walkBtn).toHaveAttribute('aria-checked', 'false');

    // Click Walk mode
    await walkBtn.click();
    await expect(walkBtn).toHaveAttribute('aria-checked', 'true');
    await expect(cabBtn).toHaveAttribute('aria-checked', 'false');
  });

  test('generates valid Google Maps navigation URL handoff and ride-home links', async ({ page }) => {
    await page.goto('/app/hop');

    // Select a curated preset to get a valid multi-stop itinerary
    const presetSelect = page.locator('[data-testid="preset-select"]:visible');
    const options = await presetSelect.locator('option').all();
    const presetVal = await options[1].getAttribute('value');
    if (presetVal) {
      await presetSelect.selectOption(presetVal);
    }

    // Verify external navigation card
    const mapsCard = page.locator('[data-testid="maps-action-card"]:visible');
    await expect(mapsCard).toBeVisible();

    // Verify Google Maps button is enabled with valid deep-link
    const googleMapsBtn = page.locator('[data-testid="open-google-maps-btn"]:visible');
    await expect(googleMapsBtn).toBeVisible();

    const href = await googleMapsBtn.getAttribute('href');
    expect(href).toBeTruthy();
    expect(href).toContain('https://www.google.com/maps/dir/?api=1');
    expect(href).toContain('origin=');
    expect(href).toContain('destination=');

    // Verify Ride-Home Handoff card for final stop
    const rideHomeCard = page.locator('[data-testid="ride-home-card"]:visible');
    await expect(rideHomeCard).toBeVisible();

    const uberBtn = page.locator('[data-testid="ride-home-uber-btn"]:visible');
    await expect(uberBtn).toBeVisible();
    const uberHref = await uberBtn.getAttribute('href');
    expect(uberHref).toContain('m.uber.com');

    const olaBtn = page.locator('[data-testid="ride-home-ola-btn"]:visible');
    await expect(olaBtn).toBeVisible();
    const olaHref = await olaBtn.getAttribute('href');
    expect(olaHref).toContain('book.olacabs.com');
  });
});
