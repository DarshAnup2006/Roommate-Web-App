import { clearSessionCookie, getCurrentUser } from "@/lib/auth";
import { ok, route } from "@/lib/api";
import { cleanupMemberHouseData } from "@/lib/houseAuth";
import { prisma } from "@/lib/prisma";

export async function DELETE() {
  return route(async () => {
    const user = await getCurrentUser();
    const memberships = await prisma.houseMember.findMany({
      where: { userId: user.id },
      include: { house: { include: { members: { orderBy: { createdAt: "asc" } } } } },
    });

    for (const membership of memberships) {
      const remaining = membership.house.members.filter((member) => member.id !== membership.id);
      if (remaining.length === 0) {
        await prisma.house.delete({ where: { id: membership.houseId } });
        continue;
      }

      if (membership.house.creatorId === user.id) {
        const nextCreator = remaining.find((member) => member.role === "ADMIN") || remaining[0];
        await prisma.house.update({
          where: { id: membership.houseId },
          data: { creatorId: nextCreator.userId },
        });
        await prisma.houseMember.update({ where: { id: nextCreator.id }, data: { role: "ADMIN" } });
      } else if (membership.role === "ADMIN" && !remaining.some((member) => member.role === "ADMIN")) {
        await prisma.houseMember.update({ where: { id: remaining[0].id }, data: { role: "ADMIN" } });
      }

      await cleanupMemberHouseData(membership.houseId, user.id);
      await prisma.houseMember.delete({ where: { id: membership.id } });
    }

    await prisma.user.delete({ where: { id: user.id } });
    clearSessionCookie();
    return ok({ deleted: true });
  });
}
