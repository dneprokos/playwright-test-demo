import { Browser, BrowserContext, BrowserContextOptions, Page } from "@playwright/test";
import { ObjectPool } from "./object-pool";

/**
 * Object Pool of browser tabs inside one BrowserContext.
 *
 * Opening a tab is cheap but not free, and opening dozens at once loads both the browser and
 * the site under test. The pool caps how many tabs are open (`maxSize`) and reuses them:
 * a returned tab goes to `about:blank` so the next borrower starts clean.
 * Cookies and storage are shared by the context, so this fits read-only checks
 * (smoke/link checks), not tests that log in as different users: use `createIsolatedTabPool`.
 */
export function createPagePool(context: BrowserContext, maxSize: number): ObjectPool<Page> {
    return new ObjectPool<Page>(
        {
            create: () => context.newPage(),
            reset: async (page) => {
                if (page.isClosed()) throw new Error("page was closed by its borrower");
                await page.goto("about:blank");
            },
            destroy: async (page) => {
                if (!page.isClosed()) await page.close();
            },
        },
        maxSize,
    );
}

/** A pooled tab with its own BrowserContext. `page` is replaced on every reset. */
export class IsolatedTab {
    constructor(readonly context: BrowserContext, public page: Page) {}
}

/**
 * Object Pool of isolated tabs: each pooled object owns a BrowserContext, so borrowers never
 * see each other's cookies, storage or permissions, even while they run at the same time.
 *
 * Reset keeps the expensive context and wipes its state: open tabs are closed (dropping
 * sessionStorage), cookies, localStorage and IndexedDB are cleared, permissions are revoked,
 * and a fresh tab is opened. Fits tests that log in as different users.
 */
export function createIsolatedTabPool(
    browser: Browser,
    maxSize: number,
    contextOptions: BrowserContextOptions = {},
): ObjectPool<IsolatedTab> {
    return new ObjectPool<IsolatedTab>(
        {
            create: async () => {
                const context = await browser.newContext(contextOptions);
                return new IsolatedTab(context, await context.newPage());
            },
            reset: async (tab) => {
                await Promise.all(tab.context.pages().map((page) => page.close()));
                await tab.context.setStorageState({ cookies: [], origins: [] });
                await tab.context.clearPermissions();
                tab.page = await tab.context.newPage();
            },
            destroy: async (tab) => {
                await tab.context.close();
            },
        },
        maxSize,
    );
}
