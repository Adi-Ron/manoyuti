import { NextRequest, NextResponse } from "next/server";
import { verifiedClientBooking } from "@/lib/client-access";
import { createServiceClient } from "@/lib/supabase/service";
import { availableSlots } from "@/lib/availability";
import { auditAccess, rateLimit } from "@/lib/privacy-audit";
import { PRIVATE_HEADERS, UUID_PATTERN } from "@/lib/client-privacy";
import { isSameOrigin } from "@/lib/request-origin";
export async function POST(
  request: NextRequest,
  { params: paramsPromise }: { params: Promise<{ id: string }> },
) {
  const params = await paramsPromise;
  if (
    !isSameOrigin(request) ||
    !UUID_PATTERN.test(params.id) ||
    !(await verifiedClientBooking(params.id))
  )
    return NextResponse.json(
      { error: "Verify your email to manage this appointment." },
      { status: 403, headers: PRIVATE_HEADERS },
    );
  try {
    const raw = await request.text();
    if (raw.length > 1000) throw new Error("Invalid change request.");
    const body = JSON.parse(raw),
      db = createServiceClient();
    await rateLimit(db, "client-change", params.id, 12, 3600);
    const { data: booking, error } = await db
      .from("booking_requests")
      .select("id,status,revision,psychologist_id,service_type,scheduled_at")
      .eq("id", params.id)
      .maybeSingle();
    if (error || !booking) throw new Error("This appointment is unavailable.");
    if (["deletion", "export"].includes(body.action)) {
      const { error } = await db
        .from("privacy_requests")
        .upsert(
          { booking_id: params.id, kind: body.action },
          { onConflict: "booking_id,kind", ignoreDuplicates: true },
        );
      if (error) throw new Error("Your privacy request could not be saved.");
      await auditAccess(db, null, `client.${body.action}.request`, params.id);
      return NextResponse.json(
        {
          message:
            "Your request is with the practice for review. No records have been automatically deleted.",
        },
        { headers: PRIVATE_HEADERS },
      );
    }
    if (!["pending", "confirmed"].includes(booking.status))
      throw new Error("Only an active appointment can be changed.");
    if (booking.scheduled_at && Date.parse(booking.scheduled_at) <= Date.now())
      throw new Error(
        "This session has already started. Contact the practice for help.",
      );
    if (body.action === "cancel") {
      await auditAccess(db, null, "client.booking.cancel", params.id);
      const { data, error } = await db
        .from("booking_requests")
        .update({
          status: "cancelled",
          revision: booking.revision + 1,
          updated_at: new Date().toISOString(),
        })
        .eq("id", params.id)
        .eq("revision", booking.revision)
        .eq("status", booking.status)
        .is("confirmation_sending_at", null)
        .select("id")
        .maybeSingle();
      if (error || !data)
        throw new Error(
          "The appointment changed while you were viewing it. Refresh and try again.",
        );
      await db
        .from("booking_changes")
        .update({ status: "superseded", resolved_at: new Date().toISOString() })
        .eq("booking_id", params.id)
        .eq("status", "pending");
      return NextResponse.json(
        {
          message:
            "Your appointment is cancelled. A cancellation notice is queued for email.",
        },
        { headers: PRIVATE_HEADERS },
      );
    }
    if (
      body.action !== "reschedule" ||
      !booking.psychologist_id ||
      typeof body.slot !== "string" ||
      !Number.isFinite(Date.parse(body.slot))
    )
      throw new Error("Choose an available time.");
    const date = new Date(Date.parse(body.slot) + 330 * 60000)
      .toISOString()
      .slice(0, 10);
    const slots = await availableSlots(
      db,
      booking.psychologist_id,
      date,
      booking.service_type,
      params.id,
    );
    if (!slots.includes(new Date(body.slot).toISOString()))
      throw new Error("That time is no longer available. Choose another time.");
    const { error: changeError } = await db.from("booking_changes").insert({
      booking_id: params.id,
      requested_start: body.slot,
      booking_revision: booking.revision,
    });
    if (changeError)
      throw new Error(
        "A change request is already awaiting review. Contact the practice to amend it.",
      );
    await auditAccess(db, null, "client.booking.reschedule.request", params.id);
    return NextResponse.json(
      {
        message:
          "Your new time has been requested. Your current appointment stays in place until the psychologist accepts the change.",
      },
      { headers: PRIVATE_HEADERS },
    );
  } catch (e) {
    return NextResponse.json(
      {
        error:
          e instanceof Error ? e.message : "Your request could not be saved.",
      },
      { status: 409, headers: PRIVATE_HEADERS },
    );
  }
}
