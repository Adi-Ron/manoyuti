import { NextResponse } from "next/server";
import { carePlansReady } from "@/lib/care-plan-setup";
export const dynamic = "force-dynamic";
export async function GET() {
  let available = false;
  try {
    available = await carePlansReady();
  } catch {
    /* Single-session booking remains available. */
  }
  return NextResponse.json(
    { care_plans_available: available },
    { headers: { "Cache-Control": "no-store" } },
  );
}
