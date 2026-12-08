/**
 * Object Pool (Creational; Kircher & Jain, POSA3, 2004; outside the GoF catalog):
 * keeps a bounded set of expensive, reusable objects and hands them out one borrower at a time.
 *
 * - `acquire()` returns an idle object, creates a new one while under `maxSize`,
 *   or waits (FIFO) until another borrower calls `release()`.
 * - `release()` resets the object (optional `reset` hook) and gives it to the next waiter,
 *   or puts it back on the idle list. An object whose reset fails is destroyed, not reused.
 * - `use(fn)` is the safe form: acquire, run, always release.
 * - `drain()` rejects queued borrowers, destroys idle objects and resolves only after every
 *   borrowed object has been returned and destroyed, so nothing outlives the pool.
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
    /** Objects currently borrowed, including those being reset. */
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
    private readonly releasing = new Set<T>();
    private readonly waiters: Array<{ resolve: (item: T) => void; reject: (error: unknown) => void }> = [];
    private pending = 0; // objects being created right now, counted against maxSize
    private created = 0;
    private peakInUse = 0;
    private drained = false;
    private readonly settledListeners: Array<() => void> = [];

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

        return new Promise<T>((resolve, reject) => {
            this.waiters.push({ resolve, reject });
            this.serveWaiters();
        });
    }

    async release(item: T): Promise<void> {
        if (!this.inUse.has(item) || this.releasing.has(item)) {
            throw new Error("ObjectPool.release: object was not borrowed from this pool or is already being released");
        }
        // Keep the slot occupied throughout reset/destruction, including asynchronous hooks.
        this.releasing.add(item);

        try {
            let reusable = !this.drained;
            if (reusable) {
                try {
                    await this.factory.reset?.(item);
                } catch {
                    reusable = false;
                }
            }
            if (!reusable || this.drained) await this.factory.destroy?.(item);
            else this.idle.push(item);
        } finally {
            this.releasing.delete(item);
            this.inUse.delete(item);
            this.serveWaiters();
        }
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

    /**
     * Shuts the pool down: rejects queued borrowers, destroys idle objects, then waits until every
     * borrowed object is released (and destroyed) and every pending creation has finished.
     * Release your own borrowed objects before awaiting it, or it will wait for them.
     */
    async drain(): Promise<void> {
        this.drained = true;
        for (const waiter of this.waiters.splice(0)) {
            waiter.reject(new Error("ObjectPool has been drained"));
        }
        const idle = this.idle.splice(0);
        const results = await Promise.allSettled(idle.map((item) => this.factory.destroy?.(item)));
        await new Promise<void>((resolve) => {
            this.settledListeners.push(resolve);
            this.notifyIfSettled();
        });
        const errors = results.filter((result) => result.status === "rejected").map((result) => result.reason);
        if (errors.length) throw new AggregateError(errors, "ObjectPool destruction failed");
    }

    private notifyIfSettled(): void {
        if (this.inUse.size || this.pending) return;
        for (const listener of this.settledListeners.splice(0)) listener();
    }

    private lend(item: T): T {
        this.inUse.add(item);
        this.peakInUse = Math.max(this.peakInUse, this.inUse.size);
        return item;
    }

    private serveWaiters(): void {
        if (this.drained) {
            this.notifyIfSettled();
            return;
        }
        while (this.waiters.length) {
            if (this.idle.length) {
                this.waiters.shift()!.resolve(this.lend(this.idle.pop()!));
            } else if (this.inUse.size + this.pending < this.maxSize) {
                const next = this.waiters.shift()!;
                this.pending++;
                void this.createForWaiter(next);
            } else return;
        }
    }

    private async createForWaiter(waiter: { resolve: (item: T) => void; reject: (error: unknown) => void }): Promise<void> {
        try {
            const item = await this.factory.create();
            this.created++;
            if (this.drained) {
                await this.factory.destroy?.(item);
                throw new Error("ObjectPool has been drained");
            }
            waiter.resolve(this.lend(item));
        } catch (error) {
            waiter.reject(error);
        } finally {
            this.pending--;
            this.serveWaiters();
        }
    }
}
