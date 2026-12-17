import { endCurrentSession } from "@/lib/auth";
import { message, route } from "@/lib/api";

export async function POST() {
  return route(async () => {
    await endCurrentSession();
    return message("Logged out");
  });
}
