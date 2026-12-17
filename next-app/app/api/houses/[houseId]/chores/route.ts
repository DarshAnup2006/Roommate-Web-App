import { getCurrentUser } from "@/lib/auth";
import { ok, route } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { choreResponse } from "@/lib/serializers";
import { parseDifficulty } from "@/lib/validation";

async function ensureMember(userId: string, houseId: string) {
  const member = await prisma.houseMember.findUnique({ where: { userId_houseId: { userId, houseId } } });
  if (!member) throw new Error("House not found");
}

export async function GET(_request: Request, { params }: { params: { houseId: string } }) {
  return route(async () => {
    const user = await getCurrentUser();
    await ensureMember(user.id, params.houseId);
    const chores = await prisma.chore.findMany({
      where: { houseId: params.houseId },
      include: { completions: true },
      orderBy: { createdAt: "asc" },
    });
    return ok(chores.map(choreResponse));
  });
}

export async function POST(request: Request, { params }: { params: { houseId: string } }) {
  return route(async () => {
    const user = await getCurrentUser();
    await ensureMember(user.id, params.houseId);
    const body = await request.json();
    const name = String(body.name || "").trim();
    if (!name) throw new Error("Chore name is required");
    const difficulty = parseDifficulty(body.difficulty ?? 1);
    const chore = await prisma.chore.create({
      data: { name, difficulty, houseId: params.houseId },
      include: { completions: true },
    });
    return ok(choreResponse(chore));
  });
}
