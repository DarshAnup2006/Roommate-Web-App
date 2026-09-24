import { getCurrentUser } from "@/lib/auth";
import { ok, route } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { getMembership } from "@/lib/houseAuth";

export async function GET(_request: Request, { params }: { params: { houseId: string } }) {
  return route(async () => {
    const user = await getCurrentUser();
    await getMembership(user.id, params.houseId);
    const invites = await prisma.houseInvite.findMany({
      where: { houseId: params.houseId, accepted: false, expiresAt: { gt: new Date() } },
      orderBy: { createdAt: "asc" },
    });
    const invitedUsers = await prisma.user.findMany({
      where: { email: { in: invites.map((invite) => invite.email) } },
      select: { email: true, name: true },
    });
    const nameByEmail = new Map(invitedUsers.map((invitedUser) => [invitedUser.email, invitedUser.name]));
    return ok(
      invites.map((invite) => ({
        id: invite.id,
        email: invite.email,
        name: nameByEmail.get(invite.email) || null,
      })),
    );
  });
}
