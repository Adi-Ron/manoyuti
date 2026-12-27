import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/service";
import { verifiedClientBooking } from "@/lib/client-access";
import { auditAccess } from "@/lib/privacy-audit";
import { ClientAccessForm } from "./ClientAccessForm";
import { ClientActions } from "./ClientActions";
import { WaitlistPanel } from "./WaitlistPanel";
import { bookingProgress, type PlanProgress } from "@/lib/booking-progress";
import { money, planLabel, type CarePlan } from "@/lib/care-plans";
import "@/styles/booking-status.css";
import "@/styles/confidential-scheduling.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Your booking",
  robots: { index: false, follow: false },
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SERVICES: Record<string, string> = {
  individual: "Individual therapy",
  couples: "Couples therapy",
  assessment: "Psychological assessment",
  fertility: "Fertility counselling",
  unsure: "Help finding the right support",
};
const appointmentFormat = new Intl.DateTimeFormat("en-IN", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
});
const dateFormat = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Asia/Kolkata",
});

export default async function BookingStatusPage({
  params: paramsPromise,
}: {
  params: Promise<{ id: string }>;
}) {
  const params = await paramsPromise;
  if (!UUID.test(params.id)) notFound();
  if (!(await verifiedClientBooking(params.id)))
    return (
      <section className="booking-status-page">
        <div className="booking-status-card">
          <p className="booking-status-badge pending">Private appointment</p>
          <h1>Let’s keep this between us.</h1>
          <p className="booking-status-intro">
            Verify your email to view your appointment, request another time or
            cancel.
          </p>
          <ClientAccessForm id={params.id} />
        </div>
      </section>
    );

  let booking: {
    care_plan?: CarePlan | null;
    name: string;
    service_type: string;
    format: string;
    status: string;
    psychologist_id: string | null;
    scheduled_at: string | null;
    session_location: string | null;
    confirmation_sent_at: string | null;
    preferred_days: string[] | null;
    preferred_times: string[] | null;
    earliest_date: string | null;
  } | null = null;
  let progress: PlanProgress | null = null;

  try {
    const db = createServiceClient();
    await auditAccess(db, null, "client.booking.read", params.id);
    const { data, error } = await db
      .from("booking_requests")
      .select(
        "name,service_type,format,status,psychologist_id,scheduled_at,session_location,confirmation_sent_at,preferred_days,preferred_times,earliest_date",
      )
      .eq("id", params.id)
      .maybeSingle();
    if (error) throw error;
    booking = data;
    if (booking) {
      const { data: planRow, error: planError } = await db
        .from("booking_requests")
        .select("care_plan")
        .eq("id", params.id)
        .maybeSingle();
      if (planError && !["42703", "PGRST204"].includes(planError.code))
        throw planError;
      booking.care_plan = planRow?.care_plan ?? null;
      progress = await bookingProgress(db, params.id);
      if (progress) booking.care_plan = progress.plan;
    }
  } catch {
    notFound();
  }
  if (!booking) notFound();

  const confirmed = booking.status === "confirmed";
  const cancelled = booking.status === "cancelled";
  const completed = booking.status === "completed";
  const online = booking.format === "Online (video)";
  const meetLink =
    online &&
    booking.session_location &&
    /^https:\/\//.test(booking.session_location)
      ? booking.session_location
      : "";
  const when = [
    booking.preferred_days?.join(", "),
    booking.preferred_times?.join(", "),
  ]
    .filter(Boolean)
    .join(" · ");
  const heading = completed ? "Your session is complete." : cancelled
    ? "This session was cancelled."
    : confirmed
      ? "Your session is confirmed."
      : "Your request is with us.";
  const intro = completed ? "You can request another appointment whenever you feel ready." : cancelled
    ? "If you did not expect this, please contact us and we will help you find another time."
    : confirmed
      ? `Everything you need for your session is below.${booking.confirmation_sent_at ? " We have also sent these details to your email." : " Your therapist will contact you with any additional information."}`
      : "We have received your request and will reply by email within 24 hours to agree on a time. There is nothing else you need to do right now.";

  return (
    <section
      className="booking-status-page"
      aria-labelledby="booking-status-title"
    >
      <div className="booking-status-card">
        <p
          className={`booking-status-badge ${cancelled ? "cancelled" : confirmed || completed ? "confirmed" : "pending"}`}
        >
          <span aria-hidden="true" />
          {completed ? "Completed" : cancelled
            ? "Cancelled"
            : confirmed
              ? "Confirmed"
              : "Awaiting confirmation"}
        </p>
        <h1 id="booking-status-title">{heading}</h1>
        <p className="booking-status-intro">
          Hello {booking.name.trim().split(" ")[0]}. {intro}
        </p>

        <dl className="booking-status-details">
          {booking.care_plan && (
            <div>
              <dt>Requested care plan</dt>
              <dd>
                {planLabel(booking.care_plan)}
                <span>
                  {money(booking.care_plan.total)} provisional total ·{" "}
                  {money(booking.care_plan.unit_price)} per session. Your
                  therapist confirms the plan and remaining schedule.
                </span>
              </dd>
            </div>
          )}
          <div>
            <dt>Support</dt>
            <dd>{SERVICES[booking.service_type] || booking.service_type}</dd>
          </div>
          <div>
            <dt>How we’ll meet</dt>
            <dd>{booking.format}</dd>
          </div>
          {(confirmed || completed) && booking.scheduled_at ? (
            <div>
              <dt>Date &amp; time</dt>
              <dd>
                {appointmentFormat.format(new Date(booking.scheduled_at))} IST
              </dd>
            </div>
          ) : (
            <div>
              <dt>Your availability</dt>
              <dd>
                {when || "Flexible"}
                {booking.earliest_date && (
                  <span>
                    From{" "}
                    {dateFormat.format(
                      new Date(`${booking.earliest_date}T00:00:00+05:30`),
                    )}
                  </span>
                )}
              </dd>
            </div>
          )}
        </dl>

        {confirmed && (
          <div className="booking-status-session">
            <h2>{online ? "Join your session" : "Where to meet"}</h2>
            {online && meetLink ? (
              <>
                <p>
                  Your secure Google Meet room is ready. Open it a few minutes
                  before your session.
                </p>
                <a
                  className="booking-status-join"
                  href={meetLink}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Join Google Meet <span aria-hidden="true">→</span>
                </a>
              </>
            ) : (
              <p>
                {booking.session_location ||
                  (online
                    ? "We will email your meeting link before the session."
                    : "We will email the full address before the session.")}
              </p>
            )}
          </div>
        )}

        {booking.status === "pending" && (
          <p className="booking-status-note">
            This page updates automatically once your therapist confirms the
            time. Bookmark it to check back, or reply to our email if anything
            changes.
          </p>
        )}

        {progress && <section className="bundle-progress" aria-labelledby="bundle-progress-title">
          <h2 id="bundle-progress-title">Your care plan</h2>
          <p>{planLabel(progress.plan)}</p>
          <progress aria-label="Sessions completed" max={progress.plan.sessions} value={progress.completed} />
          <dl className="bundle-counts">
            <div><dt>Completed</dt><dd>{progress.completed}</dd></div>
            <div><dt>Scheduled</dt><dd>{progress.scheduled}</dd></div>
            {progress.pending > 0 && <div><dt>Awaiting confirmation</dt><dd>{progress.pending}</dd></div>}
            <div><dt>Left to book</dt><dd>{progress.remaining}</dd></div>
          </dl>
          {progress.next_at && <p>Next confirmed session · {appointmentFormat.format(new Date(progress.next_at))} IST</p>}
          {progress.visits.length > 0 && <details className="bundle-visits">
            <summary>Appointments in this plan</summary>
            <ul>{progress.visits.map(visit => <li key={visit.id}>
              <span>{visit.at ? appointmentFormat.format(new Date(visit.at)) + " IST" : "Time to be agreed"}</span>
              <span>{visit.status === "completed" ? "Completed" : visit.status === "confirmed" ? "Confirmed" : "Requested"}</span>
            </li>)}</ul>
          </details>}
          {progress.active && progress.remaining > 0 && <Link className="booking-status-join"
            href={`/booking/?repeat=${params.id}&bundle=1`}>Book my next plan session →</Link>}
          {!progress.active && !cancelled && <p>Further sessions open for booking when your first appointment is confirmed.</p>}
        </section>}
        {confirmed && booking.psychologist_id && booking.scheduled_at && Date.parse(booking.scheduled_at) > Date.now()
          && <WaitlistPanel id={params.id} />}
        <ClientActions
          id={params.id}
          psychologistId={booking.psychologist_id}
          service={booking.service_type}
          status={booking.status}
        />
        <footer className="booking-status-footer">
          <Link className={progress ? "booking-status-contact" : "clean-btn-primary"} href={`/booking/?repeat=${params.id}`}>
            {booking.care_plan ? "Book a separate session" : "Book again"} <span aria-hidden="true">→</span>
          </Link>
          <Link className="booking-status-contact" href="/contact/">
            Have a question? Contact us
          </Link>
        </footer>
        <p className="booking-status-privacy">
          This is a private page. Please do not share this link.
        </p>
      </div>
    </section>
  );
}
