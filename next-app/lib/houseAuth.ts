import { prisma } from "@/lib/prisma";

export async function getMembership(userId: string, houseId: string) {
  const member = await prisma.houseMember.findUnique({
    where: { userId_houseId: { userId, houseId } },
    include: { house: true },
  });
  if (!member || member.status !== "ACTIVE") throw new Error("House not found");
  return member;
}

export async function requireAdmin(userId: string, houseId: string) {
  const member = await getMembership(userId, houseId);
  if (member.role !== "ADMIN") throw new Error("Admin access is required");
  return member;
}

export async function cleanupMemberHouseData(houseId: string, userId: string) {
  const chores = await prisma.chore.findMany({ where: { houseId }, select: { id: true } });
  await prisma.$transaction([
    prisma.transaction.deleteMany({
      where: { houseId, OR: [{ fromUserId: userId }, { toUserId: userId }] },
    }),
    prisma.choreCompletion.deleteMany({
      where: { userId, choreId: { in: chores.map((chore) => chore.id) } },
    }),
  ]);
}
