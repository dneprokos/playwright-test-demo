# playwright-test-demo

![Playwright Image](/images/playwright.png)

## Summary

- UI automation testing framework designed with playwrite/test. Contains multiple projects cover different scenarios

## Projects description

- \_project-organic-shop-site-tests - e2e tests foo Organic shop test site "https://agular-test-shop-cb70d.firebaseapp.com/"
- \_project-rest-api-tests - just sample for Rest API requests
- \_project-test-automation-site-tests - Specific component practice tests project based on "https://qa-automation-test-site.firebaseapp.com/"
- \_project-herokuapp-components-tests - Very complex component practice tests project based on "https://the-internet.herokuapp.com/"

## Chameleon: tool-agnostic tests

*Change the engine, not the tests.* An example of a test DSL that does not depend on the automation tool: the same scenario files run on Playwright or on Selenium. It lives next to the regular page objects in the Herokuapp project and does not replace them.

```ts
import { test } from "@herokuapp/chameleon-fixture";
import { LoginPage, SecureAreaPage } from "@herokuapp/pages-chameleon/pages";
import { urls } from "@herokuapp/pages-chameleon/urls";

test("Login", async ({ I }) => {
  await I.openPage(urls.login());

  // Fluent API
  await I.on(LoginPage)
    .within("form")
    .perform({ username: { fill: "tomsmith" }, password: { fill: "SuperSecretPassword!" }, submit: "click" });
  await I.on(SecureAreaPage).within("content").waitVisibility({ logout: true });

  // Generated methods: the same operations under one name
  await I.onSecureAreaPageWaitContentForContent({ subheader: { text: "Welcome to the Secure Area" } });
});
```

| Layer | Location |
|---|---|
| DSL core (no automation tool imports, enforced by ESLint) | `framework/chameleon/` |
| Playwright and Selenium engines | `framework/chameleon/engines/` |
| Pages described as data, URLs | `_project-herokuapp-components-tests/pages-chameleon/` |
| Fixture that picks the engine and supplies `I` | `_project-herokuapp-components-tests/chameleon-fixture.ts` |
| Scenarios and DSL checks | `_project-herokuapp-components-tests/tests/chameleon/` |

### Run it

From the root folder:

- Playwright engine: `npm run hero:test:chameleon`
- Selenium engine: `npm run hero:test:chameleon:selenium`

The Selenium engine needs Google Chrome installed. Selenium Manager downloads a matching chromedriver on the first run. This project is not part of CI.

### Add a page and a test

1. Describe the page in `pages-chameleon/pages.ts`. Every fragment needs a `root`, and each selector is CSS and must match one element:

   ```ts
   export const ForgotPasswordPage = definePage("ForgotPassword", {
     form: { root: "#forgot_password", email: "#email", submit: "#form_submit" },
   });
   ```

2. Add it to `chameleonPages` in the same file to get the generated `I.onForgotPasswordPage...` methods.
3. Add its address to `pages-chameleon/urls.ts`.
4. Write the scenario in `tests/chameleon/scenarios/`. Both engines pick it up.

| Operation | Accepts |
|---|---|
| `perform` | `"click"`, `"check"`, `"uncheck"`, `{ fill: "text" }`, `{ select: "Option label" }`, run in the written order |
| `waitVisibility` | `true` (visible), `false` (hidden or not in the DOM) |
| `waitContent` | `{ text }` (contains), `{ value }`, `{ checked }` |

Design, trade-offs and when not to use it: [docs/design-patterns.md, section 27](docs/design-patterns.md#27-chameleon-dsl-tool-agnostic-tests).

## Prerequisite

1. Node should be installed: https://nodejs.org/en/download
2. Open root folder in CMD and type command "npm install" or "npm i"

## How to update packages

1. npm install -D @playwright/test@latest

## Global packages to install

1. npm install -g agentql-cli

## How to run tests

1. Navigate project you tests you want to run e.g "cd \_project-test-automation-site-tests"
2. There are several ways how you can run the tests

- Run all tests from CMD/Terminal - "npx playwright test"
- Run specific test from CMD/Terminal - "npx playwright test -g "<test_name>"
- Open UI mode to run the tests from CMD/Terminal - "npx playwright test --ui"
- Install "Playwright Test for VSCode" extension and select the tests you want to run

![VS CODE Test Run Image](/images/run_from_vs_extention.png)

Note: Powershell script inside of each project runs specific test

## Useful playwright commands

1. Get version - "npx @playwright/test --version"
2. Update to latest version - "npm install @playwright/test@latest"
3. Download new browsers - "npx playwright install"
4. Update to specific version - "npm install @playwright/test@1.26"
5. Run plauwright UI mode - "npx playwright test --ui"

Note: A lot of the scripts available in package.json. Just run command "npm run <script_name>"

## Run tests in docker container

### Herokuapp project

- Docker and docker-compose should be installed on the machine
- Dockerfile and docker compose located in the root of the repo
- On Windows, it is easier run PowerShell script "run-herokua-tests-docker.ps1"
