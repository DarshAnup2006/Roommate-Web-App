import { getCurrentUser } from "@/lib/auth";
import { ok, route } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { transactionResponse } from "@/lib/serializers";

async function ensureMember(userId: string, houseId: string) {
  const member = await prisma.houseMember.findUnique({ where: { userId_houseId: { userId, houseId } } });
  if (!member) throw new Error("House not found");
}

const includeUsers = { fromUser: true, toUser: true };

export async function GET(_request: Request, { params }: { params: { houseId: string } }) {
  return route(async () => {
    const user = await getCurrentUser();
    await ensureMember(user.id, params.houseId);
    const txns = await prisma.transaction.findMany({
      where: {
        houseId: params.houseId,
        hiddenBy: { none: { userId: user.id } },
      },
      include: includeUsers,
      orderBy: { createdAt: "desc" },
    });
    return ok(txns.map(transactionResponse));
  });
}

export async function POST(request: Request, { params }: { params: { houseId: string } }) {
  return route(async () => {
    const user = await getCurrentUser();
    await ensureMember(user.id, params.houseId);
    const body = await request.json();
    const fromUserId = String(body.fromUserId || "");
    const toUserId = String(body.toUserId || "");
    const amount = Number(body.amount || 0);
    const description = String(body.description || "").trim();
    const date = body.date ? new Date(String(body.date)) : new Date();
    if (!fromUserId || !toUserId || !amount || !description) throw new Error("Transaction details are required");
    await ensureMember(fromUserId, params.houseId);
    await ensureMember(toUserId, params.houseId);
    const txn = await prisma.transaction.create({
      data: { houseId: params.houseId, fromUserId, toUserId, amount, description, date, paid: false, paidConfirmationRequested: false },
      include: includeUsers,
    });
    return ok(transactionResponse(txn));
  });
}
