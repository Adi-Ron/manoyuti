import type { SupabaseClient } from "@supabase/supabase-js";
import { availableSlots } from "./availability";
import { bookingStatusUrl } from "./booking-status";
import { deliverPrivateEmail, isBookingMailConfigured } from "./booking-mail";

export function waitlistSetupMissing(code?: string) {
  return ["42P01", "42883", "PGRST202", "PGRST205"].includes(code ?? "");
}

export async function earlierOfferAvailable(
  db: SupabaseClient,
  booking: { id: string; psychologist_id: string; service_type: string },
  startsAt: string,
) {
  const instant = new Date(startsAt);
  const istDate = new Date(instant.getTime() + 330 * 60000)
    .toISOString()
    .slice(0, 10);
  const slots = await availableSlots(
    db,
    booking.psychologist_id,
    istDate,
    booking.service_type,
    booking.id,
  );
  return slots.includes(instant.toISOString());
}

/** One offer per invocation keeps the existing reminder worker responsive. */
export async function processWaitlistOffer(db: SupabaseClient) {
  if (!isBookingMailConfigured()) return "mail_unavailable";
  const { data, error } = await db.rpc("claim_earlier_appointment_offer");
  if (error) {
    if (waitlistSetupMissing(error.code)) return "setup_pending";
    throw new Error("Cannot claim an earlier appointment offer.");
  }
  const offer = data?.[0];
  if (!offer) return "idle";
  // Protect against cancellation, opt-out and a reclaimed lease while Google is checked.
  const change = async (state: string, nextCheck?: string) => {
    const { data: row, error } = await db
      .from("appointment_waitlist_offers")
      .update({ state, ...(nextCheck ? { next_check: nextCheck } : {}) })
      .eq("id", offer.id)
      .eq("state", "checking")
      .eq("next_check", offer.next_check)
      .select("id")
      .maybeSingle();
    if (error) throw new Error("Could not update the offer.");
    return !!row;
  };
  const { data: booking, error: loadError } = await db
    .from("booking_requests")
    .select(
      "id,psychologist_id,service_type,email,scheduled_at,revision,status",
    )
    .eq("id", offer.booking_id)
    .maybeSingle();
  if (loadError) throw new Error("Cannot load the waitlisted appointment.");
  if (
    !booking ||
    booking.revision !== offer.revision ||
    booking.status !== "confirmed" ||
    Date.parse(booking.scheduled_at) <= Date.parse(offer.starts_at)
  ) {
    await change("closed");
    return "closed";
  }
  try {
    if (!(await earlierOfferAvailable(db, booking, offer.starts_at))) {
      // The old Google event can remain busy until its cancellation job runs.
      await change("queued", new Date(Date.now() + 900000).toISOString());
      return "deferred";
    }
  } catch {
    await change("queued", new Date(Date.now() + 900000).toISOString());
    return "deferred";
  }
  const url = bookingStatusUrl(booking.id);
  if (!url) throw new Error("The private booking link is unavailable.");
  if (!(await change("sending"))) return "obsolete";
  let state = "review";
  try {
    const delivery = await deliverPrivateEmail(
      booking.email,
      "An earlier appointment is available",
      `You asked to hear about earlier times. Open your private appointment page to review the offer:\n\n${url}#earlier-times\n\nYour current appointment stays booked until you choose an available offer and confirm the switch.`,
      `earlier-appointment-${offer.id}`,
    );
    if (delivery.status === "sent") state = "sent";
    else if (delivery.status === "unavailable") state = "queued";
  } finally {
    const { error } = await db
      .from("appointment_waitlist_offers")
      .update({
        state,
        next_check: new Date(Date.now() + 900000).toISOString(),
      })
      .eq("id", offer.id)
      .eq("state", "sending");
    if (error) throw new Error("Offer delivery tracking needs review.");
  }
  return state;
}
