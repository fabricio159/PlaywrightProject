import { test, expect } from '../fixtures.js';

// Starts logged in through storageState, no login form.
// Tags and annotations on the describe apply to every test inside it;
// a test's own tags are added on top (e.g. "lists items" ends up with @products @regression @smoke).
test.describe(
  'Products page',
  {
    tag: ['@products', '@regression'],
    annotation: { type: 'allure.label.feature', description: 'Products page' },
  },
  () => {
    test.beforeEach(async ({ productsPage }) => {
      await productsPage.goto('/inventory.html');
      // Without a valid session Saucedemo redirects to the login page, so the title never shows.
      await expect(
        productsPage.title,
        'Session expired or missing: storageState is stale',
      ).toHaveText('Products');
    });

    test(
      'lists items',
      {
        tag: '@smoke',
        annotation: { type: 'allure.label.severity', description: 'critical' },
      },
      async ({ productsPage }) => {
        await expect(productsPage.items).toHaveCount(6);
      },
    );

    test(
      'can be sorted by price low to high',
      {
        annotation: [
          { type: 'allure.label.story', description: 'Sort products' },
          { type: 'allure.label.severity', description: 'normal' },
        ],
      },
      async ({ productsPage }) => {
        await productsPage.sortBy('Price (low to high)');

        const prices = await productsPage.itemPrices();
        expect(prices).toEqual([...prices].sort((a, b) => a - b));
      },
    );
  },
);
