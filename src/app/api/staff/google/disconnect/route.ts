import { NextRequest, NextResponse } from 'next/server';
import { psychologistAccess } from '@/lib/staff-access';
import { isSameOrigin } from '@/lib/request-origin';
import { createServiceClient } from '@/lib/supabase/service';
import { getPersonalCalendar } from '@/lib/psychologist-calendar';
import { decryptCalendarSecret } from '@/lib/calendar-secrets';

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  const access = await psychologistAccess();
  if (access.error) return access.error;
  try {
    const db = createServiceClient();
    const connection = await getPersonalCalendar(db, access.staff.user.id);
    let revoked = true;
    if (connection) {
      try {
        const response = await fetch('https://oauth2.googleapis.com/revoke', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: decryptCalendarSecret(connection.refresh_token_encrypted) }), signal: AbortSignal.timeout(10000) });
        revoked = response.ok;
      } catch { revoked = false; }
    }
    const { error } = await db.from('psychologist_google_connections').delete().eq('psychologist_id', access.staff.user.id);
    if (error) throw new Error();
    return NextResponse.json({ success: true, warning: revoked ? '' : 'Disconnected here. You can also remove Manoyuti access in your Google Account permissions.' });
  } catch { return NextResponse.json({ error: 'Could not disconnect your calendar. Please try again.' }, { status: 503 }); }
}
