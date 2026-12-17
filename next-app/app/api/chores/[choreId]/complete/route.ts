import { getCurrentUser } from "@/lib/auth";
import { ok, route } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { parseWeeks } from "@/lib/validation";

export async function POST(request: Request, { params }: { params: { choreId: string } }) {
  return route(async () => {
    const user = await getCurrentUser();
    const chore = await prisma.chore.findUnique({ where: { id: params.choreId } });
    if (!chore) throw new Error("Chore not found");
    const member = await prisma.houseMember.findUnique({
      where: { userId_houseId: { userId: user.id, houseId: chore.houseId } },
    });
    if (!member) throw new Error("Chore not found");
    const body = await request.json();
    const weekNumber = parseWeeks(body.weekNumber ?? 1);
    const completed = body.completed === undefined ? true : Boolean(body.completed);
    const completion = await prisma.choreCompletion.upsert({
      where: { choreId_userId_weekNumber: { choreId: chore.id, userId: user.id, weekNumber } },
      update: { completed },
      create: { choreId: chore.id, userId: user.id, weekNumber, completed },
    });
    return ok(completion);
  });
}
