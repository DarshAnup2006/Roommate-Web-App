import { getCurrentUser } from "@/lib/auth";
import { ok, route } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { parseWeeks } from "@/lib/validation";

const DELETE_CONDITION_MESSAGE = "Chores can only be deleted once they have been marked complete for the week you're viewing.";

export async function DELETE(request: Request, { params }: { params: { choreId: string } }) {
  return route(async () => {
    const user = await getCurrentUser();
    const chore = await prisma.chore.findUnique({ where: { id: params.choreId } });
    if (!chore) throw new Error("Chore not found");

    const member = await prisma.houseMember.findUnique({
      where: { userId_houseId: { userId: user.id, houseId: chore.houseId } },
    });
    if (!member || member.status !== "ACTIVE") throw new Error("Chore not found");

    const weekParam = new URL(request.url).searchParams.get("weekNumber");
    if (!weekParam) throw new Error(DELETE_CONDITION_MESSAGE);
    const weekNumber = parseWeeks(weekParam);
    const completion = await prisma.choreCompletion.findFirst({
      where: { choreId: chore.id, weekNumber, completed: true },
    });
    if (!completion) throw new Error(DELETE_CONDITION_MESSAGE);

    await prisma.chore.delete({ where: { id: chore.id } });
    return ok({ deleted: true });
  });
}
