import * as allure from 'allure-js-commons';
import { BasePage } from './BasePage.js';

export class CartPage extends BasePage{
  constructor(page) {
    super(page);
    this.page = page;
    this.title = page.locator('[data-test="title"]');
    this.items = page.locator('[data-test="inventory-item"]');
    this.itemNames = page.locator('[data-test="inventory-item-name"]');
    this.checkoutButton = page.getByRole('button', { name: 'Checkout' });
  }

  async goto() {
    await allure.step('Open the cart page', () => this.page.goto('/cart.html'));
  }
}
