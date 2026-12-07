import { createHash } from "node:crypto";
export function googleEventId(requestId: string) {
  return createHash("sha256").update(`manoyuti:${requestId}`).digest("hex");
}

/**
 * Creates a Google Calendar event with a Google Meet conference link.
 * Server-only: uses the therapist's OAuth refresh token.
 */
export interface GoogleMeetEvent {
  summary: string;
  description: string;
  start: Date;
  end: Date;
  attendeeEmails: string[];
  /** Stable id so retries do not create duplicate conference requests. */
  requestId: string;
}

export interface GoogleMeetResult {
  meetLink: string;
  eventId: string | null;
}

export function isGoogleMeetConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() &&
      process.env.GOOGLE_CLIENT_SECRET?.trim() &&
      process.env.GOOGLE_REFRESH_TOKEN?.trim(),
  );
}

export async function getAccessToken(): Promise<string> {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
      client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
      refresh_token: process.env.GOOGLE_REFRESH_TOKEN!.trim(),
      grant_type: "refresh_token",
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error("Google authentication failed.");
  const data = (await response.json()) as { access_token?: string };
  if (!data.access_token) throw new Error("Google authentication failed.");
  return data.access_token;
}

export async function createGoogleMeet(
  event: GoogleMeetEvent,
  personalToken?: string,
): Promise<GoogleMeetResult> {
  if (!personalToken && !isGoogleMeetConfigured())
    throw new Error("Google Meet is not configured.");

  const token = personalToken || (await getAccessToken());
  const calendarId = personalToken
    ? "primary"
    : process.env.GOOGLE_CALENDAR_ID?.trim() || "primary";
  const timeZone = process.env.GOOGLE_TIMEZONE?.trim() || "Asia/Kolkata";
  const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?conferenceDataVersion=1&sendUpdates=all`;
  const eventId = googleEventId(event.requestId);

  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      id: eventId,
      summary: event.summary,
      description: event.description,
      visibility: "private",
      guestsCanSeeOtherGuests: false,
      guestsCanInviteOthers: false,
      guestsCanModify: false,
      start: { dateTime: event.start.toISOString(), timeZone },
      end: { dateTime: event.end.toISOString(), timeZone },
      attendees: event.attendeeEmails
        .filter(Boolean)
        .map((email) => ({ email })),
      conferenceData: {
        createRequest: {
          requestId: event.requestId,
          conferenceSolutionKey: { type: "hangoutsMeet" },
        },
      },
      reminders: { useDefault: true },
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });

  let result = response;
  if (response.status === 409)
    result = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${eventId}`,
      {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      },
    );
  if (!result.ok)
    throw new Error("Google Calendar could not create the meeting.");
  type EventResult = {
    id?: string;
    hangoutLink?: string;
    conferenceData?: {
      entryPoints?: Array<{ entryPointType?: string; uri?: string }>;
    };
  };
  let data = (await result.json()) as EventResult;
  // Conference creation can be asynchronous; re-read the same event rather than
  // creating another event or sending another invitation on a retry.
  for (
    let attempt = 0;
    attempt < 3 &&
    !data.hangoutLink &&
    !data.conferenceData?.entryPoints?.some(
      (point) => point.entryPointType === "video",
    );
    attempt++
  ) {
    await new Promise((resolve) => setTimeout(resolve, 350));
    const current = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${eventId}`,
      {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!current.ok) break;
    data = (await current.json()) as EventResult;
  }
  const meetLink =
    data.hangoutLink ||
    data.conferenceData?.entryPoints?.find(
      (point) => point.entryPointType === "video",
    )?.uri;
  if (!meetLink || !/^https:\/\//.test(meetLink))
    throw new Error("Google Calendar did not return a Meet link.");

  return { meetLink, eventId: data.id ?? null };
}

export async function cancelGoogleEvent(
  eventId: string,
  personalToken?: string,
) {
  const token = personalToken || (await getAccessToken());
  const calendar = personalToken
    ? "primary"
    : process.env.GOOGLE_CALENDAR_ID?.trim() || "primary";
  const response = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendar)}/events/${encodeURIComponent(eventId)}?sendUpdates=all`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    },
  );
  if (!response.ok && ![404, 410].includes(response.status))
    throw new Error("Google event cancellation needs review.");
}

export async function rescheduleGoogleEvent(
  eventId: string,
  start: string,
  minutes: number,
  personalToken?: string,
) {
  const token = personalToken || (await getAccessToken());
  const calendar = personalToken
    ? "primary"
    : process.env.GOOGLE_CALENDAR_ID?.trim() || "primary";
  const response = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendar)}/events/${encodeURIComponent(eventId)}?sendUpdates=all`,
    {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        summary: "Appointment",
        description:
          "Private appointment. Details are available in your secure Manoyuti workspace.",
        visibility: "private",
        start: { dateTime: start, timeZone: "Asia/Kolkata" },
        end: {
          dateTime: new Date(Date.parse(start) + minutes * 60000).toISOString(),
          timeZone: "Asia/Kolkata",
        },
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    },
  );
  if (!response.ok) throw new Error("Google event rescheduling needs review.");
}
