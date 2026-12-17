/**
 * UNIT TESTS: WHITE BOX: lib/houseAuth.ts
 * ---------------------------------------
 * Branches covered:
 *  getMembership:  no record -> throw | status not ACTIVE -> throw | ACTIVE -> return
 *  requireAdmin:   role MEMBER -> throw | role ADMIN -> return
 *  cleanupMemberHouseData: looks up the house's chores, then in ONE database
 *    transaction deletes (a) transactions where the user is payer or receiver
 *    and (b) the user's completions for those chores.
 *
 * Prisma is a fake, so no database is used.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetPrismaMock, type PrismaMock } from "../../helpers/prismaMock";
import { fakeHouse, fakeMember } from "../../helpers/factories";

vi.mock("@/lib/prisma", async () => {
  const { createPrismaMock } = await import("../../helpers/prismaMock");
  return { prisma: createPrismaMock() };
});

import { cleanupMemberHouseData, getMembership, requireAdmin } from "@/lib/houseAuth";
import { prisma } from "@/lib/prisma";

const db = prisma as unknown as PrismaMock;

beforeEach(() => resetPrismaMock(db));

describe("getMembership", () => {
  // Branch: the user isn't in the house at all -> "House not found".
  // The message doesn't reveal whether the house exists.
  it("throws 'House not found' when there is no membership", async () => {
    db.houseMember.findUnique.mockResolvedValue(null);
    await expect(getMembership("u1", "h1")).rejects.toThrow("House not found");
  });

  // Branch: membership exists but isn't ACTIVE -> treated as not a member.
  it("throws when the membership status is not ACTIVE", async () => {
    db.houseMember.findUnique.mockResolvedValue({ ...fakeMember({ status: "REMOVED" }), house: fakeHouse() });
    await expect(getMembership("u1", "h1")).rejects.toThrow("House not found");
  });

  // Branch: an active member gets their membership back. The lookup uses the
  // (userId, houseId) unique key and includes the house.
  it("returns the membership for an active member", async () => {
    const membership = { ...fakeMember(), house: fakeHouse() };
    db.houseMember.findUnique.mockResolvedValue(membership);

    await expect(getMembership("u1", "h1")).resolves.toBe(membership);
    expect(db.houseMember.findUnique).toHaveBeenCalledWith({
      where: { userId_houseId: { userId: "u1", houseId: "h1" } },
      include: { house: true },
    });
  });
});

describe("requireAdmin", () => {
  // Branch: a regular member -> "Admin access is required".
  it("throws for a regular MEMBER", async () => {
    db.houseMember.findUnique.mockResolvedValue({ ...fakeMember({ role: "MEMBER" }), house: fakeHouse() });
    await expect(requireAdmin("u1", "h1")).rejects.toThrow("Admin access is required");
  });

  // Branch: an ADMIN gets their membership back.
  it("returns the membership for an ADMIN", async () => {
    const membership = { ...fakeMember({ role: "ADMIN" }), house: fakeHouse() };
    db.houseMember.findUnique.mockResolvedValue(membership);
    await expect(requireAdmin("u1", "h1")).resolves.toBe(membership);
  });

  // Branch: the membership check runs first, so a non-member gets "House
  // not found" rather than "Admin access is required".
  it("reports 'House not found' (not an admin error) for a non-member", async () => {
    db.houseMember.findUnique.mockResolvedValue(null);
    await expect(requireAdmin("u1", "h1")).rejects.toThrow("House not found");
  });
});

describe("cleanupMemberHouseData", () => {
  // Both deletes run inside a single $transaction, so either both happen or neither does.
  it("deletes the member's transactions and chore completions in one transaction", async () => {
    db.chore.findMany.mockResolvedValue([{ id: "c1" }, { id: "c2" }]);
    db.transaction.deleteMany.mockReturnValue("delete-transactions-op");
    db.choreCompletion.deleteMany.mockReturnValue("delete-completions-op");

    await cleanupMemberHouseData("h1", "u1");

    expect(db.chore.findMany).toHaveBeenCalledWith({ where: { houseId: "h1" }, select: { id: true } });
    expect(db.transaction.deleteMany).toHaveBeenCalledWith({
      where: { houseId: "h1", OR: [{ fromUserId: "u1" }, { toUserId: "u1" }] },
    });
    expect(db.choreCompletion.deleteMany).toHaveBeenCalledWith({
      where: { userId: "u1", choreId: { in: ["c1", "c2"] } },
    });
    expect(db.$transaction).toHaveBeenCalledWith(["delete-transactions-op", "delete-completions-op"]);
  });

  // Edge case: a house with no chores still runs the delete, with an empty chore list.
  it("still runs when the house has no chores", async () => {
    db.chore.findMany.mockResolvedValue([]);
    await cleanupMemberHouseData("h1", "u1");
    expect(db.choreCompletion.deleteMany).toHaveBeenCalledWith({ where: { userId: "u1", choreId: { in: [] } } });
  });
});
