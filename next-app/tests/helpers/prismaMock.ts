/**
 * FAKE PRISMA CLIENT FOR UNIT TESTS
 * ---------------------------------
 * Unit tests must never touch a database. They replace `@/lib/prisma` with
 * this fake, where every model method (findUnique, create, ...) is a `vi.fn()`
 * that the test programs with the data it needs:
 *
 *   vi.mock("@/lib/prisma", async () => {
 *     const { createPrismaMock } = await import("../../helpers/prismaMock");
 *     return { prisma: createPrismaMock() };
 *   });
 *   import { prisma } from "@/lib/prisma";
 *   const db = prisma as unknown as PrismaMock;
 *   db.user.findUnique.mockResolvedValue(fakeUser());
 */
import { vi, type Mock } from "vitest";

const MODELS = [
  "user",
  "house",
  "houseMember",
  "houseInvite",
  "chore",
  "choreCompletion",
  "transaction",
  "transactionHidden",
  "houseAgreement",
  "revokedSession",
] as const;

const METHODS = ["findUnique", "findFirst", "findMany", "create", "createMany", "update", "upsert", "delete", "deleteMany", "count"] as const;

type ModelName = (typeof MODELS)[number];
type MethodName = (typeof METHODS)[number];

export type PrismaMock = Record<ModelName, Record<MethodName, Mock>> & {
  $transaction: Mock;
  $executeRaw: Mock;
};

/** Default `$transaction`: runs an array of operations (or a callback) the way Prisma does. */
function installTransaction(mock: PrismaMock) {
  mock.$transaction.mockImplementation(async (arg: unknown) =>
    Array.isArray(arg) ? Promise.all(arg) : (arg as (tx: PrismaMock) => unknown)(mock),
  );
}

export function createPrismaMock(): PrismaMock {
  const mock = { $transaction: vi.fn(), $executeRaw: vi.fn() } as unknown as PrismaMock;
  for (const model of MODELS) {
    mock[model] = Object.fromEntries(METHODS.map((method) => [method, vi.fn()])) as Record<MethodName, Mock>;
  }
  installTransaction(mock);
  return mock;
}

/** Clears every recorded call and programmed return value. Call it in `beforeEach`. */
export function resetPrismaMock(mock: PrismaMock) {
  for (const model of MODELS) {
    for (const method of METHODS) mock[model][method].mockReset();
  }
  mock.$executeRaw.mockReset();
  mock.$transaction.mockReset();
  installTransaction(mock);
}

/**
 * Makes the fake database behave like Postgres's `pg_advisory_xact_lock`
 * (used by lib/lock.ts):
 *  - Inside a `$transaction(callback)`, `tx.$executeRaw` takes the lock named
 *    by its first value. A second transaction asking for the same key waits.
 *  - The lock is released when that transaction finishes, whether it
 *    succeeds or throws (Postgres releases it on commit or rollback).
 *  - Different keys never wait for each other.
 * Returns a log of "lock:<key>" / "unlock:<key>" events so tests can check the order.
 */
export function simulateAdvisoryLocks(mock: PrismaMock) {
  const held = new Map<string, Promise<void>>();
  const events: string[] = [];
  mock.$transaction.mockImplementation(async (arg: unknown) => {
    if (Array.isArray(arg)) return Promise.all(arg);
    const releases: Array<() => void> = [];
    const tx = {
      ...mock,
      $executeRaw: async (_sql: TemplateStringsArray, ...values: unknown[]) => {
        const key = String(values[0]);
        // Wait until every earlier holder of this key has released it.
        while (held.has(key)) await held.get(key);
        let release!: () => void;
        held.set(key, new Promise<void>((resolve) => (release = resolve)));
        events.push(`lock:${key}`);
        releases.push(() => {
          held.delete(key);
          events.push(`unlock:${key}`);
          release();
        });
        return 1;
      },
    };
    try {
      return await (arg as (tx: unknown) => unknown)(tx);
    } finally {
      releases.forEach((release) => release());
    }
  });
  return events;
}

/** Lets other pending requests run, like a real database round trip would. */
export const databaseDelay = () => new Promise((resolve) => setTimeout(resolve, 5));
