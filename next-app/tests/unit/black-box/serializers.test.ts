/**
 * UNIT TESTS: BLACK BOX: lib/serializers.ts
 * -----------------------------------------
 * The serializers turn database records into the JSON the frontend receives.
 * These tests give each one a database record and check the JSON it returns.
 * The two most important checks:
 *  - Private data (password hashes) is never included.
 *  - Values come out in the format the frontend expects: plain numbers,
 *    "YYYY-MM-DD" dates and ISO timestamps.
 */
import { describe, expect, it } from "vitest";
import { Prisma } from "@prisma/client";
import { choreResponse, houseResponse, inviteResponse, transactionResponse, userResponse } from "@/lib/serializers";
import { fakeChore, fakeCompletion, fakeHouse, fakeInvite, fakeMember, fakeTransaction, fakeUser } from "../../helpers/factories";

describe("userResponse", () => {
  // Only public fields are returned, and the password hash is never exposed.
  it("returns public fields only and never the password hash", () => {
    const result = userResponse(fakeUser({ id: "u1", name: "Sam", email: "sam@example.com" }));
    expect(result).toEqual({ id: "u1", name: "Sam", email: "sam@example.com", emailVerified: true });
    expect(JSON.stringify(result)).not.toContain("passwordHash");
  });
});

describe("houseResponse", () => {
  // Each member is flattened with their user's name and email, and the
  // creator is flagged with isCreator = true.
  it("flattens members and marks the creator", () => {
    const creator = fakeUser({ id: "u1", name: "Creator", email: "c@example.com" });
    const roommate = fakeUser({ id: "u2", name: "Roommate", email: "r@example.com" });
    const house = {
      ...fakeHouse({ id: "h1", name: "Maple", creatorId: "u1", choreWeeks: 4 }),
      members: [
        { ...fakeMember({ id: "m1", userId: "u1", houseId: "h1", role: "ADMIN" }), user: creator },
        { ...fakeMember({ id: "m2", userId: "u2", houseId: "h1", role: "MEMBER" }), user: roommate },
      ],
    };

    const result = houseResponse(house);

    expect(result).toEqual({
      id: "h1",
      name: "Maple",
      choreWeeks: 4,
      creatorId: "u1",
      members: [
        { id: "m1", userId: "u1", name: "Creator", email: "c@example.com", status: "ACTIVE", role: "ADMIN", isCreator: true },
        { id: "m2", userId: "u2", name: "Roommate", email: "r@example.com", status: "ACTIVE", role: "MEMBER", isCreator: false },
      ],
    });
    expect(JSON.stringify(result)).not.toContain("passwordHash");
  });

  // A house with no members gives an empty members list.
  it("handles a house with no members", () => {
    expect(houseResponse({ ...fakeHouse(), members: [] }).members).toEqual([]);
  });
});

describe("inviteResponse", () => {
  // The invite includes the house name and an ISO-format expiry time.
  it("includes the house name and an ISO expiry date", () => {
    const invite = { ...fakeInvite({ id: "i1", email: "new@example.com", expiresAt: new Date("2026-02-01T00:00:00.000Z") }), house: fakeHouse({ name: "Oak House" }) };
    expect(inviteResponse(invite)).toEqual({
      id: "i1",
      houseId: "house-1",
      houseName: "Oak House",
      email: "new@example.com",
      expiresAt: "2026-02-01T00:00:00.000Z",
    });
  });
});

describe("choreResponse", () => {
  // Chore fields and each completion's key fields are returned; timestamps are left out.
  it("returns the chore with its completions", () => {
    const chore = {
      ...fakeChore({ id: "c1", name: "Dishes", difficulty: 3 }),
      completions: [fakeCompletion({ id: "cc1", choreId: "c1", userId: "u1", weekNumber: 2, completed: true })],
    };
    expect(choreResponse(chore)).toEqual({
      id: "c1",
      houseId: "house-1",
      name: "Dishes",
      difficulty: 3,
      completions: [{ id: "cc1", choreId: "c1", userId: "u1", weekNumber: 2, completed: true }],
    });
  });
});

describe("transactionResponse", () => {
  // Decimal amounts become plain numbers, dates become "YYYY-MM-DD", and the
  // users on both sides are returned without password hashes.
  it("formats amount, date and both users safely", () => {
    const txn = {
      ...fakeTransaction({ amount: new Prisma.Decimal("12.50"), date: new Date("2026-03-04T00:00:00.000Z"), currency: "EUR" }),
      fromUser: fakeUser({ id: "user-2", name: "Payer" }),
      toUser: fakeUser({ id: "user-1", name: "Receiver" }),
    };

    const result = transactionResponse(txn);

    expect(result.amount).toBe(12.5);
    expect(typeof result.amount).toBe("number");
    expect(result.date).toBe("2026-03-04");
    expect(result.currency).toBe("EUR");
    expect(result.fromUser).toEqual({ id: "user-2", name: "Payer", email: "alex@example.com", emailVerified: true });
    expect(result.toUser.name).toBe("Receiver");
    expect(JSON.stringify(result)).not.toContain("passwordHash");
  });
});
