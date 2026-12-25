import { randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  getGoogleEnv,
  GOOGLE_AUTH_URL,
  GOOGLE_CALENDAR_SCOPE,
  googleCredentialsErrorMessage,
} from "@/lib/google-env";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const env = getGoogleEnv();
  if (!env) {
    const url = new URL("/", request.nextUrl.origin);
    url.searchParams.set("authError", googleCredentialsErrorMessage());
    url.searchParams.set("view", "stress");
    return NextResponse.redirect(url);
  }

  const state = randomBytes(16).toString("hex");
  const authorize = new URL(GOOGLE_AUTH_URL);
  authorize.searchParams.set("response_type", "code");
  authorize.searchParams.set("client_id", env.clientId);
  authorize.searchParams.set("redirect_uri", env.redirectUri);
  authorize.searchParams.set("scope", GOOGLE_CALENDAR_SCOPE);
  authorize.searchParams.set("access_type", "offline");
  authorize.searchParams.set("prompt", "consent");
  authorize.searchParams.set("include_granted_scopes", "true");
  authorize.searchParams.set("state", state);

  const response = NextResponse.redirect(authorize);
  response.cookies.set("google_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.appUrl.startsWith("https://"),
    path: "/",
    maxAge: 600,
  });
  return response;
}
