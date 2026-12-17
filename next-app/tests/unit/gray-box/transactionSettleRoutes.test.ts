/**
 * UNIT TESTS: GRAY BOX: settling up and deleting transactions
 *   PATCH  /api/transactions/[transactionId]/paid
 *   DELETE /api/transactions/[transactionId]
 * ----------------------------------------------------------
 * Settling up takes two steps:
 *   1. The PAYER marks it paid       -> paidConfirmationRequested = true
 *   2. The RECEIVER confirms         -> paid = true
 *   (The receiver may also mark it paid straight away.)
 * "Deleting" a paid transaction only hides it for the person who deleted it.
 * The database is a fake; the tests check what each handler asks it to write.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetPrismaMock, type PrismaMock } from "../../helpers/prismaMock";
import { fakeMember, fakeTransaction, fakeUser } from "../../helpers/factories";
import { makeRequest, readJson } from "../../helpers/http";

vi.mock("@/lib/auth", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/lib/prisma", async () => {
  const { createPrismaMock } = await import("../../helpers/prismaMock");
  return { prisma: createPrismaMock() };
});

import { PATCH as markPaid } from "@/app/api/transactions/[transactionId]/paid/route";
import { DELETE as hideTxn } from "@/app/api/transactions/[transactionId]/route";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const db = prisma as unknown as PrismaMock;
const params = { params: { transactionId: "txn-1" } };
// In these tests user-2 is the payer and user-1 is the receiver.
const payer = fakeUser({ id: "user-2" });
const receiver = fakeUser({ id: "user-1" });
const outsider = fakeUser({ id: "user-3" });

function loginAs(user: ReturnType<typeof fakeUser>) {
  vi.mocked(getCurrentUser).mockResolvedValue(user);
}

async function callMarkPaid() {
  return readJson(await markPaid(makeRequest("/api/transactions/txn-1/paid", { method: "PATCH" }), params));
}

async function callHide() {
  return readJson(await hideTxn(makeRequest("/api/transactions/txn-1", { method: "DELETE" }), params));
}

beforeEach(() => {
  resetPrismaMock(db);
  vi.mocked(getCurrentUser).mockReset();
  db.houseMember.findUnique.mockResolvedValue(fakeMember());
  db.transaction.update.mockImplementation(async ({ data }: { data: any }) => ({
    ...fakeTransaction(),
    ...data,
    fromUser: payer,
    toUser: receiver,
  }));
});

describe("PATCH /paid", () => {
  // Step 1: the payer marking it paid only asks the receiver to confirm; it isn't paid yet.
  it("payer request sets paidConfirmationRequested, not paid", async () => {
    loginAs(payer);
    db.transaction.findUnique.mockResolvedValue(fakeTransaction());
    const result = await callMarkPaid();
    expect(db.transaction.update.mock.calls[0][0].data).toEqual({ paidConfirmationRequested: true });
    expect(result.body.paid).toBe(false);
    expect(result.body.paidConfirmationRequested).toBe(true);
  });

  // Step 2: the receiver confirming marks it paid and clears the pending request.
  it("receiver confirmation sets paid and clears the request", async () => {
    loginAs(receiver);
    db.transaction.findUnique.mockResolvedValue(fakeTransaction({ paidConfirmationRequested: true }));
    const result = await callMarkPaid();
    expect(db.transaction.update.mock.calls[0][0].data).toEqual({ paid: true, paidConfirmationRequested: false });
    expect(result.body.paid).toBe(true);
  });

  // Marking an already-paid transaction changes nothing and returns it as it is.
  it("does not update an already-paid transaction", async () => {
    loginAs(receiver);
    db.transaction.findUnique
      .mockResolvedValueOnce(fakeTransaction({ paid: true }))
      .mockResolvedValueOnce({ ...fakeTransaction({ paid: true }), fromUser: payer, toUser: receiver });
    const result = await callMarkPaid();
    expect(result.body.paid).toBe(true);
    expect(db.transaction.update).not.toHaveBeenCalled();
  });

  // A house member who isn't the payer or receiver can't settle someone else's transaction.
  it("rejects a house member who is not part of the transaction", async () => {
    loginAs(outsider);
    db.transaction.findUnique.mockResolvedValue(fakeTransaction());
    expect((await callMarkPaid()).body.error).toBe("Transaction not found");
    expect(db.transaction.update).not.toHaveBeenCalled();
  });

  // Someone outside the house gets "Transaction not found".
  it("rejects a user who is not in the house", async () => {
    loginAs(payer);
    db.transaction.findUnique.mockResolvedValue(fakeTransaction());
    db.houseMember.findUnique.mockResolvedValue(null);
    expect((await callMarkPaid()).body.error).toBe("Transaction not found");
  });

  // A transaction id that doesn't exist gives "Transaction not found".
  it("returns an error for an unknown transaction", async () => {
    loginAs(payer);
    db.transaction.findUnique.mockResolvedValue(null);
    expect((await callMarkPaid()).body.error).toBe("Transaction not found");
  });

  // Paid transactions stay private too: a house member who wasn't part of
  // one can't see its amount, description or the people involved.
  it("does not reveal a paid transaction to a member who is not part of it", async () => {
    loginAs(outsider);
    db.transaction.findUnique
      .mockResolvedValueOnce(fakeTransaction({ paid: true }))
      .mockResolvedValueOnce({ ...fakeTransaction({ paid: true }), fromUser: payer, toUser: receiver });
    expect(await callMarkPaid()).toEqual({ status: 400, body: { error: "Transaction not found" } });
  });
});

describe("DELETE (hide) transaction", () => {
  // Unpaid transactions can't be deleted, so nobody can wipe out a debt they still owe.
  it("refuses to delete an unpaid transaction", async () => {
    loginAs(payer);
    db.transaction.findUnique.mockResolvedValue(fakeTransaction({ paid: false }));
    expect((await callHide()).body.error).toBe("Only paid transactions can be deleted");
    expect(db.transactionHidden.upsert).not.toHaveBeenCalled();
  });

  // Deleting a paid transaction records "hidden for this user" and never actually deletes the transaction.
  it("hides a paid transaction for the current user only", async () => {
    loginAs(receiver);
    db.transaction.findUnique.mockResolvedValue(fakeTransaction({ paid: true }));
    expect((await callHide()).body).toEqual({ deleted: true });
    expect(db.transactionHidden.upsert).toHaveBeenCalledWith({
      where: { userId_transactionId: { userId: "user-1", transactionId: "txn-1" } },
      update: {},
      create: { userId: "user-1", transactionId: "txn-1" },
    });
    expect(db.transaction.delete).not.toHaveBeenCalled();
  });

  // Only the payer or the receiver can hide it.
  it("rejects a user who is not part of the transaction", async () => {
    loginAs(outsider);
    db.transaction.findUnique.mockResolvedValue(fakeTransaction({ paid: true }));
    expect((await callHide()).body.error).toBe("Transaction not found");
  });
});
