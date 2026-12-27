import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import {
  BookingValidationError,
  validateBooking,
} from "@/lib/booking-validation";
import { sendTherapistBookingNotification } from "@/lib/booking-mail";
import { bookingStatusUrl } from "@/lib/booking-status";
import { assignedPsychologist, PeopleError } from "@/lib/psychologists";
import { randomUUID } from "node:crypto";
import { availableSlots } from "@/lib/availability";
import { encryptClientData, PRIVATE_HEADERS, UUID_PATTERN } from "@/lib/client-privacy";
import { auditAccess, rateLimit, PrivacyAccessError } from "@/lib/privacy-audit";
import { isSameOrigin } from "@/lib/request-origin";
import { carePlansReady } from "@/lib/care-plan-setup";

export async function POST(request: NextRequest) {
  try {
    if (!isSameOrigin(request))
      return NextResponse.json(
        { error: "Invalid request origin." },
        { status: 403 },
      );
    const raw = await request.text();
    if (new TextEncoder().encode(raw).length > 20000) {
      return NextResponse.json(
        { error: "Please keep your booking request brief." },
        { status: 413 },
      );
    }
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return NextResponse.json(
        { error: "Please send a valid booking request." },
        { status: 400 },
      );
    }
    const booking = validateBooking(body);
    const { repeat_of: sourceId, bundle_visit: bundleVisit } = body as Record<string, unknown>;
    if (bundleVisit !== undefined && (bundleVisit !== true || !sourceId || booking.care_plan))
      throw new BookingValidationError("Choose a visit from your existing plan or request a new plan.");
    if (sourceId !== undefined) {
      const { verifiedClientBooking } = await import("@/lib/client-access");
      if (typeof sourceId !== "string" || !UUID_PATTERN.test(sourceId) || !(await verifiedClientBooking(sourceId)))
        return NextResponse.json({ error: "Verify your email on your previous booking to continue." },
          { status: 403, headers: PRIVATE_HEADERS });
    }

    if (
      !process.env.NEXT_PUBLIC_SUPABASE_URL ||
      !process.env.SUPABASE_SERVICE_ROLE_KEY
    ) {
      return NextResponse.json(
        {
          error:
            "Online requests are temporarily unavailable. Please contact us by email or phone.",
        },
        { status: 503 },
      );
    }

    const supabase = createServiceClient();
    await rateLimit(
      supabase,
      "new-booking",
      request.headers.get("x-forwarded-for")?.split(",")[0] || "unknown",
      10,
      3600,
    );
    const psychologist = await assignedPsychologist(
      supabase,
      booking.psychologist_id,
    );
    if (
      booking.psychologist_id &&
      (!psychologist?.is_active || !psychologist.onboarding_completed_at)
    )
      return NextResponse.json(
        {
          error:
            "This psychologist is unavailable. Please choose another psychologist.",
        },
        { status: 400 },
      );
    if (booking.client_request_id) {
      const { data: existing } = await supabase
        .from("booking_requests")
        .select("id")
        .eq("client_request_id", booking.client_request_id)
        .eq("email", booking.email)
        .maybeSingle();
      if (existing)
        return NextResponse.json(
          {
            success: true,
            booking_id: existing.id,
            status_url: bookingStatusUrl(existing.id),
            notification: "unavailable",
          },
          { headers: PRIVATE_HEADERS },
        );
    }
    if (booking.care_plan && !(await carePlansReady(supabase)))
      return NextResponse.json(
        {
          error:
            "Care-plan requests are temporarily unavailable. You can request a single session or contact the practice.",
        },
        { status: 503, headers: PRIVATE_HEADERS },
      );
    if (typeof sourceId === "string")
      await auditAccess(supabase, null, bundleVisit ? "client.bundle.visit.request" : "client.booking.repeat.request", sourceId);
    const id = randomUUID();
    const { note, slot, ...publicDetails } = booking;
    const stored = {
      ...publicDetails,
      id,
      note: null,
      note_ciphertext: note
        ? encryptClientData(note, `booking-note:${id}`)
        : null,
    };
    let data: { id: string } | null = null;
    let error: { code?: string } | null = null;
    if (slot && booking.psychologist_id) {
      const date = new Date(Date.parse(slot) + 330 * 60000)
        .toISOString()
        .slice(0, 10);
      const slots = await availableSlots(
        supabase,
        booking.psychologist_id,
        date,
        booking.service_type,
      );
      if (!slots.includes(slot))
        return NextResponse.json(
          { error: "That time is no longer available. Choose another time." },
          { status: 409, headers: PRIVATE_HEADERS },
        );
    }
    if (bundleVisit) {
      const saved = await supabase.rpc("request_bundle_visit", {
        p_source: sourceId, p_booking: stored, p_start: slot,
      });
      data = saved.data ? { id: saved.data } : null;
      error = saved.error;
      if (error?.code === "P4101" || error?.code === "P4102")
        return NextResponse.json({ error: "This plan cannot accept this visit. Refresh your private booking page to see available sessions." },
          { status: 409, headers: PRIVATE_HEADERS });
      if (error?.code === "PGRST202" || error?.code === "42883")
        return NextResponse.json({ error: "Bundle follow-ups are temporarily unavailable. Please contact the practice." },
          { status: 503, headers: PRIVATE_HEADERS });
    } else if (slot) {
      const reserved = await supabase.rpc(
        booking.care_plan
          ? "reserve_care_plan_booking"
          : "reserve_available_booking",
        {
          p_booking: stored,
          p_start: slot,
        },
      );
      error = reserved.error;
      if (reserved.data) data = { id: reserved.data };
    } else {
      const saved = await supabase
        .from("booking_requests")
        .insert(stored)
        .select("id")
        .single();
      data = saved.data;
      error = saved.error;
    }

    if (error?.code === "23P01")
      return NextResponse.json(
        {
          error:
            "Someone just reserved that time. Please choose another available slot.",
        },
        { status: 409, headers: PRIVATE_HEADERS },
      );
    if (error) throw error;

    // A failed notification must never turn a saved request into an apparent
    // failure that encourages the client to create duplicate bookings.
    let notification: "sent" | "unavailable" | "failed" = "failed";
    if (data?.id) {
      try {
        const claimTime = new Date().toISOString();
        const { data: claimed, error: claimError } = await supabase
          .from("booking_requests")
          .update({ request_notification_sending_at: claimTime })
          .eq("id", data.id)
          .is("request_notified_at", null)
          .is("request_notification_sending_at", null)
          .select("id")
          .maybeSingle();
        if (claimError || !claimed) {
          notification = "unavailable";
          console.error(
            "Booking saved; notification tracking unavailable. Check booking-confirmation SQL setup.",
          );
        } else {
          notification = (
            await sendTherapistBookingNotification(
              { ...booking, id: data.id },
              psychologist?.email,
            )
          ).status;
          const { error: trackingError } = await supabase
            .from("booking_requests")
            .update({
              request_notification_sending_at: null,
              ...(notification === "sent"
                ? { request_notified_at: new Date().toISOString() }
                : {}),
            })
            .eq("id", data.id)
            .eq("request_notification_sending_at", claimTime);
          if (trackingError)
            console.error(
              "Booking notification result could not be recorded. Check delivery before retrying.",
            );
        }
      } catch {
        console.error("Booking notification could not be sent");
      }
    }
    return NextResponse.json(
      {
        success: true,
        booking_id: data?.id,
        status_url: data?.id ? bookingStatusUrl(data.id) : "",
        notification,
        message:
          notification === "sent"
            ? "Booking request received and therapist notified"
            : "Booking request saved. Email notification is unavailable; please contact us directly if you need a reply sooner.",
      },
      { headers: PRIVATE_HEADERS },
    );
  } catch (error) {
    if (error instanceof PrivacyAccessError)
      return NextResponse.json(
        { error: error.message },
        { status: error.status, headers: PRIVATE_HEADERS },
      );
    if (error instanceof PeopleError)
      return NextResponse.json(
        { error: error.message },
        { status: error.status },
      );
    if (error instanceof BookingValidationError)
      return NextResponse.json({ error: error.message }, { status: 400 });
    console.error("Booking request could not be saved");
    return NextResponse.json(
      { error: "Failed to process booking" },
      { status: 500 },
    );
  }
}
