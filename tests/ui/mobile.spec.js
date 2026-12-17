import { test, expect } from '../fixtures.js';

// Runs only on the emulated mobile projects (mobile-chrome, mobile-safari): playwright.config.js
// drops @mobile-only tests from the desktop projects. The rest of the suite runs on mobile too.
test.describe(
  'Mobile layout',
  {
    tag: ['@mobile-only', '@products', '@regression'],
    annotation: { type: 'allure.label.feature', description: 'Mobile layout' },
  },
  () => {
    test.beforeEach(async ({ productsPage }) => {
      await productsPage.goto('/inventory.html');
      await expect(
        productsPage.title,
        'Session expired or missing: storageState is stale',
      ).toHaveText('Products');
    });

    test(
      'products are stacked in a single column',
      { annotation: { type: 'allure.label.severity', description: 'normal' } },
      async ({ productsPage }) => {
        const first = await productsPage.items.nth(0).boundingBox();
        const second = await productsPage.items.nth(1).boundingBox();

        // Same left edge and the second card below the first: no side-by-side grid
        expect(second.x).toBeCloseTo(first.x, 0);
        expect(second.y).toBeGreaterThan(first.y + first.height - 1);
      },
    );

    test(
      'page does not scroll sideways',
      { annotation: { type: 'allure.label.severity', description: 'normal' } },
      async ({ page }) => {
        const overflow = await page.evaluate(
          ({ documentElement: el } = globalThis.document) => el.scrollWidth - el.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
      },
    );

    test(
      'tapping "Add to cart" updates the cart badge',
      { annotation: { type: 'allure.label.severity', description: 'critical' } },
      async ({ productsPage }) => {
        await productsPage.items
          .filter({ hasText: 'Sauce Labs Backpack' })
          .getByRole('button', { name: 'Add to cart' })
          .tap();

        await expect(productsPage.header.cartBadge).toHaveText('1');
      },
    );
  },
);
