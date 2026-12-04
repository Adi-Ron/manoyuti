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
    process.env.GOOGLE_REFRESH_TOKEN?.trim()
  );
}

async function getAccessToken(): Promise<string> {
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
      client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
      refresh_token: process.env.GOOGLE_REFRESH_TOKEN!.trim(),
      grant_type: 'refresh_token'
    }),
    cache: 'no-store',
    signal: AbortSignal.timeout(15000)
  });
  if (!response.ok) throw new Error('Google authentication failed.');
  const data = await response.json() as { access_token?: string };
  if (!data.access_token) throw new Error('Google authentication failed.');
  return data.access_token;
}

export async function createGoogleMeet(event: GoogleMeetEvent): Promise<GoogleMeetResult> {
  if (!isGoogleMeetConfigured()) throw new Error('Google Meet is not configured.');

  const token = await getAccessToken();
  const calendarId = process.env.GOOGLE_CALENDAR_ID?.trim() || 'primary';
  const timeZone = process.env.GOOGLE_TIMEZONE?.trim() || 'Asia/Kolkata';
  const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?conferenceDataVersion=1&sendUpdates=all`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      summary: event.summary,
      description: event.description,
      start: { dateTime: event.start.toISOString(), timeZone },
      end: { dateTime: event.end.toISOString(), timeZone },
      attendees: event.attendeeEmails.filter(Boolean).map(email => ({ email })),
      conferenceData: {
        createRequest: {
          requestId: event.requestId,
          conferenceSolutionKey: { type: 'hangoutsMeet' }
        }
      },
      reminders: { useDefault: true }
    }),
    cache: 'no-store',
    signal: AbortSignal.timeout(15000)
  });

  if (!response.ok) throw new Error('Google Calendar could not create the meeting.');
  const data = await response.json() as {
    id?: string;
    hangoutLink?: string;
    conferenceData?: { entryPoints?: Array<{ entryPointType?: string; uri?: string }> };
  };
  const meetLink = data.hangoutLink || data.conferenceData?.entryPoints?.find(point => point.entryPointType === 'video')?.uri;
  if (!meetLink || !/^https:\/\//.test(meetLink)) throw new Error('Google Calendar did not return a Meet link.');

  return { meetLink, eventId: data.id ?? null };
}
