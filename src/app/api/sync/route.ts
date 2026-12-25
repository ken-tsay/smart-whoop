import { NextResponse } from "next/server";
import { credentialsErrorMessage, missingWhoopEnv } from "@/lib/env";
import { hasStoredTokens } from "@/lib/tokens";
import { syncFromWhoop } from "@/lib/sync";

export const runtime = "nodejs";

export async function POST() {
  if (missingWhoopEnv().length > 0 && !(await hasStoredTokens())) {
    return NextResponse.json(
      { error: credentialsErrorMessage() },
      { status: 400 },
    );
  }

  if (!(await hasStoredTokens())) {
    return NextResponse.json(
      {
        error:
          "WHOOP is not connected. Connect WHOOP to sync from the API, or import a Data Export ZIP.",
      },
      { status: 400 },
    );
  }

  try {
    const summary = await syncFromWhoop();
    return NextResponse.json({ ok: true, summary });
  } catch (error) {
    const raw = error instanceof Error ? error.message : "WHOOP sync failed";
    const message = raw.startsWith("WHOOP") ? raw : "WHOOP sync failed. Reconnect WHOOP and try again.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
