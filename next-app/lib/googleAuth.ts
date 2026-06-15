import { OAuth2Client } from "google-auth-library";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";

export const GOOGLE_STATE_COOKIE = "nest.google_oauth_state";

export function googleClientId() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId) throw new Error("GOOGLE_CLIENT_ID is not configured");
  return clientId;
}

export function googleClientSecret() {
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientSecret) throw new Error("GOOGLE_CLIENT_SECRET is not configured");
  return clientSecret;
}

export function googleRedirectUri(request: Request) {
  return new URL("/api/auth/google/callback", request.url).toString();
}

export async function findOrCreateGoogleUser(idToken: string) {
  const clientId = googleClientId();
  const ticket = await new OAuth2Client(clientId).verifyIdToken({
    idToken,
    audience: clientId,
  });
  const payload = ticket.getPayload();
  const email = payload?.email?.toLowerCase();
  if (!email || !payload?.email_verified) throw new Error("Google email could not be verified");

  const name = payload.name || email.split("@")[0];
  return (
    (await prisma.user.findUnique({ where: { email } })) ??
    (await prisma.user.create({
      data: {
        name,
        email,
        passwordHash: await bcrypt.hash(`google:${payload.sub}:${email}`, 12),
      },
    }))
  );
}
