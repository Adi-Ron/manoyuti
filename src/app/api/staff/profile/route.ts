import { NextRequest, NextResponse } from 'next/server';
import { psychologistAccess } from '@/lib/staff-access';
import { isSameOrigin } from '@/lib/request-origin';
import { createServiceClient } from '@/lib/supabase/service';
import { PSYCHOLOGIST_COLUMNS, PeopleError } from '@/lib/psychologists';
import { validateProfile } from '@/lib/psychologist-profile';

export async function PATCH(request: NextRequest) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  const access = await psychologistAccess(true);
  if (access.error) return access.error;
  try {
    const raw = await request.text();
    if (raw.length > 5000) return NextResponse.json({ error: 'Please keep your profile brief.' }, { status: 413 });
    let input: unknown;
    try { input = JSON.parse(raw); } catch { return NextResponse.json({ error: 'Invalid profile details.' }, { status: 400 }); }
    const details = validateProfile(input);
    const { data, error } = await createServiceClient().from('psychologists').update({ ...details, updated_at: new Date().toISOString() }).eq('id', access.staff.user.id).eq('is_active', true).select(PSYCHOLOGIST_COLUMNS).maybeSingle();
    if (error || !data) throw new Error();
    return NextResponse.json({ profile: data }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return NextResponse.json({ error: error instanceof PeopleError ? error.message : 'Your profile could not be saved. Please try again.' }, { status: error instanceof PeopleError ? 400 : 503 });
  }
}
