const js = require("@eslint/js");
const tseslint = require("@typescript-eslint/eslint-plugin");
const playwright = require("eslint-plugin-playwright");

module.exports = [
  {
    ignores: [
      "node_modules/**",
      "dist/**",
      "**/test-results/**",
      "**/allure-report/**",
      "**/playwright-report/**",
      "eslint.config.js",
      "world/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs["flat/recommended"],
  {
    files: ["**/*.ts"],
    languageOptions: {
      parserOptions: {
        project: "./tsconfig.json",
      },
    },
    rules: {
      "@typescript-eslint/no-require-imports": "off",
      "@typescript-eslint/no-floating-promises": ["error", { ignoreVoid: true }],
    },
  },
  {
    // Chameleon DSL: only the engines and the fixture may know an automation tool.
    files: [
      "framework/chameleon/**/*.ts",
      "**/pages-chameleon/**/*.ts",
      "**/tests/chameleon/scenarios/**/*.ts",
    ],
    ignores: ["framework/chameleon/engines/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@playwright/*", "playwright", "playwright-core", "selenium-webdriver", "selenium-webdriver/*"],
              message: "Keep Chameleon code tool-agnostic: use an engine in framework/chameleon/engines.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["tests/**/*.ts"],
    ...playwright.configs["flat/recommended"],
  },
];
