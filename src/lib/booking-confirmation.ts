import type { SupabaseClient } from '@supabase/supabase-js';
import { validateAppointment } from './appointment-validation';
import { sendClientBookingConfirmation } from './booking-mail';
import { createGoogleMeet, isGoogleMeetConfigured } from './google-meet';
import { bookingStatusUrl } from './booking-status';
import { assignedPsychologist } from './psychologists';
import { getPersonalCalendar, personalAccessToken, personalCalendarConfigured } from './psychologist-calendar';

export class ConfirmationError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

const AUTO_MEET_PLACEHOLDER = 'https://meet.google.com/pending';
const MEET_LINK = /^https:\/\/meet\.google\.com\//;
const THERAPIST_EMAIL = process.env.GOOGLE_THERAPIST_EMAIL?.trim() || 'ishatiwari1706@gmail.com';
const SESSION_MINUTES: Record<string, number> = { individual: 50, couples: 75, assessment: 60, fertility: 60, unsure: 50 };

function isSameInstant(left: string | null | undefined, right: string) {
  if (!left) return false;
  const a = Date.parse(left);
  const b = Date.parse(right);
  return Number.isFinite(a) && Number.isFinite(b) && a === b;
}

/** Claim a short database lease so concurrent clicks cannot send duplicate confirmations. */
export async function confirmBooking(db: SupabaseClient, id: string, input: unknown, psychologistId?: string) {
  let query = db.from('booking_requests').select('*').eq('id', id);
  if (psychologistId) query = query.eq('psychologist_id', psychologistId);
  const { data: booking, error } = await query.maybeSingle();
  if (error) throw new ConfirmationError('Could not load this request. Please refresh and try again.', 503);
  if (!booking) throw new ConfirmationError('This booking request was not found.', 404);
  if (!['confirmation_sent_at', 'confirmation_sending_at', 'scheduled_at', 'session_location'].every(key => key in booking)) throw new ConfirmationError('Appointment setup is incomplete. Run supabase/booking-confirmation.sql in the Supabase SQL Editor.', 503);
  if (booking.confirmation_sent_at) return { success: true, alreadySent: true, notification: 'sent' };
  if (!['pending', 'confirmed'].includes(booking.status)) throw new ConfirmationError('Only an active booking request can be confirmed.', 409);
  const psychologist = await assignedPsychologist(db, booking.psychologist_id);
  const therapistEmail = psychologist?.email || THERAPIST_EMAIL;
  const sendEmail = !input || typeof input !== 'object' || (input as Record<string, unknown>).sendEmail !== false;
  if (!sendEmail && booking.status === 'confirmed') return { success: true, alreadySent: true, notification: 'unavailable' };

  const wantsAutoMeet = !!input && typeof input === 'object' && !Array.isArray(input) && (input as Record<string, unknown>).autoMeet === true;
  const details = validateAppointment(
    wantsAutoMeet ? { ...(input as Record<string, unknown>), location: AUTO_MEET_PLACEHOLDER } : input,
    booking.format
  );
  const existingMeet = wantsAutoMeet && isSameInstant(booking.scheduled_at, details.scheduledAt) && typeof booking.session_location === 'string' && MEET_LINK.test(booking.session_location)
    ? booking.session_location
    : '';
  if (wantsAutoMeet && !existingMeet) {
    const ready = booking.psychologist_id ? personalCalendarConfigured() && Boolean(await getPersonalCalendar(db, booking.psychologist_id)) : isGoogleMeetConfigured();
    if (!ready) throw new ConfirmationError(booking.psychologist_id ? 'The assigned psychologist needs to connect their Google Calendar, or you can paste a meeting link manually.' : 'Automatic Google Meet links are not configured. Add the Google credentials, or paste a meeting link manually.', 503);
  }

  const now = new Date().toISOString();
  const expired = new Date(Date.now() - 2 * 60 * 1000).toISOString();
  let claim = db.from('booking_requests').update({
    scheduled_at: details.scheduledAt,
    session_location: existingMeet || (wantsAutoMeet ? AUTO_MEET_PLACEHOLDER : details.location),
    confirmation_sending_at: now,
    updated_at: now
  }).eq('id', id).eq('status', booking.status).eq('updated_at', booking.updated_at).is('confirmation_sent_at', null)
    .or(`confirmation_sending_at.is.null,confirmation_sending_at.lt.${expired}`);
  if (psychologistId) claim = claim.eq('psychologist_id', psychologistId);
  const { data: claimed, error: claimError } = await claim.select('id').maybeSingle();
  if (claimError) throw new ConfirmationError('Could not save the appointment details. Please try again.', 503);
  if (!claimed) throw new ConfirmationError('This request is being updated or its email is sending. Refresh before trying again.', 409);

  let confirmedDetails = { ...details, location: existingMeet || details.location };
  if (wantsAutoMeet && !existingMeet) {
    try {
      const start = new Date(details.scheduledAt);
      const end = new Date(start.getTime() + (SESSION_MINUTES[booking.service_type] ?? 50) * 60000);
      const token = booking.psychologist_id ? await personalAccessToken(db, booking.psychologist_id) : undefined;
      const meet = await createGoogleMeet({
        summary: `Manoyuti session — ${booking.name}`,
        description: `Confirmed Manoyuti session with ${booking.name}. Service: ${booking.service_type}.`,
        start,
        end,
        attendeeEmails: [booking.email, therapistEmail].filter((email, index, all) => Boolean(email) && all.indexOf(email) === index),
        requestId: `manoyuti-${booking.id}-${details.scheduledAt}`
      }, token);
      confirmedDetails = { ...confirmedDetails, location: meet.meetLink };
      const { error: saveError } = await db.from('booking_requests')
        .update({ session_location: meet.meetLink, google_event_id: meet.eventId })
        .eq('id', id).eq('confirmation_sending_at', now);
      if (saveError) throw saveError;
    } catch {
      const { error: releaseError } = await db.from('booking_requests')
        .update({ confirmation_sending_at: null, session_location: null })
        .eq('id', id).eq('confirmation_sending_at', now);
      if (releaseError) console.error('Could not release booking confirmation lease');
      throw new ConfirmationError('Could not create the Google Meet link. Check the Google credentials, or paste a meeting link manually.', 503);
    }
  }

  const delivery = sendEmail ? await sendClientBookingConfirmation(booking, { ...confirmedDetails, statusUrl: bookingStatusUrl(booking.id) }, therapistEmail) : { status: 'unavailable' as const };
  if (sendEmail && delivery.status !== 'sent') {
    const { error: releaseError } = await db.from('booking_requests').update({ confirmation_sending_at: null })
      .eq('id', id).eq('confirmation_sending_at', now);
    if (releaseError) console.error('Could not release booking confirmation lease');
    throw new ConfirmationError(delivery.status === 'unavailable'
      ? 'Email is not configured. The appointment details are saved, but no confirmation has been sent. Configure the email provider and try again.'
      : 'Email acceptance could not be confirmed. The appointment details are saved. Check the email provider and client delivery before retrying to avoid sending a duplicate.', 503);
  }
  const { data: finished, error: finishError } = await db.from('booking_requests').update({
    status: 'confirmed', confirmation_sent_at: sendEmail ? new Date().toISOString() : null, confirmation_sending_at: null, updated_at: new Date().toISOString()
  }).eq('id', id).eq('confirmation_sending_at', now).select('id').maybeSingle();
  if (finishError || !finished) {
    // Keep the lease rather than invite an immediate duplicate email on a database outage.
    throw new ConfirmationError(sendEmail ? 'The email was accepted, but the booking status could not be updated. Do not resend; check the booking before taking further action.' : 'The confirmation could not be saved. Refresh the request before trying again.', 503);
  }
  return { success: true, alreadySent: false, notification: delivery.status };
}
