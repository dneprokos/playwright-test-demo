import { By, error as SeleniumError, WebDriver, WebElement } from "selenium-webdriver";
import type { BrowserEngine } from "../browser-engine";

const POLL_INTERVAL = 100;

/** Errors that mean "the page is not ready yet": the operation is tried again until the timeout. */
const TRANSIENT_ERRORS = [
  SeleniumError.StaleElementReferenceError,
  SeleniumError.ElementNotInteractableError,
  SeleniumError.ElementClickInterceptedError,
  SeleniumError.InvalidElementStateError,
];

const normalize = (text: string) => text.replace(/\s+/g, " ").trim();

/**
 * GoF Adapter: Selenium WebDriver.
 *
 * Selenium acts immediately, so this adapter adds what the contract promises and Playwright has
 * built in: waiting for the element, retrying while it is not ready, and requiring a single match.
 */
export class SeleniumEngine implements BrowserEngine {
  readonly name = "selenium";

  constructor(
    private readonly driver: WebDriver,
    private readonly timeout: number,
  ) {}

  async navigate(url: string): Promise<void> {
    await this.driver.get(url);
  }

  async click(selector: string): Promise<void> {
    await this.actOn(selector, (element) => element.click());
  }

  async fill(selector: string, value: string): Promise<void> {
    await this.actOn(selector, async (element) => {
      await element.clear();
      await element.sendKeys(value);
    });
  }

  async check(selector: string): Promise<void> {
    await this.setChecked(selector, true);
  }

  async uncheck(selector: string): Promise<void> {
    await this.setChecked(selector, false);
  }

  async select(selector: string, label: string): Promise<void> {
    await this.waitUntil(selector, `option "${label}" to be available`, async (element) => {
      if (!element || !(await element.isEnabled())) return false;
      for (const option of await element.findElements(By.css("option"))) {
        if (normalize(await option.getText()) === label && (await option.isEnabled())) {
          await option.click();
          return true;
        }
      }
      return false;
    });
  }

  async waitVisible(selector: string): Promise<void> {
    await this.waitUntil(selector, "element to be visible", async (element) => !!element && element.isDisplayed());
  }

  async waitHidden(selector: string): Promise<void> {
    await this.waitUntil(selector, "element to be hidden", async (element) => !element || !(await element.isDisplayed()));
  }

  async waitText(selector: string, text: string): Promise<void> {
    await this.waitFor(selector, `text containing "${text}"`, async (element) => normalize(await element.getText()), (actual) =>
      actual.includes(normalize(text)),
    );
  }

  async waitValue(selector: string, value: string): Promise<void> {
    await this.waitFor(selector, `value "${value}"`, (element) => element.getAttribute("value"), (actual) => actual === value);
  }

  async waitChecked(selector: string, checked: boolean): Promise<void> {
    await this.waitFor(selector, `checked to be ${checked}`, (element) => element.isSelected(), (actual) => actual === checked);
  }

  private async setChecked(selector: string, checked: boolean): Promise<void> {
    await this.actOn(selector, async (element) => {
      if ((await element.isSelected()) !== checked) await element.click();
    });
  }

  /** Runs the action once the element is visible and enabled. */
  private async actOn(selector: string, action: (element: WebElement) => Promise<void>): Promise<void> {
    await this.waitUntil(selector, "element to be visible and enabled", async (element) => {
      if (!element || !(await element.isDisplayed()) || !(await element.isEnabled())) return false;
      await action(element);
      return true;
    });
  }

  /** Waits for a property of the element and reports the last value seen when it never matches. */
  private async waitFor<T>(
    selector: string,
    expectation: string,
    read: (element: WebElement) => Promise<T>,
    matches: (actual: T) => boolean,
  ): Promise<void> {
    let lastSeen = "element not found";
    await this.waitUntil(
      selector,
      expectation,
      async (element) => {
        if (!element) return false;
        const actual = await read(element);
        lastSeen = `last seen ${JSON.stringify(actual)}`;
        return matches(actual);
      },
      () => lastSeen,
    );
  }

  private async waitUntil(
    selector: string,
    expectation: string,
    condition: (element: WebElement | undefined) => Promise<boolean>,
    details: () => string | undefined = () => undefined,
  ): Promise<void> {
    const deadline = Date.now() + this.timeout;
    let lastError: Error | undefined;

    do {
      try {
        if (await condition(await this.findSingle(selector))) return;
        lastError = undefined;
      } catch (error) {
        if (!TRANSIENT_ERRORS.some((type) => error instanceof type)) throw error;
        lastError = error as Error;
      }
      await this.driver.sleep(POLL_INTERVAL);
    } while (Date.now() < deadline);

    const reason = lastError?.message ?? details();
    throw new Error(`Timed out after ${this.timeout}ms waiting for ${expectation}${reason ? ` (${reason})` : ""}`);
  }

  private async findSingle(selector: string): Promise<WebElement | undefined> {
    const elements = await this.driver.findElements(By.css(selector));
    if (elements.length > 1) {
      throw new Error(`Selector "${selector}" matches ${elements.length} elements, expected one`);
    }
    return elements[0];
  }
}
