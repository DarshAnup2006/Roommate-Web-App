import { getCurrentUser } from "@/lib/auth";
import { ok, route } from "@/lib/api";
import { prisma } from "@/lib/prisma";

export async function DELETE(_request: Request, { params }: { params: { choreId: string } }) {
  return route(async () => {
    const user = await getCurrentUser();
    const chore = await prisma.chore.findUnique({ where: { id: params.choreId } });
    if (!chore) throw new Error("Chore not found");

    const member = await prisma.houseMember.findUnique({
      where: { userId_houseId: { userId: user.id, houseId: chore.houseId } },
    });
    if (!member || member.status !== "ACTIVE") throw new Error("Chore not found");

    await prisma.chore.delete({ where: { id: chore.id } });
    return ok({ deleted: true });
  });
}
