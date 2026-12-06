import { timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { psychologistAccess } from '@/lib/staff-access';
import { createServiceClient } from '@/lib/supabase/service';
import { decryptCalendarSecret, encryptCalendarSecret } from '@/lib/calendar-secrets';
import { CALENDAR_SCOPE, calendarRedirectUri } from '@/lib/psychologist-calendar';

export const dynamic = 'force-dynamic';
function finish(request: NextRequest, status: string) {
  const response = NextResponse.redirect(new URL(`/admin/calendar?google=${status}`, process.env.NEXT_PUBLIC_SITE_URL || request.url), 303);
  response.cookies.set('manoyuti_calendar_oauth', '', { httpOnly: true, maxAge: 0, path: '/api/staff/google/callback' });
  response.headers.set('Cache-Control', 'private, no-store');
  response.headers.set('Referrer-Policy', 'no-referrer');
  return response;
}
export async function GET(request: NextRequest) {
  try {
    const access = await psychologistAccess();
    if (access.error) return finish(request, 'error');
    const cookie = request.cookies.get('manoyuti_calendar_oauth')?.value;
    if (!cookie) return finish(request, 'expired');
    const saved = JSON.parse(decryptCalendarSecret(cookie)) as { state: string; verifier: string; userId: string; expires: number };
    const state = request.nextUrl.searchParams.get('state') || '';
    const a = Buffer.from(state), b = Buffer.from(saved.state || '');
    if (!state || a.length !== b.length || !timingSafeEqual(a, b) || saved.userId !== access.staff.user.id || !saved.expires || saved.expires < Date.now()) return finish(request, 'expired');
    if (request.nextUrl.searchParams.has('error')) return finish(request, 'cancelled');
    const code = request.nextUrl.searchParams.get('code');
    if (!code || code.length > 4000) return finish(request, 'error');
    const exchange = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!.trim(), client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(), redirect_uri: calendarRedirectUri(), code, code_verifier: saved.verifier, grant_type: 'authorization_code' }), cache: 'no-store', signal: AbortSignal.timeout(15000) });
    if (!exchange.ok) return finish(request, 'error');
    const tokens = await exchange.json() as { access_token?: string; refresh_token?: string; scope?: string };
    if (!tokens.access_token || !tokens.refresh_token || !tokens.scope?.split(/\s+/).includes(CALENDAR_SCOPE)) return finish(request, 'scope');
    const identity = await fetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: `Bearer ${tokens.access_token}` }, cache: 'no-store', signal: AbortSignal.timeout(15000) });
    if (!identity.ok) return finish(request, 'error');
    const user = await identity.json() as { email?: string; email_verified?: boolean };
    if (!user.email || !user.email_verified) return finish(request, 'error');
    const { error } = await createServiceClient().from('psychologist_google_connections').upsert({ psychologist_id: access.staff.user.id, calendar_email: user.email, refresh_token_encrypted: encryptCalendarSecret(tokens.refresh_token), scope: tokens.scope, connected_at: new Date().toISOString(), last_synced_at: null }, { onConflict: 'psychologist_id' });
    return finish(request, error ? 'error' : 'connected');
  } catch { return finish(request, 'error'); }
}
