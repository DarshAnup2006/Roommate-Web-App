import bcrypt from "bcryptjs";
import { createSessionToken, setSessionCookie } from "@/lib/auth";
import { route, ok } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { userResponse } from "@/lib/serializers";

export async function POST(request: Request) {
  return route(async () => {
    const body = await request.json();
    const name = String(body.name || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const password = String(body.password || "");
    if (!name || !email || !password) throw new Error("Name, email, and password are required");
    if (await prisma.user.findUnique({ where: { email } })) throw new Error("Email is already registered");

    const user = await prisma.user.create({
      data: { name, email, passwordHash: await bcrypt.hash(password, 12) },
    });
    setSessionCookie(createSessionToken(user));
    return ok({ token: "cookie-session", user: userResponse(user) });
  });
}
