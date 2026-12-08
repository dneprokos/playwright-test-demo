import { test, expect } from "@herokuapp/fixture-extention";
import { ObjectPool, PoolFactory } from "@framework/pools/object-pool";
import { createIsolatedTabPool, createPagePool } from "@framework/pools/page-pool";
import PageData from "@framework/page-base/page-data";
import PageDataConstants from "@herokuapp/pages/pages-constants";

function deferred<T>() {
    let resolve!: (value: T) => void;
    let reject!: (error: Error) => void;
    const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
    return { promise, resolve, reject };
}

/** Test helper: a factory that records what the pool does with its objects. */
class TrackingFactory implements PoolFactory<{ id: number; dirty: boolean }> {
    readonly log: string[] = [];
    failNextReset = false;
    private nextId = 1;

    async create() {
        const item = { id: this.nextId++, dirty: false };
        this.log.push(`create#${item.id}`);
        return item;
    }

    async reset(item: { id: number; dirty: boolean }) {
        if (this.failNextReset) {
            this.failNextReset = false;
            throw new Error("reset failed");
        }
        item.dirty = false;
        this.log.push(`reset#${item.id}`);
    }

    async destroy(item: { id: number; dirty: boolean }) {
        this.log.push(`destroy#${item.id}`);
    }
}

test.describe("[Object Pool] Behaviour of the pool itself", () => {
    test("A released object is reused instead of creating a new one", async () => {
        //Arrange
        const factory = new TrackingFactory();
        const pool = new ObjectPool(factory, 2);

        //Act
        const first = await pool.acquire();
        await pool.release(first);
        const second = await pool.acquire();

        //Assert
        expect(second).toBe(first);
        expect(pool.stats().created).toBe(1);
        expect(factory.log).toEqual(["create#1", "reset#1"]);
    });

    test("Release resets the object so the next borrower gets it clean", async () => {
        //Arrange
        const pool = new ObjectPool(new TrackingFactory(), 1);
        const item = await pool.acquire();
        item.dirty = true;

        //Act
        await pool.release(item);
        const reused = await pool.acquire();

        //Assert
        expect(reused.dirty).toBe(false);
    });

    test("When the pool is full, borrowers wait in FIFO order until an object is released", async () => {
        //Arrange
        const pool = new ObjectPool(new TrackingFactory(), 2);
        const a = await pool.acquire();
        await pool.acquire();
        const order: string[] = [];

        //Act
        const third = pool.acquire().then((item) => { order.push("third"); return item; });
        const fourth = pool.acquire().then((item) => { order.push("fourth"); return item; });
        expect(pool.stats()).toMatchObject({ created: 2, inUse: 2, waiting: 2 });
        await pool.release(a);
        const thirdItem = await third;

        //Assert
        expect(thirdItem).toBe(a);
        expect(order).toEqual(["third"]);
        expect(pool.stats()).toMatchObject({ created: 2, inUse: 2, waiting: 1, peakInUse: 2 });
        await pool.release(thirdItem);
        await fourth;
        expect(order).toEqual(["third", "fourth"]);
    });

    test("use() releases the object even when the callback throws", async () => {
        //Arrange
        const pool = new ObjectPool(new TrackingFactory(), 1);

        //Act
        const failing = pool.use(async () => { throw new Error("boom"); });

        //Assert
        await expect(failing).rejects.toThrow("boom");
        expect(pool.stats()).toMatchObject({ inUse: 0, idle: 1 });
    });

    test("An object whose reset fails is destroyed and never handed out again", async () => {
        //Arrange
        const factory = new TrackingFactory();
        const pool = new ObjectPool(factory, 1);
        const broken = await pool.acquire();
        factory.failNextReset = true;

        //Act
        await pool.release(broken);
        const replacement = await pool.acquire();

        //Assert
        expect(replacement).not.toBe(broken);
        expect(factory.log).toEqual(["create#1", "destroy#1", "create#2"]);
    });

    test("drain() destroys idle objects and rejects new borrowers", async () => {
        //Arrange
        const factory = new TrackingFactory();
        const pool = new ObjectPool(factory, 2);
        await pool.release(await pool.acquire());

        //Act
        await pool.drain();

        //Assert
        expect(factory.log).toContain("destroy#1");
        await expect(pool.acquire()).rejects.toThrow("drained");
    });

    test("Reset keeps its capacity slot until it finishes", async () => {
        const reset = deferred<void>();
        const factory = new TrackingFactory();
        factory.reset = () => reset.promise;
        const pool = new ObjectPool(factory, 1);
        const first = await pool.acquire();
        const release = pool.release(first);
        const next = pool.acquire();
        expect(pool.stats()).toMatchObject({ created: 1, waiting: 1 });
        reset.resolve();
        await release;
        expect(await next).toBe(first);
        await pool.release(first);
        await pool.drain();
    });

    test("Failed creation frees capacity for an already queued borrower", async () => {
        const creation = deferred<{ id: number }>();
        let attempts = 0;
        const pool = new ObjectPool({ create: () => ++attempts === 1 ? creation.promise : Promise.resolve({ id: 2 }) }, 1);
        const first = expect(pool.acquire()).rejects.toThrow("create failed");
        const second = pool.acquire();
        creation.reject(new Error("create failed"));
        await first;
        const item = await second;
        expect(item).toEqual({ id: 2 });
        await pool.release(item);
        await pool.drain();
    });

    test("Failed replacement rejects its borrower instead of waiting forever", async () => {
        const factory = new TrackingFactory();
        const pool = new ObjectPool(factory, 1);
        const item = await pool.acquire();
        const waiting = expect(pool.acquire()).rejects.toThrow("replacement failed");
        factory.failNextReset = true;
        factory.create = async () => { throw new Error("replacement failed"); };
        await pool.release(item);
        await waiting;
        await pool.drain();
    });

    test("drain() rejects queued borrowers and waits for borrowed objects to come back", async () => {
        const factory = new TrackingFactory();
        const pool = new ObjectPool(factory, 1);
        const item = await pool.acquire();
        const waiting = expect(pool.acquire()).rejects.toThrow("drained");
        let drained = false;
        const draining = pool.drain().then(() => { drained = true; });
        await waiting;
        await Promise.resolve();
        expect(drained, "drain() must not resolve while an object is borrowed").toBe(false);
        await pool.release(item);
        await draining;
        expect(factory.log).toEqual(["create#1", "destroy#1"]);
        expect(pool.stats()).toMatchObject({ waiting: 0, inUse: 0, idle: 0 });
    });

    test("Creation finishing after drain destroys the object instead of lending it", async () => {
        const creation = deferred<{ id: number }>();
        const destroyed: number[] = [];
        const pool = new ObjectPool({
            create: () => creation.promise,
            destroy: async (item) => { destroyed.push(item.id); },
        }, 1);
        const pending = expect(pool.acquire()).rejects.toThrow("drained");
        const draining = pool.drain();
        creation.resolve({ id: 1 });
        await pending;
        await draining;
        expect(destroyed).toEqual([1]);
        expect(pool.stats()).toMatchObject({ inUse: 0, idle: 0 });
    });

    test("created counts successful creations even after a broken object is replaced", async () => {
        const factory = new TrackingFactory();
        const pool = new ObjectPool(factory, 1);
        const first = await pool.acquire();
        factory.failNextReset = true;
        await pool.release(first);
        const second = await pool.acquire();
        expect(pool.stats().created).toBe(2);
        await pool.release(second);
        await pool.drain();
    });

    test("drain() reports destruction failures after trying every idle object", async () => {
        const destroyed: object[] = [];
        const pool = new ObjectPool({
            create: async () => ({}),
            destroy: async (item) => { destroyed.push(item); throw new Error("destroy failed"); },
        }, 2);
        const items = await Promise.all([pool.acquire(), pool.acquire()]);
        await Promise.all(items.map((item) => pool.release(item)));
        await expect(pool.drain()).rejects.toThrow("destruction failed");
        expect(destroyed).toHaveLength(2);
    });
});

test.describe("[Object Pool] Tab isolation", () => {
    const COOKIE = { name: "session", value: "user-a", url: "https://pool.test" };

    test("Shared-context tabs see each other's cookies", async ({ context }) => {
        const pool = createPagePool(context, 2);
        const [a, b] = await Promise.all([pool.acquire(), pool.acquire()]);
        await a.context().addCookies([COOKIE]);
        expect(await b.context().cookies(COOKIE.url)).toHaveLength(1);
        await Promise.all([pool.release(a), pool.release(b)]);
        await pool.drain();
    });

    test("Isolated tabs never share state, and reset wipes it for the next borrower", async ({ browser }) => {
        const pool = createIsolatedTabPool(browser, 2);
        const [a, b] = await Promise.all([pool.acquire(), pool.acquire()]);
        await a.context.addCookies([COOKIE]);
        expect(await b.context.cookies(COOKIE.url), "concurrent borrowers are isolated").toEqual([]);
        await pool.release(b);
        await pool.release(a);

        const reused = await pool.acquire();
        const again = await pool.acquire();
        expect(new Set([reused, again])).toEqual(new Set([a, b]));
        expect(await a.context.storageState()).toMatchObject({ cookies: [], origins: [] });
        expect(a.context.pages()).toEqual([a.page]);
        await Promise.all([pool.release(reused), pool.release(again)]);
        await pool.drain();
        expect(browser.contexts()).not.toContain(a.context);
    });
});

test.describe("[Object Pool] Smoke check of example pages through a pool of tabs", () => {
    const POOL_SIZE = 3;
    // pages that answer 401 without credentials, or that are slow on purpose
    const SKIPPED = ["/basic_auth", "/digest_auth", "/download_secure", "/slow"];

    test(`Every example page opens, using at most ${POOL_SIZE} reusable tabs`, async ({ context, baseURL }) => {
        test.setTimeout(180_000);

        //Arrange
        const examplePages = Object.values(new PageDataConstants(baseURL as string))
            .filter((value): value is PageData => value instanceof PageData)
            .filter((pageData) => !SKIPPED.some((path) => pageData.getUrlPath().endsWith(path)));
        const pagePool = createPagePool(context, POOL_SIZE);

        //Act: start every check at once; the pool lets only POOL_SIZE run at a time
        const settled = await Promise.allSettled(
            examplePages.map((pageData) =>
                pagePool.use(async (tab) => {
                    const response = await tab.goto(pageData.getUrlPath(), { waitUntil: "domcontentloaded" });
                    return { name: pageData.getName(), status: response?.status() ?? 0 };
                }),
            ),
        );
        const stats = pagePool.stats();
        await pagePool.drain();

        //Assert
        const errors = settled.filter((result) => result.status === "rejected");
        expect(errors, "navigation errors (all borrowers finish before drain)").toEqual([]);
        const results = settled.flatMap((result) => result.status === "fulfilled" ? [result.value] : []);
        const failed = results.filter((result) => result.status < 200 || result.status >= 400);
        expect(failed, "pages that did not open").toEqual([]);
        expect(results).toHaveLength(examplePages.length);
        // the point of the pattern: many checks, few objects
        expect(stats.created).toBeLessThanOrEqual(POOL_SIZE);
        expect(stats.peakInUse).toBe(POOL_SIZE);
        expect(context.pages(), "drain() closes every pooled tab").toHaveLength(0);
    });
});
