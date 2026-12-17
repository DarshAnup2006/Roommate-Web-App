/**
 * UNIT TESTS: WHITE BOX: lib/googleAuth.ts
 * ----------------------------------------
 * Branches covered:
 *  googleClientId / googleClientSecret -> throw when the env var is missing
 *  googleRedirectUri -> built from the request's own origin
 *  findOrCreateGoogleUser:
 *    - no email in the Google token           -> throw
 *    - email not verified by Google           -> throw
 *    - a user with that email already exists  -> return them (no new account)
 *    - no user yet                            -> create one (name falls back
 *                                                to the email prefix)
 *
 * Google's library, bcrypt and Prisma are all fakes, so nothing touches the network or a database.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetPrismaMock, type PrismaMock } from "../../helpers/prismaMock";
import { fakeUser } from "../../helpers/factories";

const { verifyIdToken } = vi.hoisted(() => ({ verifyIdToken: vi.fn() }));

vi.mock("google-auth-library", () => ({
  OAuth2Client: vi.fn().mockImplementation(() => ({ verifyIdToken })),
}));
vi.mock("bcryptjs", () => ({
  default: { hash: vi.fn(async (value: string) => `hashed(${value})`) },
}));
vi.mock("@/lib/prisma", async () => {
  const { createPrismaMock } = await import("../../helpers/prismaMock");
  return { prisma: createPrismaMock() };
});

import { findOrCreateGoogleUser, googleClientId, googleClientSecret, googleRedirectUri } from "@/lib/googleAuth";
import { prisma } from "@/lib/prisma";

const db = prisma as unknown as PrismaMock;

/** Makes the fake Google library return the given token payload. */
function googleReturns(payload: Record<string, unknown> | undefined) {
  verifyIdToken.mockResolvedValue({ getPayload: () => payload });
}

beforeEach(() => {
  resetPrismaMock(db);
  verifyIdToken.mockReset();
  vi.stubEnv("GOOGLE_CLIENT_ID", "test-client-id");
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "test-client-secret");
});

afterEach(() => vi.unstubAllEnvs());

describe("configuration helpers", () => {
  // Branch: env vars present -> their values are returned.
  it("returns the configured client id and secret", () => {
    expect(googleClientId()).toBe("test-client-id");
    expect(googleClientSecret()).toBe("test-client-secret");
  });

  // Branch: GOOGLE_CLIENT_ID missing -> clear error.
  it("throws when GOOGLE_CLIENT_ID is not set", () => {
    vi.stubEnv("GOOGLE_CLIENT_ID", "");
    expect(() => googleClientId()).toThrow("GOOGLE_CLIENT_ID is not configured");
  });

  // Branch: GOOGLE_CLIENT_SECRET missing -> clear error.
  it("throws when GOOGLE_CLIENT_SECRET is not set", () => {
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "");
    expect(() => googleClientSecret()).toThrow("GOOGLE_CLIENT_SECRET is not configured");
  });

  // The callback URL uses the same origin the request came in on (works on any domain).
  it("builds the redirect URI from the request origin", () => {
    expect(googleRedirectUri(new Request("https://nest.example.com/api/auth/google/start"))).toBe(
      "https://nest.example.com/api/auth/google/callback",
    );
  });
});

describe("findOrCreateGoogleUser", () => {
  // The token is verified against our client id (so tokens issued to other apps are rejected).
  it("verifies the ID token with our client id as the audience", async () => {
    googleReturns({ email: "a@b.com", email_verified: true, sub: "1" });
    db.user.findUnique.mockResolvedValue(fakeUser());
    await findOrCreateGoogleUser("id-token-123");
    expect(verifyIdToken).toHaveBeenCalledWith({ idToken: "id-token-123", audience: "test-client-id" });
  });

  // Branch: Google returned no email -> rejected.
  it("throws when the token has no email", async () => {
    googleReturns({ email_verified: true, sub: "1" });
    await expect(findOrCreateGoogleUser("t")).rejects.toThrow("Google email could not be verified");
  });

  // Branch: no payload at all -> rejected.
  it("throws when the token has no payload", async () => {
    googleReturns(undefined);
    await expect(findOrCreateGoogleUser("t")).rejects.toThrow("Google email could not be verified");
  });

  // Branch: Google says the email isn't verified -> rejected.
  it("throws when Google has not verified the email", async () => {
    googleReturns({ email: "a@b.com", email_verified: false, sub: "1" });
    await expect(findOrCreateGoogleUser("t")).rejects.toThrow("Google email could not be verified");
    expect(db.user.create).not.toHaveBeenCalled();
  });

  // Branch: an account with this email exists -> it's returned and no new
  // account is created. The email is lower-cased before the lookup.
  it("returns the existing user and does not create a new one", async () => {
    const existing = fakeUser({ email: "mixed@case.com" });
    googleReturns({ email: "Mixed@Case.com", email_verified: true, sub: "1" });
    db.user.findUnique.mockResolvedValue(existing);

    await expect(findOrCreateGoogleUser("t")).resolves.toBe(existing);
    expect(db.user.findUnique).toHaveBeenCalledWith({ where: { email: "mixed@case.com" } });
    expect(db.user.create).not.toHaveBeenCalled();
  });

  // Branch: new user, Google gives a name -> account created with that name
  // and a placeholder password hash derived from the Google id.
  it("creates a new user using the Google name", async () => {
    googleReturns({ email: "new@b.com", email_verified: true, sub: "sub-9", name: "New Person" });
    db.user.findUnique.mockResolvedValue(null);
    db.user.create.mockImplementation(async ({ data }: { data: unknown }) => data);

    await findOrCreateGoogleUser("t");

    expect(db.user.create).toHaveBeenCalledWith({
      data: { name: "New Person", email: "new@b.com", passwordHash: "hashed(google:sub-9:new@b.com)" },
    });
  });

  // Branch: new user, no name from Google -> the part of the email before "@" is used as the name.
  it("falls back to the email prefix when Google gives no name", async () => {
    googleReturns({ email: "jordan.lee@b.com", email_verified: true, sub: "s" });
    db.user.findUnique.mockResolvedValue(null);
    db.user.create.mockImplementation(async ({ data }: { data: unknown }) => data);

    await findOrCreateGoogleUser("t");

    expect(db.user.create.mock.calls[0][0].data.name).toBe("jordan.lee");
  });
});
