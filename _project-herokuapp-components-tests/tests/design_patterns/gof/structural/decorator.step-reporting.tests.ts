/**
 * Design pattern demo: `@step` method decorator (TypeScript 5), related to but not the GoF Decorator.
 * Same flow as `tests/login-page.tests.ts` (the original stays in place).
 *
 * Same intent as GoF Decorator: add behaviour (report steps) without changing the wrapped code.
 * Different mechanism: GoF wraps an *object* at runtime with another object that implements the
 * same interface, so wrappers can be stacked and swapped per instance. `@step` replaces a *method*
 * once, when the class is defined, so every LoginPage instance is wrapped the same way.
 *
 * LoginPage methods are decorated with `@step(...)` (`framework/decorators/step-decorator.ts`).
 * The test has no `test.step()` calls, yet the report shows one step per decorated method.
 * `reportedSteps` records the titles handed to Playwright, so the report content is asserted.
 */
import { test as playwrightTest } from "@playwright/test";
import { test as base, expect } from "../../../../fixture-extention";
import { step } from "@framework/decorators/step-decorator";
import PageDataConstants from "../../../../pages/pages-constants";

/** Spy on the `test.step` that `@step` calls; it still delegates, so the real report is unchanged. */
const test = base.extend<{ reportedSteps: string[] }>({
  // eslint-disable-next-line no-empty-pattern
  reportedSteps: async ({}, use) => {
    const titles: string[] = [];
    const original = playwrightTest.step;
    const spy = ((title: string, ...rest: unknown[]) => {
      titles.push(title);
      return (original as (title: string, ...rest: unknown[]) => unknown)(title, ...rest);
    }) as typeof original;
    playwrightTest.step = Object.assign(spy, { skip: original.skip });
    try {
      await use(titles);
    } finally {
      playwrightTest.step = original;
    }
  },
});

class Checkout {
  @step()
  async pay(cardNumber: string): Promise<string> {
    return cardNumber ? "paid" : "declined";
  }

  @step("Apply coupon {0}")
  async applyCoupon(code: string): Promise<string> {
    return code;
  }
}

test.describe("[Decorator] @step titles", () => {
  test("Default title is Class.method and never prints arguments", async ({ reportedSteps }) => {
    //Act
    const result = await new Checkout().pay("4111 1111 1111 1111");

    //Assert
    expect(result).toBe("paid");
    expect(reportedSteps).toEqual(["Checkout.pay"]);
  });

  test("{n} placeholders are replaced with the matching argument", async ({ reportedSteps }) => {
    //Act
    await new Checkout().applyCoupon("WINTER10");

    //Assert
    expect(reportedSteps).toEqual(["Apply coupon WINTER10"]);
  });
});

test.describe.parallel("[Decorator] @step on page methods", () => {
  test("Login flow is reported as decorated steps", async ({ mainPage, loginPage, baseURL, reportedSteps }) => {
    //Arrange
    await mainPage.navigateUrl(new PageDataConstants(baseURL as string).loginPage.getUrlPath());
    const [username, password] = await loginPage.getUsernameAndPassword(); // @step

    //Act
    await loginPage.performLoginActions(username, password); // @step

    //Assert
    await loginPage.verifyThatUserWasLoggedIn(); // @step
    expect(reportedSteps).toEqual([
      "Read credential tips from the form",
      "Login to application",
      "Verify that user was logged in",
    ]);
    expect(reportedSteps.join(" "), "credentials must not leak into step titles").not.toContain(password);
  });
});
