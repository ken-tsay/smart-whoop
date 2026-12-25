import { NextRequest, NextResponse } from "next/server";
import { credentialsErrorMessage, getWhoopEnv } from "@/lib/env";
import { exchangeAuthorizationCode } from "@/lib/tokens";
import { syncFromWhoop } from "@/lib/sync";

export const runtime = "nodejs";

function redirectHome(envAppUrl: string | undefined, params: Record<string, string>) {
  const base = envAppUrl || "http://localhost:3000";
  const url = new URL("/", base);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  return NextResponse.redirect(url);
}

export async function GET(request: NextRequest) {
  const env = getWhoopEnv();
  if (!env) {
    return redirectHome(undefined, { authError: credentialsErrorMessage() });
  }

  const error = request.nextUrl.searchParams.get("error");
  if (error) {
    const description = request.nextUrl.searchParams.get("error_description") || error;
    return redirectHome(env.appUrl, { authError: `WHOOP authorization failed: ${description}` });
  }

  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const expected = request.cookies.get("whoop_oauth_state")?.value;

  if (!code) {
    return redirectHome(env.appUrl, { authError: "WHOOP did not return an authorization code." });
  }
  if (!state || !expected || state !== expected) {
    return redirectHome(env.appUrl, { authError: "OAuth state mismatch. Start Connect WHOOP again." });
  }

  try {
    await exchangeAuthorizationCode(code);
    await syncFromWhoop();
    const response = redirectHome(env.appUrl, { connected: "1" });
    response.cookies.set("whoop_oauth_state", "", { path: "/", maxAge: 0 });
    return response;
  } catch (err) {
    const message = err instanceof Error ? err.message : "WHOOP token exchange failed";
    return redirectHome(env.appUrl, { authError: message });
  }
}
