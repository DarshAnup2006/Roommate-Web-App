/**
 * UNIT TESTS: GRAY BOX: chore routes
 *   POST   /api/houses/[houseId]/chores          (add chore)
 *   POST   /api/chores/[choreId]/complete        (tick / untick for a week)
 *   DELETE /api/chores/[choreId]?weekNumber=N    (delete chore)
 * ----------------------------------------------------------------------
 * Rules being checked:
 *  - A chore needs a name; difficulty defaults to 1.
 *  - Completing defaults to week 1 / completed=true. Repeating it updates the
 *    same record (upsert) instead of creating duplicates.
 *  - A chore can only be deleted once someone has completed it for the week being viewed.
 *  - Non-members can't touch a house's chores.
 * The database is a fake that the tests program.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetPrismaMock, type PrismaMock } from "../../helpers/prismaMock";
import { fakeChore, fakeCompletion, fakeMember, fakeUser } from "../../helpers/factories";
import { makeRequest, readJson } from "../../helpers/http";

vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/prisma", async () => {
  const { createPrismaMock } = await import("../../helpers/prismaMock");
  return { prisma: createPrismaMock() };
});

import { POST as createChore } from "@/app/api/houses/[houseId]/chores/route";
import { POST as completeChore } from "@/app/api/chores/[choreId]/complete/route";
import { DELETE as deleteChore } from "@/app/api/chores/[choreId]/route";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const db = prisma as unknown as PrismaMock;

const create = (payload: unknown) =>
  createChore(makeRequest("/api/houses/house-1/chores", { method: "POST", body: payload }), { params: { houseId: "house-1" } }).then(readJson);
const complete = (payload: unknown) =>
  completeChore(makeRequest("/api/chores/chore-1/complete", { method: "POST", body: payload }), { params: { choreId: "chore-1" } }).then(readJson);
const remove = (query: string) =>
  deleteChore(makeRequest(`/api/chores/chore-1${query}`, { method: "DELETE" }), { params: { choreId: "chore-1" } }).then(readJson);

beforeEach(() => {
  resetPrismaMock(db);
  vi.mocked(getCurrentUser).mockReset().mockResolvedValue(fakeUser({ id: "user-1" }));
  db.houseMember.findUnique.mockResolvedValue(fakeMember());
  db.chore.findUnique.mockResolvedValue(fakeChore());
  db.chore.create.mockImplementation(async ({ data }: any) => ({ ...fakeChore(), ...data, completions: [] }));
  db.choreCompletion.upsert.mockImplementation(async ({ create: data }: any) => fakeCompletion(data));
});

describe("POST /houses/[houseId]/chores", () => {
  // A chore without a name (or only spaces) is rejected.
  it("requires a name", async () => {
    expect((await create({ name: "   " })).body.error).toBe("Chore name is required");
    expect(db.chore.create).not.toHaveBeenCalled();
  });

  // If no difficulty is given, it defaults to 1.
  it("defaults difficulty to 1", async () => {
    await create({ name: "Dishes" });
    expect(db.chore.create.mock.calls[0][0].data).toEqual({ name: "Dishes", difficulty: 1, houseId: "house-1" });
  });

  // Non-members can't add chores to a house.
  it("rejects a non-member", async () => {
    db.houseMember.findUnique.mockResolvedValue(null);
    expect((await create({ name: "Dishes" })).body.error).toBe("House not found");
  });

  // Difficulty decides how chores are assigned, so only the slider's values (1 to 5) are accepted.
  it.each([0, 6, 99, -3, 2.5])("rejects a difficulty of %s", async (difficulty) => {
    expect((await create({ name: "Dishes", difficulty })).body.error).toBe("Difficulty must be a whole number from 1 to 5.");
    expect(db.chore.create).not.toHaveBeenCalled();
  });
});

describe("POST /chores/[choreId]/complete", () => {
  // With an empty body, it defaults to week 1 and completed = true.
  it("defaults to week 1 and completed=true", async () => {
    await complete({});
    expect(db.choreCompletion.upsert).toHaveBeenCalledWith({
      where: { choreId_userId_weekNumber: { choreId: "chore-1", userId: "user-1", weekNumber: 1 } },
      update: { completed: true },
      create: { choreId: "chore-1", userId: "user-1", weekNumber: 1, completed: true },
    });
  });

  // Unticking (completed=false) updates the same record via upsert, so no duplicate rows.
  it("can untick a chore for a given week", async () => {
    await complete({ weekNumber: 3, completed: false });
    const args = db.choreCompletion.upsert.mock.calls[0][0];
    expect(args.where.choreId_userId_weekNumber.weekNumber).toBe(3);
    expect(args.update).toEqual({ completed: false });
  });

  // Weeks must be whole numbers from 1 up; there is no limit of 52.
  it("rejects invalid weeks and accepts large ones", async () => {
    for (const weekNumber of [0, -1, 1.5, "abc"]) {
      expect((await complete({ weekNumber })).body.error).toBe("Weeks must be a whole number from 1 to 2,147,483,647.");
    }
    expect(db.choreCompletion.upsert).not.toHaveBeenCalled();
    expect((await complete({ weekNumber: 500 })).status).toBe(200);
  });

  // An unknown chore, or a chore in a house you're not in, gives "Chore not found".
  it("rejects unknown chores and non-members", async () => {
    db.chore.findUnique.mockResolvedValueOnce(null);
    expect((await complete({})).body.error).toBe("Chore not found");
    db.houseMember.findUnique.mockResolvedValueOnce(null);
    expect((await complete({})).body.error).toBe("Chore not found");
  });
});

describe("DELETE /chores/[choreId]", () => {
  const blockedMessage = "Chores can only be deleted once they have been marked complete for the week you're viewing.";

  // Without a weekNumber in the URL, deletion is refused.
  it("requires a weekNumber query parameter", async () => {
    expect((await remove("")).body.error).toBe(blockedMessage);
    expect(db.chore.delete).not.toHaveBeenCalled();
  });

  // If nobody completed it that week, deletion is refused.
  it("refuses when the chore isn't complete for that week", async () => {
    db.choreCompletion.findFirst.mockResolvedValue(null);
    expect((await remove("?weekNumber=2")).body.error).toBe(blockedMessage);
    expect(db.choreCompletion.findFirst).toHaveBeenCalledWith({ where: { choreId: "chore-1", weekNumber: 2, completed: true } });
  });

  // Once it's completed for that week, the chore is deleted.
  it("deletes once the chore is complete for that week", async () => {
    db.choreCompletion.findFirst.mockResolvedValue(fakeCompletion({ weekNumber: 2 }));
    expect((await remove("?weekNumber=2")).body).toEqual({ deleted: true });
    expect(db.chore.delete).toHaveBeenCalledWith({ where: { id: "chore-1" } });
  });

  // A former member (status not ACTIVE) can't delete chores.
  it("rejects a member whose status is not ACTIVE", async () => {
    db.houseMember.findUnique.mockResolvedValue(fakeMember({ status: "REMOVED" }));
    expect((await remove("?weekNumber=1")).body.error).toBe("Chore not found");
  });
});
