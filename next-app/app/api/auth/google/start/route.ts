import { randomBytes } from "crypto";
import { cookies } from "next/headers";
import { googleClientId, GOOGLE_STATE_COOKIE, googleRedirectUri } from "@/lib/googleAuth";

export async function GET(request: Request) {
  const state = randomBytes(24).toString("base64url");
  cookies().set(GOOGLE_STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 10,
  });

  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", googleClientId());
  url.searchParams.set("redirect_uri", googleRedirectUri(request));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", state);
  url.searchParams.set("prompt", "select_account");

  return Response.redirect(url);
}
