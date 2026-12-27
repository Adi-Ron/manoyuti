import { NextResponse } from "next/server";
import { verifiedClientBooking } from "@/lib/client-access";
import { PRIVATE_HEADERS, UUID_PATTERN } from "@/lib/client-privacy";
import { createServiceClient } from "@/lib/supabase/service";
import { auditAccess, rateLimit, PrivacyAccessError } from "@/lib/privacy-audit";
import { bookingProgress } from "@/lib/booking-progress";

export const dynamic = "force-dynamic";
const reply = (value: unknown, status = 200) => NextResponse.json(value, { status, headers: PRIVATE_HEADERS });

export async function GET(_request: Request, { params }: { params: Promise<{id: string}> }) {
  const { id } = await params;
  if (!UUID_PATTERN.test(id) || !(await verifiedClientBooking(id)))
    return reply({ error: "Verify your email on the booking status page to book again." }, 403);
  try {
    const db = createServiceClient();
    await rateLimit(db, "repeat-prefill", id, 40, 3600);
    await auditAccess(db, null, "client.booking.repeat.read", id);
    const { data, error } = await db.from("booking_requests")
      .select("name,email,phone,service_type,format,psychologist_id").eq("id",id).maybeSingle();
    if (error) throw error;
    if (!data) return reply({ error: "This booking could not be found." }, 404);
    let psychologistName = "Practice team";
    let psychologistId = data.psychologist_id;
    if (psychologistId) {
      const { data: person, error: peopleError } = await db.from("psychologists")
        .select("full_name").eq("id",psychologistId).eq("is_active",true)
        .not("onboarding_completed_at","is",null).maybeSingle();
      if (peopleError) throw peopleError;
      if (person) psychologistName = person.full_name;
      else psychologistId = null;
    }
    const progress = await bookingProgress(db,id);
    return reply({ ...data, psychologist_id: psychologistId, psychologist_name: psychologistName,
      bundle: progress ? { remaining: progress.remaining, unit_price: progress.plan.unit_price,
        available: progress.active && psychologistId === data.psychologist_id } : null });
  } catch (error) {
    return reply({ error: error instanceof PrivacyAccessError ? error.message : "Your previous booking could not be loaded." },
      error instanceof PrivacyAccessError ? error.status : 503);
  }
}
