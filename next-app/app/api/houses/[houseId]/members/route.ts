import { getCurrentUser } from "@/lib/auth";
import { message, route } from "@/lib/api";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request, { params }: { params: { houseId: string } }) {
  return route(async () => {
    const user = await getCurrentUser();
    const member = await prisma.houseMember.findUnique({
      where: { userId_houseId: { userId: user.id, houseId: params.houseId } },
    });
    if (!member) throw new Error("House not found");
    const body = await request.json();
    const email = String(body.email || "").trim().toLowerCase();
    if (!email) throw new Error("Email is required");
    await prisma.houseInvite.create({
      data: {
        email,
        houseId: params.houseId,
        expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 7),
      },
    });
    return message("Invite created");
  });
}
