import { isSameOrigin } from '@/lib/request-origin';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminUser } from '@/lib/admin';
import { createServiceClient } from '@/lib/supabase/service';
import { createPsychologist, PeopleError } from '@/lib/psychologists';

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  if (!await getAdminUser()) return NextResponse.json({ error: 'Administrator access is required.' }, { status: 403 });
  try {
    const text = await request.text();
    if (text.length > 4000) return NextResponse.json({ error: 'Please keep the account details brief.' }, { status: 413 });
    let body: unknown;
    try { body = JSON.parse(text); } catch { return NextResponse.json({ error: 'Invalid account details.' }, { status: 400 }); }
    const person = await createPsychologist(createServiceClient(), body);
    return NextResponse.json({ person }, { status: 201 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof PeopleError ? error.message : 'Could not create this account. Please try again.' }, { status: error instanceof PeopleError ? error.status : 503 });
  }
}
