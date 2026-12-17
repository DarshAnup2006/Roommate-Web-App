import { getCurrentUser } from "@/lib/auth";
import { ok, route } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { transactionResponse } from "@/lib/serializers";

export async function PATCH(_request: Request, { params }: { params: { transactionId: string } }) {
  return route(async () => {
    const user = await getCurrentUser();
    const existing = await prisma.transaction.findUnique({ where: { id: params.transactionId } });
    if (!existing) throw new Error("Transaction not found");
    if (user.id !== existing.fromUserId && user.id !== existing.toUserId) throw new Error("Transaction not found");
    const member = await prisma.houseMember.findUnique({
      where: { userId_houseId: { userId: user.id, houseId: existing.houseId } },
    });
    if (!member) throw new Error("Transaction not found");
    if (existing.paid) {
      const txn = await prisma.transaction.findUnique({
        where: { id: params.transactionId },
        include: { fromUser: true, toUser: true },
      });
      if (!txn) throw new Error("Transaction not found");
      return ok(transactionResponse(txn));
    }
    const isReceiver = user.id === existing.toUserId;
    const txn = await prisma.transaction.update({
      where: { id: params.transactionId },
      data: isReceiver
        ? { paid: true, paidConfirmationRequested: false }
        : { paidConfirmationRequested: true },
      include: { fromUser: true, toUser: true },
    });
    return ok(transactionResponse(txn));
  });
}
