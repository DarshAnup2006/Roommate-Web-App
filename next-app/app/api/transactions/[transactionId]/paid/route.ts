import { getCurrentUser } from "@/lib/auth";
import { ok, route } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { transactionResponse } from "@/lib/serializers";

export async function PATCH(_request: Request, { params }: { params: { transactionId: string } }) {
  return route(async () => {
    const user = await getCurrentUser();
    const existing = await prisma.transaction.findUnique({ where: { id: params.transactionId } });
    if (!existing) throw new Error("Transaction not found");
    const member = await prisma.houseMember.findUnique({
      where: { userId_houseId: { userId: user.id, houseId: existing.houseId } },
    });
    if (!member) throw new Error("Transaction not found");
    const txn = await prisma.transaction.update({
      where: { id: params.transactionId },
      data: { paid: true },
      include: { fromUser: true, toUser: true },
    });
    return ok(transactionResponse(txn));
  });
}
