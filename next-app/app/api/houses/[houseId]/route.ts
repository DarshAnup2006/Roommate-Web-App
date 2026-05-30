import { getCurrentUser } from "@/lib/auth";
import { ok, route } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/houseAuth";
import { houseResponse } from "@/lib/serializers";

const includeMembers = { members: { include: { user: true }, orderBy: { createdAt: "asc" as const } } };

export async function PATCH(request: Request, { params }: { params: { houseId: string } }) {
  return route(async () => {
    const user = await getCurrentUser();
    await requireAdmin(user.id, params.houseId);
    const body = await request.json();
    const name = String(body.name || "").trim();
    if (!name) throw new Error("House name is required");
    const house = await prisma.house.update({
      where: { id: params.houseId },
      data: { name },
      include: includeMembers,
    });
    return ok(houseResponse(house));
  });
}
