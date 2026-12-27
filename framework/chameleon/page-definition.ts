/** Element name -> CSS selector. Every fragment has a `root`. */
export type FragmentDefinition = { readonly root: string } & Readonly<Record<string, string>>;

export type FragmentMap = Readonly<Record<string, FragmentDefinition>>;

/** A page described as data: no class, no methods, no automation tool. */
export interface PageDefinition<Name extends string = string, Fragments extends FragmentMap = FragmentMap> {
  readonly name: Name;
  readonly fragments: Fragments;
}

/**
 * Describes a page. The literal names are kept in the type, which is what gives
 * tests autocomplete and compile errors for unknown fragments and elements.
 *
 * @example
 * ```ts
 * const LoginPage = definePage("Login", {
 *   form: { root: "#login", username: "#username", submit: "#login button" },
 * });
 * ```
 */
export function definePage<const Name extends string, const Fragments extends FragmentMap>(
  name: Name,
  fragments: Fragments,
): PageDefinition<Name, Fragments> {
  return { name, fragments };
}
