# PlaywrightProject

UI tests for [Swag Labs (saucedemo.com)](https://www.saucedemo.com/), written three ways, plus API tests (see [4. API tests](#4-api-tests)):

| Approach | Location | Runner |
| --- | --- | --- |
| 1. Playwright Test | `tests/` | `@playwright/test` |
| 2. BDD with playwright-bdd | `bdd/` | `playwright-bdd` + `@playwright/test` |
| 3. BDD with Cucumber | `cucumber/` | `@cucumber/cucumber` + Playwright library |

All three cover the same scenarios: the page title is "Swag Labs", `standard_user` can log in and land on the Products page, and the Products page lists 6 items.

## Login session (storageState)

Each approach logs in **once per run**, saves the session (cookies + localStorage) with `storageState`, and starts every test already logged in. Tests that check the login form opt out and start with an empty browser.

| Approach | Logs in once | Opt out of the session |
| --- | --- | --- |
| Playwright Test | `tests/auth.setup.js` (the `setup` project, saved to `playwright/.auth/user.json`) | `test.use({ storageState: { cookies: [], origins: [] } })` |
| playwright-bdd | same `setup` project (via `playwright.bdd.config.js`) | tag the feature/scenario `@logged-out` (`bdd/steps/fixtures.js`) |
| Cucumber | `BeforeAll` in `cucumber/support/hooks.js` (kept in memory) | tag the feature/scenario `@logged-out` |

If the session is missing or expired, the Products checks fail with `Session expired or missing: storageState is stale`. `playwright/.auth/` is git-ignored because it holds session cookies.

## Prerequisites

- Node.js (LTS)
- Dependencies and browsers:

  ```bash
  npm install
  npx playwright install --with-deps
  ```

- Environment file: copy `.env.example` to `.env` and adjust it if needed. All three approaches read it.

  ```bash
  cp .env.example .env
  ```

  | Variable | Purpose | Default |
  | --- | --- | --- |
  | `BASE_URL` | Site under test | `https://playwright.dev` (set to saucedemo in `.env.example`) |
  | `API_URL` | API under test for `tests/api` | `https://restful-booker.herokuapp.com` |
  | `SAUCE_USERNAME` / `SAUCE_PASSWORD` | Login credentials | `standard_user` / `secret_sauce` |
  | `BROWSER` | `all`, `desktop`, `mobile`, `chromium`, `firefox`, `webkit`, `mobile-chrome`, `mobile-safari` (comma-separated). Mobile projects are emulated (Pixel 7 / iPhone 15) and run Playwright Test only; tag tests `@mobile-only` or `@desktop-only` to limit them. `android-chrome` (used alone) needs a connected Android device, see [Chrome on Android](#chrome-on-android) | `all` |
  | `TAGS` | `all`, or tags like `@smoke,@login` (comma-separated, runs tests with any of them) | `all` |
  | `JIRA_URL` | Jira site for Allure issue links | `https://your-site.atlassian.net` |

## 1. Playwright Test

Specs live in `tests/` and use `playwright.config.js`. The `setup` project (`tests/auth.setup.js`) runs first; browser projects depend on it.

```bash
npm test                 # all browsers selected by BROWSER
npm run test:headed      # with a visible browser
npm run test:ui          # Playwright UI mode
npm run test:chromium    # chromium only
npm run report           # open the last HTML report
npm run test:allure      # clean allure-results, run the tests, build allure-report/
npm run allure:open      # open the Allure report
```

### Chrome on Android

`npm run test:android` runs the `tests/ui` specs in the real Chrome of an Android emulator or phone connected through `adb`. The CI `android` job does this on an emulator for every push and pull request, so you don't need Android tools on your machine.

- `tests/android.js` replaces the `context` and `page` fixtures: it opens Chrome on the device, clears the site's data and loads the saved login before each test. The specs and page objects are the same.
- The `setup` login also runs on the device, and tests run one at a time.
- `all` and `mobile` don't include it, because it fails without a device.
- Specs must import `test` from `tests/fixtures.js`. `tests/products.spec.js` doesn't, so it is left out.
- Failed tests get a screenshot, and the first retry gets a trace. There is no video.

Unlike `mobile-chrome`, which is desktop Chromium with a phone's screen size, this is Chrome for Android on Android. An emulator is still not a physical phone. Playwright's [Android support](https://playwright.dev/docs/api/class-android) is experimental.

## 2. BDD with playwright-bdd

Features are in `bdd/features/` and step definitions in `bdd/steps/`. Steps import `Given/When/Then` from `bdd/steps/fixtures.js`. `playwright.bdd.config.js` reuses `playwright.config.js` and swaps in the generated tests.

```bash
npm run test:bdd         # generate specs, then run them
npm run test:bdd:headed
npm run test:bdd:ui
```

Each run first calls `bddgen`, which turns the `.feature` files into specs under `.features-gen/`. That folder is generated and git-ignored, so don't edit it; change the `.feature` or step files instead. Results go to the same HTML report (`npm run report`).

## 3. BDD with Cucumber

`cucumber/` is a self-contained package with its own `package.json`.

```
cucumber/
├── cucumber.js          # Cucumber config
├── features/            # .feature files
├── steps/               # step definitions (use this.page)
└── support/
    ├── world.js         # custom World, loads ../.env
    └── hooks.js         # browser + login per run, fresh context/page per scenario
```

```bash
cd cucumber
npm install              # first time only
npm test                 # headless
npm run test:headed      # with a visible browser
```

The HTML report is written to `cucumber/reports/cucumber-report.html`. Failed scenarios get a screenshot attached.

Notes:
- `BROWSER` takes a single browser here; empty or `all` means chromium. To run another browser: `BROWSER=firefox npm test`.
- Scenarios run one at a time (no parallel workers).

## 4. API tests

Specs live in `tests/api/` and use the built-in `request` fixture to send HTTP calls to `API_URL`. They run in their own `api` project in `playwright.config.js`:

- no browser is opened, and the `setup` login does not run first
- they run once, not once per browser, and `BROWSER` does not filter them out
- `TAGS` still applies (the samples are tagged `@api`)
- browser projects ignore `tests/api/`, and BDD runs leave the `api` project out

```bash
npm run test:api         # API tests only
npm test                 # browser tests + API tests
```

Paths in requests are relative to `API_URL`, e.g. `request.get('/booking/1')`. A spec that targets a different API overrides it with `test.use({ baseURL })` (see `tests/api/posts.spec.js`). Results go to the same HTML report.

### Mutation tests

Mutation tests check that the API tests catch bad responses. A local proxy (`mutation/proxy.mjs`) sits between the tests and `API_URL` and changes one kind of response, such as a wrong status, a missing field or a changed value. That change is called a mutant. The tests should then fail:

- **killed**: at least one test failed, so the tests catch that bug
- **SURVIVED**: every test passed, so the tests would miss that bug in the real API and an assertion needs tightening

The specs don't change. With `MUTANT` set, the `api` project's `baseURL` points at the proxy (`http://127.0.0.1:4010`, or set `MUTATION_PORT`). `page.route()` can't be used here, because it doesn't intercept requests from the `request` fixture. Specs that set their own `baseURL` (`tests/api/posts.spec.js`) don't go through the proxy.

```bash
npm run test:api:mutation                           # every mutant, one at a time, with a killed/survived summary
npm run test:api:mutation -- post-price-off-by-one  # only the named mutant(s)
MUTANT=post-price-off-by-one npm run test:api       # one mutant, with the normal HTML/Allure reports (Linux/macOS/WSL)
```

| File                   | What it does                                                                       |
| ---------------------- | ---------------------------------------------------------------------------------- |
| `mutation/mutants.mjs` | The list of mutants. This is the only file you edit to add one                     |
| `mutation/proxy.mjs`   | Forwards requests to `API_URL` and applies the active mutant                       |
| `mutation/run.mjs`     | Starts the proxy for each mutant, runs its tests and reports which tests killed it |

Per-mutant JSON reports go to `mutation-results/` (git-ignored). The runner exits with 1 if any mutant is not killed, so it can run in CI. The files are `.mjs` so that Node loads them as ES modules while `package.json` stays `"type": "commonjs"`.

#### Mutation Allure report

The runner also writes one Allure result per mutant to `mutation-results/allure-results/`. The report has its own config (`mutation/allurerc.mjs`), output (`mutation-allure-report/`) and history (`mutation-allure-history.jsonl`), so the deliberate test failures never reach the main report. To run the mutants and view the report:

```bash
npm run test:api:mutation         # 1. run every mutant through the proxy
npm run mutation:allure:generate  # 2. build the report from mutation-results/allure-results
npm run mutation:allure:open      # 3. serve it and open it in the browser (Ctrl+C to stop)
```

As one line: `npm run test:api:mutation ; npm run mutation:allure:generate && npm run mutation:allure:open`. Use `;` after the first command, not `&&`. The runner exits with 1 when a mutant survives, and `&&` would then skip the report, on exactly the run you need it. To run only some mutants, name them in step 1: `npm run test:api:mutation -- post-price-off-by-one get-status-404`.

- Use the `mutation:` scripts. `npm run allure:open` opens the main report (`allure-report/`), not this one.
- If the browser doesn't open by itself (e.g. under WSL), open the `Allure is running on http://localhost:...` URL that step 3 prints.

The colours show what the tests did under the mutant: red means they failed, which is what you want. A healthy run is all red, and Allure's "success rate" stays at 0%. Count the red results to get the mutation score.

| Colour in the report | Meaning |
|---|---|
| Red (failed) | The mutant was **killed**: the tests failed, so they catch that bug. This is the good result |
| Yellow (broken) | The mutant **survived**: the tests passed, so they would miss that bug. Tighten an assertion |
| Purple (unknown) | The mutant never matched a request, a test title in `tests` is stale, or `mutate` errored |

The CI `mutation` job doesn't follow the colours: it passes when every mutant is killed (all red) and fails on any yellow or purple result.

Click a mutant to see one step per test that ran (with the assertion that caught it), the mutant's code in the description, and its Playwright JSON report under attachments. The trend chart fills in from the second run onwards.

#### Adding a mutant

1. **Pick the test(s) and the response to break.** Note each test's exact title (the first argument to `test()`) and the method and path of the response.

2. **Add an entry to `mutants` in `mutation/mutants.mjs`.** The key is the mutant's name and appears in the report:

   ```js
   'post-lastname-empty': {
     tests: [POST_TEST],     // exact test titles; the runner runs only these
     match: createBooking,   // which requests this mutant applies to
     mutate: (res) => {      // change res.status and/or res.body in place
       res.body.booking.lastname = '';
     },
   },
   ```

   | Field    | Required | Description                                                                                          |
   | -------- | -------- | ---------------------------------------------------------------------------------------------------- |
   | `tests`  | no       | Titles of the tests this mutant is for. Leave it out to run every API test                           |
   | `match`  | yes      | `({ method, path, body }) => boolean`. `path` has no query string; `body` is the parsed request JSON |
   | `mutate` | yes      | `(res) => void`. `res.status` is the HTTP status, `res.body` the parsed response JSON                |

   For a new endpoint, add a matcher next to `createBooking` and `getBooking`, for example `({ method, path }) => method === 'PUT' && /^\/booking\/\d+$/.test(path)`. For a new test, add a title constant next to `POST_TEST` and `GET_TEST`.

3. **Run it:** `npm run test:api:mutation -- post-lastname-empty`

4. **Read the result:**

   | Result                      | Meaning                                                        | What to do                                                           |
   | --------------------------- | -------------------------------------------------------------- | -------------------------------------------------------------------- |
   | `killed by: <tests>`        | The tests caught it                                            | Nothing; keep the mutant                                             |
   | `SURVIVED`                  | The tests passed with the broken response                      | Tighten the assertion it got past (e.g. `toMatchObject` → `toEqual`) |
   | `NOT APPLIED`               | `match` never matched a request                                | Fix the method or path in `match`                                    |
   | `ERROR no test titled: ...` | A title in `tests` doesn't match any test                      | Update the title, e.g. after renaming a test                         |
   | `ERROR ...` (other)         | `mutate` threw, e.g. the response wasn't the shape it expected | Fix `mutate`, or narrow `match`                                      |

5. **New spec file?** The runner only runs `tests/api/booking.spec.js` by default. To include other specs, set `MUTATION_SPECS`, for example `MUTATION_SPECS=tests/api npm run test:api:mutation`.

**When several tests call the same path:** a mutant changes every matching response, whichever test sent the request. For example, the GET test creates its booking with `POST /booking` first. Use `tests` to aim a mutant at the test whose assertions it should break. Otherwise another test failing in its setup counts as a kill and hides whether the intended checks work. A mutant can list several tests; the report shows which killed it and which still passed (see `post-additionalneeds-dropped`).

Good kinds of mutant: a wrong status (200 → 500/404), a missing field, a wrong type (`111` → `"111"`), a wrong value (flipped boolean, shifted date), an extra field, or a wrong shape (`{}`, an array).

## Allure report

Every runner also writes [Allure](https://allurereport.org/) results. The CLI is Allure 3 (the `allure` npm package), so Java isn't needed.

| Approach | Reporter | Results | Report |
| --- | --- | --- | --- |
| Playwright Test + playwright-bdd | `allure-playwright` (in `playwright.config.js`) | `allure-results/` | `allure-report/` |
| Cucumber | `allure-cucumberjs/reporter` (in `cucumber/cucumber.js`) | `cucumber/reports/allure-results/` | `cucumber/reports/allure-report/` |
| Mutation tests | `mutation/run.mjs`, one result per mutant (see [Mutation Allure report](#mutation-allure-report)) | `mutation-results/allure-results/` | `mutation-allure-report/` |

```bash
npm run test:allure                          # clean results, run Playwright tests, generate the report
npm run allure:clean                         # results pile up across runs: clean before a fresh run
npm run test:bdd && npm run allure:generate  # results from several runs end up in one report
npm run allure:open
cd cucumber && npm test && npm run allure:generate && npm run allure:open
```

`allurerc.mjs` (and `cucumber/allurerc.mjs`) hold the report settings. `historyPath` (`allure-history.jsonl`, git-ignored; `cucumber/reports/allure-history.jsonl` for Cucumber) keeps a summary of the last 50 generated reports, so reports show trends, flaky tests and a History tab per test. Don't delete it between runs. Failed tests get their screenshot, video and error context attached; traces are attached on retries.

### Metadata

Labels decide where tests appear (Behaviors tab: epic → feature → story) and what you can filter on.

| What | Where |
| --- | --- |
| Epic and owner for every UI test | auto fixture in `pages/allure.js` (`tests/fixtures.js` and `bdd/steps/fixtures.js` include it); `cucumber/support/allure.js` for Cucumber |
| Feature, story, severity per test | annotations named `allure.label.<name>` (see `tests/ui/*.spec.js`) |
| Feature and story for BDD | taken from the Feature and Scenario names (`bdd/steps/fixtures.js`; built into allure-cucumberjs) |
| Specs that import `@playwright/test` directly | `test.beforeEach` calling `allure.epic()` / `allure.feature()` (see `tests/api/*.spec.js`) |
| Steps | page-object methods are wrapped in `allure.step()`; Playwright's own steps are included too (`detail: true`) |
| Tags | Playwright and Gherkin tags (`@smoke`) become Allure tags automatically |

```js
test(
  'checkout',
  {
    tag: '@smoke',
    annotation: [
      { type: 'allure.label.feature', description: 'Checkout' },
      { type: 'allure.label.severity', description: 'critical' }, // blocker, critical, normal, minor, trivial
      { type: 'issue', description: 'SCRUM-24' }, // link: JIRA_URL/browse/SCRUM-24
    ],
  },
  async ({ page }) => { ... },
);
```

An annotation's `type` must be `allure.label.<name>` (or `issue`, `tms`, `description`). Any other type, like plain `feature`, shows up as a step instead of a label. Inside a test, `import * as allure from 'allure-js-commons'` works too: `await allure.severity('critical')`, `await allure.parameter('user', name)`, `await allure.attachment('body', json, 'application/json')`.

For Cucumber, the Gherkin tags `@issue:SCRUM-24` and `@severity:critical` become a Jira link and the severity label (`formatOptions` in `cucumber/cucumber.js`).

## CI

`.github/workflows/playwright.yml` runs approach 1 (`npx playwright test` with `SKIP_API=true`) and, in a separate `api` job with no browser install, the API tests (`npm run test:api`), on pushes and pull requests to `main`/`master`. The `playwright` job also runs the BDD suite, a `cucumber` job runs the Cucumber suite, and a `mutation` job runs the [mutation tests](#mutation-tests) (`npm run test:api:mutation`). That job fails if any mutant survives, and uploads the per-mutant reports as `mutation-results`.

Each job also generates an Allure report and uploads it as an artifact: `allure-report` (Playwright + BDD combined), `api-allure-report`, `mutation-allure-report`, and the Allure report inside `cucumber-report`. Allure history is kept between CI runs with `actions/cache`. Each job restores the newest `allure-history.jsonl` before its tests run and saves it again after generating the report, so downloaded reports show trends, flaky tests and per-test history. Notes:
- Each job (`playwright`, `api`, `mutation`, `cucumber`) has its own history (the `mutation` job's is `mutation-allure-history.jsonl`), keyed per branch. A new branch starts from another branch's history (PRs can read master's).
- Caches that aren't used for 7 days are deleted by GitHub, and the history is lost with them.
- Manual runs with a different browser or tags go into the same history.
