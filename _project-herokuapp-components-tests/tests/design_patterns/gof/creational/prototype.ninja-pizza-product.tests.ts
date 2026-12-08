/**
 * Design pattern demo: Prototype (GoF Creational 1994).
 * Copy of the "return 1 product" test in `tests/request_intercept/ninja-pizza-intercept.tests.ts`
 * (the original stays in place).
 *
 * One known-good pizza captured from the live API is the prototype; `clone()` deep-copies it and
 * `withX()` changes only the copy. Replaces ~100 lines of JSON per test file.
 * Prototype: `services-rest-api/stubs/ninja-pizza/ninja-pizza-product.ts`.
 *
 * Third-party site: runs only in the "External sites tests" project.
 */
import { test, expect } from "../../../../fixture-extention";
import { FulfillJson, intercept } from "@framework/network/route-actions";
import {
  NINJA_PIZZA_PRODUCTS_ROUTE,
  NINJA_PIZZA_URL,
  ninjaPizzaProductsResponse,
  NinjaPizzaProductPrototype,
} from "@api/stubs/ninja-pizza/ninja-pizza-product";

test.describe.parallel("[Prototype] Ninja pizza product stubs", () => {
  test("Clone the prototype with a new title - only that product should appear", async ({ page, context }) => {
    //Arrange
    const stubbedPizza = NinjaPizzaProductPrototype.pizza.clone().withId("stub-1").withTitle("Stubbed Carbonara");
    const fulfill = await intercept(context, NINJA_PIZZA_PRODUCTS_ROUTE, new FulfillJson(ninjaPizzaProductsResponse(stubbedPizza)));

    //Act
    await page.goto(NINJA_PIZZA_URL);

    //Assert
    await expect(page.locator("a.product-card__title")).toHaveText(["Stubbed Carbonara"]);
    await expect.poll(() => fulfill.handledCount).toBeGreaterThan(0);
  });

  test("Clones are independent - changing one copy never changes the prototype", async () => {
    //Arrange
    const original = NinjaPizzaProductPrototype.pizza.clone();

    //Act
    const changed = NinjaPizzaProductPrototype.pizza.clone().withTitle("Changed");

    //Assert
    expect(changed).not.toEqual(original);
    expect(changed.toJSON().translates.every((translation) => translation.title === "Changed")).toBe(true);
    expect(original.toJSON().translates.some((translation) => translation.title === "Changed")).toBe(false);
    expect(NinjaPizzaProductPrototype.pizza.clone()).toEqual(original);
  });

  test("Registry prototype is read-only - withX() without clone() should throw", async () => {
    //Arrange
    const before = NinjaPizzaProductPrototype.pizza.toJSON();

    //Act + Assert
    expect(() => NinjaPizzaProductPrototype.pizza.withTitle("Hijacked")).toThrow("call clone() before withX()");
    expect(() => NinjaPizzaProductPrototype.pizza.withPrice(1)).toThrow("read-only");
    expect(NinjaPizzaProductPrototype.pizza.toJSON()).toEqual(before);
  });
});
