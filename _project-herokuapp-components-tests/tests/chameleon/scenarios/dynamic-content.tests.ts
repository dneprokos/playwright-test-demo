import { test } from "@herokuapp/chameleon-fixture";
import { DynamicControlsPage, DynamicLoadingPage } from "@herokuapp/pages-chameleon/pages";
import { urls } from "@herokuapp/pages-chameleon/urls";

/** Asynchronous pages: waiting is the engine's job, so the scenarios contain no sleeps or retries. */
test.describe("[Chameleon] Dynamic content", () => {
  test("Checkbox can be removed and added back", async ({ I }) => {
    const form = I.on(DynamicControlsPage).within("checkboxForm");

    await I.openPage(urls.dynamicControls());
    await form.perform({ toggle: "click" });
    await form.waitContent({ message: { text: "It's gone!" } });
    await form.waitVisibility({ checkbox: false });

    await form.perform({ toggle: "click" });
    await form.waitContent({ message: { text: "It's back!" } });
    await form.waitVisibility({ checkbox: true });
  });

  test("Disabled input accepts text once it is enabled", async ({ I }) => {
    const form = I.on(DynamicControlsPage).within("inputForm");

    await I.openPage(urls.dynamicControls());
    // `fill` waits for the input to become enabled, about 3 s after the click.
    await form.perform({ toggle: "click", input: { fill: "Hello" } });

    await form.waitContent({ message: { text: "It's enabled!" }, input: { value: "Hello" } });
  });

  for (const [example, title] of [
    [1, "hidden element"],
    [2, "element rendered later"],
  ] as const) {
    test(`Delayed text appears after loading: ${title}`, async ({ I }) => {
      await I.openPage(urls.dynamicLoading(example));
      await I.on(DynamicLoadingPage).within("result").waitVisibility({ root: false });

      await I.on(DynamicLoadingPage).within("start").perform({ button: "click" });

      await I.on(DynamicLoadingPage)
        .within("result")
        .waitContent({ root: { text: "Hello World!" } });
      await I.on(DynamicLoadingPage).within("result").waitVisibility({ loading: false });
    });
  }
});
