import { cookies } from "next/headers";
import { createSessionToken, setSessionCookie } from "@/lib/auth";
import { findOrCreateGoogleUser, googleClientId, googleClientSecret, GOOGLE_STATE_COOKIE, googleRedirectUri } from "@/lib/googleAuth";

function redirectToLogin(request: Request, error?: string) {
  const url = new URL("/", request.url);
  if (error) url.searchParams.set("error", error);
  return Response.redirect(url);
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    const expectedState = cookies().get(GOOGLE_STATE_COOKIE)?.value;
    cookies().delete(GOOGLE_STATE_COOKIE);

    if (!code) return redirectToLogin(request, "Google did not return an authorization code.");
    if (!state || !expectedState || state !== expectedState) return redirectToLogin(request, "Google Sign-In state could not be verified.");

    const response = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: googleClientId(),
        client_secret: googleClientSecret(),
        redirect_uri: googleRedirectUri(request),
        grant_type: "authorization_code",
      }),
    });
    const tokenData = await response.json();
    if (!response.ok || !tokenData.id_token) {
      const message = typeof tokenData.error_description === "string" ? tokenData.error_description : "Google token exchange failed.";
      return redirectToLogin(request, message);
    }

    const user = await findOrCreateGoogleUser(String(tokenData.id_token));
    setSessionCookie(createSessionToken(user));
    return Response.redirect(new URL("/", request.url));
  } catch (error) {
    return redirectToLogin(request, error instanceof Error ? error.message : "Google Sign-In failed.");
  }
}
