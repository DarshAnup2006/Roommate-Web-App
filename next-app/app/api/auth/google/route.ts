import { OAuth2Client } from "google-auth-library";
import bcrypt from "bcryptjs";
import { createSessionToken, setSessionCookie } from "@/lib/auth";
import { route, ok } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import { userResponse } from "@/lib/serializers";

const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

export async function POST(request: Request) {
  return route(async () => {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!clientId) throw new Error("Google Sign-In is not configured");

    const body = await request.json();
    const credential = String(body.credential || "");
    if (!credential) throw new Error("Google credential is required");

    const ticket = await client.verifyIdToken({
      idToken: credential,
      audience: clientId,
    });
    const payload = ticket.getPayload();
    const email = payload?.email?.toLowerCase();
    if (!email || !payload?.email_verified) throw new Error("Google email could not be verified");

    const name = payload.name || email.split("@")[0];
    const user =
      (await prisma.user.findUnique({ where: { email } })) ??
      (await prisma.user.create({
        data: {
          name,
          email,
          passwordHash: await bcrypt.hash(`google:${payload.sub}:${email}`, 12),
        },
      }));

    setSessionCookie(createSessionToken(user));
    return ok({ token: "cookie-session", user: userResponse(user) });
  });
}
