import { getCurrentUser } from "@/lib/auth";
import { ok, route } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { houseResponse } from "@/lib/serializers";

const includeMembers = { members: { include: { user: true }, orderBy: { createdAt: "asc" as const } } };

export async function GET() {
  return route(async () => {
    const user = await getCurrentUser();
    const memberships = await prisma.houseMember.findMany({
      where: { userId: user.id },
      include: { house: { include: includeMembers } },
      orderBy: { createdAt: "asc" },
    });
    return ok(memberships.map((membership) => houseResponse(membership.house)));
  });
}

export async function POST(request: Request) {
  return route(async () => {
    const user = await getCurrentUser();
    const body = await request.json();
    const name = String(body.name || "").trim();
    if (!name) throw new Error("House name is required");
    const house = await prisma.house.create({
      data: {
        name,
        creatorId: user.id,
        members: { create: { userId: user.id, status: "ACTIVE", role: "ADMIN" } },
      },
      include: includeMembers,
    });
    return ok(houseResponse(house));
  });
}
