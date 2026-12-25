import { NextResponse } from "next/server";
import { getCoaching } from "@/lib/coaching";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const payload = await getCoaching();
  return NextResponse.json(payload);
}
