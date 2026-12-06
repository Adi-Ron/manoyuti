import { createHash, randomBytes } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { psychologistAccess } from '@/lib/staff-access';
import { isSameOrigin } from '@/lib/request-origin';
import { encryptCalendarSecret } from '@/lib/calendar-secrets';
import { CALENDAR_SCOPE, calendarRedirectUri, personalCalendarConfigured } from '@/lib/psychologist-calendar';

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  const access = await psychologistAccess();
  if (access.error) return access.error;
  if (!personalCalendarConfigured()) return NextResponse.redirect(new URL('/admin/calendar?google=setup', request.url), 303);
  const state = randomBytes(32).toString('base64url');
  const verifier = randomBytes(48).toString('base64url');
  const parameters = new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!.trim(), redirect_uri: calendarRedirectUri(), response_type: 'code', scope: `openid email ${CALENDAR_SCOPE}`, access_type: 'offline', prompt: 'consent', state, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' });
  const response = NextResponse.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${parameters}`, 303);
  response.cookies.set('manoyuti_calendar_oauth', encryptCalendarSecret(JSON.stringify({ state, verifier, userId: access.staff.user.id, expires: Date.now() + 600000 })), { httpOnly: true, secure: new URL(calendarRedirectUri()).protocol === 'https:', sameSite: 'lax', maxAge: 600, path: '/api/staff/google/callback' });
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}
