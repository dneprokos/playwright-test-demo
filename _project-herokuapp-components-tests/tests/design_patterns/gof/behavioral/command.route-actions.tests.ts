/**
 * Design pattern demo: Command (GoF Behavioral 1994).
 * Copy of the route tests in `tests/request_intercept/ninja-pizza-intercept.tests.ts`
 * (the original stays in place).
 *
 * Each route handler is a named, reusable command object: AbortRequest, LogAndContinue (Spy),
 * FulfillJson (Stub). Client = test, invoker = Playwright router, receiver = Route.
 * `handledCount` proves the route really matched, so a moved API host fails loudly.
 * Commands: `framework/network/route-actions.ts`.
 *
 * Third-party site: runs only in the "External sites tests" project.
 */
import { Page } from "@playwright/test";
import { test, expect } from "../../../../fixture-extention";
import { AbortRequest, FulfillJson, intercept, LogAndContinue } from "@framework/network/route-actions";
import {
  NINJA_PIZZA_MENU_SECTIONS,
  NINJA_PIZZA_PRODUCTS_ROUTE,
  NINJA_PIZZA_URL,
  ninjaPizzaProductsResponse,
} from "@api/stubs/ninja-pizza/ninja-pizza-product";

test.describe.parallel("[Command] Route actions", () => {
  const pizzaSectionTitle = (page: Page) => page.locator("#pizza div.product-list__title");

  test("LogAndContinue - request passes through and is counted", async ({ page, context }) => {
    //Arrange
    const logProducts = await intercept(context, NINJA_PIZZA_PRODUCTS_ROUTE, new LogAndContinue());

    //Act
    await page.goto(NINJA_PIZZA_URL);

    //Assert
    await expect.soft(pizzaSectionTitle(page)).toBeVisible();
    await expect.poll(() => logProducts.handledCount).toBeGreaterThan(0);
  });

  test("AbortRequest - server-rendered menu should stay visible", async ({ page, context }) => {
    //Arrange
    const abortProducts = await intercept(context, NINJA_PIZZA_PRODUCTS_ROUTE, new AbortRequest());

    //Act
    await page.goto(NINJA_PIZZA_URL);

    //Assert
    await expect.poll(() => abortProducts.handledCount).toBeGreaterThan(0);
    await expect.soft(pizzaSectionTitle(page)).toBeVisible();
  });

  test("FulfillJson with 0 products - menu sections should not be shown", async ({ page, context }) => {
    //Arrange
    const noProducts = await intercept(context, NINJA_PIZZA_PRODUCTS_ROUTE, new FulfillJson(ninjaPizzaProductsResponse()));

    //Act
    await page.goto(NINJA_PIZZA_URL);

    //Assert
    for (const section of NINJA_PIZZA_MENU_SECTIONS) {
      await expect.soft(page.locator(`#${section} div.product-list__title`)).toBeHidden();
    }
    await expect.poll(() => noProducts.handledCount).toBeGreaterThan(0);
  });
});
