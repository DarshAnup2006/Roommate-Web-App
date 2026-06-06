import { getCurrentUser } from "@/lib/auth";
import { ok, route } from "@/lib/api";
import { prisma } from "@/lib/prisma";

export async function DELETE(_request: Request, { params }: { params: { transactionId: string } }) {
  return route(async () => {
    const user = await getCurrentUser();
    const txn = await prisma.transaction.findUnique({ where: { id: params.transactionId } });
    if (!txn) throw new Error("Transaction not found");
    if (user.id !== txn.fromUserId && user.id !== txn.toUserId) throw new Error("Transaction not found");
    if (!txn.paid) throw new Error("Only paid transactions can be deleted");

    const member = await prisma.houseMember.findUnique({
      where: { userId_houseId: { userId: user.id, houseId: txn.houseId } },
    });
    if (!member) throw new Error("Transaction not found");

    await prisma.transactionHidden.upsert({
      where: { userId_transactionId: { userId: user.id, transactionId: txn.id } },
      update: {},
      create: { userId: user.id, transactionId: txn.id },
    });

    return ok({ deleted: true });
  });
}
