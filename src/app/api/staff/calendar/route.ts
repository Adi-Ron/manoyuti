import { NextRequest, NextResponse } from "next/server";
import { auditAccess } from "@/lib/privacy-audit";
import { getStaffUser } from "@/lib/staff";
import { createServiceClient } from "@/lib/supabase/service";
import {
  getPersonalCalendar,
  googleCalendarEvents,
  monthRange,
  personalAccessToken,
  personalCalendarConfigured,
  safeMeetLink,
  type CalendarEvent,
} from "@/lib/psychologist-calendar";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export async function GET(request: NextRequest) {
  const staff = await getStaffUser();
  if (!staff || (staff.role === "psychologist" && !staff.onboardingComplete))
    return NextResponse.json(
      { error: "Complete your account setup to view your calendar." },
      { status: 403 },
    );
  const month =
    request.nextUrl.searchParams.get("month") ||
    new Intl.DateTimeFormat("en-CA", {
      year: "numeric",
      month: "2-digit",
      timeZone: "Asia/Kolkata",
    })
      .format(new Date())
      .slice(0, 7);
  let range;
  try {
    range = monthRange(month);
  } catch {
    return NextResponse.json(
      { error: "Choose a valid month." },
      { status: 400 },
    );
  }
  try {
    const db = createServiceClient();
    await auditAccess(db, staff.user.id, "booking.calendar.read", null);
    let query = db
      .from("booking_requests")
      .select(
        "id,name,scheduled_at,service_type,session_location,psychologist_id,google_event_id",
      )
      .eq("status", "confirmed")
      .gte("scheduled_at", range.start)
      .lt("scheduled_at", range.end)
      .order("scheduled_at")
      .limit(1000);
    if (staff.role === "psychologist")
      query = query.eq("psychologist_id", staff.user.id);
    const { data, error } = await query;
    if (error) throw new Error();
    const events: CalendarEvent[] = (data || []).map((row) => ({
      id: `booking-${row.id}`,
      title: `Session · ${row.name}`,
      start: row.scheduled_at,
      end: new Date(
        Date.parse(row.scheduled_at) +
          (row.service_type === "couples"
            ? 75
            : row.service_type === "individual"
              ? 50
              : 60) *
            60000,
      ).toISOString(),
      allDay: false,
      meetLink: safeMeetLink(row.session_location),
      source: "booking",
    }));
    let connection: { connected: boolean; email: string | null } = {
      connected: false,
      email: null,
    };
    let warning = "",
      partial = false;
    if (staff.role === "psychologist") {
      const saved = await getPersonalCalendar(db, staff.user.id);
      connection = {
        connected: Boolean(saved),
        email: saved?.calendar_email || null,
      };
      if (saved) {
        try {
          const synced = await googleCalendarEvents(
            await personalAccessToken(db, staff.user.id),
            range,
          );
          const linked = new Set(
            (data || [])
              .filter((row) => row.google_event_id)
              .map((row) => `google-${row.google_event_id}`),
          );
          events.push(
            ...synced.events.filter((event) => !linked.has(event.id)),
          );
          partial = synced.partial;
          await db
            .from("psychologist_google_connections")
            .update({ last_synced_at: new Date().toISOString() })
            .eq("psychologist_id", staff.user.id);
        } catch {
          warning =
            "Google Calendar could not sync. Your Manoyuti sessions are shown; refresh or reconnect Google to see other events.";
        }
      }
    }
    return NextResponse.json(
      {
        events: events.sort((a, b) => a.start.localeCompare(b.start)),
        connection,
        configured: personalCalendarConfigured(),
        warning,
        partial,
        refreshedAt: new Date().toISOString(),
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch {
    return NextResponse.json(
      { error: "Your calendar could not be loaded. Please try again." },
      { status: 503 },
    );
  }
}
