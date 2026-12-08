/**
 * Design pattern demo: Page Object (Test Automation; Selenium ~2009, Fowler PageObject 2013).
 * Copy of `tests/login-page.tests.ts` (the original stays in place).
 *
 * The test never touches a locator: LoginPage hides them behind intention-revealing methods.
 * Page Object: `pages/login-page/login-page.ts`.
 */
import { test } from "@herokuapp/fixture-extention";
import PageDataConstants from "@herokuapp/pages/pages-constants";

test.describe.parallel("[Page Object] Form-authentication page", () => {
  test.beforeEach(async ({ mainPage, baseURL }) => {
    await mainPage.navigateUrl(new PageDataConstants(baseURL as string).loginPage.getUrlPath());
    await mainPage.waitForPageLoad();
  });

  test("Perform authentication with provided credentials on page", async ({ loginPage }) => {
    //Arrange
    const [username, password] = await loginPage.getUsernameAndPassword();

    //Act
    await loginPage.performLoginActions(username, password);

    //Assert
    await loginPage.verifyThatUserWasLoggedIn();
  });
});
