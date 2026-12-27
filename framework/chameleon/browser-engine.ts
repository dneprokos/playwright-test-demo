/**
 * The contract between the Chameleon DSL and an automation tool (GoF Adapter: the Target interface).
 *
 * Rules every engine must follow, so that a test means the same thing on each of them:
 * - every operation waits until it succeeds, or rejects when the engine's timeout expires;
 * - selectors are CSS, the only selector language all tools share;
 * - a selector must match exactly one element (`waitHidden` also accepts none).
 */
export interface BrowserEngine {
  readonly name: string;

  navigate(url: string): Promise<void>;

  click(selector: string): Promise<void>;
  /** Replaces the current value of an input. */
  fill(selector: string, value: string): Promise<void>;
  check(selector: string): Promise<void>;
  uncheck(selector: string): Promise<void>;
  /** Selects a `<select>` option by its visible label. */
  select(selector: string, label: string): Promise<void>;

  waitVisible(selector: string): Promise<void>;
  /** Passes when the element is invisible or not in the DOM. */
  waitHidden(selector: string): Promise<void>;
  /** Passes when the rendered text contains `text`; runs of whitespace count as one space. */
  waitText(selector: string, text: string): Promise<void>;
  waitValue(selector: string, value: string): Promise<void>;
  waitChecked(selector: string, checked: boolean): Promise<void>;
}
