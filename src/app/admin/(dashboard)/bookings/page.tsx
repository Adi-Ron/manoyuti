import { createServiceClient } from "@/lib/supabase/service";
import { isBookingMailConfigured } from "@/lib/booking-mail";
import { isGoogleMeetConfigured } from "@/lib/google-meet";
import { personalCalendarConfigured } from "@/lib/psychologist-calendar";
import { BookingList, type BookingRow } from "./BookingList";
import { getStaffUser } from "@/lib/staff";
import { redirect } from "next/navigation";
import { auditAccess } from "@/lib/privacy-audit";
import { ChangeRequests } from "./ChangeRequests";

export const dynamic = "force-dynamic";

export default async function AdminBookingsPage({ searchParams }: { searchParams: Promise<{ request?: string }> }) {
  const focusId = (await searchParams).request;
  const staff = await getStaffUser();
  if (!staff) redirect("/admin/login");
  if (!staff.onboardingComplete) redirect("/admin/onboarding");
  let rows: BookingRow[] = [];
  let failed = false;
  let setupReady = false;
  try {
    const db = createServiceClient();
    await auditAccess(db, staff.user.id, "booking.list", null);
    let query = db
      .from("booking_requests")
      .select(
        "revision,scheduled_end,id,name,email,phone,service_type,format,preferred_days,preferred_times,earliest_date,is_returning,status,created_at,scheduled_at,session_location,psychologist_id,confirmation_sent_at,confirmation_sending_at,request_notified_at",
      )
      .order("created_at", { ascending: false })
      .limit(200);
    if (staff.role === "psychologist")
      query = query.eq("psychologist_id", staff.user.id);
    if (focusId && /^[0-9a-f-]{36}$/i.test(focusId)) query = query.eq("id", focusId);
    const [bookings, schema, people, connections] = await Promise.all([
      query,
      db
        .from("booking_requests")
        .select(
          "scheduled_at,session_location,confirmation_sent_at,confirmation_sending_at,request_notified_at,request_notification_sending_at",
        )
        .limit(0),
      staff.role === "admin"
        ? db.from("psychologists").select("id,full_name")
        : Promise.resolve({
            data: [{ id: staff.user.id, full_name: staff.name }],
          }),
      staff.role === "admin"
        ? db.from("psychologist_google_connections").select("psychologist_id")
        : db
            .from("psychologist_google_connections")
            .select("psychologist_id")
            .eq("psychologist_id", staff.user.id),
    ]);
    failed = !!bookings.error;
    let planQuery = db
      .from("booking_requests")
      .select("id,care_plan")
      .order("created_at", { ascending: false })
      .limit(200);
    if (staff.role === "psychologist")
      planQuery = planQuery.eq("psychologist_id", staff.user.id);
    if (focusId && /^[0-9a-f-]{36}$/i.test(focusId)) planQuery = planQuery.eq("id", focusId);
    const { data: planRows, error: planError } = await planQuery;
    if (planError && !["42703", "PGRST204"].includes(planError.code))
      failed = true;
    const plans = new Map(
      (planRows || []).map((row) => [row.id, row.care_plan]),
    );
    const names = new Map(
      (people.data ?? []).map((person) => [person.id, person.full_name]),
    );
    const connected = new Set(
      (connections.data || []).map((item) => item.psychologist_id),
    );
    rows = (bookings.data ?? []).map((row) => ({
      ...row,
      care_plan: plans.get(row.id) ?? null,
      psychologist_name: row.psychologist_id
        ? names.get(row.psychologist_id) || "Assigned psychologist"
        : "Practice team",
      google_connected: row.psychologist_id
        ? personalCalendarConfigured() && connected.has(row.psychologist_id)
        : isGoogleMeetConfigured(),
    })) as BookingRow[];
    setupReady = !schema.error;
  } catch {
    failed = true;
  }
  const mailReady = isBookingMailConfigured();
  const meetReady = isGoogleMeetConfigured();
  return (
    <>
      <div className="admin-top">
        <div>
          <span className="admin-eyebrow">
            {staff.role === "admin"
              ? "Across your practice"
              : `Your workspace · ${staff.name}`}
          </span>
          <h1>Appointments</h1>
          <p>
            {staff.role === "admin"
              ? "Every request, with its psychologist and latest status."
              : "Your assigned requests. Review the details and confirm a time with your client."}
          </p>
        </div>
      </div>
      {!failed && (!setupReady || !mailReady) && (
        <p className="admin-note booking-setup-note" role="status">
          {!setupReady
            ? "Requests are saved. Online scheduling needs its database update; use the client’s email or phone link to arrange a session directly."
            : "Automatic email is off. You can still confirm a session here, then share the details with the client directly."}
        </p>
      )}
      {!failed && <ChangeRequests />}
      {failed ? (
        <div className="admin-panel">
          <p className="admin-note" role="alert">
            Could not load requests. Refresh the page or check the database
            connection.
          </p>
        </div>
      ) : (
        <BookingList
          key={focusId || "all"}
          focused={Boolean(focusId)}
          rows={rows}
          isPsychologist={staff.role === "psychologist"}
          setupReady={setupReady}
          mailReady={mailReady}
          meetReady={meetReady}
          today={new Intl.DateTimeFormat("en-CA", {
            timeZone: "Asia/Kolkata",
          }).format(new Date())}
        />
      )}
    </>
  );
}
