import { NextResponse } from "next/server";
import { syncFromGoogleCalendar } from "@/lib/calendar-sync";
import { googleCredentialsErrorMessage, missingGoogleEnv } from "@/lib/google-env";
import { hasStoredGoogleTokens } from "@/lib/google-tokens";

export const runtime = "nodejs";

export async function POST() {
  if (missingGoogleEnv().length > 0 && !(await hasStoredGoogleTokens())) {
    return NextResponse.json({ error: googleCredentialsErrorMessage() }, { status: 400 });
  }

  if (!(await hasStoredGoogleTokens())) {
    return NextResponse.json(
      {
        error: "Google Calendar is not connected. Connect Calendar to sync events.",
      },
      { status: 400 },
    );
  }

  try {
    const summary = await syncFromGoogleCalendar();
    return NextResponse.json({ ok: true, summary });
  } catch (error) {
    const raw = error instanceof Error ? error.message : "Google Calendar sync failed";
    const message = raw.startsWith("Google")
      ? raw
      : "Google Calendar sync failed. Reconnect Calendar and try again.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
