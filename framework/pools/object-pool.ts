/**
 * GoF-era Object Pool (Creational; popularised by Kircher & Jain, POSA3, 2004):
 * keeps a bounded set of expensive, reusable objects and hands them out one borrower at a time.
 *
 * - `acquire()` returns an idle object, creates a new one while under `maxSize`,
 *   or waits (FIFO) until another borrower calls `release()`.
 * - `release()` resets the object (optional `reset` hook) and gives it to the next waiter,
 *   or puts it back on the idle list. An object whose reset fails is destroyed, not reused.
 * - `use(fn)` is the safe form: acquire, run, always release.
 * - `drain()` destroys every object; call it from fixture teardown.
 *
 * Scope in Playwright: a pool lives in one worker process. Tests in a worker run one after
 * another, so a pool only pays off for concurrency *inside* a test (e.g. `Promise.all`).
 */
export interface PoolFactory<T> {
    create(): Promise<T>;
    /** Brings a returned object back to a clean state before the next borrower gets it. */
    reset?(item: T): Promise<void>;
    destroy?(item: T): Promise<void>;
}

export interface PoolStats {
    /** Objects created so far (including destroyed ones). */
    created: number;
    /** Objects currently borrowed. */
    inUse: number;
    /** Objects waiting on the idle list. */
    idle: number;
    /** Borrowers waiting for an object. */
    waiting: number;
    /** Highest `inUse` seen since the pool was created. */
    peakInUse: number;
}

export class ObjectPool<T> {
    private readonly idle: T[] = [];
    private readonly inUse = new Set<T>();
    private readonly waiters: Array<(item: T) => void> = [];
    private pending = 0; // objects being created right now, counted against maxSize
    private created = 0;
    private peakInUse = 0;
    private drained = false;

    constructor(
        private readonly factory: PoolFactory<T>,
        private readonly maxSize: number,
    ) {
        if (!Number.isInteger(maxSize) || maxSize < 1) {
            throw new Error(`ObjectPool maxSize must be a positive integer, got ${maxSize}`);
        }
    }

    async acquire(): Promise<T> {
        if (this.drained) throw new Error("ObjectPool has been drained");

        const reused = this.idle.pop();
        if (reused !== undefined) return this.lend(reused);

        if (this.inUse.size + this.pending < this.maxSize) {
            this.pending++;
            try {
                const item = await this.factory.create();
                this.created++;
                return this.lend(item);
            } finally {
                this.pending--;
            }
        }

        return new Promise<T>((resolve) => this.waiters.push(resolve));
    }

    async release(item: T): Promise<void> {
        if (!this.inUse.has(item)) throw new Error("ObjectPool.release: object was not borrowed from this pool");
        this.inUse.delete(item);

        try {
            await this.factory.reset?.(item);
        } catch {
            // a broken object must not reach the next borrower; free the slot instead
            await this.factory.destroy?.(item);
            this.created--;
            this.wakeWaiterWithNewObject();
            return;
        }

        if (this.drained) {
            await this.factory.destroy?.(item);
            return;
        }

        const next = this.waiters.shift();
        if (next) next(this.lend(item));
        else this.idle.push(item);
    }

    /** Acquire, run `fn`, and always release, even when `fn` throws. */
    async use<R>(fn: (item: T) => Promise<R>): Promise<R> {
        const item = await this.acquire();
        try {
            return await fn(item);
        } finally {
            await this.release(item);
        }
    }

    stats(): PoolStats {
        return {
            created: this.created,
            inUse: this.inUse.size,
            idle: this.idle.length,
            waiting: this.waiters.length,
            peakInUse: this.peakInUse,
        };
    }

    /** Destroys idle objects now; borrowed ones are destroyed when they are released. */
    async drain(): Promise<void> {
        this.drained = true;
        const idle = this.idle.splice(0);
        await Promise.allSettled(idle.map((item) => this.factory.destroy?.(item)));
    }

    private lend(item: T): T {
        this.inUse.add(item);
        this.peakInUse = Math.max(this.peakInUse, this.inUse.size);
        return item;
    }

    private wakeWaiterWithNewObject(): void {
        const next = this.waiters.shift();
        if (!next) return;
        this.pending++;
        this.factory
            .create()
            .then((item) => {
                this.created++;
                next(this.lend(item));
            })
            // the waiter cannot be rejected through this path; put it back so a later release serves it
            .catch(() => this.waiters.unshift(next))
            .finally(() => this.pending--);
    }
}
