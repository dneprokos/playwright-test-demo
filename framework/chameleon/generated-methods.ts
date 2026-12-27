import { Actions, Actor, Content, StepReporter, Visibility } from "./actor";
import type { BrowserEngine } from "./browser-engine";
import type { PageDefinition } from "./page-definition";

type UnionToIntersection<U> = (U extends unknown ? (value: U) => void : never) extends (value: infer I) => void
  ? I
  : never;

type MethodsOfPage<P> =
  P extends PageDefinition<infer Name, infer Fragments>
    ? {
        [K in keyof Fragments & string as `on${Name}PagePerformOn${Capitalize<K>}`]: (
          actions: Actions<Fragments[K]>,
        ) => Promise<void>;
      } & {
        [K in keyof Fragments & string as `on${Name}PageWaitVisibilityFor${Capitalize<K>}`]: (
          visibility: Visibility<Fragments[K]>,
        ) => Promise<void>;
      } & {
        [K in keyof Fragments & string as `on${Name}PageWaitContentFor${Capitalize<K>}`]: (
          content: Content<Fragments[K]>,
        ) => Promise<void>;
      }
    : never;

/** `I` plus three generated methods for every fragment of every registered page. */
export type ActorWithPages<Pages extends readonly PageDefinition[]> = Actor &
  UnionToIntersection<MethodsOfPage<Pages[number]>>;

type AnyMethod = (request: Record<string, never>) => Promise<void>;

/**
 * Creates `I` for a set of pages. The generated methods are aliases of the fluent API:
 *
 * ```ts
 * I.onLoginPagePerformOnForm({ submit: "click" });
 * I.on(LoginPage).within("form").perform({ submit: "click" }); // the same call
 * ```
 *
 * The names exist twice: as template literal types for the compiler and as a runtime map here.
 * The Proxy serves the map and turns a misspelled `on...` name into a readable error instead of
 * "undefined is not a function".
 */
export function createActor<const Pages extends readonly PageDefinition[]>(
  engine: BrowserEngine,
  pages: Pages,
  reportStep?: StepReporter,
): ActorWithPages<Pages> {
  const actor = new Actor(engine, reportStep);
  const methods = new Map<string, AnyMethod>();

  const register = (name: string, method: AnyMethod) => {
    if (methods.has(name)) throw new Error(`Generated method "${name}" is defined twice: page names must be unique`);
    methods.set(name, method);
  };

  for (const page of pages) {
    for (const fragment of Object.keys(page.fragments)) {
      const suffix = fragment.charAt(0).toUpperCase() + fragment.slice(1);
      const scope = actor.on(page).within(fragment);
      register(`on${page.name}PagePerformOn${suffix}`, (request) => scope.perform(request));
      register(`on${page.name}PageWaitVisibilityFor${suffix}`, (request) => scope.waitVisibility(request));
      register(`on${page.name}PageWaitContentFor${suffix}`, (request) => scope.waitContent(request));
    }
  }

  return new Proxy(actor, {
    get(target, property, receiver) {
      if (typeof property === "string") {
        const method = methods.get(property);
        if (method) return method;
        if (/^on[A-Z]/.test(property)) {
          throw new Error(`Unknown method "I.${property}". Available: ${[...methods.keys()].join(", ")}`);
        }
      }
      return Reflect.get(target, property, receiver);
    },
  }) as ActorWithPages<Pages>;
}
