import { APIResponse, BrowserContext, Page, Route, test } from "@playwright/test";

/**
 * GoF Command — a network interception action packaged as an object.
 *
 * The test (client) creates a command, `intercept()` hands it to Playwright's
 * router (invoker), and the router calls `execute()` later, once per matching
 * request. Because each command is an object it can be named, reused across
 * tests, and asked afterwards how many requests it handled.
 */
export abstract class RouteAction {
    private handled = 0;

    /** Human-readable name used in report steps. */
    abstract readonly description: string;

    /** Number of requests this command has handled. Assert on it to prove the route actually matched. */
    get handledCount(): number {
        return this.handled;
    }

    async execute(route: Route): Promise<void> {
        this.handled++;
        await this.handle(route);
    }

    protected abstract handle(route: Route): Promise<void>;
}

/** Fail the request, as if the network were down. */
export class AbortRequest extends RouteAction {
    readonly description = 'abort';

    protected async handle(route: Route): Promise<void> {
        await route.abort();
    }
}

export type LogAndContinueOptions = {
    /** JSON keys whose values are replaced with "[REDACTED]" in the log (never in the response). */
    redactKeys?: RegExp;
    /** Longest JSON text written to the log; longer bodies are truncated. */
    maxLength?: number;
    /** Where log lines go. Defaults to console.log. */
    log?: (message: string) => void;
};

const SENSITIVE_KEYS = /pass(word)?|secret|token|authorization|api[-_]?key|cookie|session/i;

function redact(value: unknown, keys: RegExp): unknown {
    if (Array.isArray(value)) return value.map((item) => redact(item, keys));
    if (value && typeof value === 'object') {
        return Object.fromEntries(Object.entries(value).map(([key, item]) =>
            [key, keys.test(key) ? '[REDACTED]' : redact(item, keys)]));
    }
    return value;
}

/**
 * Let the request through unchanged and log the response. Acts as a Spy.
 * JSON bodies are logged with sensitive keys redacted; other bodies (HTML, images, invalid JSON)
 * are summarised by content type and size, so the spy never throws or dumps binary data.
 */
export class LogAndContinue extends RouteAction {
    readonly description = 'log and continue';
    private readonly redactKeys: RegExp;
    private readonly maxLength: number;
    private readonly log: (message: string) => void;

    constructor(options: LogAndContinueOptions = {}) {
        super();
        this.redactKeys = options.redactKeys ?? SENSITIVE_KEYS;
        this.maxLength = options.maxLength ?? 2_000;
        this.log = options.log ?? console.log;
    }

    protected async handle(route: Route): Promise<void> {
        const response = await route.fetch();
        const request = route.request();
        this.log(`${request.method()} ${request.url()} -> ${response.status()}\n${await this.describe(response)}`);
        await route.fulfill({ response });
    }

    private async describe(response: APIResponse): Promise<string> {
        const contentType = response.headers()['content-type'] ?? 'unknown content type';
        const body = await response.body();
        const summary = `<${contentType}, ${body.length} bytes>`;
        if (!/[/+]json\b/i.test(contentType)) return summary;
        try {
            const text = JSON.stringify(redact(JSON.parse(body.toString('utf8')), this.redactKeys), null, 2);
            return text.length > this.maxLength ? `${text.slice(0, this.maxLength)}… (truncated)` : text;
        } catch {
            return `${summary} (invalid JSON)`;
        }
    }
}

/** Answer with a fixed JSON body instead of calling the server. Acts as a Stub. */
export class FulfillJson extends RouteAction {
    readonly description: string;

    constructor(private readonly body: unknown, private readonly status = 200) {
        super();
        this.description = `fulfill ${status} JSON`;
    }

    protected async handle(route: Route): Promise<void> {
        await route.fulfill({ status: this.status, json: this.body });
    }
}

/** Errors Playwright raises when a route is still running while the test, page or context is closing. */
const TEARDOWN_ERROR = /Test ended|has been closed|Target closed/i;

/** Invoker helper: registers a command for every request matching `url`. Returns the command for later assertions. */
export async function intercept<T extends RouteAction>(target: Page | BrowserContext, url: string | RegExp, action: T): Promise<T> {
    await test.step(`Intercept ${url}: ${action.description}`, async () => {
        await target.route(url, async route => {
            try {
                await action.execute(route);
            } catch (error) {
                // Late requests (polling, analytics) can outlive the test; only those teardown races are ignored.
                if (!TEARDOWN_ERROR.test(String(error))) throw error;
            }
        });
    });
    return action;
}
