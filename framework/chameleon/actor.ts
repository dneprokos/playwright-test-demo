import type { BrowserEngine } from "./browser-engine";
import type { FragmentDefinition, FragmentMap, PageDefinition } from "./page-definition";

export type ElementAction = "click" | "check" | "uncheck" | { fill: string } | { select: string };

/** At least one of the fields must be set. */
export type ElementContent = { text?: string; value?: string; checked?: boolean };

export type Actions<F> = { [E in keyof F]?: ElementAction };
export type Visibility<F> = { [E in keyof F]?: boolean };
export type Content<F> = { [E in keyof F]?: ElementContent };

/** Wraps a DSL call in a report step. Injected, so the core does not depend on a test runner. */
export type StepReporter = (title: string, body: () => Promise<void>) => Promise<void>;

const withoutReporting: StepReporter = (_title, body) => body();

/**
 * `I`: the single entry point for tests (GoF Facade over the engine and the page definitions).
 *
 * @example
 * ```ts
 * await I.openPage(urls.login());
 * await I.on(LoginPage).within("form").perform({ submit: "click" });
 * ```
 */
export class Actor {
  constructor(
    private readonly engine: BrowserEngine,
    private readonly reportStep: StepReporter = withoutReporting,
  ) {}

  async openPage(url: string): Promise<void> {
    await this.reportStep(`I open ${url}`, () => this.engine.navigate(url));
  }

  on<Name extends string, Fragments extends FragmentMap>(
    page: PageDefinition<Name, Fragments>,
  ): PageScope<Fragments> {
    return new PageScope(this.engine, this.reportStep, page);
  }
}

export class PageScope<Fragments extends FragmentMap> {
  constructor(
    private readonly engine: BrowserEngine,
    private readonly reportStep: StepReporter,
    private readonly page: PageDefinition<string, Fragments>,
  ) {}

  within<K extends keyof Fragments & string>(fragment: K): FragmentScope<Fragments[K]> {
    const path = `${this.page.name} > ${fragment}`;
    const elements = lookUp(this.page.fragments, fragment, path, "fragment");
    return new FragmentScope(this.engine, this.reportStep, path, elements);
  }
}

export class FragmentScope<F extends FragmentDefinition> {
  constructor(
    private readonly engine: BrowserEngine,
    private readonly reportStep: StepReporter,
    private readonly path: string,
    private readonly elements: F,
  ) {}

  /** Runs the actions one by one, in the order they are written. */
  async perform(actions: Actions<F>): Promise<void> {
    await this.forEachElement("perform on", actions, describeAction, (selector, action) => {
      if (action === "click") return this.engine.click(selector);
      if (action === "check") return this.engine.check(selector);
      if (action === "uncheck") return this.engine.uncheck(selector);
      if ("fill" in action) return this.engine.fill(selector, action.fill);
      return this.engine.select(selector, action.select);
    });
  }

  /** `true` waits until the element is visible, `false` until it is hidden or gone. */
  async waitVisibility(visibility: Visibility<F>): Promise<void> {
    await this.forEachElement(
      "wait visibility for",
      visibility,
      (visible) => (visible ? "visible" : "hidden"),
      (selector, visible) => (visible ? this.engine.waitVisible(selector) : this.engine.waitHidden(selector)),
    );
  }

  /** Waits until each element has the given text (contains), value or checked state. */
  async waitContent(content: Content<F>): Promise<void> {
    await this.forEachElement("wait content for", content, describeContent, async (selector, expected) => {
      if (expected.text !== undefined) await this.engine.waitText(selector, expected.text);
      if (expected.value !== undefined) await this.engine.waitValue(selector, expected.value);
      if (expected.checked !== undefined) await this.engine.waitChecked(selector, expected.checked);
    });
  }

  /** Shared by all operations: validates everything first, then runs it as one report step. */
  private async forEachElement<T>(
    verb: string,
    request: { [E in keyof F]?: T },
    describe: (value: T) => string,
    run: (selector: string, value: T) => Promise<void>,
  ): Promise<void> {
    const entries = Object.entries(request as Record<string, T | undefined>).filter(
      (entry): entry is [string, T] => entry[1] !== undefined,
    );
    if (entries.length === 0) {
      throw new Error(`Nothing to ${verb} "${this.path}": pass at least one element`);
    }

    const operations = entries.map(([element, value]) => {
      const path = `${this.path} > ${element}`;
      return { element, path, value, selector: lookUp<FragmentDefinition, string>(this.elements, element, path, "element"), what: describe(value) };
    });

    const summary = operations.map(({ element, what }) => `${element}: ${what}`).join(", ");
    await this.reportStep(`I ${verb} ${this.path} (${summary})`, async () => {
      for (const { path, selector, value, what } of operations) {
        try {
          await run(selector, value);
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error);
          throw new Error(`"${path}" (${selector}), ${what}: ${reason}`, { cause: error });
        }
      }
    });
  }
}

/** Never includes the typed value, so credentials do not reach step titles. */
function describeAction(action: ElementAction): string {
  if (typeof action === "string") return action;
  return "fill" in action ? "fill" : `select "${action.select}"`;
}

function describeContent(content: ElementContent): string {
  const parts = Object.entries(content)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${key} ${JSON.stringify(value)}`);
  if (parts.length === 0) throw new Error("Expected content is empty: set text, value or checked");
  return parts.join(" and ");
}

/** Types already reject unknown names; this covers untyped callers with a readable error. */
function lookUp<S extends object, K extends keyof S & string>(source: S, key: K, path: string, kind: string): S[K] {
  if (!Object.hasOwn(source, key)) {
    throw new Error(`Unknown ${kind} "${path}". Available: ${Object.keys(source).join(", ")}`);
  }
  return source[key];
}
