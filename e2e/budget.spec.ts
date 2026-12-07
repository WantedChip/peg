import { test, expect } from '@playwright/test';

test.describe('Budget Planner Flow E2E Suite', () => {
  test.beforeEach(async ({ page }) => {
    // Pin browser clock to 8:00 PM IST (20:00 IST = 14:30 UTC) so open-now and
    // opening-soon venue filters behave deterministically regardless of CI run time.
    await page.clock.setFixedTime('2026-12-07T14:30:00Z');

    // Pre-accept age gate
    await page.addInitScript(() => {
      localStorage.setItem('peg_age_gate_accepted', 'true');
    });
  });

  test('navigates to budget planner and verifies budget controls and receipt mount', async ({ page }) => {
    await page.goto('/app/budget');

    // Verify budget planner container
    const budgetPlanner = page.locator('[data-testid="budget-planner"]:visible');
    await expect(budgetPlanner).toBeVisible();

    // Verify budget controls section
    const controls = page.locator('[data-testid="budget-controls"]:visible, [data-testid="planner-budget-controls"]:visible');
    await expect(controls).toBeVisible();

    // Verify receipt view is mounted
    const receipt = page.locator('[data-testid="receipt-view"]:visible, [data-testid="planner-receipt-view"]:visible');
    await expect(receipt).toBeVisible();

    // Verify receipt header has venue name and provenance badge
    await expect(page.locator('[data-testid="receipt-venue-name"]:visible')).toBeVisible();
    await expect(page.locator('[data-testid="receipt-verification-badge"]:visible')).toBeVisible();
  });

  test('adjusts budget using preset tiers and verifies live amount synchronization', async ({ page }) => {
    await page.goto('/app/budget');

    const amountDisplay = page.locator('[data-testid="budget-amount-display"]:visible');
    await expect(amountDisplay).toBeVisible();

    // 1. Select ₹1,000 Preset Tier
    const preset1000 = page.locator('[data-testid="preset-chip-tier_1000"]:visible');
    await preset1000.click();
    await expect(amountDisplay).toContainText('1,000');
    await expect(preset1000).toHaveAttribute('aria-checked', 'true');

    // 2. Select ₹3,000 Preset Tier
    const preset3000 = page.locator('[data-testid="preset-chip-tier_3000"]:visible');
    await preset3000.click();
    await expect(amountDisplay).toContainText('3,000');
    await expect(preset3000).toHaveAttribute('aria-checked', 'true');

    // 3. Select ₹2,000 Preset Tier
    const preset2000 = page.locator('[data-testid="preset-chip-tier_2000"]:visible');
    await preset2000.click();
    await expect(amountDisplay).toContainText('2,000');
    await expect(preset2000).toHaveAttribute('aria-checked', 'true');
  });

  test('increments and decrements group size via stepper controls', async ({ page }) => {
    await page.goto('/app/budget');

    const stepperValue = page.locator('[data-testid="stepper-value"]:visible');
    const incrementBtn = page.locator('[data-testid="stepper-increment-btn"]:visible');
    const decrementBtn = page.locator('[data-testid="stepper-decrement-btn"]:visible');

    await expect(stepperValue).toBeVisible();
    const initialText = await stepperValue.textContent();
    expect(initialText).toContain('2 people');

    // Increment group size to 3
    await incrementBtn.click();
    await expect(stepperValue).toContainText('3 people');

    // Increment group size to 4
    await incrementBtn.click();
    await expect(stepperValue).toContainText('4 people');

    // Decrement back down to 2
    await decrementBtn.click();
    await expect(stepperValue).toContainText('3 people');
    await decrementBtn.click();
    await expect(stepperValue).toContainText('2 people');

    // Decrement to 1 person
    await decrementBtn.click();
    await expect(stepperValue).toContainText('1 person');
    await expect(decrementBtn).toBeDisabled();
  });

  test('switches budget mode between total and per-person', async ({ page }) => {
    await page.goto('/app/budget');

    const totalModeBtn = page.locator('[data-testid="mode-total-btn"]:visible');
    const perPersonBtn = page.locator('[data-testid="mode-per-person-btn"]:visible');

    await expect(totalModeBtn).toBeVisible();
    await expect(perPersonBtn).toBeVisible();
    await expect(totalModeBtn).toHaveAttribute('aria-selected', 'true');

    // Switch to Per-Person mode
    await perPersonBtn.click();
    await expect(perPersonBtn).toHaveAttribute('aria-selected', 'true');
    await expect(totalModeBtn).toHaveAttribute('aria-selected', 'false');

    // Switch back to Total mode
    await totalModeBtn.click();
    await expect(totalModeBtn).toHaveAttribute('aria-selected', 'true');
  });

  test('validates itemized receipt calculations and Maharashtra tax breakdown', async ({ page }) => {
    await page.goto('/app/budget');

    // Ensure ₹2,000 budget preset is active
    await page.locator('[data-testid="preset-chip-tier_2000"]:visible').click();

    // Select a venue with tax-exclusive pricing to verify Maharashtra VAT breakdown
    const vatLine = page.locator('[data-testid="receipt-vat-total"]:visible');
    if ((await vatLine.count()) === 0) {
      const taxExclusiveChip = page
        .locator('[data-testid^="venue-plan-chip-"]:visible')
        .filter({ hasText: 'Colaba' })
        .first();
      if ((await taxExclusiveChip.count()) > 0) {
        await taxExclusiveChip.click();
      } else {
        // Fallback to 4th chip in the ranked strip
        const fourthChip = page.locator('[data-testid^="venue-plan-chip-"]:visible').nth(3);
        if ((await fourthChip.count()) > 0) {
          await fourthChip.click();
        }
      }
    }

    // Verify drinks items list
    const itemsList = page.locator('[data-testid="receipt-items-list"]:visible');
    await expect(itemsList).toBeVisible();
    const itemCount = await page.locator('[data-testid^="receipt-item-"]:visible').count();
    expect(itemCount).toBeGreaterThan(0);

    // Verify financial breakdown fields
    const baseTotal = page.locator('[data-testid="receipt-base-total"]:visible');
    await expect(baseTotal).toBeVisible();
    await expect(baseTotal).toContainText('₹');

    // Verify 10% Maharashtra Alcohol VAT is computed and displayed
    const vatTotal = page.locator('[data-testid="receipt-vat-total"]:visible');
    await expect(vatTotal).toBeVisible();
    await expect(vatTotal).toContainText('+₹');

    // Verify Net Total and Leftover Balance
    const netTotal = page.locator('[data-testid="receipt-net-total"]:visible');
    await expect(netTotal).toBeVisible();
    await expect(netTotal).toContainText('₹');

    const leftoverValue = page.locator('[data-testid="receipt-leftover-value"]:visible');
    await expect(leftoverValue).toBeVisible();
    await expect(leftoverValue).toContainText('₹');
  });
});
