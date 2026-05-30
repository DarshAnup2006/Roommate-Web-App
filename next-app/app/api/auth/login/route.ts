import bcrypt from "bcryptjs";
import { createSessionToken, setSessionCookie } from "@/lib/auth";
import { route, ok } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { userResponse } from "@/lib/serializers";

export async function POST(request: Request) {
  return route(async () => {
    const body = await request.json();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      throw new Error("Invalid email or password");
    }
    setSessionCookie(createSessionToken(user));
    return ok({ token: "cookie-session", user: userResponse(user) });
  });
}
