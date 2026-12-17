import path from 'path';
import { test as setup, expect } from './fixtures.js';

const authFile = path.resolve(__dirname, '../playwright/.auth/user.json');

setup('authenticate', async ({ page, loginPage }) => {
  await loginPage.goto('/');
  await loginPage.username.fill(process.env.SAUCE_USERNAME ?? 'standard_user');
  await loginPage.password.fill(process.env.SAUCE_PASSWORD ?? 'secret_sauce');
  await loginPage.loginButton.click();
  await expect(page).toHaveURL('/inventory.html');

  await page.context().storageState({ path: authFile });
});
