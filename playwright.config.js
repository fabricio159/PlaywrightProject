import { defineConfig, devices } from '@playwright/test';

/**
 * Read environment variables from file.
 * https://github.com/motdotla/dotenv
 */
import dotenv from 'dotenv';
import path from 'path';
import os from 'os';
import { isAndroidRun } from './tests/android.js';
dotenv.config({ path: path.resolve(__dirname, '.env'), quiet: true });

/* Configure projects for major browsers */
const allProjects = [
  {
    name: 'chromium',
    use: { ...devices['Desktop Chrome'] },
  },

  {
    name: 'firefox',
    use: { ...devices['Desktop Firefox'] },
  },

  {
    name: 'webkit',
    use: { ...devices['Desktop Safari'] },
  },

  /* Emulated mobile browsers: viewport, touch, user agent and pixel ratio of a real device.
   * Android runs on Chromium, iOS on WebKit. This is emulation on a desktop engine, not a real phone.
   * Playwright Test only: testIgnore keeps the generated BDD specs out (see projects below). */
  {
    name: 'mobile-chrome',
    mobile: true,
    use: { ...devices['Pixel 7'] },
  },

  {
    name: 'mobile-safari',
    mobile: true,
    use: { ...devices['iPhone 15'] },
  },

  /* Real Chrome on an Android emulator or phone, through adb (tests/android.js). No device profile:
   * the screen, touch and user agent are the device's own. Runs only when asked for by name. */
  {
    name: 'android-chrome',
    mobile: true,
    android: true,
    use: {},
  },
];

/**
 * Pick browsers with BROWSER in .env, e.g. BROWSER=chromium or BROWSER=chromium,mobile-safari.
 * Empty or "all" runs every project; "desktop" and "mobile" pick one group.
 * android-chrome needs a connected device, so no group includes it and it runs alone.
 */
const browsers = (process.env.BROWSER ?? '')
  .split(',')
  .map((b) => b.trim().toLowerCase())
  .filter(Boolean);
const groups = {
  all: (p) => !p.android,
  desktop: (p) => !p.mobile,
  mobile: (p) => p.mobile && !p.android,
};
const selectedProjects =
  browsers.length === 0
    ? allProjects.filter(groups.all)
    : allProjects.filter(
        (p) =>
          browsers.includes(p.name) ||
          browsers.some((b) => Object.hasOwn(groups, b) && groups[b](p)),
      );

const androidRun = isAndroidRun();
if (browsers.includes('android-chrome') && !androidRun) {
  throw new Error('android-chrome must be the only BROWSER value: the whole run uses the device');
}

/* @mobile-only tests run only on mobile projects, @desktop-only only on desktop ones */
const mobileOnly = /@mobile-only(?![\w-])/;
const desktopOnly = /@desktop-only(?![\w-])/;

/**
 * Pick tests with TAGS in .env: "," means OR, "+" means AND (binds tighter than ",").
 *   TAGS=@smoke               -> smoke
 *   TAGS=@smoke,@login        -> smoke OR login
 *   TAGS=@smoke+@cart         -> smoke AND cart
 *   TAGS=@smoke+@cart,@login  -> (smoke AND cart) OR login
 * Empty or "all" (any case) runs every test. Applies to the BDD config too, since Gherkin tags become Playwright tags.
 * cucumber/cucumber.js only supports the "," (OR) form. Only set on the browser projects, so the setup project still logs in.
 */
const tagGroups = (process.env.TAGS ?? '')
  .split(',')
  .map((g) =>
    g
      .split('+')
      .map((t) => t.trim())
      .filter(Boolean),
  )
  .filter((g) => g.length);
const isAll = (t) => t.toLowerCase() === 'all';
const runAll = tagGroups.length === 0 || tagGroups.flat().some(isAll);
const badTags = tagGroups.flat().filter((t) => !isAll(t) && !/^@[\w-]+$/.test(t));
if (badTags.length) {
  throw new Error(
    `Invalid TAGS value(s): ${badTags.join(', ')}. Tags look like @smoke; use "+" for AND, "," for OR`,
  );
}
/* Each tag is a lookahead (AND), groups are joined with "|" (OR).
 * (?![\w-]) matches whole tags only: @smoke must not match @smoke-extra */
const grep = runAll
  ? undefined
  : new RegExp(tagGroups.map((g) => `^${g.map((t) => `(?=.*${t}(?![\\w-]))`).join('')}`).join('|'));

/**
 * Log in once (tests/auth.setup.js) and start every test with that session.
 * Tests that need a logged-out browser override storageState (see tests/example.spec.js).
 * https://playwright.dev/docs/auth
 */
const authFile = path.resolve(__dirname, 'playwright/.auth/user.json');

/**
 * API tests (tests/api) use the built-in `request` fixture: no browser, no login.
 * Included whatever BROWSER says; SKIP_API=true leaves them out (CI runs them in their own job).
 * Run them alone with `npm run test:api`.
 */
const skipApi = process.env.SKIP_API === 'true';
const apiURL = process.env.API_URL ?? 'https://restful-booker.herokuapp.com';
if (!/^https?:\/\//.test(apiURL)) {
  throw new Error(`Invalid API_URL value: ${apiURL}. It must start with http:// or https://`);
}
/**
 * Mutation testing (mutation/): with MUTANT set, the API tests go through a local proxy that
 * breaks matching responses, so the tests should fail. `npm run test:api:mutation` runs every mutant;
 * `MUTANT=<name> npm run test:api` runs one with the normal reporters. See mutation/mutants.mjs.
 */
const mutant = process.env.MUTANT;
const mutationPort = Number(process.env.MUTATION_PORT ?? 4010);
const mutationURL = `http://127.0.0.1:${mutationPort}`;
/* The mutation runner starts its own proxy per mutant; otherwise Playwright starts it */
const webServer =
  mutant && process.env.MUTATION_EXTERNAL_PROXY !== 'true'
    ? {
        command: 'node mutation/proxy.mjs',
        url: `${mutationURL}/__mutation`,
        reuseExistingServer: false,
        env: { MUTANT: mutant, API_URL: apiURL, MUTATION_PORT: String(mutationPort) },
      }
    : undefined;

const apiProject = {
  name: 'api',
  testDir: './tests/api',
  use: {
    baseURL: mutant ? mutationURL : apiURL,
    extraHTTPHeaders: { Accept: 'application/json' },
  },
  grep,
};

const projects = [
  { name: 'setup', testDir: './tests', testMatch: /auth\.setup\.js/ },
  ...selectedProjects.map(({ mobile, android, ...p }) => ({
    ...p,
    use: { ...p.use, storageState: authFile },
    dependencies: ['setup'],
    /* Mobile projects skip the BDD specs generated in .features-gen/ (mobile is Playwright Test only) */
    testIgnore: mobile ? [/tests[\\/]api[\\/]/, /\.features-gen[\\/]/] : /tests[\\/]api[\\/]/,
    /* Only specs using tests/fixtures.js reach the device; tests/products.spec.js would open desktop Chromium */
    ...(android && { testMatch: /tests[\\/]ui[\\/].*\.spec\.js/ }),
    grep,
    grepInvert: mobile ? desktopOnly : mobileOnly,
  })),
  ...(skipApi ? [] : [apiProject]),
];
const unknown = browsers.filter(
  (b) => !Object.hasOwn(groups, b) && !allProjects.some((p) => p.name === b),
);
if (unknown.length) {
  throw new Error(
    `Unknown BROWSER value(s): ${unknown.join(', ')}. Use: ${Object.keys(groups).join(', ')}, ${allProjects.map((p) => p.name).join(', ')}`,
  );
}

const baseURL = process.env.BASE_URL ?? 'https://playwright.dev';
/* Jira site for Allure issue links, e.g. JIRA_URL=https://your-site.atlassian.net */
const jiraURL = (process.env.JIRA_URL ?? 'https://your-site.atlassian.net').replace(/\/+$/, '');

/**
 * @see https://playwright.dev/docs/test-configuration
 */
export default defineConfig({
  testDir: './tests',
  /* Run tests in files in parallel */
  fullyParallel: true,
  /* Fail the build on CI if you accidentally left test.only in the source code. */
  forbidOnly: !!process.env.CI,
  /* Retry on CI only */
  retries: process.env.CI ? 2 : 0,
  /* Opt out of parallel tests on CI. */
  workers: process.env.CI || androidRun ? 1 : undefined,
  /* Emulators are slow, above all the first time Chrome opens */
  ...(androidRun && { timeout: 90_000, expect: { timeout: 15_000 } }),
  /* Reporters: list in the terminal, HTML to browse, JSON for tools, Allure. See https://playwright.dev/docs/test-reporters
   * JSON goes after HTML: the HTML reporter clears playwright-report/ when it writes.
   * Allure writes raw results to allure-results/ (outside playwright-report/ for the same reason);
   * build the report with `npm run allure:generate`. https://allurereport.org/docs/playwright/ */
  reporter: [
    ['list'],
    ['html'],
    ['json', { outputFile: 'playwright-report/results.json' }],
    [
      'allure-playwright',
      {
        resultsDir: 'allure-results',
        /* Include Playwright's own steps (clicks, fills, expects) in the step tree */
        detail: true,
        suiteTitle: true,
        /* allure.issue('SCRUM-24') or { type: 'issue', description: 'SCRUM-24' } becomes a Jira link */
        links: {
          issue: { nameTemplate: '%s', urlTemplate: `${jiraURL}/browse/%s` },
          tms: { nameTemplate: '%s', urlTemplate: `${jiraURL}/browse/%s` },
        },
        /* Shown in the report's Environment widget */
        environmentInfo: {
          BASE_URL: baseURL,
          API_URL: apiURL,
          BROWSER: process.env.BROWSER || 'all',
          TAGS: process.env.TAGS || 'all',
          NODE: process.version,
          OS: `${os.platform()} ${os.release()}`,
        },
      },
    ],
  ],
  /* Shared settings for all the projects below. See https://playwright.dev/docs/api/class-testoptions. */
  use: {
    /* Base URL to use in actions like `await page.goto('')`. */
    baseURL,

    /* Collect trace when retrying the failed test. See https://playwright.dev/docs/trace-viewer */
    trace: 'on-first-retry',
    /* Kept for failed tests only; the HTML and Allure reports attach them */
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },

  /* Browsers selected with the BROWSER env var (see allProjects above) */
  projects,

  /* Mutation proxy, only when MUTANT is set (see above) */
  webServer,
});
