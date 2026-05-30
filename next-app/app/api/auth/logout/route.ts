import { clearSessionCookie } from "@/lib/auth";
import { message, route } from "@/lib/api";

export async function POST() {
  return route(async () => {
    clearSessionCookie();
    return message("Logged out");
  });
}
