import { NextRequest, NextResponse } from "next/server";
import { getStaffUser } from "@/lib/staff";
import { createServiceClient } from "@/lib/supabase/service";
import { availableSlots } from "@/lib/availability";
import { PRIVATE_HEADERS, UUID_PATTERN } from "@/lib/client-privacy";
import { auditAccess } from "@/lib/privacy-audit";
import { isSameOrigin } from "@/lib/request-origin";
export async function GET() {
  const staff = await getStaffUser();
  if (!staff?.onboardingComplete)
    return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const db = createServiceClient();
  let query = db
    .from("booking_changes")
    .select(
      "id,booking_id,requested_start,booking_requests!inner(name,psychologist_id)",
    )
    .eq("status", "pending")
    .order("created_at")
    .limit(50);
  if (staff.role === "psychologist")
    query = query.eq("booking_requests.psychologist_id", staff.user.id);
  const { data, error } = await query;
  await auditAccess(db, staff.user.id, "booking.changes.list", null);
  return NextResponse.json(
    error
      ? { error: "Change requests could not be loaded." }
      : { changes: data },
    { status: error ? 503 : 200, headers: PRIVATE_HEADERS },
  );
}
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request))
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403 },
    );
  const staff = await getStaffUser();
  if (!staff?.onboardingComplete)
    return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  try {
    const raw = await request.text();
    if (raw.length > 1000) throw new Error("Invalid change request.");
    const body = JSON.parse(raw);
    if (!UUID_PATTERN.test(body.id) || typeof body.accept !== "boolean")
      throw new Error("Choose a valid change request.");
    const db = createServiceClient();
    const { data: change, error } = await db
      .from("booking_changes")
      .select("id,booking_id,requested_start")
      .eq("id", body.id)
      .eq("status", "pending")
      .maybeSingle();
    if (error || !change) throw new Error("Change request unavailable.");
    let query = db
      .from("booking_requests")
      .select("id,psychologist_id,service_type")
      .eq("id", change.booking_id);
    if (staff.role === "psychologist")
      query = query.eq("psychologist_id", staff.user.id);
    const { data: booking } = await query.maybeSingle();
    if (!booking) throw new Error("Change request unavailable.");
    if (body.accept) {
      const date = new Date(Date.parse(change.requested_start) + 330 * 60000)
        .toISOString()
        .slice(0, 10);
      const slots = await availableSlots(
        db,
        booking.psychologist_id,
        date,
        booking.service_type,
        booking.id,
      );
      if (!slots.includes(new Date(change.requested_start).toISOString()))
        throw new Error(
          "The requested time is no longer available. Decline this request and agree another time.",
        );
    }
    await auditAccess(
      db,
      staff.user.id,
      body.accept ? "booking.reschedule.accept" : "booking.reschedule.decline",
      booking.id,
    );
    const resolved = await db.rpc("resolve_booking_change", {
      p_id: body.id,
      p_psychologist: staff.role === "psychologist" ? staff.user.id : null,
      p_accept: body.accept,
    });
    if (resolved.error)
      throw new Error(
        resolved.error.code === "23P01"
          ? "The requested time overlaps another appointment."
          : "The appointment changed. Refresh before trying again.",
      );
    return NextResponse.json({ success: true }, { headers: PRIVATE_HEADERS });
  } catch (e) {
    return NextResponse.json(
      {
        error:
          e instanceof Error ? e.message : "The change could not be saved.",
      },
      { status: 409, headers: PRIVATE_HEADERS },
    );
  }
}
