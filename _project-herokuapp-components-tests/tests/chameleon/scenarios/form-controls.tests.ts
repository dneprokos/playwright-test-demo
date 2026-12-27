import { test } from "@herokuapp/chameleon-fixture";
import { CheckboxesPage, DropdownPage } from "@herokuapp/pages-chameleon/pages";
import { urls } from "@herokuapp/pages-chameleon/urls";

test.describe("[Chameleon] Form controls", () => {
  test("Checkboxes can be checked and unchecked", async ({ I }) => {
    const form = I.on(CheckboxesPage).within("form");

    await I.openPage(urls.checkboxes());
    await form.waitContent({ first: { checked: false }, second: { checked: true } });

    await form.perform({ first: "check", second: "uncheck" });

    await form.waitContent({ first: { checked: true }, second: { checked: false } });
  });

  test("Dropdown option can be selected by label", async ({ I }) => {
    const content = I.on(DropdownPage).within("content");

    await I.openPage(urls.dropdown());
    await content.perform({ list: { select: "Option 2" } });

    await content.waitContent({ list: { value: "2" } });
  });
});
