import { NextRequest, NextResponse } from "next/server";
import { importWhoopZip } from "@/lib/import-zip";

export const runtime = "nodejs";

const MAX_BYTES = 25 * 1024 * 1024;

export async function POST(request: NextRequest) {
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Choose a WHOOP Data Export ZIP to import." }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "ZIP is larger than 25 MB." }, { status: 400 });
  }

  const name = file.name.toLowerCase();
  if (!name.endsWith(".zip")) {
    return NextResponse.json(
      { error: "Upload the official WHOOP Data Export ZIP, not a loose CSV." },
      { status: 400 },
    );
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const summary = await importWhoopZip(buffer);
    return NextResponse.json({ ok: true, summary });
  } catch (error) {
    const raw = error instanceof Error ? error.message : "CSV import failed";
    const message = raw.includes("WHOOP") || raw.includes("ZIP") || raw.includes("CSV")
      ? raw
      : "CSV import failed. Upload the official WHOOP Data Export ZIP and try again.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
