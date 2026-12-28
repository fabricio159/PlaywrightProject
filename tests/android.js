import { _android as android } from '@playwright/test';
import { LOGGED_OUT } from '../pages/index.js';

const CHROME = 'com.android.chrome';

/** True when the run targets Chrome on an Android device: BROWSER=android-chrome (npm run test:android). */
export const isAndroidRun = () => process.env.BROWSER?.trim().toLowerCase() === 'android-chrome';

/**
 * Replaces the `context` and `page` fixtures so tests drive the real Chrome of a device or emulator
 * connected through adb, instead of a browser on this machine. Added in fixtures.js for Android runs only.
 * Playwright's Android support is experimental: https://playwright.dev/docs/api/class-android
 */
export const androidFixtures = {
  androidDevice: [
    async ({}, use) => {
      const [device] = await android.devices();
      if (!device) {
        throw new Error('No Android device found. Start an emulator and check `adb devices`.');
      }
      // Chrome reads Playwright's launch flags only on debuggable devices or when it is the debug app
      await device.shell(`am set-debug-app --persistent ${CHROME}`);
      await use(device);
      await device.close();
    },
    { scope: 'worker' },
  ],

  context: async ({ androidDevice, baseURL, storageState }, use, testInfo) => {
    const context = await androidDevice.launchBrowser({ baseURL, hasTouch: true });

    // Chrome reopens the previous test's tabs: start with a single new one
    const oldPages = context.pages();
    const page = await context.newPage();
    await Promise.all(oldPages.map((oldPage) => oldPage.close()));

    // Chrome keeps its data between launches (the cart is in localStorage), so clear the site first.
    // launchBrowser has no storageState option, so the saved login is loaded here.
    const cdp = await context.newCDPSession(page);
    await cdp.send('Storage.clearDataForOrigin', {
      origin: new URL(baseURL).origin,
      storageTypes: 'all',
    });
    await cdp.detach();
    await context.setStorageState(storageState ?? LOGGED_OUT);
    await page.bringToFront();

    // The `trace` option doesn't reach Android contexts, so record the first retry here
    const traced = testInfo.retry === 1;
    if (traced) await context.tracing.start({ screenshots: true, snapshots: true, sources: true });

    await use(context);

    if (traced) {
      const path = testInfo.outputPath('trace.zip');
      await context.tracing.stop({ path });
      testInfo.attachments.push({ name: 'trace', path, contentType: 'application/zip' });
    }
    await context.close();
  },

  page: async ({ context }, use) => {
    await use(context.pages()[0]);
  },
};
