/**
 * Checks of the DSL itself. A fake engine records the calls, so no browser or site is needed.
 */
import { expect, test } from "@playwright/test";
import type { BrowserEngine } from "@framework/chameleon/browser-engine";
import { createActor } from "@framework/chameleon/generated-methods";
import { definePage } from "@framework/chameleon/page-definition";

const ProductsPage = definePage("Products", {
  toolbar: { root: "#toolbar", create: "#create" },
  createDialog: { root: "#dialog", name: "#name", type: "#type", active: "#active", save: "#save" },
});

function setUp(overrides: Partial<BrowserEngine> = {}) {
  const calls: string[] = [];
  const steps: string[] = [];
  const record =
    (name: string) =>
    async (...args: unknown[]) => {
      calls.push([name, ...args].join(" "));
    };
  const engine: BrowserEngine = {
    name: "fake",
    navigate: record("navigate"),
    click: record("click"),
    fill: record("fill"),
    check: record("check"),
    uncheck: record("uncheck"),
    select: record("select"),
    waitVisible: record("waitVisible"),
    waitHidden: record("waitHidden"),
    waitText: record("waitText"),
    waitValue: record("waitValue"),
    waitChecked: record("waitChecked"),
    ...overrides,
  };
  const I = createActor(engine, [ProductsPage], async (title, body) => {
    steps.push(title);
    await body();
  });
  return { I, calls, steps };
}

test.describe("[Chameleon] DSL with a fake engine", () => {
  test("perform maps every action to the engine in the written order", async () => {
    const { I, calls } = setUp();

    await I.openPage("/products");
    await I.on(ProductsPage)
      .within("createDialog")
      .perform({ type: { select: "Book" }, name: { fill: "Dune" }, active: "check", save: "click" });
    await I.on(ProductsPage).within("createDialog").perform({ active: "uncheck" });

    expect(calls).toEqual([
      "navigate /products",
      "select #type Book",
      "fill #name Dune",
      "check #active",
      "click #save",
      "uncheck #active",
    ]);
  });

  test("Waits map to the matching engine checks", async () => {
    const { I, calls } = setUp();
    const dialog = I.on(ProductsPage).within("createDialog");

    await dialog.waitVisibility({ root: true, save: false });
    await dialog.waitContent({ root: { text: "New" }, name: { value: "" }, active: { checked: false } });

    expect(calls).toEqual([
      "waitVisible #dialog",
      "waitHidden #save",
      "waitText #dialog New",
      "waitValue #name ",
      "waitChecked #active false",
    ]);
  });

  test("Generated methods make the same calls and steps as the fluent API", async () => {
    const fluent = setUp();
    const generated = setUp();

    await fluent.I.on(ProductsPage).within("toolbar").perform({ create: "click" });
    await fluent.I.on(ProductsPage).within("createDialog").waitVisibility({ root: true });
    await fluent.I.on(ProductsPage).within("createDialog").waitContent({ root: { text: "New" } });

    await generated.I.onProductsPagePerformOnToolbar({ create: "click" });
    await generated.I.onProductsPageWaitVisibilityForCreateDialog({ root: true });
    await generated.I.onProductsPageWaitContentForCreateDialog({ root: { text: "New" } });

    expect(generated.calls).toEqual(fluent.calls);
    expect(generated.steps).toEqual(fluent.steps);
    expect(generated.calls).toHaveLength(3);
  });

  test("Step titles name the element but never the typed value", async () => {
    const { I, steps } = setUp();

    await I.on(ProductsPage).within("createDialog").perform({ name: { fill: "secret" }, save: "click" });

    expect(steps).toEqual(["I perform on Products > createDialog (name: fill, save: click)"]);
  });

  test("An engine failure names the element, stops the sequence and keeps the cause", async () => {
    const cause = new Error("not clickable");
    const { I, calls } = setUp({ check: () => Promise.reject(cause) });

    const failure = await I.on(ProductsPage)
      .within("createDialog")
      .perform({ active: "check", save: "click" })
      .catch((error: Error) => error);

    expect(failure).toMatchObject({
      message: '"Products > createDialog > active" (#active), check: not clickable',
      cause,
    });
    expect(calls).toEqual([]);
  });

  test("Requests that would check nothing are rejected", async () => {
    const { I } = setUp();
    const dialog = I.on(ProductsPage).within("createDialog");

    await expect(dialog.waitVisibility({})).rejects.toThrow("pass at least one element");
    await expect(dialog.waitContent({ root: {} })).rejects.toThrow("Expected content is empty");
  });

  test("Unknown names fail in the compiler and at runtime", async () => {
    const { I, calls } = setUp();

    // @ts-expect-error unknown fragment
    expect(() => I.on(ProductsPage).within("footer")).toThrow(
      'Unknown fragment "Products > footer". Available: toolbar, createDialog',
    );
    await expect(
      // @ts-expect-error unknown element; `create` must not be clicked either
      I.on(ProductsPage).within("toolbar").perform({ create: "click", remove: "click" }),
    ).rejects.toThrow('Unknown element "Products > toolbar > remove". Available: root, create');
    // @ts-expect-error unknown generated method
    expect(() => I.onProductsPagePerformOnFooter).toThrow('Unknown method "I.onProductsPagePerformOnFooter"');

    expect(calls).toEqual([]);
  });

  test("Two pages with the same name are rejected", () => {
    expect(() => createActor({} as BrowserEngine, [ProductsPage, ProductsPage])).toThrow("defined twice");
  });
});
