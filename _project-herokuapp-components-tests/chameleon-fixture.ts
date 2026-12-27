import { test as base } from "@playwright/test";
import { Builder, WebDriver } from "selenium-webdriver";
import { Options } from "selenium-webdriver/chrome";
import type { BrowserEngine } from "@framework/chameleon/browser-engine";
import { PlaywrightEngine } from "@framework/chameleon/engines/playwright-engine";
import { SeleniumEngine } from "@framework/chameleon/engines/selenium-engine";
import { ActorWithPages, createActor } from "@framework/chameleon/generated-methods";
import { Config } from "./config";
import { chameleonPages } from "./pages-chameleon/pages";

export type EngineName = "playwright" | "selenium";

/** Longer than the 5 s delay of the Dynamic Loading page. */
const ENGINE_TIMEOUT = 15_000;

type ChameleonFixtures = {
  /** Project option: which tool drives the browser. */
  engine: EngineName;
  browserEngine: BrowserEngine;
  /** The only object a scenario needs. */
  I: ActorWithPages<typeof chameleonPages>;
};

function startChrome(): Promise<WebDriver> {
  const options = new Options();
  options.addArguments("--window-size=2045,960");
  if (Config.HEADLESS_BROWSER) options.addArguments("--headless=new");
  // Selenium Manager finds the installed Chrome and downloads a matching chromedriver if needed.
  return new Builder().forBrowser("chrome").setChromeOptions(options).build();
}

/**
 * Composition root of the Chameleon DSL: the only place in this project that knows which tools exist.
 *
 * Playwright resolves fixture dependencies before the body runs, so `page` is also created, and
 * stays blank, when the Selenium engine is selected.
 */
export const test = base.extend<ChameleonFixtures>({
  engine: ["playwright", { option: true }],

  browserEngine: async ({ engine, page }, use, testInfo) => {
    if (engine === "playwright") {
      await use(new PlaywrightEngine(page, ENGINE_TIMEOUT));
      return;
    }

    const driver = await startChrome();
    try {
      await use(new SeleniumEngine(driver, ENGINE_TIMEOUT));
      if (testInfo.status !== testInfo.expectedStatus) {
        const screenshot = Buffer.from(await driver.takeScreenshot(), "base64");
        await testInfo.attach("selenium-screenshot", { body: screenshot, contentType: "image/png" });
      }
    } finally {
      await driver.quit();
    }
  },

  I: async ({ browserEngine }, use) => {
    await use(createActor(browserEngine, chameleonPages, (title, body) => base.step(title, body)));
  },
});
