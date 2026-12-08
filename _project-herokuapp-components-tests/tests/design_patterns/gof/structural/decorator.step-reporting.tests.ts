/**
 * Design pattern demo: Decorator (GoF Structural; TypeScript 5 method decorator).
 * Same flow as `tests/login-page.tests.ts` (the original stays in place).
 *
 * LoginPage methods are decorated with `@step(...)` (`framework/decorators/step-decorator.ts`).
 * The test has no `test.step()` calls, yet the report shows one step per decorated method:
 *   "Read credential tips from the form" > "Login to application" > "Verify that user was logged in".
 */
import { test } from "../../../../fixture-extention";
import PageDataConstants from "../../../../pages/pages-constants";

test.describe.parallel("[Decorator] @step on page methods", () => {
  test("Login flow is reported as decorated steps", async ({ mainPage, loginPage, baseURL }) => {
    //Arrange
    await mainPage.navigateUrl(new PageDataConstants(baseURL as string).loginPage.getUrlPath());
    const [username, password] = await loginPage.getUsernameAndPassword(); // @step

    //Act
    await loginPage.performLoginActions(username, password); // @step

    //Assert
    await loginPage.verifyThatUserWasLoggedIn(); // @step
  });
});
