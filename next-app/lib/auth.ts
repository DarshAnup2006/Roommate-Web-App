import { createHash, createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";

const COOKIE_NAME = "nest.session";

type SessionPayload = {
  userId: string;
  email: string;
  exp: number;
};

function secret() {
  const value = process.env.SESSION_SECRET;
  if (!value || value.length < 24) {
    throw new Error("SESSION_SECRET must be at least 24 characters");
  }
  return value;
}

function base64url(input: string | Buffer) {
  return Buffer.from(input).toString("base64url");
}

function sign(payload: string) {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

export function createSessionToken(user: { id: string; email: string }) {
  const payload: SessionPayload = {
    userId: user.id,
    email: user.email,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7,
  };
  const encoded = base64url(JSON.stringify(payload));
  return `${encoded}.${sign(encoded)}`;
}

export function readSessionToken(token?: string): SessionPayload | null {
  if (!token) return null;
  const [encoded, signature] = token.split(".");
  if (!encoded || !signature) return null;
  const expected = sign(encoded);
  if (signature.length !== expected.length) return null;
  const valid = timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
  if (!valid) return null;
  const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as SessionPayload;
  if (payload.exp < Date.now()) return null;
  return payload;
}

export function setSessionCookie(token: string) {
  cookies().set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
}

export function clearSessionCookie() {
  cookies().delete(COOKIE_NAME);
}

// Only the signed payload is hashed, so extra text added to a token can't avoid the check.
function sessionTokenHash(token: string) {
  return createHash("sha256").update(token.split(".")[0]).digest("hex");
}

/** Logs out this device: clears the cookie and makes sure copies of it stop working. */
export async function endCurrentSession() {
  const token = cookies().get(COOKIE_NAME)?.value;
  clearSessionCookie();
  const session = readSessionToken(token);
  if (!token || !session) return;
  const tokenHash = sessionTokenHash(token);
  // skipDuplicates: if this login was already recorded (e.g. a double-click on Log out), do nothing instead of erroring.
  await prisma.revokedSession.createMany({
    data: [{ tokenHash, expiresAt: new Date(session.exp) }],
    skipDuplicates: true,
  });
  // Expired tokens are rejected anyway, so their records are no longer needed.
  await prisma.revokedSession.deleteMany({ where: { expiresAt: { lt: new Date() } } });
}

export async function getCurrentUser() {
  const token = cookies().get(COOKIE_NAME)?.value;
  const session = readSessionToken(token);
  if (!token || !session) throw new Error("Unauthorized");
  const [user, revoked] = await Promise.all([
    prisma.user.findUnique({ where: { id: session.userId } }),
    prisma.revokedSession.findUnique({ where: { tokenHash: sessionTokenHash(token) } }),
  ]);
  if (!user || revoked) throw new Error("Unauthorized");
  return user;
}
