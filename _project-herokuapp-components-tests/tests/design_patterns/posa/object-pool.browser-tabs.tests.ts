import { test, expect } from "../../../fixture-extention";
import { ObjectPool, PoolFactory } from "@framework/pools/object-pool";
import { createPagePool } from "@framework/pools/page-pool";
import PageData from "@framework/page-base/page-data";
import PageDataConstants from "../../../pages/pages-constants";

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
        const results = await Promise.all(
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
        const failed = results.filter((result) => result.status < 200 || result.status >= 400);
        expect(failed, "pages that did not open").toEqual([]);
        expect(results).toHaveLength(examplePages.length);
        // the point of the pattern: many checks, few objects
        expect(stats.created).toBeLessThanOrEqual(POOL_SIZE);
        expect(stats.peakInUse).toBe(POOL_SIZE);
        expect(context.pages(), "drain() closes every pooled tab").toHaveLength(0);
    });
});
