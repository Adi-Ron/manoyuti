import type { SupabaseClient } from "@supabase/supabase-js";
import {
  getPersonalCalendar,
  personalAccessToken,
} from "./psychologist-calendar";

export const SESSION_MINUTES: Record<string, number> = {
  individual: 50,
  couples: 75,
  assessment: 60,
  fertility: 60,
  unsure: 50,
};
export type WorkingWindow = { day: number; start: string; end: string };
export type Availability = {
  published: boolean;
  windows: WorkingWindow[];
  notice_hours: number;
  horizon_days: number;
  buffer_minutes: number;
  excluded_dates: string[];
};
export type BusyPeriod = { start: string; end: string };
export function validateAvailability(input: unknown): Availability {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new Error("Check your working hours.");
  const b = input as Record<string, unknown>;
  const bounded = (key: string, min: number, max: number) => {
    const n = b[key];
    if (typeof n !== "number" || !Number.isInteger(n) || n < min || n > max)
      throw new Error(`Check ${key.replaceAll("_", " ")}.`);
    return n;
  };
  if (
    typeof b.published !== "boolean" ||
    !Array.isArray(b.windows) ||
    b.windows.length > 21
  )
    throw new Error("Choose your working days and hours.");
  const windows = b.windows.map((w: WorkingWindow) => {
    if (
      !w ||
      !Number.isInteger(w.day) ||
      w.day < 0 ||
      w.day > 6 ||
      !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(w.start) ||
      !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(w.end) ||
      w.start >= w.end ||
      Number(w.start.slice(3)) % 15 ||
      Number(w.end.slice(3)) % 15
    )
      throw new Error(
        "Use 15-minute boundaries and an end time after the start.",
      );
    return { day: w.day, start: w.start, end: w.end };
  });
  for (let i = 0; i < windows.length; i++)
    for (let j = 0; j < i; j++)
      if (
        windows[i].day === windows[j].day &&
        windows[i].start < windows[j].end &&
        windows[j].start < windows[i].end
      )
        throw new Error("Working windows cannot overlap.");
  const dates = b.excluded_dates;
  if (
    !Array.isArray(dates) ||
    dates.length > 100 ||
    dates.some((d) => typeof d !== "string" || !validDate(d))
  )
    throw new Error("Check your unavailable dates.");
  return {
    published: b.published,
    windows,
    notice_hours: bounded("notice_hours", 1, 168),
    horizon_days: bounded("horizon_days", 1, 90),
    buffer_minutes: bounded("buffer_minutes", 0, 60),
    excluded_dates: Array.from(new Set(dates)),
  };
}
export function validDate(value: string) {
  const n = new Date(`${value}T00:00:00Z`);
  return (
    /^20\d{2}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(n.getTime()) &&
    n.toISOString().slice(0, 10) === value
  );
}
export function overlaps(start: number, end: number, busy: BusyPeriod[]) {
  return busy.some(
    (b) => start < Date.parse(b.end) && Date.parse(b.start) < end,
  );
}
/** Calendar all-day dates are midnight in the calendar's timezone, including DST. */
export function calendarMidnight(date: string, timeZone: string) {
  if (!validDate(date)) throw new Error("Invalid calendar date.");
  const wanted = Date.parse(`${date}T00:00:00Z`);
  let instant = wanted;
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  for (let attempt = 0; attempt < 3; attempt++) {
    const parts = Object.fromEntries(
      formatter.formatToParts(new Date(instant)).map((p) => [p.type, p.value]),
    );
    const shown = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
      Number(parts.second),
    );
    instant += wanted - shown;
    if (shown === wanted) break;
  }
  return new Date(instant).toISOString();
}
export function generateSlots(
  settings: Availability,
  date: string,
  service: string,
  busy: BusyPeriod[],
  now = Date.now(),
) {
  if (!validDate(date) || !SESSION_MINUTES[service])
    throw new Error("Choose a valid date and service.");
  const day = (new Date(`${date}T12:00:00+05:30`).getUTCDay() + 6) % 7;
  if (!settings.published || settings.excluded_dates.includes(date)) return [];
  const results: string[] = [];
  const duration = (SESSION_MINUTES[service] + settings.buffer_minutes) * 60000;
  for (const window of settings.windows.filter((w) => w.day === day)) {
    const last = Date.parse(`${date}T${window.end}:00+05:30`);
    for (
      let start = Date.parse(`${date}T${window.start}:00+05:30`);
      start + duration <= last;
      start += 15 * 60000
    ) {
      if (
        start >= now + settings.notice_hours * 3600000 &&
        start <= now + settings.horizon_days * 86400000 &&
        !overlaps(start, start + duration, busy)
      )
        results.push(new Date(start).toISOString());
    }
  }
  return Array.from(new Set(results)).sort();
}
/** Only timing fields leave Google; titles, attendees and descriptions are never returned to clients. */
export async function googleBusyPeriods(
  db: SupabaseClient,
  psychologistId: string,
  start: string,
  end: string,
  excludeEvent?: string | null,
  accessToken?: string,
): Promise<BusyPeriod[]> {
  if (!(await getPersonalCalendar(db, psychologistId)))
    throw new Error(
      "This psychologist needs to connect Google Calendar before offering available slots.",
    );
  const token = accessToken || (await personalAccessToken(db, psychologistId));
  const busy: BusyPeriod[] = [];
  let pageToken = "";
  const deadline = AbortSignal.timeout(20000);
  for (let page = 0; page < 10; page++) {
    const query = new URLSearchParams({
      timeMin: start,
      timeMax: end,
      singleEvents: "true",
      maxResults: "250",
      fields: "timeZone,items(id,status,transparency,start,end),nextPageToken",
      ...(pageToken ? { pageToken } : {}),
    });
    const response = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events?${query}`,
      {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
        signal: deadline,
      },
    );
    if (!response.ok)
      throw new Error(
        "Availability could not be checked with Google Calendar. Please try again later.",
      );
    const data = await response.json();
    if (typeof data.timeZone !== "string")
      throw new Error("The calendar timezone could not be verified.");
    for (const event of data.items || []) {
      if (
        event.status === "cancelled" ||
        event.transparency === "transparent" ||
        event.id === excludeEvent
      )
        continue;
      const a =
        event.start?.dateTime ||
        (event.start?.date
          ? calendarMidnight(event.start.date, data.timeZone)
          : "");
      const b =
        event.end?.dateTime ||
        (event.end?.date
          ? calendarMidnight(event.end.date, data.timeZone)
          : "");
      if (
        !a ||
        !b ||
        !Number.isFinite(Date.parse(a)) ||
        !Number.isFinite(Date.parse(b))
      )
        throw new Error("Google availability could not be verified.");
      busy.push({ start: a, end: b });
    }
    if (!data.nextPageToken) return busy;
    pageToken = data.nextPageToken;
  }
  throw new Error(
    "Google availability is too large to verify. Choose a different date.",
  );
}
export async function availableSlots(
  db: SupabaseClient,
  psychologistId: string,
  date: string,
  service: string,
  excludeBooking?: string,
) {
  if (!validDate(date) || !SESSION_MINUTES[service])
    throw new Error("Choose a valid date and service.");
  const { data: person, error: personError } = await db
    .from("psychologists")
    .select("id,is_active,onboarding_completed_at")
    .eq("id", psychologistId)
    .maybeSingle();
  if (personError || !person?.is_active || !person.onboarding_completed_at)
    throw new Error("This psychologist is unavailable.");
  const { data: settings, error } = await db
    .from("psychologist_availability")
    .select(
      "published,windows,notice_hours,horizon_days,buffer_minutes,excluded_dates",
    )
    .eq("psychologist_id", psychologistId)
    .maybeSingle();
  if (error) throw new Error("Availability is temporarily unavailable.");
  if (!settings?.published) return [];
  const start = `${date}T00:00:00+05:30`,
    end = new Date(Date.parse(start) + 86400000).toISOString();
  let reservations = db
    .from("booking_requests")
    .select("id,scheduled_at,scheduled_end,google_event_id")
    .eq("psychologist_id", psychologistId)
    .in("status", ["pending", "confirmed"])
    .lt("scheduled_at", end)
    .gt("scheduled_end", start);
  if (excludeBooking) reservations = reservations.neq("id", excludeBooking);
  const { data: booked, error: bookingError } = await reservations;
  if (bookingError) throw new Error("Availability is temporarily unavailable.");
  let excludeEvent: string | null = null;
  if (excludeBooking) {
    const { data } = await db
      .from("booking_requests")
      .select("google_event_id")
      .eq("id", excludeBooking)
      .eq("psychologist_id", psychologistId)
      .maybeSingle();
    excludeEvent = data?.google_event_id;
  }
  const busy = await googleBusyPeriods(
    db,
    psychologistId,
    start,
    end,
    excludeEvent,
  );
  return generateSlots(settings as Availability, date, service, [
    ...busy,
    ...(booked || []).map((row) => ({
      start: row.scheduled_at,
      end: row.scheduled_end,
    })),
  ]);
}
