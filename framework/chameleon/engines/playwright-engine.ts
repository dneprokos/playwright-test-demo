import { expect, Page } from "@playwright/test";
import type { BrowserEngine } from "../browser-engine";

/** GoF Adapter: Playwright. Auto-waiting and strict locators already match the contract. */
export class PlaywrightEngine implements BrowserEngine {
  readonly name = "playwright";

  constructor(
    private readonly page: Page,
    private readonly timeout: number,
  ) {}

  async navigate(url: string): Promise<void> {
    await this.page.goto(url);
  }

  async click(selector: string): Promise<void> {
    await this.page.locator(selector).click({ timeout: this.timeout });
  }

  async fill(selector: string, value: string): Promise<void> {
    await this.page.locator(selector).fill(value, { timeout: this.timeout });
  }

  async check(selector: string): Promise<void> {
    await this.page.locator(selector).check({ timeout: this.timeout });
  }

  async uncheck(selector: string): Promise<void> {
    await this.page.locator(selector).uncheck({ timeout: this.timeout });
  }

  async select(selector: string, label: string): Promise<void> {
    await this.page.locator(selector).selectOption({ label }, { timeout: this.timeout });
  }

  async waitVisible(selector: string): Promise<void> {
    await expect(this.page.locator(selector)).toBeVisible({ timeout: this.timeout });
  }

  async waitHidden(selector: string): Promise<void> {
    await expect(this.page.locator(selector)).toBeHidden({ timeout: this.timeout });
  }

  async waitText(selector: string, text: string): Promise<void> {
    // innerText is the rendered text, which is also what Selenium's getText() returns.
    await expect(this.page.locator(selector)).toContainText(text, { timeout: this.timeout, useInnerText: true });
  }

  async waitValue(selector: string, value: string): Promise<void> {
    await expect(this.page.locator(selector)).toHaveValue(value, { timeout: this.timeout });
  }

  async waitChecked(selector: string, checked: boolean): Promise<void> {
    await expect(this.page.locator(selector)).toBeChecked({ checked, timeout: this.timeout });
  }
}
