import { getCurrentUser } from "@/lib/auth";
import { ok, route } from "@/lib/api";
import { userResponse } from "@/lib/serializers";

export async function GET() {
  return route(async () => ok({ user: userResponse(await getCurrentUser()) }));
}
