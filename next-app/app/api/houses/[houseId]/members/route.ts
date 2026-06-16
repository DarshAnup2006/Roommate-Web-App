import { getCurrentUser } from "@/lib/auth";
import { message, route } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/houseAuth";

function isValidEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export async function POST(request: Request, { params }: { params: { houseId: string } }) {
  return route(async () => {
    const user = await getCurrentUser();
    await requireAdmin(user.id, params.houseId);
    const body = await request.json();
    const email = String(body.email || "").trim().toLowerCase();
    if (!email) throw new Error("Email is required");
    if (!isValidEmail(email)) throw new Error("Please enter a valid email address.");

    const invitedUser = await prisma.user.findUnique({ where: { email } });
    if (invitedUser) {
      const existingMember = await prisma.houseMember.findUnique({
        where: { userId_houseId: { userId: invitedUser.id, houseId: params.houseId } },
      });
      if (existingMember?.status === "ACTIVE") {
        throw new Error("This person is already part of the house and cannot be added again.");
      }
    }

    const existingInvite = await prisma.houseInvite.findFirst({
      where: {
        email,
        houseId: params.houseId,
        accepted: false,
        expiresAt: { gt: new Date() },
      },
    });
    if (existingInvite) throw new Error("This person already has a pending invite for this house.");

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
