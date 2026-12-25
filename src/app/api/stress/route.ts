import { NextResponse } from "next/server";
import { getStressAnalysis } from "@/lib/stress";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const payload = await getStressAnalysis();
  return NextResponse.json(payload);
}
