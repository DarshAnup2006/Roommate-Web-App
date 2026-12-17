import { getCurrentUser } from "@/lib/auth";
import { ok, route } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { withLock } from "@/lib/lock";
import { transactionResponse } from "@/lib/serializers";
import { parseAmount } from "@/lib/validation";
import { DEFAULT_CURRENCY, isValidCurrency } from "@/lib/currencies";

async function ensureMember(userId: string, houseId: string) {
  const member = await prisma.houseMember.findUnique({ where: { userId_houseId: { userId, houseId } } });
  if (!member) throw new Error("House not found");
}

const includeUsers = { fromUser: true, toUser: true };

function dayRange(date: Date) {
  const start = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 1);
  return { start, end };
}

export async function GET(_request: Request, { params }: { params: { houseId: string } }) {
  return route(async () => {
    const user = await getCurrentUser();
    await ensureMember(user.id, params.houseId);
    const txns = await prisma.transaction.findMany({
      where: {
        houseId: params.houseId,
        OR: [{ fromUserId: user.id }, { toUserId: user.id }],
        hiddenBy: { none: { userId: user.id } },
      },
      include: includeUsers,
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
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
    const currency = String(body.currency || DEFAULT_CURRENCY).toUpperCase();
    const description = String(body.description || "").trim();
    const date = body.date ? new Date(String(body.date)) : new Date();
    if (!fromUserId || !toUserId || !body.amount || !description) throw new Error("Transaction details are required");
    const amount = parseAmount(body.amount);
    if (fromUserId === toUserId) throw new Error("You can't add an expense with yourself.");
    if (user.id !== fromUserId && user.id !== toUserId) throw new Error("You can only add expenses that you are part of.");
    if (!isValidCurrency(currency)) throw new Error("Please select a valid currency");
    if (Number.isNaN(date.getTime())) throw new Error("Please select a valid date");
    await ensureMember(fromUserId, params.houseId);
    await ensureMember(toUserId, params.houseId);
    const { start, end } = dayRange(date);
    // Identical expenses sent at the same moment are handled one at a time, so the second is caught as a duplicate.
    const lockKey = JSON.stringify(["expense", params.houseId, fromUserId, toUserId, amount, currency, description.toLowerCase(), start]);
    const txn = await withLock(lockKey, async (tx) => {
      const duplicate = await tx.transaction.findFirst({
        where: {
          houseId: params.houseId,
          fromUserId,
          toUserId,
          amount,
          currency,
          description: { equals: description, mode: "insensitive" },
          date: { gte: start, lt: end },
          paid: false,
        },
      });
      if (duplicate) throw new Error("There seems to be a duplicate expense. Please recheck.");
      return tx.transaction.create({
        data: { houseId: params.houseId, fromUserId, toUserId, amount, currency, description, date: start, paid: false, paidConfirmationRequested: false },
        include: includeUsers,
      });
    });
    return ok(transactionResponse(txn));
  });
}
