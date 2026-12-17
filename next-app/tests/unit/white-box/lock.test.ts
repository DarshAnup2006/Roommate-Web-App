/**
 * UNIT TESTS: WHITE BOX: withLock (lib/lock.ts)
 * ---------------------------------------------
 * withLock(key, work) stops two identical requests from both passing a
 * "does this already exist?" check before either one saves. It:
 *  1. opens a database transaction (10 second wait/time limits),
 *  2. takes a Postgres lock named after `key` as the FIRST statement,
 *  3. runs `work` with the transaction client,
 *  4. lets Postgres release the lock when the transaction ends.
 *
 * The database is a fake. `simulateAdvisoryLocks` makes it wait on locks the
 * way Postgres does, so these tests can check what happens to requests that
 * arrive at the same moment.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { databaseDelay, resetPrismaMock, simulateAdvisoryLocks, type PrismaMock } from "../../helpers/prismaMock";

vi.mock("@/lib/prisma", async () => {
  const { createPrismaMock } = await import("../../helpers/prismaMock");
  return { prisma: createPrismaMock() };
});

import { withLock } from "@/lib/lock";
import { prisma } from "@/lib/prisma";

const db = prisma as unknown as PrismaMock;

beforeEach(() => resetPrismaMock(db));

describe("how withLock talks to the database", () => {
  // The lock is the first statement, uses the exact Postgres functions, and
  // the key is sent as a query parameter (never pasted into the SQL text), so
  // user input in the key can't change the SQL.
  it("takes the lock first, with the key as a parameter, inside one transaction", async () => {
    const order: string[] = [];
    db.$executeRaw.mockImplementation(async () => order.push("lock"));
    const work = vi.fn(async (tx: unknown) => {
      order.push("work");
      expect(tx).toBe(db); // work receives the transaction client
      return "result";
    });

    await expect(withLock(`key'); DROP TABLE "User"; --`, work)).resolves.toBe("result");

    expect(order).toEqual(["lock", "work"]);
    expect(db.$transaction).toHaveBeenCalledTimes(1);
    expect(db.$transaction.mock.calls[0][1]).toEqual({ maxWait: 10_000, timeout: 10_000 });
    const [sqlParts, ...values] = db.$executeRaw.mock.calls[0];
    expect(sqlParts.join("?")).toBe("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))");
    expect(values).toEqual([`key'); DROP TABLE "User"; --`]);
  });

  // An error inside work comes out of withLock unchanged (Prisma then rolls
  // the transaction back, which also releases the lock).
  it("passes errors from work through unchanged", async () => {
    const events = simulateAdvisoryLocks(db);
    await expect(withLock("k", async () => Promise.reject(new Error("duplicate")))).rejects.toThrow("duplicate");
    expect(events).toEqual(["lock:k", "unlock:k"]);
  });

  // If the lock can't be taken (e.g. the database is down), work never runs.
  it("does not run work when taking the lock fails", async () => {
    db.$executeRaw.mockRejectedValue(new Error("connection lost"));
    const work = vi.fn();
    await expect(withLock("k", work)).rejects.toThrow("connection lost");
    expect(work).not.toHaveBeenCalled();
  });
});

describe("requests arriving at the same moment", () => {
  /** A tiny "table" with the same check-then-create pattern the routes use. */
  function makeStore() {
    const rows: string[] = [];
    return {
      rows,
      async addOnce(name: string) {
        await databaseDelay(); // the "does it exist?" query
        if (rows.includes(name)) throw new Error("duplicate");
        await databaseDelay(); // the insert
        rows.push(name);
      },
    };
  }

  // Shows the problem withLock solves: without it, both requests pass the
  // check before either saves, and two rows are created.
  it("without the lock, two identical requests both get saved (the old bug)", async () => {
    const store = makeStore();
    await Promise.allSettled([store.addOnce("rent"), store.addOnce("rent")]);
    expect(store.rows).toEqual(["rent", "rent"]);
  });

  // With the lock, the second request waits, then sees the first one's row.
  it("with the lock, only one of two identical requests is saved", async () => {
    simulateAdvisoryLocks(db);
    const store = makeStore();
    const results = await Promise.allSettled([
      withLock("rent", () => store.addOnce("rent")),
      withLock("rent", () => store.addOnce("rent")),
    ]);
    expect(store.rows).toEqual(["rent"]);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
  });

  // Same key: the second request only starts after the first has finished.
  it("runs requests with the same key one after the other", async () => {
    const events = simulateAdvisoryLocks(db);
    await Promise.all([withLock("a", databaseDelay), withLock("a", databaseDelay)]);
    expect(events).toEqual(["lock:a", "unlock:a", "lock:a", "unlock:a"]);
  });

  // Different keys don't block each other, so unrelated requests aren't slowed down.
  it("lets requests with different keys run at the same time", async () => {
    const events = simulateAdvisoryLocks(db);
    await Promise.all([withLock("a", databaseDelay), withLock("b", databaseDelay)]);
    expect(events.slice(0, 2).sort()).toEqual(["lock:a", "lock:b"]);
  });

  // A failed request still releases the lock, so the next one isn't stuck.
  it("releases the lock after a failure so the next request can run", async () => {
    const events = simulateAdvisoryLocks(db);
    await Promise.allSettled([
      withLock("a", async () => Promise.reject(new Error("fail"))),
      withLock("a", async () => "ok"),
    ]);
    expect(events).toEqual(["lock:a", "unlock:a", "lock:a", "unlock:a"]);
  });
});
