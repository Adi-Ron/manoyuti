import type { SupabaseClient } from "@supabase/supabase-js";
import { validateAppointment } from "./appointment-validation";
import {
  createGoogleMeet,
  isGoogleMeetConfigured,
  googleEventId,
} from "./google-meet";
import { assignedPsychologist } from "./psychologists";
import {
  getPersonalCalendar,
  personalAccessToken,
  personalCalendarConfigured,
} from "./psychologist-calendar";
import { googleBusyPeriods, overlaps, SESSION_MINUTES } from "./availability";

export class ConfirmationError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
/** Reserve locally before any external effect. The exclusion constraint also covers manual appointments. */
export async function confirmBooking(
  db: SupabaseClient,
  id: string,
  input: unknown,
  psychologistId?: string,
) {
  let query = db
    .from("booking_requests")
    .select(
      "id,name,email,service_type,format,status,psychologist_id,scheduled_at,scheduled_end,session_location,google_event_id,calendar_consent,revision,updated_at,confirmation_sent_at,confirmation_sending_at",
    )
    .eq("id", id);
  if (psychologistId) query = query.eq("psychologist_id", psychologistId);
  const { data: booking, error } = await query.maybeSingle();
  if (error)
    throw new ConfirmationError(
      "Appointment setup is incomplete or unavailable. Run the confidential scheduling migration first.",
      503,
    );
  if (!booking)
    throw new ConfirmationError("This booking request was not found.", 404);
  if (!["pending", "confirmed"].includes(booking.status))
    throw new ConfirmationError(
      "Only an active appointment can be confirmed.",
      409,
    );
  if (booking.status === "confirmed")
    return {
      success: true,
      alreadySent: true,
      notification: booking.confirmation_sent_at ? "sent" : "queued",
    };
  const autoMeet =
    !!input &&
    typeof input === "object" &&
    (input as Record<string, unknown>).autoMeet === true;
  const details = validateAppointment(
    autoMeet
      ? {
          ...(input as Record<string, unknown>),
          location: "https://meet.google.com/pending",
        }
      : input,
    booking.format,
  );
  if (booking.confirmation_sending_at) {
    if (Date.parse(booking.confirmation_sending_at) > Date.now() - 300000)
      throw new ConfirmationError(
        "This appointment is being confirmed. Refresh in a moment.",
        409,
      );
    if (Date.parse(booking.scheduled_at) !== Date.parse(details.scheduledAt))
      throw new ConfirmationError(
        "A previous confirmation was interrupted. Retry its original time before requesting a change.",
        409,
      );
    if (
      (booking.google_event_id ||
        booking.session_location === "https://meet.google.com/pending") &&
      !autoMeet
    )
      throw new ConfirmationError(
        "Retry with automatic Google Meet enabled to recover the interrupted meeting safely.",
        409,
      );
  }
  const requestId = `appointment-${booking.id}-${details.scheduledAt}`;
  const person = await assignedPsychologist(db, booking.psychologist_id);
  if (
    booking.psychologist_id &&
    (!person?.is_active || !person.onboarding_completed_at)
  )
    throw new ConfirmationError(
      "The assigned psychologist is unavailable.",
      409,
    );
  const connection = booking.psychologist_id
    ? await getPersonalCalendar(db, booking.psychologist_id)
    : null;
  if (
    autoMeet &&
    !(booking.psychologist_id
      ? personalCalendarConfigured() && connection
      : isGoogleMeetConfigured())
  )
    throw new ConfirmationError(
      "Connect Google Calendar first, or paste an existing meeting link.",
      503,
    );
  const end = new Date(
    Date.parse(details.scheduledAt) +
      (SESSION_MINUTES[booking.service_type] || 50) * 60000,
  ).toISOString();
  if (booking.psychologist_id && connection) {
    const busy = await googleBusyPeriods(
      db,
      booking.psychologist_id,
      details.scheduledAt,
      end,
      booking.google_event_id || (autoMeet ? googleEventId(requestId) : null),
    );
    if (overlaps(Date.parse(details.scheduledAt), Date.parse(end), busy))
      throw new ConfirmationError(
        "Google Calendar has another event at this time. Choose a different time.",
        409,
      );
  }
  const now = new Date().toISOString();
  let claim = db
    .from("booking_requests")
    .update({
      scheduled_at: details.scheduledAt,
      session_location: details.location,
      confirmation_sending_at: now,
      updated_at: now,
    })
    .eq("id", id)
    .eq("status", "pending")
    .eq("revision", booking.revision);
  claim = booking.confirmation_sending_at
    ? claim.eq("confirmation_sending_at", booking.confirmation_sending_at)
    : claim.is("confirmation_sending_at", null);
  if (psychologistId) claim = claim.eq("psychologist_id", psychologistId);
  const claimed = await claim.select("id").maybeSingle();
  if (claimed.error?.code === "23P01")
    throw new ConfirmationError(
      "This time overlaps another appointment. Choose a different time.",
      409,
    );
  if (claimed.error || !claimed.data)
    throw new ConfirmationError(
      "This request changed or is already being confirmed. Refresh before trying again.",
      409,
    );
  try {
    if (autoMeet) {
      const existing =
        booking.google_event_id &&
        Date.parse(booking.scheduled_at) === Date.parse(details.scheduledAt) &&
        /^https:\/\/meet.google.com\//.test(booking.session_location || "");
      if (!existing) {
        const meet = await createGoogleMeet(
          {
            summary: "Appointment",
            description:
              "Private appointment. Details are available in your secure Manoyuti workspace.",
            start: new Date(details.scheduledAt),
            end: new Date(end),
            attendeeEmails: booking.calendar_consent ? [booking.email] : [],
            requestId,
          },
          booking.psychologist_id
            ? await personalAccessToken(db, booking.psychologist_id)
            : undefined,
        );
        const saved = await db
          .from("booking_requests")
          .update({
            session_location: meet.meetLink,
            google_event_id: meet.eventId,
          })
          .eq("id", id)
          .eq("confirmation_sending_at", now);
        if (saved.error) throw new Error();
      } else {
        const saved = await db
          .from("booking_requests")
          .update({ session_location: booking.session_location })
          .eq("id", id)
          .eq("confirmation_sending_at", now);
        if (saved.error) throw new Error();
      }
    }
    // Database trigger queues confirmation and reminder in the same transaction as approval.
    const finished = await db
      .from("booking_requests")
      .update({
        status: "confirmed",
        confirmation_sending_at: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("confirmation_sending_at", now)
      .eq("status", "pending")
      .select("id")
      .maybeSingle();
    if (finished.error || !finished.data) throw new Error();
    return { success: true, alreadySent: false, notification: "queued" };
  } catch {
    // Preserve any created event and its id so a retry cannot create a second meeting.
    await db
      .from("booking_requests")
      .update({ confirmation_sending_at: null })
      .eq("id", id)
      .eq("confirmation_sending_at", now);
    throw new ConfirmationError(
      "The appointment could not be completed. Its reserved time is kept; refresh and retry, or contact the practice owner.",
      503,
    );
  }
}
