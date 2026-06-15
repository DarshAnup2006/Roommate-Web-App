import { createSessionToken, setSessionCookie } from "@/lib/auth";
import { route, ok } from "@/lib/api";
import { userResponse } from "@/lib/serializers";
import { findOrCreateGoogleUser } from "@/lib/googleAuth";

export async function POST(request: Request) {
  return route(async () => {
    const body = await request.json();
    const credential = String(body.credential || "");
    if (!credential) throw new Error("Google credential is required");

    const user = await findOrCreateGoogleUser(credential);
    setSessionCookie(createSessionToken(user));
    return ok({ token: "cookie-session", user: userResponse(user) });
  });
}
