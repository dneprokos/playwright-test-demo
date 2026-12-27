import { test } from "@herokuapp/chameleon-fixture";
import { LoginPage, SecureAreaPage } from "@herokuapp/pages-chameleon/pages";
import { urls } from "@herokuapp/pages-chameleon/urls";

// Public demo credentials, printed on the login page itself.
const USERNAME = "tomsmith";
const PASSWORD = "SuperSecretPassword!";

/** The same scenario in both API styles. Pick one style per project; both are here to compare. */
test.describe("[Chameleon] Login", () => {
  test.beforeEach(async ({ I }) => {
    await I.openPage(urls.login());
  });

  test("Valid credentials open the secure area (fluent API)", async ({ I }) => {
    await I.on(LoginPage)
      .within("form")
      .perform({ username: { fill: USERNAME }, password: { fill: PASSWORD }, submit: "click" });

    await I.on(SecureAreaPage).within("content").waitVisibility({ logout: true });
    await I.on(SecureAreaPage)
      .within("content")
      .waitContent({ subheader: { text: "Welcome to the Secure Area" } });
  });

  test("Valid credentials open the secure area (generated methods)", async ({ I }) => {
    await I.onLoginPagePerformOnForm({
      username: { fill: USERNAME },
      password: { fill: PASSWORD },
      submit: "click",
    });

    await I.onSecureAreaPageWaitVisibilityForContent({ logout: true });
    await I.onSecureAreaPageWaitContentForContent({ subheader: { text: "Welcome to the Secure Area" } });
  });

  test("A wrong password shows an error and keeps the form", async ({ I }) => {
    await I.on(LoginPage)
      .within("form")
      .perform({ username: { fill: USERNAME }, password: { fill: "wrong" }, submit: "click" });

    await I.on(LoginPage)
      .within("message")
      .waitContent({ root: { text: "Your password is invalid!" } });
    await I.on(LoginPage).within("form").waitVisibility({ root: true });
  });

  test("Logout returns to the login page", async ({ I }) => {
    await I.on(LoginPage)
      .within("form")
      .perform({ username: { fill: USERNAME }, password: { fill: PASSWORD }, submit: "click" });
    await I.on(SecureAreaPage).within("content").perform({ logout: "click" });

    await I.on(LoginPage)
      .within("message")
      .waitContent({ root: { text: "You logged out of the secure area!" } });
    await I.on(LoginPage).within("form").waitVisibility({ root: true });
  });
});
