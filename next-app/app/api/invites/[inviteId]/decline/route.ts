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
    await prisma.houseInvite.delete({ where: { id: invite.id } });
    return message("Invite declined");
  });
}
