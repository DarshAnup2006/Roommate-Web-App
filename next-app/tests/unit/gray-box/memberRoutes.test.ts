/**
 * UNIT TESTS: GRAY BOX: house member management
 *   POST   /api/houses/[houseId]/members              (invite by email)
 *   PATCH  /api/houses/[houseId]/members/[memberId]   (change role)
 *   DELETE /api/houses/[houseId]/members/[memberId]   (remove member / leave)
 * ------------------------------------------------------------------------
 * House rules being checked:
 *  - Only admins can invite. Emails must be valid; existing members and
 *    duplicate pending invites are rejected; invites expire after 7 days.
 *  - Only admins can change roles; the creator must stay an admin; only the
 *    creator can take admin rights away from someone.
 *  - A house with other members must always keep at least one admin.
 *  - Members can leave; only admins can remove others; nobody can remove the creator.
 * The database is a fake that the tests program.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { databaseDelay, resetPrismaMock, simulateAdvisoryLocks, type PrismaMock } from "../../helpers/prismaMock";
import { fakeHouse, fakeMember, fakeUser } from "../../helpers/factories";
import { makeRequest, readJson } from "../../helpers/http";

vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/prisma", async () => {
  const { createPrismaMock } = await import("../../helpers/prismaMock");
  return { prisma: createPrismaMock() };
});

import { POST as invite } from "@/app/api/houses/[houseId]/members/route";
import { DELETE as removeMember, PATCH as changeRole } from "@/app/api/houses/[houseId]/members/[memberId]/route";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const db = prisma as unknown as PrismaMock;
// user-1 created the house. user-2 and user-3 are other members.
const house = fakeHouse({ id: "house-1", creatorId: "user-1" });
const creatorMember = fakeMember({ id: "m1", userId: "user-1", role: "ADMIN" });
const adminMember = fakeMember({ id: "m2", userId: "user-2", role: "ADMIN" });
const plainMember = fakeMember({ id: "m3", userId: "user-3", role: "MEMBER" });

/**
 * Programs the fake database so that `actor` is the logged-in member.
 * Looking up a membership by (userId, houseId) returns the actor;
 * looking it up by member id returns the matching member with its house.
 */
function setup(actor: ReturnType<typeof fakeMember>, members = [creatorMember, adminMember, plainMember]) {
  vi.mocked(getCurrentUser).mockResolvedValue(fakeUser({ id: actor.userId }));
  db.houseMember.findUnique.mockImplementation(async ({ where }: any) => {
    if (where.userId_houseId) {
      const found = members.find((m) => m.userId === where.userId_houseId.userId);
      return found ? { ...found, house } : null;
    }
    const found = members.find((m) => m.id === where.id);
    return found ? { ...found, house } : null;
  });
  // "Other active members" queries: everyone except the excluded id.
  db.houseMember.findMany.mockImplementation(async ({ where }: any) => members.filter((m) => m.id !== where.id?.not));
  db.houseMember.count.mockImplementation(async ({ where }: any) => members.filter((m) => m.id !== where.id?.not).length);
  db.houseMember.findFirst.mockImplementation(async ({ where }: any) =>
    members.find((m) => m.id !== where.id?.not && m.role === where.role) ?? null,
  );
  db.chore.findMany.mockResolvedValue([]);
  db.houseMember.update.mockImplementation(async ({ where, data }: any) => ({
    ...members.find((m) => m.id === where.id)!,
    ...data,
    user: fakeUser({ id: members.find((m) => m.id === where.id)!.userId }),
  }));
}

const roleRequest = (memberId: string, role: string) =>
  changeRole(makeRequest(`/api/houses/house-1/members/${memberId}`, { method: "PATCH", body: { role } }), {
    params: { houseId: "house-1", memberId },
  }).then(readJson);

const removeRequest = (memberId: string) =>
  removeMember(makeRequest(`/api/houses/house-1/members/${memberId}`, { method: "DELETE" }), {
    params: { houseId: "house-1", memberId },
  }).then(readJson);

const inviteRequest = (email: string) =>
  invite(makeRequest("/api/houses/house-1/members", { method: "POST", body: { email } }), { params: { houseId: "house-1" } }).then(readJson);

beforeEach(() => {
  resetPrismaMock(db);
  vi.mocked(getCurrentUser).mockReset();
});
afterEach(() => vi.useRealTimers());

describe("POST /members (invite)", () => {
  // A regular member can't invite people.
  it("rejects a non-admin", async () => {
    setup(plainMember);
    expect((await inviteRequest("new@example.com")).body.error).toBe("Admin access is required");
  });

  // Missing or badly formatted emails are rejected.
  it("rejects an empty or invalid email", async () => {
    setup(creatorMember);
    expect((await inviteRequest("")).body.error).toBe("Email is required");
    expect((await inviteRequest("not-an-email")).body.error).toBe("Please enter a valid email address.");
  });

  // Someone who's already an active member can't be invited again.
  it("rejects inviting an existing active member", async () => {
    setup(creatorMember);
    db.user.findUnique.mockResolvedValue(fakeUser({ id: "user-3", email: "member@example.com" }));
    expect((await inviteRequest("member@example.com")).body.error).toBe("This person is already part of the house and cannot be added again.");
  });

  // A second invite while one is still pending is rejected.
  it("rejects a duplicate pending invite", async () => {
    setup(creatorMember);
    db.user.findUnique.mockResolvedValue(null);
    db.houseInvite.findFirst.mockResolvedValue({ id: "existing" });
    expect((await inviteRequest("new@example.com")).body.error).toBe("This person already has a pending invite for this house.");
  });

  // Success: the email is trimmed and lower-cased, and the invite expires in exactly 7 days.
  it("creates a 7-day invite with a normalised email", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-01T00:00:00.000Z"));
    setup(creatorMember);
    db.user.findUnique.mockResolvedValue(null);
    db.houseInvite.findFirst.mockResolvedValue(null);

    expect(await inviteRequest("  New@Example.COM ")).toEqual({ status: 200, body: { message: "Invite created" } });
    expect(db.houseInvite.create).toHaveBeenCalledWith({
      data: { email: "new@example.com", houseId: "house-1", expiresAt: new Date("2026-05-08T00:00:00.000Z") },
    });
  });
});

describe("PATCH /members/[memberId] (change role)", () => {
  // Only "ADMIN" or "MEMBER" are valid roles.
  it("rejects an unknown role", async () => {
    setup(creatorMember);
    expect((await roleRequest("m3", "OWNER")).body.error).toBe("Invalid member role");
  });

  // A regular member can't change anyone's role.
  it("rejects a non-admin", async () => {
    setup(plainMember);
    expect((await roleRequest("m3", "ADMIN")).body.error).toBe("Admin access is required");
  });

  // Any admin can promote a member; the response shows the new role.
  it("lets an admin promote a member", async () => {
    setup(adminMember);
    const result = await roleRequest("m3", "admin");
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ id: "m3", role: "ADMIN", isCreator: false });
  });

  // The creator can't be made a regular member.
  it("refuses to demote the creator", async () => {
    setup(adminMember);
    expect((await roleRequest("m1", "MEMBER")).body.error).toBe("The creator must stay an admin.");
  });

  // An admin who isn't the creator can't take admin rights away from someone else.
  it("refuses demotion by a non-creator admin", async () => {
    setup(adminMember, [creatorMember, adminMember, fakeMember({ id: "m4", userId: "user-4", role: "ADMIN" })]);
    expect((await roleRequest("m4", "MEMBER")).body.error).toBe("Only the house creator can remove admin privileges.");
  });

  // The creator can demote another admin.
  it("lets the creator demote another admin", async () => {
    setup(creatorMember);
    expect((await roleRequest("m2", "MEMBER")).body.role).toBe("MEMBER");
  });

  // A member id from a different house is rejected.
  it("rejects a member from a different house", async () => {
    setup(creatorMember, [creatorMember, { ...plainMember, houseId: "other-house" }]);
    expect((await roleRequest("m3", "ADMIN")).body.error).toBe("Member not found");
  });
});

describe("DELETE /members/[memberId] (remove / leave)", () => {
  // A regular member can't remove someone else.
  it("stops a non-admin removing another member", async () => {
    setup(plainMember);
    expect((await removeRequest("m2")).body.error).toBe("Admin access is required");
  });

  // Not even an admin can remove the creator.
  it("stops anyone else removing the creator", async () => {
    setup(adminMember);
    expect((await removeRequest("m1")).body.error).toBe("The creator cannot be removed by another member.");
  });

  // A regular member can leave; their data is cleaned up and the house stays.
  it("lets a member leave and keeps the house", async () => {
    setup(plainMember);
    expect((await removeRequest("m3")).body).toEqual({ removed: true, houseDeleted: false });
    expect(db.houseMember.delete).toHaveBeenCalledWith({ where: { id: "m3" } });
    expect(db.house.delete).not.toHaveBeenCalled();
  });

  // The last admin can't leave while other members remain (someone else must be made admin first).
  it("blocks the last admin from leaving while others remain", async () => {
    const soloAdmin = fakeMember({ id: "m1", userId: "user-1", role: "ADMIN" });
    setup(soloAdmin, [soloAdmin, plainMember]);
    expect((await removeRequest("m1")).body.error).toBe("Make another member an admin before removing the last admin.");
  });

  // When the creator leaves, the creator role passes to the longest-standing other admin.
  it("transfers the creator role when the creator leaves", async () => {
    setup(creatorMember);
    await removeRequest("m1");
    expect(db.house.update).toHaveBeenCalledWith({ where: { id: "house-1" }, data: { creatorId: "user-2" } });
  });

  // When the very last member leaves, the house is deleted.
  it("deletes the house when the last member leaves", async () => {
    setup(creatorMember, [creatorMember]);
    expect((await removeRequest("m1")).body).toEqual({ removed: true, houseDeleted: true });
    expect(db.house.delete).toHaveBeenCalledWith({ where: { id: "house-1" } });
  });
});

describe("POST /members (invite): identical invites sent at the same moment", () => {
  /** Backs the fake invite table with a real list and turns on the simulated Postgres lock. */
  function useStoredInvites() {
    simulateAdvisoryLocks(db);
    setup(creatorMember);
    db.user.findUnique.mockResolvedValue(null);
    const rows: any[] = [];
    db.houseInvite.findFirst.mockImplementation(async ({ where }: any) => {
      await databaseDelay();
      return rows.find((r) => r.email === where.email && r.houseId === where.houseId && r.expiresAt > where.expiresAt.gt) ?? null;
    });
    db.houseInvite.create.mockImplementation(async ({ data }: any) => {
      await databaseDelay();
      rows.push(data);
      return data;
    });
    return rows;
  }

  // Clicking "Invite" twice used to create two pending invites. Now only one is created.
  it("creates only one of two identical invites", async () => {
    const rows = useStoredInvites();
    const results = await Promise.all([inviteRequest("new@example.com"), inviteRequest("new@example.com")]);
    expect(rows).toHaveLength(1);
    expect(results.map((r) => r.body.error ?? r.body.message).sort()).toEqual([
      "Invite created",
      "This person already has a pending invite for this house.",
    ]);
  });

  // The email is lower-cased before locking, so different casing is still caught.
  it("treats the same email in different letter case as the same invite", async () => {
    const rows = useStoredInvites();
    await Promise.all([inviteRequest("New@Example.com"), inviteRequest("new@example.COM")]);
    expect(rows).toHaveLength(1);
  });

  // Invites to different people don't block each other.
  it("creates invites for two different people", async () => {
    const rows = useStoredInvites();
    await Promise.all([inviteRequest("a@example.com"), inviteRequest("b@example.com")]);
    expect(rows).toHaveLength(2);
  });
});
