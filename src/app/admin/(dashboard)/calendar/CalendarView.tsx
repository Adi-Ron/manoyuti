'use client';

import { useCallback, useEffect, useState } from 'react';
import type { CalendarEvent } from '@/lib/psychologist-calendar';

type CalendarData = { events: CalendarEvent[]; connection: { connected: boolean; email: string | null }; configured: boolean; warning: string; partial: boolean; refreshedAt: string };
function indiaDate(value: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(value));
  return ['year','month','day'].map(type => parts.find(part => part.type === type)?.value).join('-');
}
const timeFormat = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' });
const resultMessages: Record<string,string> = { connected: 'Your Google Calendar is connected.', cancelled: 'Calendar connection was cancelled. Your bookings are unchanged.', expired: 'That connection attempt expired. Please connect again.', scope: 'Google Calendar permission was not granted. Connect again and allow calendar access.', setup: 'Calendar connection needs administrator setup.', error: 'Google Calendar could not be connected. Please try again.' };

export function CalendarView({ isAdmin, googleResult }: { isAdmin: boolean; googleResult?: string }) {
  const [month, setMonth] = useState(() => indiaDate(new Date().toISOString()).slice(0,7));
  const [day, setDay] = useState(() => indiaDate(new Date().toISOString()));
  const [data, setData] = useState<CalendarData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(resultMessages[googleResult || ''] || '');
  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true); setError('');
    try {
      const response = await fetch(`/api/staff/calendar?month=${month}`, { cache: 'no-store', signal });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Your calendar could not be loaded.');
      if (!signal?.aborted) setData(result);
    } catch (error) { if (!signal?.aborted) setError(error instanceof Error ? error.message : 'Could not load your calendar.'); }
    finally { if (!signal?.aborted) setLoading(false); }
  }, [month]);
  useEffect(() => { const controller = new AbortController(); void load(controller.signal); const interval = setInterval(() => { if (document.visibilityState === 'visible') void load(controller.signal); }, 60000); return () => { controller.abort(); clearInterval(interval); }; }, [load]);
  async function disconnect() {
    setLoading(true); setError('');
    try {
      const response = await fetch('/api/staff/google/disconnect', { method: 'POST' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not disconnect.');
      setNotice(result.warning || 'Google Calendar disconnected. Existing appointments are unchanged.'); await load();
    } catch (error) { setError(error instanceof Error ? error.message : 'Could not disconnect.'); setLoading(false); }
  }
  function move(amount: number) {
    const [year, number] = month.split('-').map(Number);
    const date = new Date(Date.UTC(year, number - 1 + amount, 1));
    const next = date.toISOString().slice(0,7); setMonth(next); setDay(`${next}-01`); setData(null);
  }
  const [year, number] = month.split('-').map(Number);
  const first = new Date(Date.UTC(year, number - 1, 1));
  const offset = (first.getUTCDay() + 6) % 7;
  const length = new Date(Date.UTC(year, number, 0)).getUTCDate();
  const monthLabel = first.toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const events = (data?.events || []).filter(event => indiaDate(event.start) === day || (event.allDay && event.start <= day && event.end > day));
  return <>
    {notice && <p className="admin-note" role="status">{notice}</p>}
    {!isAdmin && <section className="calendar-connection" aria-label="Google Calendar connection"><div><span className="admin-eyebrow">Your schedule, together</span><h2>{data?.connection.connected ? 'Google Calendar connected' : 'Connect your Google Calendar'}</h2><p>{data?.connection.connected ? data.connection.email : 'See your Google events beside your Manoyuti sessions, and create Meet rooms in your own calendar.'}</p><small>Only you can see your personal Google events. Refreshes every minute while this page is open.</small></div>{data?.connection.connected ? <div className="calendar-connection-actions"><form action="/api/staff/google/connect" method="post"><button className="admin-text-link" type="submit" disabled={loading || !data.configured}>Reconnect</button></form><button className="admin-text-link" type="button" onClick={disconnect} disabled={loading}>Disconnect</button></div> : <form action="/api/staff/google/connect" method="post"><button className="btn" type="submit" disabled={loading || !data?.configured}>Connect Google Calendar</button>{data && !data.configured && <small>Ask the administrator to finish calendar setup.</small>}</form>}</section>}
    {error && <p className="admin-error" role="alert">{error}</p>}
    {data?.warning && <p className="admin-note" role="status">{data.warning}</p>}
    {data?.partial && <p className="admin-note" role="status">This month has more Google events than can be shown here. Open Google Calendar to see the full schedule.</p>}
    <section className="admin-panel calendar-panel" aria-label="Session calendar" aria-busy={loading}>
      <div className="calendar-toolbar"><div className="calendar-month-controls"><button type="button" aria-label="Previous month" onClick={() => move(-1)} disabled={loading}>←</button><h2>{monthLabel}</h2><button type="button" aria-label="Next month" onClick={() => move(1)} disabled={loading}>→</button></div><button type="button" className="admin-text-link" onClick={() => load()} disabled={loading}>{loading ? 'Refreshing…' : 'Refresh schedule'}</button></div>
      <p className="admin-hint">All times are in India Standard Time (IST). {data?.refreshedAt && `Last refreshed at ${timeFormat.format(new Date(data.refreshedAt))}.`}</p>
      <div className="calendar-content"><div><div className="calendar-weekdays" aria-hidden="true">{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(label => <span key={label}>{label}</span>)}</div><div className="calendar-days" role="group" aria-label={monthLabel}>{Array.from({ length: offset }, (_,i) => <span key={`blank-${i}`} />)}{Array.from({ length }, (_,i) => {
        const key = `${month}-${String(i+1).padStart(2,'0')}`;
        const count = (data?.events || []).filter(event => indiaDate(event.start) === key || (event.allDay && event.start <= key && event.end > key)).length;
        return <button type="button" key={key} aria-pressed={day === key} onClick={() => setDay(key)} aria-label={`${i+1} ${monthLabel}${count ? `, ${count} event${count === 1 ? '' : 's'}` : ''}`} className={day === key ? 'selected' : ''}><span>{i+1}</span>{count > 0 && <small>{count}<span className="calendar-count-label"> {count === 1 ? 'event' : 'events'}</span></small>}</button>;
      })}</div><div className="calendar-legend"><span>● Manoyuti sessions</span><span>○ Google Calendar events</span></div></div>
      <aside className="calendar-agenda" aria-live="polite"><h3>{new Date(`${day}T12:00:00+05:30`).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' })}</h3>{!loading && !events.length && <p className="admin-hint">No events on this day. Choose another date to see your schedule.</p>}<ol>{events.map(event => <li key={event.id} className={`calendar-event ${event.source}`}><span className="calendar-event-source">{event.source === 'booking' ? 'Manoyuti session' : 'Google Calendar'}</span><h4>{event.title}</h4><p>{event.allDay ? 'All day' : `${timeFormat.format(new Date(event.start))} – ${timeFormat.format(new Date(event.end))}`}</p>{event.meetLink && <a href={event.meetLink} target="_blank" rel="noopener noreferrer">Open Google Meet ↗</a>}</li>)}</ol></aside></div>
    </section>
  </>;
}
