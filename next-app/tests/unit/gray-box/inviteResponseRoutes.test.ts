/**
 * UNIT TESTS: GRAY BOX: answering an invite
 *   POST /api/invites/[inviteId]/accept
 *   POST /api/invites/[inviteId]/decline
 * -----------------------------------------
 * Rules being checked:
 *  - You can only answer invites sent to YOUR email.
 *  - Expired invites can't be accepted.
 *  - Accepting when you're already a member closes the invite and gives an error.
 *  - Accepting adds you as a MEMBER and closes the invite in one database
 *    transaction (both happen or neither does).
 *  - Declining deletes the invite.
 * The database is a fake that the tests program.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetPrismaMock, type PrismaMock } from "../../helpers/prismaMock";
import { fakeInvite, fakeMember, fakeUser } from "../../helpers/factories";
import { makeRequest, readJson } from "../../helpers/http";

vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/prisma", async () => {
  const { createPrismaMock } = await import("../../helpers/prismaMock");
  return { prisma: createPrismaMock() };
});

import { POST as accept } from "@/app/api/invites/[inviteId]/accept/route";
import { POST as decline } from "@/app/api/invites/[inviteId]/decline/route";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const db = prisma as unknown as PrismaMock;
const params = { params: { inviteId: "invite-1" } };
const callAccept = () => accept(makeRequest("/api/invites/invite-1/accept", { method: "POST" }), params).then(readJson);
const callDecline = () => decline(makeRequest("/api/invites/invite-1/decline", { method: "POST" }), params).then(readJson);

beforeEach(() => {
  resetPrismaMock(db);
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-01-15T12:00:00.000Z"));
  vi.mocked(getCurrentUser).mockReset().mockResolvedValue(fakeUser({ id: "user-9", email: "Invitee@Example.com" }));
  db.houseMember.findUnique.mockResolvedValue(null);
});
afterEach(() => vi.useRealTimers());

describe("accept", () => {
  // The invite is looked up by id AND your (lower-cased) email, so you can't
  // accept an invite meant for someone else.
  it("only finds invites addressed to the user's email", async () => {
    db.houseInvite.findFirst.mockResolvedValue(null);
    expect((await callAccept()).body.error).toBe("Invite not found");
    expect(db.houseInvite.findFirst).toHaveBeenCalledWith({
      where: { id: "invite-1", email: "invitee@example.com", accepted: false },
    });
  });

  // An invite past its expiry date can't be accepted.
  it("rejects an expired invite", async () => {
    db.houseInvite.findFirst.mockResolvedValue(fakeInvite({ expiresAt: new Date("2026-01-14T00:00:00.000Z") }));
    expect((await callAccept()).body.error).toBe("Invite has expired");
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  // If you're already a member, the invite is closed and you get an explanation.
  it("closes the invite and errors when already a member", async () => {
    db.houseInvite.findFirst.mockResolvedValue(fakeInvite());
    db.houseMember.findUnique.mockResolvedValue(fakeMember({ status: "ACTIVE" }));
    expect((await callAccept()).body.error).toBe("You are already part of this house and cannot be added again.");
    expect(db.houseInvite.update).toHaveBeenCalledWith({ where: { id: "invite-1" }, data: { accepted: true } });
  });

  // Success: you join as a MEMBER and the invite is closed, both in one transaction.
  it("adds the user as a MEMBER and closes the invite atomically", async () => {
    db.houseInvite.findFirst.mockResolvedValue(fakeInvite());
    db.houseMember.upsert.mockReturnValue("upsert-op");
    db.houseInvite.update.mockReturnValue("close-invite-op");

    expect(await callAccept()).toEqual({ status: 200, body: { message: "Invite accepted" } });
    expect(db.houseMember.upsert).toHaveBeenCalledWith({
      where: { userId_houseId: { userId: "user-9", houseId: "house-1" } },
      update: { status: "ACTIVE", role: "MEMBER" },
      create: { userId: "user-9", houseId: "house-1", status: "ACTIVE", role: "MEMBER" },
    });
    expect(db.$transaction).toHaveBeenCalledWith(["upsert-op", "close-invite-op"]);
  });
});

describe("decline", () => {
  // Declining your own invite deletes it.
  it("deletes the invite", async () => {
    db.houseInvite.findFirst.mockResolvedValue(fakeInvite());
    expect(await callDecline()).toEqual({ status: 200, body: { message: "Invite declined" } });
    expect(db.houseInvite.delete).toHaveBeenCalledWith({ where: { id: "invite-1" } });
  });

  // An invite that isn't yours (or doesn't exist) can't be declined.
  it("rejects an invite that is not the user's", async () => {
    db.houseInvite.findFirst.mockResolvedValue(null);
    expect((await callDecline()).body.error).toBe("Invite not found");
    expect(db.houseInvite.delete).not.toHaveBeenCalled();
  });
});
