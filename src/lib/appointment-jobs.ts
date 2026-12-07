import type { SupabaseClient } from "@supabase/supabase-js";
import { deliverPrivateEmail, isBookingMailConfigured } from "./booking-mail";
import { bookingStatusUrl } from "./booking-status";
import { cancelGoogleEvent, rescheduleGoogleEvent } from "./google-meet";
import { personalAccessToken } from "./psychologist-calendar";
import { SESSION_MINUTES, googleBusyPeriods, overlaps } from "./availability";
import { assignedPsychologist } from "./psychologists";

export async function processAppointmentJobs(db: SupabaseClient, limit = 3) {
  // An interrupted send is ambiguous: never automatically send it again.
  await db
    .from("appointment_outbox")
    .update({ state: "review" })
    .eq("state", "sending")
    .lt("claimed_at", new Date(Date.now() - 300000).toISOString());
  if (isBookingMailConfigured())
    await db
      .from("appointment_outbox")
      .update({ state: "pending" })
      .eq("state", "unavailable");
  const started = Date.now();
  const counts = {
    processed: 0,
    sent: 0,
    review: 0,
    unavailable: 0,
    obsolete: 0,
    pending: 0,
  };
  // Claim just one job at a time; never lease work we cannot start within the function deadline.
  for (
    let attempt = 0;
    attempt < limit && Date.now() - started < 25000;
    attempt++
  ) {
    const { data: jobs, error } = await db.rpc("claim_appointment_jobs", {
      p_limit: 1,
    });
    if (error) throw new Error("Appointment worker setup is incomplete.");
    const job = jobs?.[0];
    if (!job) break;
    let state: "sent" | "review" | "unavailable" | "obsolete" | "pending" =
      "review";
    try {
      const { data: booking, error: loadError } = await db
        .from("booking_requests")
        .select(
          "id,email,status,service_type,scheduled_at,session_location,revision,psychologist_id",
        )
        .eq("id", job.booking_id)
        .maybeSingle();
      if (loadError || !booking) throw new Error();
      if (job.kind === "google_cancel") {
        if (!job.event_id) state = "obsolete";
        else {
          await cancelGoogleEvent(
            job.event_id,
            booking.psychologist_id
              ? await personalAccessToken(db, booking.psychologist_id)
              : undefined,
          );
          state = "sent";
        }
      } else if (
        booking.revision !== job.revision ||
        (job.kind === "cancellation"
          ? booking.status !== "cancelled"
          : booking.status !== "confirmed") ||
        (job.kind === "reminder" &&
          Date.parse(booking.scheduled_at) <= Date.now())
      ) {
        state = "obsolete";
      } else if (job.kind === "google_reschedule") {
        const minutes = SESSION_MINUTES[booking.service_type] || 50;
        const token = booking.psychologist_id
          ? await personalAccessToken(db, booking.psychologist_id)
          : undefined;
        if (booking.psychologist_id) {
          const end = new Date(
            Date.parse(booking.scheduled_at) + minutes * 60000,
          ).toISOString();
          const busy = await googleBusyPeriods(
            db,
            booking.psychologist_id,
            booking.scheduled_at,
            end,
            job.event_id,
            token,
          );
          if (overlaps(Date.parse(booking.scheduled_at), Date.parse(end), busy))
            throw new Error();
        }
        await rescheduleGoogleEvent(
          job.event_id,
          booking.scheduled_at,
          minutes,
          token,
        );
        state = "sent";
      } else if (!isBookingMailConfigured()) {
        state = "unavailable";
      } else {
        const dependency = await db
          .from("appointment_outbox")
          .select("state")
          .eq("booking_id", booking.id)
          .eq("revision", job.revision)
          .eq("kind", "google_reschedule")
          .maybeSingle();
        if (dependency.error) throw new Error();
        if (
          job.kind !== "cancellation" &&
          dependency.data &&
          dependency.data.state !== "sent"
        ) {
          state = dependency.data.state === "review" ? "review" : "pending";
          const saved = await db
            .from("appointment_outbox")
            .update({
              state,
              due_at: new Date(Date.now() + 60000).toISOString(),
            })
            .eq("id", job.id)
            .eq("claim_id", job.claim_id);
          if (saved.error) throw new Error();
          counts.processed++;
          counts[state]++;
          continue;
        }
        const when = booking.scheduled_at
          ? new Intl.DateTimeFormat("en-IN", {
              dateStyle: "full",
              timeStyle: "short",
              timeZone: "Asia/Kolkata",
            }).format(new Date(booking.scheduled_at))
          : "";
        const subject =
          job.kind === "cancellation"
            ? "Your appointment is cancelled"
            : job.kind === "reminder"
              ? "Your appointment reminder"
              : "Your appointment is confirmed";
        const text =
          job.kind === "cancellation"
            ? `Your appointment has been cancelled.\n\nFor help arranging another time, use your private appointment page:\n${bookingStatusUrl(booking.id)}`
            : `${subject}.\n\nWhen: ${when} IST\n${booking.session_location ? `Meeting details: ${booking.session_location}\n` : ""}\nView or manage your appointment:\n${bookingStatusUrl(booking.id)}\n\nYou will need to verify your email before viewing private information.`;
        const delivered = await deliverPrivateEmail(
          booking.email,
          subject,
          text,
          `appointment-${job.id}`,
          booking.psychologist_id
            ? (await assignedPsychologist(db, booking.psychologist_id))?.email
            : undefined,
        );
        state =
          delivered.status === "sent"
            ? "sent"
            : delivered.status === "unavailable"
              ? "unavailable"
              : "review";
        if (state === "sent" && job.kind === "confirmation")
          await db
            .from("booking_requests")
            .update({ confirmation_sent_at: new Date().toISOString() })
            .eq("id", booking.id)
            .eq("revision", job.revision)
            .eq("status", "confirmed");
      }
    } catch {
      state = "review";
    }
    const saved = await db
      .from("appointment_outbox")
      .update({ state, completed_at: new Date().toISOString() })
      .eq("id", job.id)
      .eq("claim_id", job.claim_id)
      .eq("state", "sending");
    if (saved.error)
      throw new Error("Delivery tracking needs administrator review.");
    counts.processed++;
    counts[state]++;
  }
  return counts;
}
