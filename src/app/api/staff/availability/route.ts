import { NextRequest, NextResponse } from "next/server";
import { psychologistAccess } from "@/lib/staff-access";
import { createServiceClient } from "@/lib/supabase/service";
import { validateAvailability } from "@/lib/availability";
import { getPersonalCalendar } from "@/lib/psychologist-calendar";
import { PRIVATE_HEADERS } from "@/lib/client-privacy";
import { auditAccess } from "@/lib/privacy-audit";
import { isSameOrigin } from "@/lib/request-origin";
export async function GET() {
  const access = await psychologistAccess();
  if (access.error) return access.error;
  const { data, error } = await createServiceClient()
    .from("psychologist_availability")
    .select(
      "published,windows,notice_hours,horizon_days,buffer_minutes,excluded_dates",
    )
    .eq("psychologist_id", access.staff.user.id)
    .maybeSingle();
  return NextResponse.json(
    error
      ? { error: "Working hours could not be loaded." }
      : { availability: data },
    { status: error ? 503 : 200, headers: PRIVATE_HEADERS },
  );
}
export async function PUT(request: NextRequest) {
  if (!isSameOrigin(request))
    return NextResponse.json(
      { error: "Invalid request origin." },
      { status: 403 },
    );
  const access = await psychologistAccess();
  if (access.error) return access.error;
  try {
    const raw = await request.text();
    if (raw.length > 12000)
      throw new Error("Please keep your working hours brief.");
    const settings = validateAvailability(JSON.parse(raw)),
      db = createServiceClient();
    if (
      settings.published &&
      (!settings.windows.length ||
        !(await getPersonalCalendar(db, access.staff.user.id)))
    )
      throw new Error(
        "Connect Google Calendar and add working hours before publishing slots.",
      );
    const { error } = await db.from("psychologist_availability").upsert({
      ...settings,
      psychologist_id: access.staff.user.id,
      updated_at: new Date().toISOString(),
    });
    if (error) throw new Error("Working hours could not be saved.");
    await auditAccess(
      db,
      access.staff.user.id,
      "availability.update",
      access.staff.user.id,
    );
    return NextResponse.json({ success: true }, { headers: PRIVATE_HEADERS });
  } catch (e) {
    return NextResponse.json(
      {
        error:
          e instanceof Error ? e.message : "Working hours could not be saved.",
      },
      { status: 400, headers: PRIVATE_HEADERS },
    );
  }
}
