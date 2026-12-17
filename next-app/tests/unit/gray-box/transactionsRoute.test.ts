/**
 * UNIT TESTS: GRAY BOX: POST/GET /api/houses/[houseId]/transactions
 * -----------------------------------------------------------------
 * Gray-box tests sit between black and white box. They call the real route
 * handler like a client would (request in, response out), but use some
 * knowledge of the internals. Here, we know the route talks to Prisma, so the
 * database is a fake: we program what it returns and check what the route
 * tried to write.
 *
 * Rules being checked:
 *  - Required fields; valid currency (lower case accepted); valid date.
 *  - Payer and receiver must both be members of the house.
 *  - Duplicate detection: same people, amount, currency, description (any
 *    case) on the same day, while still unpaid -> rejected.
 *  - The stored date is midnight UTC of the chosen day.
 *  - GET returns only transactions you're part of and haven't hidden.
 *  - Amounts must be positive, and you must be the payer or the receiver
 *    (not both).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { databaseDelay, resetPrismaMock, simulateAdvisoryLocks, type PrismaMock } from "../../helpers/prismaMock";
import { fakeMember, fakeTransaction, fakeUser } from "../../helpers/factories";
import { makeRequest, readJson } from "../../helpers/http";

vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/prisma", async () => {
  const { createPrismaMock } = await import("../../helpers/prismaMock");
  return { prisma: createPrismaMock() };
});

import { GET, POST } from "@/app/api/houses/[houseId]/transactions/route";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const db = prisma as unknown as PrismaMock;
const me = fakeUser({ id: "user-1" });
const params = { params: { houseId: "house-1" } };

/** A valid request body; tests override single fields. */
function body(overrides: Record<string, unknown> = {}) {
  return { fromUserId: "user-2", toUserId: "user-1", amount: 30, currency: "USD", description: "Groceries", date: "2026-03-10", ...overrides };
}

async function post(payload: Record<string, unknown>) {
  return readJson(await POST(makeRequest("/api/houses/house-1/transactions", { method: "POST", body: payload }), params));
}

beforeEach(() => {
  resetPrismaMock(db);
  vi.mocked(getCurrentUser).mockReset().mockResolvedValue(me);
  // By default everyone asked about is a member of the house.
  db.houseMember.findUnique.mockResolvedValue(fakeMember());
  db.transaction.findFirst.mockResolvedValue(null);
  db.transaction.create.mockImplementation(async ({ data }: { data: any }) => ({
    ...fakeTransaction(),
    ...data,
    fromUser: fakeUser({ id: data.fromUserId }),
    toUser: fakeUser({ id: data.toUserId }),
  }));
});

describe("POST: validation", () => {
  // Each required field missing (or amount 0) gives the same clear error, and nothing is saved.
  it.each(["fromUserId", "toUserId", "description"])("rejects a request missing %s", async (field) => {
    const result = await post(body({ [field]: "" }));
    expect(result).toEqual({ status: 400, body: { error: "Transaction details are required" } });
    expect(db.transaction.create).not.toHaveBeenCalled();
  });

  it("rejects an amount of 0", async () => {
    expect((await post(body({ amount: 0 }))).body.error).toBe("Transaction details are required");
  });

  // A description of only spaces counts as empty.
  it("rejects a whitespace-only description", async () => {
    expect((await post(body({ description: "   " }))).status).toBe(400);
  });

  // An unknown currency code is rejected.
  it("rejects an unknown currency", async () => {
    expect((await post(body({ currency: "ABC" }))).body.error).toBe("Please select a valid currency");
  });

  // A lower-case currency code is upper-cased and accepted.
  it("accepts a lower-case currency code and stores it upper-cased", async () => {
    expect((await post(body({ currency: "eur" }))).status).toBe(200);
    expect(db.transaction.create.mock.calls[0][0].data.currency).toBe("EUR");
  });

  // A date that can't be read is rejected.
  it("rejects an invalid date", async () => {
    expect((await post(body({ date: "not-a-date" }))).body.error).toBe("Please select a valid date");
  });

  // If the payer isn't a member of the house, the request is rejected.
  it("rejects when the payer is not a house member", async () => {
    db.houseMember.findUnique.mockImplementation(async ({ where }: any) =>
      where.userId_houseId.userId === "user-2" ? null : fakeMember(),
    );
    expect((await post(body())).body.error).toBe("House not found");
  });

  // A logged-out request is rejected with 401.
  it("returns 401 when not logged in", async () => {
    vi.mocked(getCurrentUser).mockRejectedValue(new Error("Unauthorized"));
    expect((await post(body())).status).toBe(401);
  });
});

describe("POST: duplicate detection and storage", () => {
  // The duplicate check covers the whole chosen day (UTC), compares the
  // description ignoring case, and only looks at unpaid transactions.
  it("checks for duplicates across the whole day, ignoring description case, unpaid only", async () => {
    await post(body({ date: "2026-03-10T18:45:00.000Z" }));
    expect(db.transaction.findFirst).toHaveBeenCalledWith({
      where: {
        houseId: "house-1",
        fromUserId: "user-2",
        toUserId: "user-1",
        amount: 30,
        currency: "USD",
        description: { equals: "Groceries", mode: "insensitive" },
        date: { gte: new Date("2026-03-10T00:00:00.000Z"), lt: new Date("2026-03-11T00:00:00.000Z") },
        paid: false,
      },
    });
  });

  // When a duplicate is found, the user gets a clear error and nothing new is saved.
  it("rejects a duplicate and does not create anything", async () => {
    db.transaction.findFirst.mockResolvedValue(fakeTransaction());
    const result = await post(body());
    expect(result.body.error).toBe("There seems to be a duplicate expense. Please recheck.");
    expect(db.transaction.create).not.toHaveBeenCalled();
  });

  // A new transaction is saved as unpaid, with the date at midnight UTC and the description trimmed.
  it("creates an unpaid transaction dated at midnight UTC", async () => {
    const result = await post(body({ description: "  Pizza  ", date: "2026-03-10T18:45:00.000Z" }));
    expect(result.status).toBe(200);
    expect(db.transaction.create.mock.calls[0][0].data).toEqual({
      houseId: "house-1",
      fromUserId: "user-2",
      toUserId: "user-1",
      amount: 30,
      currency: "USD",
      description: "Pizza",
      date: new Date("2026-03-10T00:00:00.000Z"),
      paid: false,
      paidConfirmationRequested: false,
    });
    expect(result.body.date).toBe("2026-03-10");
  });

  // Negative amounts, amounts that round to 0.00 and amounts too large to store are rejected.
  it.each([-40, 0.001, 100_000_000])("rejects an amount of %s", async (amount) => {
    expect((await post(body({ amount }))).body.error).toBe("Please enter an amount between 0.01 and 99,999,999.99.");
    expect(db.transaction.create).not.toHaveBeenCalled();
  });

  // You can't owe money to yourself.
  it("rejects a transaction where payer and receiver are the same person", async () => {
    expect((await post(body({ fromUserId: "user-1", toUserId: "user-1" }))).body.error).toBe("You can't add an expense with yourself.");
  });

  // You can't record a debt between two other members.
  it("rejects a transaction the logged-in user is not part of", async () => {
    expect((await post(body({ fromUserId: "user-2", toUserId: "user-3" }))).body.error).toBe("You can only add expenses that you are part of.");
  });
});

describe("GET", () => {
  // Only transactions where you're payer or receiver are returned, without
  // the ones you've hidden, newest first.
  it("asks only for the user's own, non-hidden transactions, newest first", async () => {
    db.transaction.findMany.mockResolvedValue([]);
    const result = await readJson(await GET(makeRequest("/api/houses/house-1/transactions"), params));
    expect(result).toEqual({ status: 200, body: [] });
    expect(db.transaction.findMany).toHaveBeenCalledWith({
      where: {
        houseId: "house-1",
        OR: [{ fromUserId: "user-1" }, { toUserId: "user-1" }],
        hiddenBy: { none: { userId: "user-1" } },
      },
      include: { fromUser: true, toUser: true },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    });
  });

  // Someone who isn't in the house can't list its transactions.
  it("rejects a non-member", async () => {
    db.houseMember.findUnique.mockResolvedValue(null);
    expect((await readJson(await GET(makeRequest("/api/houses/house-1/transactions"), params))).body.error).toBe("House not found");
  });
});

describe("POST: identical expenses sent at the same moment", () => {
  /**
   * Backs the fake transaction table with a real list, with small delays like a
   * real database, and turns on the simulated Postgres lock. The duplicate
   * check matches the route's query: same people, amount, currency,
   * description (any case), day, unpaid.
   */
  function useStoredTransactions() {
    simulateAdvisoryLocks(db);
    const rows: any[] = [];
    db.transaction.findFirst.mockImplementation(async ({ where }: any) => {
      await databaseDelay();
      return (
        rows.find(
          (r) =>
            r.fromUserId === where.fromUserId &&
            r.toUserId === where.toUserId &&
            r.amount === where.amount &&
            r.currency === where.currency &&
            r.description.toLowerCase() === where.description.equals.toLowerCase() &&
            r.date >= where.date.gte &&
            r.date < where.date.lt &&
            !r.paid,
        ) ?? null
      );
    });
    db.transaction.create.mockImplementation(async ({ data }: any) => {
      await databaseDelay();
      rows.push(data);
      return { ...fakeTransaction(), ...data, fromUser: fakeUser({ id: data.fromUserId }), toUser: fakeUser({ id: data.toUserId }) };
    });
    return rows;
  }

  // Double-clicking "Add" (or two tabs) used to save the expense twice. Now
  // one is saved and the other gets the normal duplicate message.
  it("saves only one of two identical expenses", async () => {
    const rows = useStoredTransactions();
    const results = await Promise.all([post(body()), post(body())]);
    expect(rows).toHaveLength(1);
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
    expect(results.find((r) => r.status === 400)!.body.error).toBe("There seems to be a duplicate expense. Please recheck.");
  });

  // The duplicate check ignores letter case, so the lock must too.
  it("treats descriptions that differ only in letter case as the same expense", async () => {
    const rows = useStoredTransactions();
    await Promise.all([post(body({ description: "Groceries" })), post(body({ description: "GROCERIES" }))]);
    expect(rows).toHaveLength(1);
  });

  // 30 and "30.00" are the same amount after rounding, so they share a lock.
  it("treats the same amount written differently as the same expense", async () => {
    const rows = useStoredTransactions();
    await Promise.all([post(body({ amount: 30 })), post(body({ amount: "30.00" }))]);
    expect(rows).toHaveLength(1);
  });

  // Different expenses are not duplicates and are both saved.
  it("saves two different expenses sent at the same moment", async () => {
    const rows = useStoredTransactions();
    const results = await Promise.all([post(body({ amount: 30 })), post(body({ amount: 31 }))]);
    expect(rows).toHaveLength(2);
    expect(results.map((r) => r.status)).toEqual([200, 200]);
  });

  // The duplicate check and the save both use the locked transaction, so
  // nothing is saved if the lock can't be taken.
  it("saves nothing if the database lock fails", async () => {
    db.$executeRaw.mockRejectedValue(new Error("connection lost"));
    expect((await post(body())).status).not.toBe(200);
    expect(db.transaction.findFirst).not.toHaveBeenCalled();
    expect(db.transaction.create).not.toHaveBeenCalled();
  });
});
