# Chameleon DSL: design

**Goal:** add a tool-agnostic test DSL to the repository as a reference example: *change the engine, not the tests*. It sits next to the existing page objects; no existing implementation is removed or changed.

## Decisions

| Topic | Decision |
|---|---|
| API | A fluent core, `I.on(LoginPage).within("form").perform({...})`, plus generated methods, `I.onLoginPagePerformOnForm({...})`, that delegate to it |
| Engines | Playwright and Selenium. A second real engine is what proves the abstraction |
| Runner | Playwright Test for both engines. Only the browser engine is swapped |
| Engine choice | Project option `engine`, the same idea as `moviesBackend` |
| CI | The Playwright engine runs in the existing CI project. The Selenium project is local only for now |

## Layers

1. **Core**, `framework/chameleon/`: the `BrowserEngine` contract, `definePage()`, `Actor` and the generated methods. It must not import an automation tool; ESLint enforces this.
2. **Engines**, `framework/chameleon/engines/`: the only files that know Playwright or Selenium.
3. **Declarative pages**, `_project-herokuapp-components-tests/pages-chameleon/`: page name, fragments, elements and CSS selectors as data.
4. **Wiring**, `chameleon-fixture.ts`: builds the engine and supplies `I`.
5. **Tests**, `tests/chameleon/`: `scenarios/` run on both engines; `dsl/` checks the DSL with a fake engine and no browser.

## Behaviour

- `perform` runs actions in the order they are written: `click`, `check`, `uncheck`, `{ fill }`, `{ select }`.
- `waitVisibility` takes `true` (visible) or `false` (hidden or absent).
- `waitContent` checks `text` (contains), `value` or `checked`.
- Every engine operation waits until it succeeds or the timeout expires, and requires the selector to match one element.
- Empty calls such as `waitContent({})` throw, so a check can never pass by checking nothing.
- Errors name the element: `Login > form > submit`. Unknown fragments, elements and generated methods list what is available.
- Each DSL call is one report step. DSL step titles never contain fill values. Playwright's own nested `Fill "..."` step still does.

## Documentation

A section in `docs/design-patterns.md` (patterns used, trade-offs, when not to use it) and a section in `README.md` (what it is, how to write a page and a test, how to run it on each engine).

## Out of scope

Network interception, multiple contexts or tabs, frames, tracing for Selenium, and replacing the test runner.
