import { getCurrentUser } from "@/lib/auth";
import { message, route } from "@/lib/api";
import { prisma } from "@/lib/prisma";

export async function POST(_request: Request, { params }: { params: { inviteId: string } }) {
  return route(async () => {
    const user = await getCurrentUser();
    const invite = await prisma.houseInvite.findFirst({
      where: { id: params.inviteId, email: user.email.toLowerCase(), accepted: false },
    });
    if (!invite) throw new Error("Invite not found");
    if (invite.expiresAt < new Date()) throw new Error("Invite has expired");
    await prisma.$transaction([
      prisma.houseMember.upsert({
        where: { userId_houseId: { userId: user.id, houseId: invite.houseId } },
        update: { status: "ACTIVE", role: "MEMBER" },
        create: { userId: user.id, houseId: invite.houseId, status: "ACTIVE", role: "MEMBER" },
      }),
      prisma.houseInvite.update({ where: { id: invite.id }, data: { accepted: true } }),
    ]);
    return message("Invite accepted");
  });
}
