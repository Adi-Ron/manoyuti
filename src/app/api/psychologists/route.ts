import { NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase/service';

export const dynamic = 'force-dynamic';
export async function GET() {
  try {
    const { data, error } = await createServiceClient().from('psychologists').select('id,full_name,bio,specialisation,experience_band,updated_at').eq('is_active', true).not('onboarding_completed_at', 'is', null).order('full_name');
    if (error) throw error;
    return NextResponse.json({ psychologists: (data || []).map(person => ({ id: person.id, full_name: person.full_name, bio: person.bio, specialisation: person.specialisation, experience_band: person.experience_band, photo_url: `/api/psychologists/${person.id}/photo?v=${encodeURIComponent(person.updated_at || '')}` })) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ error: 'The psychologist list could not be loaded. Please try again.' }, { status: 503 });
  }
}
