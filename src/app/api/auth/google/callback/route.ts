import { NextRequest, NextResponse } from "next/server";
import { syncFromGoogleCalendar } from "@/lib/calendar-sync";
import { getGoogleEnv, googleCredentialsErrorMessage } from "@/lib/google-env";
import { exchangeGoogleAuthorizationCode } from "@/lib/google-tokens";

export const runtime = "nodejs";

function redirectHome(envAppUrl: string | undefined, params: Record<string, string>) {
  const base = envAppUrl || "http://localhost:3000";
  const url = new URL("/", base);
  url.searchParams.set("view", "stress");
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  return NextResponse.redirect(url);
}

export async function GET(request: NextRequest) {
  const env = getGoogleEnv();
  if (!env) {
    return redirectHome(undefined, { authError: googleCredentialsErrorMessage() });
  }

  const error = request.nextUrl.searchParams.get("error");
  if (error) {
    const description = request.nextUrl.searchParams.get("error_description") || error;
    return redirectHome(env.appUrl, { authError: `Google authorization failed: ${description}` });
  }

  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const expected = request.cookies.get("google_oauth_state")?.value;

  if (!code) {
    return redirectHome(env.appUrl, { authError: "Google did not return an authorization code." });
  }
  if (!state || !expected || state !== expected) {
    return redirectHome(env.appUrl, {
      authError: "OAuth state mismatch. Start Connect Calendar again.",
    });
  }

  try {
    await exchangeGoogleAuthorizationCode(code);
    await syncFromGoogleCalendar();
    const response = redirectHome(env.appUrl, { calendarConnected: "1" });
    response.cookies.set("google_oauth_state", "", { path: "/", maxAge: 0 });
    return response;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Google token exchange failed";
    return redirectHome(env.appUrl, { authError: message });
  }
}
