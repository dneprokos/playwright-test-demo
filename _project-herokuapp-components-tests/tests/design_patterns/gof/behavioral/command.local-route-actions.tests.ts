/**
 * Local regressions for the LogAndContinue command (no external sites):
 * - logging forwards the fetched response without sending a second request;
 * - sensitive JSON fields are redacted in the log but reach the page untouched;
 * - non-JSON and invalid-JSON bodies are summarised instead of crashing the route.
 */
import { createServer, Server } from "node:http";
import { once } from "node:events";
import { AddressInfo } from "node:net";
import { test, expect } from "../../../../fixture-extention";
import { LogAndContinue, intercept } from "@framework/network/route-actions";

test.use({ headless: true, launchOptions: { slowMo: 0 } });

const SECRET_JSON = { name: "Ada", password: "p@ss-123", profile: { apiKey: "key-456" } };

const routes: Record<string, { type: string; body: string }> = {
    "/data.json": { type: "application/json", body: JSON.stringify(SECRET_JSON) },
    "/page.html": { type: "text/html; charset=utf-8", body: "<html><body><h1>Hello from HTML</h1></body></html>" },
    "/broken.json": { type: "application/json", body: "{not json" },
};

let server: Server;
let baseUrl: string;
const hits: Record<string, number> = {};

test.beforeAll(async () => {
    server = createServer((req, res) => {
        const path = req.url ?? "/";
        hits[path] = (hits[path] ?? 0) + 1;
        const route = routes[path];
        if (!route) {
            res.writeHead(404).end();
            return;
        }
        res.writeHead(200, { "content-type": route.type }).end(route.body);
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

test.afterAll(async () => {
    server.close();
    await once(server, "close");
});

test.beforeEach(() => {
    for (const key of Object.keys(hits)) delete hits[key];
});

test.describe("[Command] LogAndContinue (local server)", () => {
    test("forwards the fetched response with a single backend request", async ({ page }) => {
        const action = await intercept(page, "**/data.json", new LogAndContinue({ log: () => {} }));

        await page.goto(`${baseUrl}/data.json`);

        await expect(page.locator("body")).toContainText('"name":"Ada"');
        expect(action.handledCount).toBe(1);
        expect(hits["/data.json"]).toBe(1);
    });

    test("redacts sensitive JSON keys in the log but not in the page", async ({ page }) => {
        const logged: string[] = [];
        await intercept(page, "**/data.json", new LogAndContinue({ log: (message) => logged.push(message) }));

        await page.goto(`${baseUrl}/data.json`);

        await expect(page.locator("body")).toContainText(SECRET_JSON.password);
        expect(logged).toHaveLength(1);
        expect(logged[0]).toContain("GET ");
        expect(logged[0]).toContain("-> 200");
        expect(logged[0]).toContain('"name": "Ada"');
        expect(logged[0]).not.toContain(SECRET_JSON.password);
        expect(logged[0]).not.toContain(SECRET_JSON.profile.apiKey);
        expect(logged[0].match(/\[REDACTED\]/g)).toHaveLength(2);
    });

    test("summarises non-JSON responses and still passes them through", async ({ page }) => {
        const logged: string[] = [];
        const action = await intercept(page, "**/page.html", new LogAndContinue({ log: (message) => logged.push(message) }));

        await page.goto(`${baseUrl}/page.html`);

        await expect(page.getByRole("heading", { name: "Hello from HTML" })).toBeVisible();
        expect(action.handledCount).toBe(1);
        expect(logged[0]).toMatch(/<text\/html; charset=utf-8, \d+ bytes>/);
        expect(logged[0]).not.toContain("Hello from HTML");
    });

    test("does not fail the route when a JSON response cannot be parsed", async ({ page }) => {
        const logged: string[] = [];
        await intercept(page, "**/broken.json", new LogAndContinue({ log: (message) => logged.push(message) }));

        await page.goto(`${baseUrl}/broken.json`);

        await expect(page.locator("body")).toContainText("{not json");
        expect(logged[0]).toContain("(invalid JSON)");
    });
});
