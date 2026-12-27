import { definePage } from "@framework/chameleon/page-definition";

/** Herokuapp pages described as data. Selectors are CSS so that every engine can use them. */

export const LoginPage = definePage("Login", {
  form: {
    root: "#login",
    username: "#username",
    password: "#password",
    submit: '#login button[type="submit"]',
  },
  message: { root: "#flash" },
});

export const SecureAreaPage = definePage("SecureArea", {
  content: {
    root: "#content .example",
    subheader: "h4.subheader",
    logout: 'a[href="/logout"]',
  },
  message: { root: "#flash" },
});

export const CheckboxesPage = definePage("Checkboxes", {
  form: {
    root: "#checkboxes",
    first: "#checkboxes input:nth-of-type(1)",
    second: "#checkboxes input:nth-of-type(2)",
  },
});

export const DropdownPage = definePage("Dropdown", {
  content: { root: "#content .example", list: "#dropdown" },
});

export const DynamicControlsPage = definePage("DynamicControls", {
  checkboxForm: {
    root: "#checkbox-example",
    checkbox: "#checkbox",
    toggle: "#checkbox-example button",
    message: "#checkbox-example #message",
  },
  inputForm: {
    root: "#input-example",
    input: "#input-example input",
    toggle: "#input-example button",
    message: "#input-example #message",
  },
});

export const DynamicLoadingPage = definePage("DynamicLoading", {
  start: { root: "#start", button: "#start button" },
  result: { root: "#finish", loading: "#loading" },
});

/** Pages that get generated methods on `I`. */
export const chameleonPages = [
  LoginPage,
  SecureAreaPage,
  CheckboxesPage,
  DropdownPage,
  DynamicControlsPage,
  DynamicLoadingPage,
] as const;
