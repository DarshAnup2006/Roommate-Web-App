/**
 * UNIT TESTS: WHITE BOX: lib/auth.ts (login sessions)
 * ---------------------------------------------------
 * White-box tests are written from the source code and aim to exercise every
 * branch. lib/auth.ts has these code paths:
 *
 *  secret()            -> throws if SESSION_SECRET is missing or under 24 chars
 *  createSessionToken  -> "<base64url payload>.<HMAC signature>", expires in 7 days
 *  readSessionToken    -> null if: no token | missing part | signature length
 *                         differs | signature wrong | expired; otherwise payload
 *  setSessionCookie    -> httpOnly, sameSite=lax, 7-day maxAge, secure only in production
 *  clearSessionCookie  -> deletes the cookie
 *  endCurrentSession   -> clears the cookie and records the token as logged out
 *  getCurrentUser      -> throws "Unauthorized" if no valid session, the session was
 *                         logged out, or the user was deleted
 *
 * The cookie store and Prisma are replaced with fakes, so no database is used.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import { cookieJar, SESSION_COOKIE } from "../../helpers/cookieJar";
import { resetPrismaMock, type PrismaMock } from "../../helpers/prismaMock";
import { fakeUser } from "../../helpers/factories";

vi.mock("next/headers", async () => {
  const { cookieJar: jar } = await import("../../helpers/cookieJar");
  return { cookies: () => jar };
});
vi.mock("@/lib/prisma", async () => {
  const { createPrismaMock } = await import("../../helpers/prismaMock");
  return { prisma: createPrismaMock() };
});

import { clearSessionCookie, createSessionToken, endCurrentSession, getCurrentUser, readSessionToken, setSessionCookie } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const db = prisma as unknown as PrismaMock;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

/** Builds a correctly signed token by hand, so payload edge cases can be tested. */
function signManually(payload: object) {
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = createHmac("sha256", process.env.SESSION_SECRET!).update(encoded).digest("base64url");
  return `${encoded}.${signature}`;
}

beforeEach(() => {
  cookieJar.clear();
  resetPrismaMock(db);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("secret() validation (exercised through createSessionToken)", () => {
  // Branch: SESSION_SECRET not set -> tokens can't be created.
  it("throws when SESSION_SECRET is missing", () => {
    vi.stubEnv("SESSION_SECRET", "");
    expect(() => createSessionToken({ id: "u1", email: "a@b.c" })).toThrow("SESSION_SECRET must be at least 24 characters");
  });

  // Branch: 23 characters is one short of the minimum -> still throws.
  it("throws when SESSION_SECRET is 23 characters", () => {
    vi.stubEnv("SESSION_SECRET", "x".repeat(23));
    expect(() => createSessionToken({ id: "u1", email: "a@b.c" })).toThrow();
  });

  // Exactly 24 characters is allowed.
  it("accepts a SESSION_SECRET of exactly 24 characters", () => {
    vi.stubEnv("SESSION_SECRET", "x".repeat(24));
    expect(() => createSessionToken({ id: "u1", email: "a@b.c" })).not.toThrow();
  });
});

describe("createSessionToken", () => {
  // The token has two dot-separated parts; the first decodes to the
  // user id, email and an expiry exactly 7 days from now.
  it("encodes userId, email and a 7-day expiry", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));

    const token = createSessionToken({ id: "u1", email: "a@b.c" });
    const [encoded, signature] = token.split(".");
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));

    expect(signature).toBeTruthy();
    expect(payload).toEqual({ userId: "u1", email: "a@b.c", exp: Date.now() + SEVEN_DAYS_MS });
  });
});

describe("readSessionToken", () => {
  // Branch: no token at all.
  it("returns null for undefined or empty input", () => {
    expect(readSessionToken(undefined)).toBeNull();
    expect(readSessionToken("")).toBeNull();
  });

  // Branch: token without a "." separator (signature part missing).
  it("returns null when the signature part is missing", () => {
    expect(readSessionToken("justonepart")).toBeNull();
    expect(readSessionToken("payload.")).toBeNull();
  });

  // Branch: wrong signature length is caught before the constant-time compare,
  // which would otherwise throw on buffers of different lengths.
  it("returns null (without throwing) when the signature length is wrong", () => {
    const [encoded] = createSessionToken({ id: "u1", email: "a@b.c" }).split(".");
    expect(readSessionToken(`${encoded}.short`)).toBeNull();
  });

  // Branch: someone edits the payload (e.g. to impersonate another user)
  // but keeps the old signature -> rejected.
  it("returns null when the payload has been tampered with", () => {
    const token = createSessionToken({ id: "u1", email: "a@b.c" });
    const [, signature] = token.split(".");
    const forgedPayload = Buffer.from(JSON.stringify({ userId: "admin", email: "x@y.z", exp: Date.now() + SEVEN_DAYS_MS })).toString("base64url");
    expect(readSessionToken(`${forgedPayload}.${signature}`)).toBeNull();
  });

  // Branch: a token signed with a different secret is rejected.
  it("returns null for a token signed with a different secret", () => {
    const token = createSessionToken({ id: "u1", email: "a@b.c" });
    vi.stubEnv("SESSION_SECRET", "a-completely-different-secret-value-123");
    expect(readSessionToken(token)).toBeNull();
  });

  // Branch: expired token. Still valid one millisecond before expiry, rejected one millisecond after.
  it("accepts a token right before expiry and rejects it right after", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
    const token = createSessionToken({ id: "u1", email: "a@b.c" });

    vi.setSystemTime(Date.now() + SEVEN_DAYS_MS - 1);
    expect(readSessionToken(token)).not.toBeNull();

    vi.setSystemTime(Date.now() + 2);
    expect(readSessionToken(token)).toBeNull();
  });

  // Happy path: a valid token returns its payload.
  it("returns the payload for a valid token", () => {
    const payload = { userId: "u9", email: "z@z.z", exp: Date.now() + 1000 };
    expect(readSessionToken(signManually(payload))).toEqual(payload);
  });
});

describe("setSessionCookie / clearSessionCookie", () => {
  // Outside production the cookie is httpOnly, lax, lasts 7 days and is NOT
  // secure-only, so http://localhost works.
  it("sets an httpOnly, lax, 7-day cookie that is not secure outside production", () => {
    setSessionCookie("token-value");
    const stored = cookieJar.get(SESSION_COOKIE);
    expect(stored?.value).toBe("token-value");
    expect(stored?.options).toEqual({ httpOnly: true, sameSite: "lax", secure: false, path: "/", maxAge: 60 * 60 * 24 * 7 });
  });

  // Branch: in production the cookie is secure (sent over HTTPS only).
  it("marks the cookie secure in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    setSessionCookie("token-value");
    expect(cookieJar.get(SESSION_COOKIE)?.options?.secure).toBe(true);
  });

  // clearSessionCookie removes the session cookie.
  it("clearSessionCookie removes the cookie", () => {
    setSessionCookie("token-value");
    clearSessionCookie();
    expect(cookieJar.has(SESSION_COOKIE)).toBe(false);
  });
});

describe("endCurrentSession", () => {
  // Logging out clears the cookie and records a hash of the token (never the token itself) until it expires.
  it("clears the cookie and records the session as logged out", async () => {
    const token = createSessionToken({ id: "u1", email: "a@b.c" });
    cookieJar.set(SESSION_COOKIE, token);
    await endCurrentSession();

    expect(cookieJar.has(SESSION_COOKIE)).toBe(false);
    const { data, skipDuplicates } = db.revokedSession.createMany.mock.calls[0][0];
    expect(data).toHaveLength(1);
    expect(data[0].tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(data[0].expiresAt).toEqual(new Date(readSessionToken(token)!.exp));
    // Already-recorded logins are skipped, so a double-click on Log out never errors.
    expect(skipDuplicates).toBe(true);
  });

  // Two Log out requests for the same login (double-click) both succeed and record the same hash.
  it("handles logging out the same session twice without an error", async () => {
    const token = createSessionToken({ id: "u1", email: "a@b.c" });
    cookieJar.set(SESSION_COOKIE, token);
    await endCurrentSession();
    cookieJar.set(SESSION_COOKIE, token);
    await expect(endCurrentSession()).resolves.toBeUndefined();
    const [first, second] = db.revokedSession.createMany.mock.calls.map(([args]) => args.data[0].tokenHash);
    expect(second).toBe(first);
  });

  // Branch: no cookie, or an invalid one -> nothing is written to the database.
  it("writes nothing when there is no valid session", async () => {
    await endCurrentSession();
    cookieJar.set(SESSION_COOKIE, "garbage.token");
    await endCurrentSession();
    expect(db.revokedSession.createMany).not.toHaveBeenCalled();
    expect(cookieJar.has(SESSION_COOKIE)).toBe(false);
  });
});

describe("getCurrentUser", () => {
  // Branch: the session was logged out -> "Unauthorized", even though the token itself is still valid.
  it("throws Unauthorized for a logged-out session", async () => {
    cookieJar.set(SESSION_COOKIE, createSessionToken({ id: "u1", email: "a@b.c" }));
    db.user.findUnique.mockResolvedValue(fakeUser({ id: "u1" }));
    db.revokedSession.findUnique.mockResolvedValue({ tokenHash: "x" });
    await expect(getCurrentUser()).rejects.toThrow("Unauthorized");
  });

  // Adding text to the end of a token must not change the hash that is
  // looked up, or a logged-out token could be used again.
  it("looks up the same hash when text is added to the token", async () => {
    const token = createSessionToken({ id: "u1", email: "a@b.c" });
    db.user.findUnique.mockResolvedValue(fakeUser({ id: "u1" }));
    for (const value of [token, `${token}.extra`]) {
      cookieJar.set(SESSION_COOKIE, value);
      await getCurrentUser();
    }
    const [first, second] = db.revokedSession.findUnique.mock.calls.map(([args]) => args.where.tokenHash);
    expect(second).toBe(first);
  });

  // Branch: no cookie -> "Unauthorized", and the database is not queried.
  it("throws Unauthorized when there is no session cookie", async () => {
    await expect(getCurrentUser()).rejects.toThrow("Unauthorized");
    expect(db.user.findUnique).not.toHaveBeenCalled();
  });

  // Branch: cookie holds an invalid token -> "Unauthorized".
  it("throws Unauthorized for an invalid token", async () => {
    cookieJar.set(SESSION_COOKIE, "garbage.token");
    await expect(getCurrentUser()).rejects.toThrow("Unauthorized");
  });

  // Branch: token is valid but the user was deleted -> "Unauthorized".
  it("throws Unauthorized when the user no longer exists", async () => {
    cookieJar.set(SESSION_COOKIE, createSessionToken({ id: "gone", email: "g@g.g" }));
    db.user.findUnique.mockResolvedValue(null);
    await expect(getCurrentUser()).rejects.toThrow("Unauthorized");
  });

  // Happy path: the user is looked up by the id in the token and returned.
  it("returns the user identified by the token", async () => {
    const user = fakeUser({ id: "u1" });
    cookieJar.set(SESSION_COOKIE, createSessionToken(user));
    db.user.findUnique.mockResolvedValue(user);

    await expect(getCurrentUser()).resolves.toBe(user);
    expect(db.user.findUnique).toHaveBeenCalledWith({ where: { id: "u1" } });
  });
});
