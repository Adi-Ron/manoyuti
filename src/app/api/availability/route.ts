import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { availableSlots } from "@/lib/availability";
import { PRIVATE_HEADERS, UUID_PATTERN } from "@/lib/client-privacy";
import { verifiedClientBooking } from "@/lib/client-access";
import { rateLimit } from "@/lib/privacy-audit";
export const dynamic = "force-dynamic";
export async function GET(request: NextRequest) {
  try {
    const q = request.nextUrl.searchParams,
      psychologist = q.get("psychologist") || "",
      booking = q.get("booking");
    if (!UUID_PATTERN.test(psychologist))
      return NextResponse.json(
        { error: "Choose a psychologist first." },
        { status: 400, headers: PRIVATE_HEADERS },
      );
    const db = createServiceClient();
    await rateLimit(
      db,
      "available-slots",
      request.headers.get("x-forwarded-for")?.split(",")[0] || "unknown",
      60,
      600,
    );
    if (booking) {
      if (
        !UUID_PATTERN.test(booking) ||
        !(await verifiedClientBooking(booking))
      )
        return NextResponse.json(
          { error: "Verify your booking email first." },
          { status: 403, headers: PRIVATE_HEADERS },
        );
      const { data } = await db
        .from("booking_requests")
        .select("id")
        .eq("id", booking)
        .eq("psychologist_id", psychologist)
        .maybeSingle();
      if (!data)
        return NextResponse.json(
          { error: "Appointment unavailable." },
          { status: 404, headers: PRIVATE_HEADERS },
        );
    }
    return NextResponse.json(
      {
        slots: await availableSlots(
          db,
          psychologist,
          q.get("date") || "",
          q.get("service") || "",
          booking || undefined,
        ),
      },
      { headers: PRIVATE_HEADERS },
    );
  } catch (e) {
    return NextResponse.json(
      {
        error:
          e instanceof Error
            ? e.message
            : "Available times could not be checked.",
      },
      { status: 503, headers: PRIVATE_HEADERS },
    );
  }
}
