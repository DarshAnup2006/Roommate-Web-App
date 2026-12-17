/**
 * FAKE DATABASE RECORDS FOR UNIT TESTS
 * ------------------------------------
 * Builders that return complete, correctly-typed Prisma records with sensible
 * defaults. Tests override only the fields they care about, e.g.
 *   fakeMember({ role: "ADMIN" })
 */
import { Prisma, type Chore, type ChoreCompletion, type House, type HouseAgreement, type HouseInvite, type HouseMember, type Transaction, type User } from "@prisma/client";

const NOW = new Date("2026-01-15T12:00:00.000Z");

export function fakeUser(overrides: Partial<User> = {}): User {
  return {
    id: "user-1",
    name: "Alex Roommate",
    email: "alex@example.com",
    passwordHash: "$2a$12$hashedpasswordvalue",
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

export function fakeHouse(overrides: Partial<House> = {}): House {
  return {
    id: "house-1",
    name: "Maple House",
    choreWeeks: 3,
    createdAt: NOW,
    updatedAt: NOW,
    creatorId: "user-1",
    ...overrides,
  };
}

export function fakeMember(overrides: Partial<HouseMember> = {}): HouseMember {
  return {
    id: "member-1",
    status: "ACTIVE",
    role: "MEMBER",
    createdAt: NOW,
    updatedAt: NOW,
    userId: "user-1",
    houseId: "house-1",
    ...overrides,
  };
}

export function fakeInvite(overrides: Partial<HouseInvite> = {}): HouseInvite {
  return {
    id: "invite-1",
    email: "alex@example.com",
    accepted: false,
    expiresAt: new Date(NOW.getTime() + 7 * 24 * 60 * 60 * 1000),
    createdAt: NOW,
    updatedAt: NOW,
    houseId: "house-1",
    ...overrides,
  };
}

export function fakeChore(overrides: Partial<Chore> = {}): Chore {
  return {
    id: "chore-1",
    name: "Take out trash",
    difficulty: 2,
    createdAt: NOW,
    updatedAt: NOW,
    houseId: "house-1",
    ...overrides,
  };
}

export function fakeCompletion(overrides: Partial<ChoreCompletion> = {}): ChoreCompletion {
  return {
    id: "completion-1",
    weekNumber: 1,
    completed: true,
    createdAt: NOW,
    updatedAt: NOW,
    choreId: "chore-1",
    userId: "user-1",
    ...overrides,
  };
}

export function fakeTransaction(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: "txn-1",
    amount: new Prisma.Decimal("25.50"),
    currency: "USD",
    description: "Groceries",
    date: new Date("2026-01-10T00:00:00.000Z"),
    paid: false,
    paidConfirmationRequested: false,
    createdAt: NOW,
    updatedAt: NOW,
    houseId: "house-1",
    fromUserId: "user-2",
    toUserId: "user-1",
    ...overrides,
  };
}

export function fakeAgreement(overrides: Partial<HouseAgreement> = {}): HouseAgreement {
  return {
    id: "agreement-1",
    fileName: "lease.pdf",
    mimeType: "application/pdf",
    data: Buffer.from("%PDF-1.4 test"),
    text: null,
    createdAt: NOW,
    updatedAt: NOW,
    houseId: "house-1",
    uploaderId: "user-1",
    ...overrides,
  };
}
