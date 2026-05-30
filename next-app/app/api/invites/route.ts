import { getCurrentUser } from "@/lib/auth";
import { ok, route } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { inviteResponse } from "@/lib/serializers";

export async function GET() {
  return route(async () => {
    const user = await getCurrentUser();
    const invites = await prisma.houseInvite.findMany({
      where: {
        email: user.email.toLowerCase(),
        accepted: false,
        expiresAt: { gt: new Date() },
      },
      include: { house: true },
      orderBy: { createdAt: "asc" },
    });
    return ok(invites.map(inviteResponse));
  });
}
