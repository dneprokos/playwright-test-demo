import { BrowserContext, Page } from "@playwright/test";
import { ObjectPool } from "./object-pool";

/**
 * Object Pool of browser tabs inside one BrowserContext.
 *
 * Opening a tab is cheap but not free, and opening dozens at once loads both the browser and
 * the site under test. The pool caps how many tabs are open (`maxSize`) and reuses them:
 * a returned tab goes to `about:blank` so the next borrower starts clean.
 * Cookies and storage are shared by the context, so this fits read-only checks
 * (smoke/link checks), not tests that log in as different users.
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
