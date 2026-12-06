import type { SupabaseClient } from '@supabase/supabase-js';
import { calendarEncryptionReady, decryptCalendarSecret } from './calendar-secrets';

export const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events.owned';
export function personalCalendarConfigured() {
  return Boolean(process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim() && calendarEncryptionReady());
}
export function calendarRedirectUri() {
  const site = new URL(process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000');
  if (site.protocol !== 'https:' && !(site.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(site.hostname))) throw new Error('Calendar redirect is not configured.');
  return `${site.origin}/api/staff/google/callback`;
}
export async function getPersonalCalendar(db: SupabaseClient, psychologistId: string) {
  const { data, error } = await db.from('psychologist_google_connections').select('psychologist_id,calendar_email,refresh_token_encrypted,scope').eq('psychologist_id', psychologistId).maybeSingle();
  if (error) throw new Error('Calendar connection could not be loaded.');
  return data as { psychologist_id: string; calendar_email: string; refresh_token_encrypted: string; scope: string } | null;
}
export async function personalAccessToken(db: SupabaseClient, psychologistId: string) {
  if (!personalCalendarConfigured()) throw new Error('Calendar setup is incomplete.');
  const connection = await getPersonalCalendar(db, psychologistId);
  if (!connection || !connection.scope.split(/\s+/).includes(CALENDAR_SCOPE)) throw new Error('Connect your Google Calendar first.');
  const refreshToken = decryptCalendarSecret(connection.refresh_token_encrypted);
  const response = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!.trim(), client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(), refresh_token: refreshToken, grant_type: 'refresh_token' }), cache: 'no-store', signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error('Reconnect your Google Calendar to resume syncing.');
  const tokens = await response.json() as { access_token?: string; refresh_token?: string };
  if (!tokens.access_token) throw new Error('Reconnect your Google Calendar to resume syncing.');
  return tokens.access_token;
}

export type CalendarEvent = { id: string; title: string; start: string; end: string; allDay: boolean; meetLink: string; source: 'google' | 'booking' };
export function monthRange(month: string) {
  if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)) throw new Error('Choose a valid month.');
  const [year, number] = month.split('-').map(Number);
  const next = new Date(Date.UTC(year, number, 1)).toISOString().slice(0, 10);
  return { start: `${month}-01T00:00:00+05:30`, end: `${next}T00:00:00+05:30` };
}
export function safeMeetLink(value?: string | null) {
  if (!value) return '';
  try { const url = new URL(value); return url.protocol === 'https:' && url.hostname === 'meet.google.com' && !url.username && !url.password ? url.toString() : ''; } catch { return ''; }
}
export async function googleCalendarEvents(token: string, range: { start: string; end: string }) {
  const events: CalendarEvent[] = [];
  let pageToken = '';
  const deadline = AbortSignal.timeout(25000);
  for (let page = 0; page < 10; page++) {
    const query = new URLSearchParams({ timeMin: range.start, timeMax: range.end, singleEvents: 'true', orderBy: 'startTime', maxResults: '250', timeZone: 'Asia/Kolkata', fields: 'items(id,summary,status,start,end,hangoutLink,conferenceData/entryPoints),nextPageToken', ...(pageToken ? { pageToken } : {}) });
    const response = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events?${query}`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal: deadline });
    if (!response.ok) throw new Error('Google Calendar could not be synced. Try refreshing or reconnecting.');
    const data = await response.json() as { items?: Array<{ id?: string; summary?: string; status?: string; start?: { dateTime?: string; date?: string }; end?: { dateTime?: string; date?: string }; hangoutLink?: string; conferenceData?: { entryPoints?: Array<{ entryPointType?: string; uri?: string }> } }>; nextPageToken?: string };
    for (const item of data.items || []) {
      const start = item.start?.dateTime || item.start?.date;
      const end = item.end?.dateTime || item.end?.date;
      if (!start || !end || !item.id || item.status === 'cancelled') continue;
      events.push({ id: `google-${item.id}`, title: item.summary || 'Busy', start, end, allDay: !item.start?.dateTime, meetLink: safeMeetLink(item.hangoutLink || item.conferenceData?.entryPoints?.find(point => point.entryPointType === 'video')?.uri), source: 'google' });
    }
    pageToken = data.nextPageToken || '';
    if (!pageToken) return { events, partial: false };
  }
  return { events, partial: true };
}
