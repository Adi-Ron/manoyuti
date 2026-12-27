import Link from "next/link";
import { redirect } from "next/navigation";
import { createServiceClient } from "@/lib/supabase/service";
import { getStaffUser } from "@/lib/staff";
import { auditAccess } from "@/lib/privacy-audit";
import { isBookingMailConfigured } from "@/lib/booking-mail";
import { ChangeRequests } from "./bookings/ChangeRequests";
import { SessionAction } from "./SessionAction";
import "./today.css";

export const dynamic = "force-dynamic";

const zone = "Asia/Kolkata";
const time = new Intl.DateTimeFormat("en-IN", { timeZone: zone, hour: "numeric", minute: "2-digit" });
const date = new Intl.DateTimeFormat("en-IN", { timeZone: zone, weekday: "short", day: "numeric", month: "short" });
const appointmentLink = (id: string) => "/admin/bookings?request=" + id;
type Delivery = {
  id: string; revision: number; state: string;
  booking_requests: { id: string; name: string; revision: number };
};
function meetingLink(location: string | null): string | null {
  if (!location) return null;
  try {
    const url = new URL(location);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

export default async function TodayPage() {
  const staff = await getStaffUser();
  if (!staff) redirect("/admin/login");
  if (!staff.onboardingComplete) redirect("/admin/onboarding");
  const db = createServiceClient();
  await auditAccess(db, staff.user.id, "booking.overview.read", null);
  const now = new Date();
  const after = now.toISOString();
  function bookings(fields: string) {
    const query = db.from("booking_requests").select(fields);
    return staff!.role === "psychologist" ? query.eq("psychologist_id", staff!.user.id) : query;
  }
  let deliveryQuery = db.from("appointment_outbox")
    .select("id,revision,state,booking_requests!inner(id,name,revision,psychologist_id,status)")
    .eq("kind", "confirmation").in("state", ["review", "unavailable"])
    .eq("booking_requests.status", "confirmed");
  if (staff.role === "psychologist") deliveryQuery = deliveryQuery.eq("booking_requests.psychologist_id", staff.user.id);
  const [upcoming, pending, deliveries, messages] = await Promise.all([
    bookings("id,name,scheduled_at,session_location,format").eq("status", "confirmed").gt("scheduled_end", after)
      .order("scheduled_at").limit(1).returns<{id:string;name:string;scheduled_at:string;session_location:string|null;format:string}[]>(),
    bookings("id,name,created_at,service_type").eq("status", "pending").order("created_at").limit(6)
      .returns<{id:string;name:string;created_at:string;service_type:string}[]>(),
    deliveryQuery.order("due_at", {ascending:false}).returns<Delivery[]>(),
    staff.role === "admin" ? db.from("contact_messages").select("id",{count:"exact",head:true}).eq("status","new") : null,
  ]);
  const next = upcoming.data?.[0];
  const join = next && next.format === "Online (video)" ? meetingLink(next.session_location) : null;
  const failures = (deliveries.data || []).filter(d => d.revision === d.booking_requests.revision);
  return <>
    <header className="admin-top"><div><span className="admin-eyebrow">{date.format(now)} · India time</span>
      <h1>Today</h1><p>{staff.role === "admin" ? "Appointments and requests across your practice." : "Your appointments and requests."}</p>
    </div><Link href="/admin/calendar" className="admin-text-link">Open calendar →</Link></header>

    <section className="daily-next" aria-labelledby="next-session">
      <div><h2 id="next-session">Next appointment</h2>
        {next ? <><strong>{next.name}</strong><p>{date.format(new Date(next.scheduled_at))} · {time.format(new Date(next.scheduled_at))} IST · {next.format}</p></>
          : <p>{upcoming.error ? "Appointments could not be loaded." : "No upcoming confirmed sessions."}</p>}
      </div>
      {next && (join ? <a className="btn" href={join} target="_blank" rel="noopener noreferrer">{new URL(join).hostname === "meet.google.com" ? "Join Google Meet" : "Join session"} ↗</a>
        : <Link className="admin-text-link" href={appointmentLink(next.id)}>Appointment details →</Link>)}
    </section>
    <section className="admin-panel">
      <div className="admin-panel-head"><h2>Awaiting approval</h2><Link href="/admin/bookings" className="admin-text-link">All bookings →</Link></div>
      {pending.error ? <p role="status">Requests could not be loaded.</p> : pending.data?.length ?
        <ul className="daily-list">{pending.data.map(row => <li key={row.id}><div><strong>{row.name}</strong><small>Received {date.format(new Date(row.created_at))}</small></div>
          <Link className="admin-text-link" href={appointmentLink(row.id)}>Review request →</Link></li>)}</ul> : <p>No requests waiting for approval.</p>}
    </section>
    <ChangeRequests />
    {(deliveries.error || failures.length > 0) && <section className="admin-panel">
      <h2>Confirmation emails needing attention</h2>
      {deliveries.error ? <p>Delivery status could not be loaded.</p> : <ul className="daily-list">{failures.map(d =>
        <li key={d.id}><div><strong>{d.booking_requests.name}</strong><small>{d.state === "review" ? "Delivery needs review. Check receipt before retrying." : "Email delivery was unavailable."}</small></div>
          {isBookingMailConfigured() ? <SessionAction kind="retry" id={d.id}/> : <Link className="admin-text-link" href={appointmentLink(d.booking_requests.id)}>Contact client →</Link>}
        </li>)}</ul>}
    </section>}
    {messages && <Link className="daily-inbox admin-text-link" href="/admin/messages">Open practice inbox{messages.count != null && ` · ${messages.count} new`} →</Link>}
  </>;
}
