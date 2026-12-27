import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { verifiedClientBooking } from "@/lib/client-access";
import { PRIVATE_HEADERS, UUID_PATTERN } from "@/lib/client-privacy";
import {
  auditAccess,
  rateLimit,
  PrivacyAccessError,
} from "@/lib/privacy-audit";
import { isSameOrigin } from "@/lib/request-origin";
import { earlierOfferAvailable, waitlistSetupMissing } from "@/lib/waitlist";
import { isBookingMailConfigured } from "@/lib/booking-mail";

const reply = (message: string, status = 200) =>
  NextResponse.json(status === 200 ? { message } : { error: message }, {
    status,
    headers: PRIVATE_HEADERS,
  });

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (
    !UUID_PATTERN.test(id) ||
    !isSameOrigin(request) ||
    !(await verifiedClientBooking(id))
  )
    return reply("Verify your email to manage this appointment.", 403);
  try {
    const raw = await request.text();
    if (raw.length > 400) return reply("Invalid waitlist choice.", 400);
    const { action, offerId } = JSON.parse(raw);
    if (!["join", "leave", "accept", "decline"].includes(action))
      return reply("Invalid waitlist choice.", 400);
    const db = createServiceClient();
    await rateLimit(db, "earlier-time", id, 18, 3600);
    if (action === "join" || action === "leave") {
      if (action === "join" && !isBookingMailConfigured())
        return reply("Email alerts are temporarily unavailable.", 503);
      await auditAccess(db, null, `client.waitlist.${action}`, id);
      const { error } = await db.rpc("set_earlier_appointment_alerts", {
        p_booking: id,
        p_join: action === "join",
      });
      if (error)
        return reply(
          waitlistSetupMissing(error.code)
            ? "Earlier-time alerts are being set up."
            : "This appointment is no longer eligible. Refresh the page.",
          409,
        );
      return reply(
        action === "join"
          ? "Earlier-time alerts are on."
          : "Earlier-time alerts are off.",
      );
    }
    if (typeof offerId !== "string" || !UUID_PATTERN.test(offerId))
      return reply("Choose a valid offer.", 400);
    const { data: offer, error } = await db
      .from("appointment_waitlist_offers")
      .select("id,starts_at,revision")
      .eq("id", offerId)
      .eq("booking_id", id)
      .in("state", ["sent", "sending", "review"])
      .gt("expires_at", new Date().toISOString())
      .maybeSingle();
    if (error || !offer)
      return reply(
        "This offer has expired or changed. Refresh for current times.",
        409,
      );
    await auditAccess(db, null, `client.waitlist.${action}`, id);
    if (action === "decline") {
      const { error } = await db
        .from("appointment_waitlist_offers")
        .update({ state: "closed" })
        .eq("id", offer.id)
        .eq("booking_id", id);
      if (error) return reply("Please refresh and try again.", 503);
      return reply("Offer dismissed. You’ll still hear about other openings.");
    }
    const { data: booking, error: loadError } = await db
      .from("booking_requests")
      .select("id,psychologist_id,service_type,revision,status")
      .eq("id", id)
      .maybeSingle();
    if (
      loadError ||
      !booking ||
      !booking.psychologist_id ||
      booking.revision !== offer.revision ||
      booking.status !== "confirmed"
    )
      return reply("Your appointment has changed. Refresh the page.", 409);
    if (!(await earlierOfferAvailable(db, booking, offer.starts_at)))
      return reply(
        "The earlier time is unavailable. Your original appointment is still booked.",
        409,
      );
    const accepted = await db.rpc("accept_earlier_appointment", {
      p_booking: id,
      p_offer: offer.id,
    });
    if (accepted.error)
      return reply(
        "The time or appointment changed before the switch. Refresh to see your current booking.",
        409,
      );
    return reply("Your appointment has moved to the earlier time.");
  } catch (error) {
    if (error instanceof PrivacyAccessError)
      return reply(error.message, error.status);
    if (error instanceof SyntaxError)
      return reply("Invalid waitlist choice.", 400);
    return reply(
      "We couldn’t verify the change. Refresh your private appointment page.",
      503,
    );
  }
}
