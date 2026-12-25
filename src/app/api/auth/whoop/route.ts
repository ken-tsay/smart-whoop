import { randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  credentialsErrorMessage,
  getWhoopEnv,
  WHOOP_AUTH_URL,
  WHOOP_SCOPES,
} from "@/lib/env";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const env = getWhoopEnv();
  if (!env) {
    const url = new URL("/", request.nextUrl.origin);
    url.searchParams.set("authError", credentialsErrorMessage());
    return NextResponse.redirect(url);
  }

  const state = randomBytes(16).toString("hex");
  const authorize = new URL(WHOOP_AUTH_URL);
  authorize.searchParams.set("response_type", "code");
  authorize.searchParams.set("client_id", env.clientId);
  authorize.searchParams.set("redirect_uri", env.redirectUri);
  authorize.searchParams.set("scope", WHOOP_SCOPES.join(" "));
  authorize.searchParams.set("state", state);

  const response = NextResponse.redirect(authorize);
  response.cookies.set("whoop_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.appUrl.startsWith("https://"),
    path: "/",
    maxAge: 600,
  });
  return response;
}
