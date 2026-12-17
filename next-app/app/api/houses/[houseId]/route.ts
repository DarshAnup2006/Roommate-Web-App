import { getCurrentUser } from "@/lib/auth";
import { ok, route } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { getMembership, requireAdmin } from "@/lib/houseAuth";
import { houseResponse } from "@/lib/serializers";
import { parseWeeks } from "@/lib/validation";

const includeMembers = { members: { include: { user: true }, orderBy: { createdAt: "asc" as const } } };

export async function PATCH(request: Request, { params }: { params: { houseId: string } }) {
  return route(async () => {
    const user = await getCurrentUser();
    const body = await request.json();
    if (body.choreWeeks !== undefined) {
      await getMembership(user.id, params.houseId);
      const choreWeeks = parseWeeks(body.choreWeeks);
      const house = await prisma.house.update({
        where: { id: params.houseId },
        data: { choreWeeks },
        include: includeMembers,
      });
      return ok(houseResponse(house));
    }

    await requireAdmin(user.id, params.houseId);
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

export async function DELETE(_request: Request, { params }: { params: { houseId: string } }) {
  return route(async () => {
    const user = await getCurrentUser();
    await requireAdmin(user.id, params.houseId);
    await prisma.house.delete({ where: { id: params.houseId } });
    return ok({ deleted: true });
  });
}
