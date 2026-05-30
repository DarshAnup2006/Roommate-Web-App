import { getCurrentUser } from "@/lib/auth";
import { ok, route } from "@/lib/api";
import { cleanupMemberHouseData, getMembership, requireAdmin } from "@/lib/houseAuth";
import { prisma } from "@/lib/prisma";

async function ensureAdminWillRemain(houseId: string, targetMemberId: string) {
  const remainingMembers = await prisma.houseMember.findMany({
    where: { houseId, status: "ACTIVE", id: { not: targetMemberId } },
  });
  if (remainingMembers.length === 0) return;
  if (!remainingMembers.some((member) => member.role === "ADMIN")) {
    throw new Error("Make another member an admin before removing the last admin.");
  }
}

export async function PATCH(request: Request, { params }: { params: { houseId: string; memberId: string } }) {
  return route(async () => {
    const user = await getCurrentUser();
    const actor = await requireAdmin(user.id, params.houseId);
    const body = await request.json();
    const role = String(body.role || "").toUpperCase();
    if (!["ADMIN", "MEMBER"].includes(role)) throw new Error("Invalid member role");

    const target = await prisma.houseMember.findUnique({
      where: { id: params.memberId },
      include: { house: true },
    });
    if (!target || target.houseId !== params.houseId) throw new Error("Member not found");
    if (target.userId === target.house.creatorId && role !== "ADMIN") {
      throw new Error("The creator must stay an admin.");
    }
    if (target.role === "ADMIN" && role === "MEMBER" && actor.userId !== target.house.creatorId) {
      throw new Error("Only the house creator can remove admin privileges.");
    }
    if (target.role === "ADMIN" && role === "MEMBER") {
      await ensureAdminWillRemain(params.houseId, target.id);
    }

    const member = await prisma.houseMember.update({
      where: { id: target.id },
      data: { role },
      include: { user: true },
    });
    return ok({
      id: member.id,
      userId: member.userId,
      name: member.user.name,
      email: member.user.email,
      status: member.status,
      role: member.role,
      isCreator: member.userId === target.house.creatorId,
    });
  });
}

export async function DELETE(_request: Request, { params }: { params: { houseId: string; memberId: string } }) {
  return route(async () => {
    const user = await getCurrentUser();
    const actor = await getMembership(user.id, params.houseId);
    const target = await prisma.houseMember.findUnique({
      where: { id: params.memberId },
      include: { house: true },
    });
    if (!target || target.houseId !== params.houseId || target.status !== "ACTIVE") throw new Error("Member not found");

    const isSelf = target.userId === user.id;
    if (!isSelf && actor.role !== "ADMIN") throw new Error("Admin access is required");
    if (!isSelf && target.userId === target.house.creatorId) throw new Error("The creator cannot be removed by another member.");
    await ensureAdminWillRemain(params.houseId, target.id);

    const remainingCount = await prisma.houseMember.count({
      where: { houseId: params.houseId, status: "ACTIVE", id: { not: target.id } },
    });
    if (target.userId === target.house.creatorId && remainingCount > 0) {
      const nextCreator = await prisma.houseMember.findFirst({
        where: { houseId: params.houseId, status: "ACTIVE", id: { not: target.id }, role: "ADMIN" },
        orderBy: { createdAt: "asc" },
      });
      if (!nextCreator) throw new Error("Make another member an admin before leaving this house.");
      await prisma.house.update({
        where: { id: params.houseId },
        data: { creatorId: nextCreator.userId },
      });
    }

    await cleanupMemberHouseData(params.houseId, target.userId);
    await prisma.houseMember.delete({ where: { id: target.id } });
    if (remainingCount === 0) {
      await prisma.house.delete({ where: { id: params.houseId } });
      return ok({ removed: true, houseDeleted: true });
    }
    return ok({ removed: true, houseDeleted: false });
  });
}
