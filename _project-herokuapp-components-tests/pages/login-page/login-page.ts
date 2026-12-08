import { BasePage } from "@framework/page-base/base-page";
import { step } from "@framework/decorators/step-decorator";
import { expect, Locator, Page } from "@playwright/test";

export default class LoginPage extends BasePage {
  userNameLocator: Locator;
  passwordLocator: Locator;
  loginFormLocator: Locator;
  loginTextContentLocator: Locator;
  credentialTipsLocator: Locator;
  submitButtonLocator: Locator;
  logoutButtonLocator: Locator;

  constructor(page: Page) {
    super(page);

    this.userNameLocator = this.page.locator("#username");
    this.passwordLocator = this.page.locator("#password");
    this.loginFormLocator = this.page.locator("#login");
    this.loginTextContentLocator = this.page.locator("h4.subheader");
    this.credentialTipsLocator = this.page.locator("h4.subheader > em");
    this.submitButtonLocator = this.page.locator('button[type="submit"]');
    this.logoutButtonLocator = this.page.getByRole("link", { name: "Logout" });
  }

  @step("Read credential tips from the form")
  async getUsernameAndPassword(): Promise<[string, string]> {
    // allInnerTexts() does not wait, so wait for both tips to render first.
    await expect(this.credentialTipsLocator).toHaveCount(2);
    const [username, password] = await this.credentialTipsLocator.allInnerTexts();
    return [username, password];
  }

  async fillUsernameAndPassword(
    username: string,
    password: string
  ): Promise<void> {
    await this.userNameLocator.fill(username);
    await this.passwordLocator.fill(password);
  }

  @step("Login to application")
  async performLoginActions(username: string, password: string): Promise<void> {
    await this.fillUsernameAndPassword(username, password);
    await this.submitButtonLocator.click();
  }

  async getWelcomeMessage(): Promise<string> {
    return await this.loginTextContentLocator.innerText();
  }

  async isLogoutButtonDisplayed(): Promise<boolean> {
    return await this.logoutButtonLocator.isVisible();
  }

  async clickLogoutButton(): Promise<void> {
    await this.logoutButtonLocator.click();
  }

  /** Web-first assertions: each one retries until the secure area renders or the timeout expires. */
  @step("Verify that user was logged in")
  async verifyThatUserWasLoggedIn(): Promise<void> {
    await expect(this.loginTextContentLocator).toHaveText(
      "Welcome to the Secure Area. When you are done click logout below."
    );
    await expect(this.logoutButtonLocator).toBeVisible();
  }
}
